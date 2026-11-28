import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { link, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import defaults from "../scripts/local-gateway.defaults.json" with { type: "json" };

// Desktop 和 Web 连接的本机网关从同一目录读取配置、工作区和会话。
export function localGatewayStateDir() {
  return join(homedir(), ".claw-apps");
}

export async function writeLocalFileIfMissing(path: string, contents: string | Buffer) {
  // 临时文件写完后再建立正式文件，避免并发启动覆盖用户数据或读到半份内容。
  const staged = join(dirname(path), `.claw-apps-${randomUUID()}.tmp`);
  try {
    await writeFile(staged, contents, { mode: 0o600, flag: "wx" });
    await link(staged, path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  } finally {
    await rm(staged, { force: true });
  }
}

export async function ensureLocalGatewayConfig(stateDir = localGatewayStateDir()) {
  const configPath = join(stateDir, "openclaw.json");
  if (existsSync(configPath)) return false;

  // 第一步，从默认配置生成本机专用的令牌和工作区路径。
  const config = structuredClone(defaults);
  config.gateway.auth.token = randomBytes(32).toString("hex");
  config.agents.defaults.workspace = resolve(stateDir, config.agents.defaults.workspace);

  // 第二步，目录准备完成后再写入本机配置。
  await mkdir(stateDir, { recursive: true, mode: 0o700 });
  return writeLocalFileIfMissing(configPath, JSON.stringify(config, null, 2) + "\n");
}

export async function readLocalGatewayToken(stateDir = localGatewayStateDir()) {
  try {
    const config = JSON.parse(await readFile(join(stateDir, "openclaw.json"), "utf8"));
    const token = config?.gateway?.auth?.token;
    return typeof token === "string" ? token.trim() || undefined : undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new Error("无法读取本机网关配置。", { cause: error });
  }
}
