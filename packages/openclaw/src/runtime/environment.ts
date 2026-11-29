import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import type { GatewayCommand } from "./command.ts";

// 为网关与配置 CLI 统一 Node.js 搜索路径及状态目录。
export function gatewayEnvironment(command: GatewayCommand, token?: string) {
  const env = { ...process.env };
  // 第一步，把随包 Node.js 放在搜索路径最前面，沿用系统路径寻找其他命令。
  const home = homedir();
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
  env[pathKey] = [
    command.nodeBinDir,
    env[pathKey],
    env.PNPM_HOME,
    join(home, ".local", "bin"),
    ...(process.platform === "darwin"
      ? [join(home, "Library", "pnpm"), "/opt/homebrew/bin", "/usr/local/bin"]
      : []),
  ]
    .filter(Boolean)
    .join(delimiter);

  // 第二步，清除宿主进程的运行标记和凭据，再指定当前网关的配置及令牌。
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.OPENCLAW_GATEWAY_TOKEN;
  delete env.OPENCLAW_GATEWAY_PASSWORD;
  if (token) env.OPENCLAW_GATEWAY_TOKEN = token;
  env.OPENCLAW_NO_RESPAWN = "1";
  env.OPENCLAW_NO_SERVICE_RESTART = "1";
  if (command.stateDir) {
    env.OPENCLAW_STATE_DIR = command.stateDir;
    env.OPENCLAW_CONFIG_PATH = join(command.stateDir, "openclaw.json");
    env.OPENCLAW_EXEC_SHELL_SNAPSHOT = "0";
  }
  return env;
}
