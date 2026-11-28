import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { desktopRuntimePath, resolveGatewayCommand } from "../src/desktop/runtime.ts";
import { DEFAULT_GATEWAY_PORT, errorMessage } from "../src/index.ts";
import { ensureLocalGatewayConfig, localGatewayStateDir } from "../src/local-gateway-config.ts";

const stateDir = localGatewayStateDir();
const runtime = { root: desktopRuntimePath(), stateDir, required: true };
const configPath = join(stateDir, "openclaw.json");
const workspace = join(stateDir, "workspace");

async function waitUntilReady(url: string, signal: AbortSignal) {
  const readyUrl = new URL("/readyz", url.replace("ws:", "http:"));
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    const response = await fetch(readyUrl, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(1_000)]),
    }).catch(() => undefined);
    await response?.body?.cancel();
    if (response?.ok) return;
    await delay(250, undefined, { signal });
  }
  throw new Error("等待本机网关启动超时，请检查 OpenClaw 配置。");
}

async function runGateway() {
  // 第一步，复用桌面端的进程启动逻辑，从共享目录读取网关令牌。
  const { startLocalGateway } = await import("../src/desktop/local-process.ts");

  const shutdown = new AbortController();
  const stop = () => shutdown.abort();
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  let gateway: Awaited<ReturnType<typeof startLocalGateway>> | undefined;

  try {
    gateway = await startLocalGateway(DEFAULT_GATEWAY_PORT, (message) => {
      console.error(message);
      process.exitCode = 1;
      stop();
    }, runtime);

    // 第二步，等网关实际就绪后再报告状态。终端退出时回收网关进程。
    console.log("正在等待本机 Gateway 就绪…");
    await waitUntilReady(gateway.url, shutdown.signal);
    if (!shutdown.signal.aborted) {
      console.log(`本机 Gateway 已就绪：${gateway.url}。`);
      await once(shutdown.signal, "abort");
    }
  } catch (error) {
    if (!shutdown.signal.aborted) throw error;
  } finally {
    await gateway?.stop();
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}

async function runCli(action: string, args: string[]) {
  const { gatewayEnvironment } = await import("../src/desktop/local-process.ts");
  const command = await resolveGatewayCommand(runtime);
  const env = {
    ...gatewayEnvironment(command),
    OPENCLAW_GATEWAY_PORT: String(DEFAULT_GATEWAY_PORT),
    OPENCLAW_WORKSPACE_DIR: workspace,
  };
  const cliArgs = action === "token" ? ["gateway", "auth-token", "--show"] : [action, ...args];
  const result = spawnSync(command.executable, [...command.args, ...cliArgs], { cwd: stateDir, env, stdio: "inherit" });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

const [action = "run", ...args] = process.argv.slice(2);
try {
  if (action === "run" || action === "init") {
    const created = await ensureLocalGatewayConfig(stateDir);
    if (created || action === "init") console.log(`${created ? "已创建" : "使用已有"}本机网关配置 ${configPath}`);
    if (action === "run") await runGateway();
  } else {
    process.exitCode = await runCli(action, args);
  }
} catch (error) {
  console.error(errorMessage(error));
  process.exitCode = 1;
}
