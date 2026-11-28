import { spawn as spawnCommand } from "cross-spawn";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { randomBytes } from "node:crypto";
import { ensureLocalGatewayConfig, readLocalGatewayToken } from "../local-gateway-config.ts";
import { resolveGatewayCommand, type BundledGatewayRuntime } from "./runtime.ts";
import { ensureMainWorkspaceFiles } from "./workspace.ts";

const HOST = "127.0.0.1";

async function checkPort(port: number) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("端口必须是 1024 到 65535 之间的整数。");
  }
  await new Promise<void>((resolve, reject) => {
    const server = createServer();
    server.once("error", (error: NodeJS.ErrnoException) => reject(error.code === "EADDRINUSE"
      ? new Error(`端口 ${port} 已被占用。若网关已在该端口运行，可以直接连接。`)
      : error));
    server.listen({ port, host: HOST, exclusive: true }, () => server.close(() => resolve()));
  });
}

export function gatewayEnvironment(command: Awaited<ReturnType<typeof resolveGatewayCommand>>, token?: string) {
  const env = { ...process.env };
  const home = homedir();
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
  env[pathKey] = [
    command.nodeBinDir, env[pathKey], env.PNPM_HOME, join(home, ".local", "bin"),
    ...(process.platform === "darwin"
      ? [join(home, "Library", "pnpm"), "/opt/homebrew/bin", "/usr/local/bin"]
      : []),
  ].filter(Boolean).join(delimiter);

  delete env.ELECTRON_RUN_AS_NODE;
  // CLI 从指定配置读取凭据，启动网关时由调用方提供实际使用的令牌。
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

export async function startLocalGateway(
  port: number,
  onExit: (message: string) => void,
  runtime?: BundledGatewayRuntime,
) {
  // 第一步，确认回环端口可用，再初始化配置并读取两端共用的令牌。
  await checkPort(port);
  const command = await resolveGatewayCommand(runtime);
  let token: string;
  if (command.stateDir) {
    await ensureLocalGatewayConfig(command.stateDir);
    const configuredToken = await readLocalGatewayToken(command.stateDir);
    if (!configuredToken) throw new Error(`请在 ${join(command.stateDir, "openclaw.json")} 中设置 gateway.auth.token。`);
    token = configuredToken;
  } else {
    token = randomBytes(32).toString("hex");
  }

  // 第二步，准备 main 的工作区后启动网关，让首轮对话能读到内置文件。
  const env = gatewayEnvironment(command, token);
  if (command.stateDir) await ensureMainWorkspaceFiles(command, env, runtime?.mainWorkspaceTemplates);
  const windows = process.platform === "win32";
  const child = spawnCommand(command.executable, [
    ...command.args,
    "gateway", "run", "--bind", "loopback", "--port", String(port), "--auth", "token",
    "--tailscale", "off", "--allow-unconfigured",
  ], {
    env,
    cwd: command.stateDir,
    detached: !windows,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  let stopping = false;
  let exited = false;
  const record = (chunk: string) => { output = (output + chunk).slice(-4_000); };
  child.stdout?.setEncoding("utf8").on("data", record);
  child.stderr?.setEncoding("utf8").on("data", record);

  const finished = new Promise<void>((resolve) => {
    child.once("close", (code, signal) => {
      exited = true;
      resolve();
      if (stopping) return;
      const lastLines = output.replaceAll(token, "[TOKEN]").trim().split("\n")
        .filter((line) => !line.includes("startup phase:"))
        .slice(-8).join("\n");
      onExit(`本机 OpenClaw 网关已退出（${signal ?? code ?? "未知原因"}）。${lastLines ? "\n" + lastLines : ""}`);
    });
  });

  await new Promise<void>((resolve, reject) => {
    child.once("spawn", resolve);
    child.on("error", (error: NodeJS.ErrnoException) => {
      if (!child.pid) stopping = true;
      reject(error.code === "ENOENT"
        ? new Error(command.nodeBinDir
          ? "无法执行随包的 OpenClaw 运行时，请检查安装包。"
          : "找不到 OpenClaw CLI。可准备随包运行时，或通过 OPENCLAW_BIN 指定开发用 CLI。")
        : error);
    });
  });

  return {
    url: `ws://${HOST}:${port}`,
    token,
    // 退出或断开连接时，只回收本次启动的网关进程组。
    async stop() {
      if (exited || stopping || !child.pid) return finished;
      stopping = true;
      if (windows) {
        const terminate = spawnCommand("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
          stdio: "ignore", windowsHide: true,
        });
        terminate.on("error", () => child.kill());
        terminate.once("exit", (code) => { if (code) child.kill(); });
        return finished;
      }

      const signalGroup = (signal: NodeJS.Signals) => {
        try {
          process.kill(-child.pid!, signal);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
        }
      };
      signalGroup("SIGTERM");
      const deadline = setTimeout(() => signalGroup("SIGKILL"), 5_000);
      try {
        await finished;
      } finally {
        clearTimeout(deadline);
      }
    },
  };
}
