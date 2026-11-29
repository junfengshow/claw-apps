import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { DEFAULT_LOCAL_GATEWAY } from "../connection.ts";
import { readLocalFileIfPresent, writeLocalFileIfMissing } from "./files.ts";
import defaults from "./defaults.json" with { type: "json" };

// 每个网关从所属应用的目录读取配置、工作区和会话。
export function localGatewayStateDir(directoryName = DEFAULT_LOCAL_GATEWAY.directoryName) {
  return join(homedir(), directoryName);
}

export async function ensureLocalGatewayConfig(
  stateDir = localGatewayStateDir(),
  port = DEFAULT_LOCAL_GATEWAY.port,
) {
  const configPath = join(stateDir, "openclaw.json");
  if (existsSync(configPath)) return false;

  // 第一步，为当前应用设置端口、独立令牌和工作区路径。
  const config = structuredClone(defaults);
  config.gateway.port = port;
  config.gateway.auth.token = randomBytes(32).toString("hex");
  config.agents.defaults.workspace = resolve(stateDir, config.agents.defaults.workspace);

  // 第二步，目录准备完成后再写入本机配置。
  await mkdir(stateDir, { recursive: true, mode: 0o700 });
  return writeLocalFileIfMissing(configPath, JSON.stringify(config, null, 2) + "\n");
}

export async function readLocalGatewayToken(stateDir = localGatewayStateDir()) {
  try {
    const contents = await readLocalFileIfPresent(join(stateDir, "openclaw.json"));
    if (!contents) return undefined;
    const config = JSON.parse(contents.toString("utf8"));
    const token = config?.gateway?.auth?.token;
    return typeof token === "string" ? token.trim() || undefined : undefined;
  } catch (error) {
    throw new Error("无法读取本机网关配置。", { cause: error });
  }
}
