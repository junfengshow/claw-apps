import { spawn as spawnCommand } from "cross-spawn";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { readLocalFileIfPresent, replaceLocalFile, writeLocalFileIfMissing } from "./files.ts";
import { runtimeAgentsPath } from "../../runtime/layout.ts";
import type { BundledGatewayRuntime, GatewayCommand } from "../../runtime/command.ts";

const WORKSPACE_FILES = ["AGENTS.md", "SOUL.md", "USER.md", "IDENTITY.md", "MEMORY.md"];

function digest(content: string | Buffer) {
  return createHash("sha256").update(content).digest("hex");
}

async function syncDevelopmentTemplates(stateDir: string, workspace: string, templates: string) {
  // 第一步，按实际工作区保存已应用的模板摘要。切换工作区时会使用各自的记录。
  const history = join(stateDir, "development-agents", digest(workspace));
  const receiptPath = join(history, "templates.json");
  const receipt = (await readLocalFileIfPresent(receiptPath))?.toString("utf8");
  const previous = JSON.parse(receipt ?? "{}") as Record<string, string>;
  const next: Record<string, string> = {};
  await mkdir(history, { recursive: true, mode: 0o700 });

  // 第二步，逐个应用准备好的模板。模板中缺少某个文件时，现有工作区内容继续保留。
  for (const name of WORKSPACE_FILES) {
    const contents = await readLocalFileIfPresent(join(templates, name));
    if (!contents) continue;
    const hash = digest(contents);
    const destination = join(workspace, name);
    next[name] = hash;
    // 条件 1，模板和上次应用的相同，只补缺失文件，保留开发过程中积累的内容。
    if (previous[name] === hash) {
      await writeLocalFileIfMissing(destination, contents);
      continue;
    }
    // 条件 2，新模板需要生效时，先保存已有工作区内容，再以完整文件替换。
    const before = await readLocalFileIfPresent(destination);
    if (before?.equals(contents)) continue;
    if (before) await writeLocalFileIfMissing(join(history, `${name}.${digest(before)}`), before);
    await replaceLocalFile(destination, contents);
  }

  // 第三步，全部文件处理成功后才记录新摘要，中途失败可以在下次启动重试。
  const record = JSON.stringify(next) + "\n";
  if (record !== receipt) await replaceLocalFile(receiptPath, record);
}

export async function ensureMainWorkspaceFiles(
  command: GatewayCommand,
  env: NodeJS.ProcessEnv,
  runtime?: BundledGatewayRuntime,
) {
  // 第一步，让 OpenClaw 解析 main 的实际工作区，沿用用户配置的路径。
  const child = spawnCommand(command.executable, [...command.args, "agents", "list", "--json"], {
    cwd: command.stateDir,
    env,
    stdio: ["ignore", "pipe", "ignore"],
    windowsHide: true,
    timeout: 15_000,
  });
  let output = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    output += chunk;
  });
  const [code] = await once(child, "close");
  if (code !== 0) throw new Error("OpenClaw 未能读取 main 的工作区。");

  const agents = JSON.parse(output) as { id: string; workspace?: string }[];
  const workspace = agents.find(({ id }) => id === "main")?.workspace;
  if (!workspace) return;

  // 第二步，准备后的开发模板优先。安装版或尚未准备的开发环境只补齐缺失文件。
  await mkdir(workspace, { recursive: true, mode: 0o700 });
  if (runtime?.development && command.stateDir) {
    const prepared = join(runtimeAgentsPath(runtime.root), "main");
    if (existsSync(prepared)) {
      await syncDevelopmentTemplates(command.stateDir, workspace, prepared);
      return;
    }
  }
  const templates =
    runtime?.mainWorkspaceTemplates ?? resolve(import.meta.dirname, "../../../agents/main");
  await Promise.all(
    WORKSPACE_FILES.map(async (name) => {
      const destination = join(workspace, name);
      if (existsSync(destination)) return;
      await writeLocalFileIfMissing(destination, await readFile(join(templates, name)));
    }),
  );
}
