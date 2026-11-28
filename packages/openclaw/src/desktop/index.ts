import {
  GatewayClient,
  GatewayClientRequestError,
  type DeviceAuthTokenRecord,
} from "@openclaw/gateway-client";
import { PROTOCOL_VERSION } from "@openclaw/gateway-client/browser";
import {
  DEFAULT_GATEWAY_PORT,
  errorMessage,
  normalizeGatewayUrl,
  OPERATOR_SCOPES,
  type GatewayAdapter,
  type GatewayNotice,
  type GatewayStatus,
} from "../index";
import { connectionError, MIN_GATEWAY_PROTOCOL, readChatEvent } from "../gateway-events";
import { deviceSigning, loadDeviceIdentity } from "./identity";
import { startLocalGateway } from "./local-process";
import type { BundledGatewayRuntime } from "./runtime";

export { desktopRuntimePath } from "./runtime";

export function createDesktopGateway(name: string, identityPath: string, runtime?: BundledGatewayRuntime): GatewayAdapter {
  let gateway: GatewayClient | undefined;
  let local: Awaited<ReturnType<typeof startLocalGateway>> | undefined;
  let status: GatewayStatus = { phase: "idle" };
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let queue = Promise.resolve();
  const listeners = new Set<(notice: GatewayNotice) => void>();
  const tokens = new Map<string, DeviceAuthTokenRecord>();

  const publish = (notice: GatewayNotice) => listeners.forEach((listener) => listener(notice));
  const update = (next: GatewayStatus) => {
    status = next;
    publish({ status });
  };

  async function reset() {
    clearTimeout(deadline);
    const previousGateway = gateway;
    gateway = undefined;
    previousGateway?.stop();

    const previousLocal = local;
    local = undefined;
    await previousLocal?.stop();
  }

  // 串行处理启动、切换和退出，确保旧网关退出后再启动新网关。
  function enqueue(action: () => Promise<void>) {
    const result = queue.then(action);
    queue = result.catch(() => {});
    return result;
  }

  return {
    getStatus: async () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    disconnect: () => enqueue(async () => {
      update({ phase: "idle" });
      await reset();
    }),
    connect: (connection) => enqueue(async () => {
      const { mode } = connection;
      const url = mode === "local"
        ? `ws://127.0.0.1:${connection.port || DEFAULT_GATEWAY_PORT}`
        : normalizeGatewayUrl(connection.url);
      const target = { mode, url };

      // 第一步，关闭旧连接。本机模式启动子进程，已有网关模式直接进入握手。
      update({ ...target, phase: "connecting" });
      await reset();
      let managed: typeof local;
      const fail = (error: unknown) => {
        update({ ...target, phase: "error", ...connectionError(error) });
        void enqueue(async () => {
          if (gateway === next) await reset();
        }).catch(() => {});
      };

      let next: GatewayClient;
      try {
        const identity = loadDeviceIdentity(identityPath);
        if (mode === "local") {
          managed = await startLocalGateway(connection.port, (message) => {
            if (local === managed && gateway === next) fail(message);
          }, runtime);
          local = managed;
        }
        const token = connection.mode === "remote" ? connection.token.trim() : managed?.token;
        let hasConnected = false;

        // 第二步，设备签名和网关认证全部在主进程完成，渲染进程只接收状态。
        next = new GatewayClient({
          url,
          token: token || undefined,
          clientName: "gateway-client",
          clientDisplayName: name,
          clientVersion: "0.1.0",
          platform: process.platform,
          mode: "backend",
          role: "operator",
          scopes: OPERATOR_SCOPES,
          minProtocol: MIN_GATEWAY_PROTOCOL,
          maxProtocol: PROTOCOL_VERSION,
          deviceIdentity: identity,
          hostDeps: {
            ...deviceSigning,
            loadDeviceAuthToken: () => mode === "remote" ? tokens.get(url) ?? null : null,
            storeDeviceAuthToken: ({ token, scopes }) => {
              if (mode === "remote") tokens.set(url, { token, scopes });
            },
            clearDeviceAuthToken: () => { tokens.delete(url); },
          },
          onHelloOk: () => {
            if (gateway !== next) return;
            hasConnected = true;
            clearTimeout(deadline);
            update({ ...target, phase: "connected" });
          },
          onConnectError: (error) => {
            if (gateway !== next || status.phase === "error") return;
            // 本机进程尚在启动时可重试传输错误，网关明确拒绝握手时展示原因。
            if (error instanceof GatewayClientRequestError && !error.retryable) fail(error);
          },
          onReconnectPaused: ({ reason }) => {
            if (gateway === next && status.phase !== "error") fail(reason);
          },
          onClose: (_, reason, info) => {
            if (gateway !== next || status.phase === "error") return;
            if (hasConnected) {
              update({ ...target, phase: "connecting", message: "连接中断，正在重连…" });
            } else if (mode === "remote" && !info?.connectError) {
              fail(reason || "无法连接网关，请检查地址和网关状态。");
            }
          },
          onEvent: (event) => {
            if (gateway !== next) return;
            const chat = readChatEvent(event);
            if (chat) publish({ chat });
          },
          onGap: () => { if (gateway === next) publish({ gap: true }); },
        });
        gateway = next;
        deadline = setTimeout(() => {
          if (gateway === next) fail(mode === "local"
            ? "等待本机网关启动超时，请检查 OpenClaw 配置后重试。"
            : "等待网关响应超时。");
        }, mode === "local" ? 60_000 : 15_000);
        next.start();
      } catch (error) {
        update({ ...target, phase: "error", message: errorMessage(error) });
        await reset();
      }
    }),
    async request(method, input) {
      if (!gateway?.connected || status.phase !== "connected") throw new Error("网关未连接。");
      return gateway.request(method, input);
    },
  };
}
