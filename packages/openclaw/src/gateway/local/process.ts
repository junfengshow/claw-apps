import { spawn as spawnCommand } from "cross-spawn";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { join } from "node:path";
import { resolveGatewayCommand, type BundledGatewayRuntime } from "../../runtime/command.ts";
import { gatewayEnvironment } from "../../runtime/environment.ts";
import { localGatewayUrl } from "../connection.ts";
import { ensureLocalGatewayConfig, readLocalGatewayToken } from "./config.ts";
import { ensureWorkspaceFiles } from "./workspace.ts";

const HOST = "127.0.0.1";

export class LocalGatewayPortInUseError extends Error {
  constructor(port: number) {
    super(`端口 ${port} 已被占用。若网关已在该端口运行，可以直接连接。`);
  }
}

type LocalGatewayExit = {
  code: number | null;
  signal: NodeJS.Signals | null;
  pid?: number;
  expected: boolean;
  startupError?: string;
};

function summarizeStartupStderr(stderr: string) {
  // 只返回预定义的错误类别，避免 stderr 中的配置、凭据和用户内容进入应用日志。
  if (/EADDRINUSE|address already in use/i.test(stderr)) return "port_in_use";
  if (/EACCES|EPERM|permission denied/i.test(stderr)) return "permission_denied";
  if (/invalid config|config(?:uration)? validation failed|failed to (?:load|read) config/i.test(stderr))
    return "invalid_config";
  if (/ENOENT|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|cannot find (?:module|package)/i.test(stderr))
    return "missing_file_or_module";
  return "unclassified_stderr";
}

async function checkPort(port: number) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("端口必须是 1024 到 65535 之间的整数。");
  }
  await new Promise<void>((resolve, reject) => {
    const server = createServer();
    server.once("error", (error: NodeJS.ErrnoException) =>
      reject(
        error.code === "EADDRINUSE"
          ? new LocalGatewayPortInUseError(port)
          : error,
      ),
    );
    server.listen({ port, host: HOST, exclusive: true }, () => server.close(() => resolve()));
  });
}

export async function startLocalGateway(
  port: number,
  onExit: (message: string) => void,
  runtime?: BundledGatewayRuntime,
  onProcessExit?: (exit: LocalGatewayExit) => void,
) {
  // 第一步，确认回环端口可用，再初始化配置并读取当前目录的令牌。
  await checkPort(port);
  const command = await resolveGatewayCommand(runtime);
  let token: string;
  if (command.stateDir) {
    await ensureLocalGatewayConfig(command.stateDir, port);
    const configuredToken = await readLocalGatewayToken(command.stateDir);
    if (!configuredToken)
      throw new Error(
        `请在 ${join(command.stateDir, "openclaw.json")} 中设置 gateway.auth.token。`,
      );
    token = configuredToken;
  } else {
    token = randomBytes(32).toString("hex");
  }

  // 第二步，注册当前应用的内置 Agent 并同步各自工作区，再启动网关。
  const env = { ...gatewayEnvironment(command, token), OPENCLAW_GATEWAY_PORT: String(port) };
  if (command.stateDir) await ensureWorkspaceFiles(command, env, runtime);

  // 第三步，启动独立的网关进程组，断开连接时可以连同它的子进程一起回收。
  const windows = process.platform === "win32";
  const child = spawnCommand(
    command.executable,
    [
      ...command.args,
      "gateway",
      "run",
      "--bind",
      "loopback",
      "--port",
      String(port),
      "--auth",
      "token",
      "--tailscale",
      "off",
      "--allow-unconfigured",
    ],
    {
      env,
      cwd: command.stateDir,
      detached: !windows,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  let output = "";
  let startupStderr = onProcessExit ? "" : undefined;
  let stopping = false;
  let exited = false;
  const record = (chunk: string) => {
    output = (output + chunk).slice(-4_000);
  };
  child.stdout?.setEncoding("utf8").on("data", record);
  child.stderr?.setEncoding("utf8").on("data", (chunk: string) => {
    record(chunk);
    if (startupStderr !== undefined) startupStderr = (startupStderr + chunk).slice(-4_000);
  });

  const finished = new Promise<void>((resolve) => {
    child.once("close", (code, signal) => {
      exited = true;
      resolve();
      onProcessExit?.({
        code,
        signal,
        pid: child.pid,
        expected: stopping,
        startupError: startupStderr?.trim() ? summarizeStartupStderr(startupStderr) : undefined,
      });
      if (stopping) return;
      const lastLines = output
        .replaceAll(token, "[TOKEN]")
        .trim()
        .split("\n")
        .filter((line) => !line.includes("startup phase:"))
        .slice(-8)
        .join("\n");
      onExit(
        `本机 OpenClaw 网关已退出（${signal ?? code ?? "未知原因"}）。${lastLines ? "\n" + lastLines : ""}`,
      );
    });
  });

  await new Promise<void>((resolve, reject) => {
    child.once("spawn", resolve);
    child.on("error", (error: NodeJS.ErrnoException) => {
      if (!child.pid) stopping = true;
      reject(
        error.code === "ENOENT"
          ? new Error(
              command.nodeBinDir
                ? "无法执行随包的 OpenClaw 运行时，请检查安装包。"
                : "找不到 OpenClaw CLI。可准备随包运行时，或通过 OPENCLAW_BIN 指定开发用 CLI。",
            )
          : error,
      );
    });
  });

  return {
    url: localGatewayUrl(port),
    token,
    pid: child.pid,
    // 就绪后的 stderr 可能包含会话信息，停止收集启动摘要。
    markReady() {
      startupStderr = undefined;
    },
    // 退出或断开连接时，只回收本次启动的网关进程组。
    async stop() {
      if (exited || stopping || !child.pid) return finished;
      stopping = true;
      if (windows) {
        const terminate = spawnCommand("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
          stdio: "ignore",
          windowsHide: true,
        });
        terminate.on("error", () => child.kill());
        terminate.once("exit", (code) => {
          if (code) child.kill();
        });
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
