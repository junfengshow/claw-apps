import { spawn as spawnCommand } from "cross-spawn";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { lstat, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { readLocalFileIfPresent, replaceLocalFile, writeLocalFileIfMissing } from "./files.ts";
import { runtimeAgentsPath } from "../../runtime/layout.ts";
import type { BundledGatewayRuntime, GatewayCommand } from "../../runtime/command.ts";

const WORKSPACE_FILES = ["AGENTS.md", "SOUL.md", "TOOLS.md", "USER.md", "IDENTITY.md", "MEMORY.md"];

type Templates = Map<string, Buffer>;
type AgentWorkspace = { id: string; isDefault?: boolean; workspace?: string };
type BuiltInAgentManifest = {
  name: string;
  sharedSkills?: string[];
  retiredFiles?: Record<string, string>;
};
type BuiltInAgent = BuiltInAgentManifest & { id: string; directory: string };

function digest(content: string | Buffer) {
  return createHash("sha256").update(content).digest("hex");
}

async function readDirectory(templates: Templates, appDir: string, directory: string) {
  const path = join(appDir, directory);
  if (!existsSync(path)) return;
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const name = `${directory}/${entry.name}`;
    if (entry.isDirectory()) await readDirectory(templates, appDir, name);
    else if (entry.isFile()) templates.set(name, await readFile(join(appDir, name)));
  }
}

async function readTemplates(commonDir: string, agentDir?: string, sharedSkills: string[] = []) {
  const common: Templates = new Map();
  for (const name of WORKSPACE_FILES) {
    const contents = await readLocalFileIfPresent(join(commonDir, name));
    if (contents) common.set(name, contents);
  }
  const selected = new Map(common);
  if (!agentDir) return { common, selected };

  // 引导文件随会话加载，资料和 Skill 保留目录结构供 Agent 按需读取。
  for (const name of WORKSPACE_FILES) {
    const contents = await readLocalFileIfPresent(join(agentDir, name));
    if (contents) selected.set(name, contents);
  }
  await readDirectory(selected, agentDir, "knowledge");

  // 第一步，只同步 Agent 声明的共用 Skill，避免其它工作区自动启用。
  const appDir = dirname(agentDir);
  for (const skill of sharedSkills) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(skill)) throw new Error(`内置 Skill 名称无效：${skill}`);
    const directory = `skills/${skill}`;
    if (!existsSync(join(appDir, directory, "SKILL.md"))) {
      throw new Error(`缺少内置 Skill：${skill}`);
    }
    await readDirectory(selected, appDir, directory);
  }
  // 第二步，最后加载 Agent 专用的 Skill 文件，允许局部覆盖共用内容。
  await readDirectory(selected, agentDir, "skills");
  return { common, selected };
}

async function workspaceFile(workspace: string, name: string) {
  const directories = name.split("/");
  const file = directories.pop()!;
  let parent = workspace;
  for (const directory of directories) {
    parent = join(parent, directory);
    await mkdir(parent, { mode: 0o700 }).catch((error) => {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    });
    // 资料子目录必须是工作区内的真实目录，避免通过符号链接写到其他位置。
    if (!(await lstat(parent)).isDirectory()) throw new Error(`工作区资料目录无效：${directory}`);
  }
  return join(parent, file);
}

async function backupWorkspaceFile(history: string, name: string, contents: Buffer) {
  const backup = join(history, `${name}.${digest(contents)}`);
  await mkdir(dirname(backup), { recursive: true, mode: 0o700 });
  await writeLocalFileIfMissing(backup, contents);
}

async function syncWorkspaceTemplates(
  stateDir: string,
  workspace: string,
  { common, selected }: Awaited<ReturnType<typeof readTemplates>>,
  development: boolean,
  retiredFiles: Record<string, string> = {},
) {
  // 第一步，按实际工作区保存已应用的模板摘要。切换工作区时会使用各自的记录。
  const history = join(
    stateDir,
    development ? "development-agents" : "installed-agents",
    digest(workspace),
  );
  const receiptPath = join(history, "templates.json");
  const receipt = (await readLocalFileIfPresent(receiptPath))?.toString("utf8");
  const previous = JSON.parse(receipt ?? "{}") as Record<string, string>;
  const next: Record<string, string> = {};
  await mkdir(history, { recursive: true, mode: 0o700 });

  // 第二步，逐个同步合并后的模板，只处理模板明确提供的文件。
  for (const [name, contents] of selected) {
    const hash = digest(contents);
    const destination = await workspaceFile(workspace, name);
    const before = await readLocalFileIfPresent(destination);
    // 条件 1，目标缺失时初始化，已有相同内容时只补上模板记录。
    if (!before || before.equals(contents)) {
      if (!before) await writeLocalFileIfMissing(destination, contents);
      next[name] = hash;
      continue;
    }

    const beforeHash = digest(before);
    const base = common.get(name);
    // 条件 2，开发版同步有变更的源码。安装版仅升级原样保留的内置文件。
    const shouldUpdate = development
      ? previous[name] !== hash
      : previous[name] === beforeHash ||
        Boolean(base && !base.equals(contents) && before.equals(base));
    if (!shouldUpdate) {
      if (previous[name]) next[name] = previous[name];
      continue;
    }

    await backupWorkspaceFile(history, name, before);
    await replaceLocalFile(destination, contents);
    next[name] = hash;
  }

  // 第三步，确认引用方已同步，再备份并移除未被用户修改的旧版内置文件。
  for (const [name, updatedReference] of Object.entries(retiredFiles)) {
    if (selected.has(name) || !previous[name] || !existsSync(join(workspace, name))) continue;
    const destination = await workspaceFile(workspace, name);
    if (!(await lstat(destination)).isFile()) continue;
    const before = await readLocalFileIfPresent(destination);
    if (!before) continue;
    const reference = selected.get(updatedReference);
    if (
      reference &&
      next[updatedReference] === digest(reference) &&
      digest(before) === previous[name]
    ) {
      await backupWorkspaceFile(history, name, before);
      await rm(destination);
    } else {
      next[name] = previous[name];
    }
  }

  // 第四步，全部文件处理成功后才记录新摘要，中途失败可以在下次启动重试。
  const record = JSON.stringify(next) + "\n";
  if (record !== receipt) await replaceLocalFile(receiptPath, record);
}

async function runAgentCli(
  command: GatewayCommand,
  env: NodeJS.ProcessEnv,
  args: string[],
  failure: string,
) {
  const child = spawnCommand(command.executable, [...command.args, ...args], {
    cwd: command.stateDir,
    env,
    stdio: ["ignore", "pipe", "ignore"],
    windowsHide: true,
    timeout: 30_000,
  });
  let output = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    output += chunk;
  });
  const [code] = await once(child, "close");
  if (code !== 0) throw new Error(failure);
  return output;
}

async function listAgentWorkspaces(command: GatewayCommand, env: NodeJS.ProcessEnv) {
  const output = await runAgentCli(
    command,
    env,
    ["agents", "list", "--json"],
    "OpenClaw 未能读取 Agent 的工作区。",
  );
  return JSON.parse(output) as AgentWorkspace[];
}

async function readBuiltInAgents(roots: string[]) {
  const agents = new Map<string, BuiltInAgent>();
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const entry of await readdir(root, { withFileTypes: true })) {
      const id = entry.name;
      if (!entry.isDirectory() || id === "main" || agents.has(id)) continue;
      const directory = join(root, id);
      const manifest = await readLocalFileIfPresent(join(directory, "agent.json"));
      if (!manifest) continue;
      const { name, sharedSkills, retiredFiles } = JSON.parse(
        manifest.toString("utf8"),
      ) as BuiltInAgentManifest;
      agents.set(id, { id, name, sharedSkills, retiredFiles, directory });
    }
  }
  return [...agents.values()];
}

async function registerBuiltInAgents(
  command: GatewayCommand,
  env: NodeJS.ProcessEnv,
  stateDir: string,
  agents: AgentWorkspace[],
  builtIns: BuiltInAgent[],
) {
  const missing = builtIns.filter(({ id }) => !agents.some((agent) => agent.id === id));
  if (!missing.length) return agents;

  // 只写入缺失的条目。CLI 在保存时会确认该 ID 仍为空，避免覆盖同时创建的 Agent。
  for (const { id, name } of missing) {
    const entry = { name, workspace: join(stateDir, `workspace-${id}`), identity: { name } };
    await runAgentCli(
      command,
      env,
      [
        "config",
        "set",
        `agents.entries.${id}`,
        JSON.stringify(entry),
        "--strict-json",
        "--expect-current-absent",
      ],
      `OpenClaw 未能注册内置 Agent「${name}」。`,
    );
  }
  return listAgentWorkspaces(command, env);
}

export async function ensureWorkspaceFiles(
  command: GatewayCommand,
  env: NodeJS.ProcessEnv,
  runtime?: BundledGatewayRuntime,
) {
  // 第一步，定位当前应用的 Agent 模板，开发运行时的模板优先于构建产物。
  const staged =
    runtime?.mainWorkspaceTemplates ?? resolve(import.meta.dirname, "../../../agents/main");
  const prepared = runtime?.development ? runtimeAgentsPath(runtime.root) : undefined;
  const preparedCommon = prepared && join(prepared, "main");
  const commonDir = preparedCommon && existsSync(preparedCommon) ? preparedCommon : staged;
  const variant = runtime?.agentTemplate;
  const roots = variant
    ? [prepared, dirname(staged)].flatMap((dir) => (dir ? [join(dir, variant)] : []))
    : [];
  const appDir =
    roots.map((root) => join(root, "main")).find(existsSync) ??
    roots.find((root) => existsSync(join(root, "AGENTS.md")));
  const builtIns = await readBuiltInAgents(roots);

  // 第二步，先登记新增的内置 Agent，再让 OpenClaw 返回各自实际使用的工作区。
  const stateDir = command.stateDir;
  let agents = await listAgentWorkspaces(command, env);
  if (stateDir) agents = await registerBuiltInAgents(command, env, stateDir, agents, builtIns);
  const ordinary = agents.filter(({ id }) => !builtIns.some((agent) => agent.id === id));
  const main =
    ordinary.find(({ isDefault }) => isDefault) ?? ordinary.find(({ id }) => id === "main");

  // 第三步，同步默认 Agent 和独立内置 Agent 的资料，安装版沿用已有模板的升级规则。
  if (main?.workspace) {
    const workspace = main.workspace;
    await mkdir(workspace, { recursive: true, mode: 0o700 });
    const templates = await readTemplates(commonDir, appDir);
    if (stateDir && (appDir || commonDir === preparedCommon)) {
      await syncWorkspaceTemplates(stateDir, workspace, templates, Boolean(runtime?.development));
    } else {
      await Promise.all(
        [...templates.selected].map(([name, contents]) =>
          writeLocalFileIfMissing(join(workspace, name), contents),
        ),
      );
    }
  }
  if (!stateDir) return;
  for (const { id, directory, sharedSkills, retiredFiles } of builtIns) {
    const workspace = agents.find((agent) => agent.id === id)?.workspace;
    if (!workspace) continue;
    await mkdir(workspace, { recursive: true, mode: 0o700 });
    const templates = await readTemplates(commonDir, directory, sharedSkills);
    await syncWorkspaceTemplates(
      stateDir,
      workspace,
      templates,
      Boolean(runtime?.development),
      retiredFiles,
    );
  }
}
