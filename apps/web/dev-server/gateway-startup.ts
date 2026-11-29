import { DEFAULT_GATEWAY_PORT } from "@claw-apps/openclaw/gateway";
import {
  isLocalGatewayReady,
  localGatewayStateDir,
  readLocalGatewayToken,
  startLocalGateway,
  waitForLocalGateway,
} from "@claw-apps/openclaw/gateway/local";
import { resolveRuntimePath } from "@claw-apps/openclaw/runtime";

export function createDevelopmentGateway() {
  const shutdown = new AbortController();
  type OwnedGateway = {
    process: Awaited<ReturnType<typeof startLocalGateway>>;
    exit: AbortController;
  };
  let owned: OwnedGateway | undefined;
  let pending: Promise<string> | undefined;

  async function prepare() {
    const port = DEFAULT_GATEWAY_PORT;
    const stateDir = localGatewayStateDir();
    const signal = shutdown.signal;
    signal.throwIfAborted();

    // 第一步，优先复用桌面端或脚本已启动的共享网关。
    if (!owned && (await isLocalGatewayReady(port, signal))) {
      const token = await readLocalGatewayToken(stateDir);
      if (!token) throw new Error("本机网关缺少共享令牌，请在网关设置中填写已有网关的令牌。");
      return token;
    }
    signal.throwIfAborted();

    // 第二步，启动本次服务拥有的网关，等待就绪后再把令牌交给页面握手。
    if (!owned) {
      const exit = new AbortController();
      const gateway = await startLocalGateway(
        port,
        (message) => {
          exit.abort(new Error(message.split("\n")[0]));
          if (owned?.exit === exit) owned = undefined;
        },
        {
          root: resolveRuntimePath(),
          stateDir,
          required: !process.env.OPENCLAW_BIN,
          development: true,
        },
      );
      owned = { process: gateway, exit };
    }
    const current = owned;
    try {
      const readiness = AbortSignal.any([signal, current.exit.signal]);
      await waitForLocalGateway(port, readiness);
      readiness.throwIfAborted();
      return current.process.token;
    } catch (error) {
      if (owned === current) owned = undefined;
      await current.process.stop();
      throw error;
    }
  }

  return {
    // 多个标签页同时打开时，复用同一次启动请求。
    token() {
      return (pending ??= prepare().finally(() => {
        pending = undefined;
      }));
    },
    async stop() {
      shutdown.abort();
      await pending?.catch(() => {});
      await owned?.process.stop();
    },
  };
}
