import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { resolveRuntimePath, resolveGatewayCommand } from "../src/runtime/command.ts";
import { waitForLocalGateway } from "../src/gateway/local/readiness.ts";
import { DEFAULT_GATEWAY_PORT, errorMessage } from "../src/gateway/connection.ts";
import { ensureLocalGatewayConfig, localGatewayStateDir } from "../src/gateway/local/config.ts";

const stateDir = localGatewayStateDir();
const runtime = { root: resolveRuntimePath(), stateDir, required: true, development: true };
const configPath = join(stateDir, "openclaw.json");
const workspace = join(stateDir, "workspace");

async function runGateway() {
  // 第一步，复用本机网关的进程启动逻辑，从共享目录读取网关令牌。
  const { startLocalGateway } = await import("../src/gateway/local/process.ts");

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
    await waitForLocalGateway(DEFAULT_GATEWAY_PORT, shutdown.signal);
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
  const { gatewayEnvironment } = await import("../src/runtime/environment.ts");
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
