import { spawn as spawnCommand } from "cross-spawn";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { writeLocalFileIfMissing } from "../local-gateway-config.ts";
import type { GatewayCommand } from "./runtime.ts";

const WORKSPACE_FILES = ["AGENTS.md", "SOUL.md", "USER.md", "IDENTITY.md", "MEMORY.md"];

export async function ensureMainWorkspaceFiles(
  command: GatewayCommand,
  env: NodeJS.ProcessEnv,
  templates = resolve(import.meta.dirname, "../../agents/main"),
) {
  // 第一步，让 OpenClaw 解析 main 的实际工作区，沿用用户配置的路径。
  const child = spawnCommand(command.executable, [...command.args, "agents", "list", "--json"], {
    cwd: command.stateDir, env, stdio: ["ignore", "pipe", "ignore"], windowsHide: true, timeout: 15_000,
  });
  let output = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
  const [code] = await once(child, "close");
  if (code !== 0) throw new Error("OpenClaw 未能读取 main 的工作区。");

  const agents = JSON.parse(output) as { id: string; workspace?: string }[];
  const workspace = agents.find(({ id }) => id === "main")?.workspace;
  if (!workspace) return;

  // 第二步，只补齐缺失的文件，避免启动和升级覆盖用户编辑过的工作区内容。
  await mkdir(workspace, { recursive: true, mode: 0o700 });
  await Promise.all(WORKSPACE_FILES.map(async (name) => {
    const destination = join(workspace, name);
    if (existsSync(destination)) return;
    await writeLocalFileIfMissing(destination, await readFile(join(templates, name)));
  }));
}
