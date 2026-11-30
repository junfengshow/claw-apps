import { GatewayClient, GatewayClientRequestError } from "@openclaw/gateway-client";
import { PROTOCOL_VERSION } from "@openclaw/gateway-client/browser";
import { setTimeout as delay } from "node:timers/promises";
import type { BundledGatewayRuntime } from "../../runtime/command.ts";
import {
  errorMessage,
  isLocalGatewayPort,
  localGatewayUrl,
  type GatewayStatus,
  type LocalGatewayConnection,
} from "../connection.ts";
import {
  connectionError,
  isCronChange,
  MIN_GATEWAY_PROTOCOL,
  readChatEvent,
  readSessionChange,
} from "../events.ts";
import { readMcpConnectors } from "../connectors.ts";
import { trackTaskFiles } from "../library/activity.ts";
import type { LibraryDownload, LibraryPage, LibraryReference } from "../library/contract.ts";
import { getLibraryDownload, listLibrary, listSessionLibrary } from "../library/queries.ts";
import type { ExtensionRequest } from "../market/catalog.ts";
import { requestDesktopExtension } from "../market/operations.ts";
import {
  CONNECTOR_SCOPE,
  OPERATOR_SCOPES,
  type GatewayAdapter,
  type GatewayNotice,
} from "../protocol.ts";
import { readLocalGatewayToken } from "./config.ts";
import { deviceSigning, loadDeviceIdentity } from "./device-identity.ts";
import { LocalGatewayPortInUseError, startLocalGateway } from "./process.ts";
import { isLocalGatewayReady, waitForLocalGateway } from "./readiness.ts";

const PORT_RELEASE_TIMEOUT_MS = 6_000;
const REUSED_GATEWAY_RESTART_GRACE_MS = 2_000;

type GatewayDiagnosticSink = (
  level: "info" | "warn" | "error",
  event: string,
  fields?: Readonly<Record<string, string | number | boolean | null | undefined>>,
) => void;

async function acquireLocalGateway(
  port: number,
  runtime: BundledGatewayRuntime,
  onExit: (message: string) => void,
  report: GatewayDiagnosticSink,
) {
  const deadline = Date.now() + PORT_RELEASE_TIMEOUT_MS;
  let waitingForPort = false;
  for (;;) {
    if (await isLocalGatewayReady(port)) {
      const token = await readLocalGatewayToken(runtime.stateDir);
      if (!token) throw new Error("本机网关配置缺少令牌，请检查应用数据目录中的 openclaw.json。");
      report("info", "local_gateway_reused");
      return { token };
    }
    try {
      const managed = await startLocalGateway(port, onExit, runtime, (exit) => {
        report(exit.expected ? "info" : "error", "local_gateway_exited", exit);
      });
      report("info", "local_gateway_spawned", { pid: managed.pid });
      return { token: managed.token, managed };
    } catch (error) {
      // 旧网关可能已经停止接收连接，仍在释放端口。等待期间也允许已有网关恢复。
      if (!(error instanceof LocalGatewayPortInUseError) || Date.now() >= deadline) throw error;
      if (!waitingForPort) {
        waitingForPort = true;
        report("info", "waiting_for_port");
      }
      await delay(250);
    }
  }
}

export function createDesktopGateway(
  name: string,
  identityPath: string,
  runtime: BundledGatewayRuntime,
  onDiagnostic?: GatewayDiagnosticSink,
): GatewayAdapter<LocalGatewayConnection> & {
  requestExtension(request: ExtensionRequest): Promise<unknown>;
  listLibrary(appId: string, offset: number): Promise<LibraryPage>;
  listSessionLibrary(appId: string, sessionKey: string): Promise<LibraryPage>;
  getLibraryDownload(appId: string, reference: LibraryReference): Promise<LibraryDownload>;
} {
  let gateway: GatewayClient | undefined;
  let local: Awaited<ReturnType<typeof startLocalGateway>> | undefined;
  let waitingForReadiness: AbortController | undefined;
  let status: GatewayStatus = { phase: "idle" };
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let reusedGatewayRestart: ReturnType<typeof setTimeout> | undefined;
  let queue = Promise.resolve();
  const listeners = new Set<(notice: GatewayNotice) => void>();

  const publish = (notice: GatewayNotice) => listeners.forEach((listener) => listener(notice));
  const update = (next: GatewayStatus) => {
    status = next;
    publish({ status });
  };

  async function reset() {
    waitingForReadiness?.abort();
    waitingForReadiness = undefined;
    clearTimeout(deadline);
    clearTimeout(reusedGatewayRestart);
    reusedGatewayRestart = undefined;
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

  const connect = (
    connection: LocalGatewayConnection,
    recovery?: { client: GatewayClient; startedAt: number },
  ) =>
    enqueue(async () => {
      if (recovery && (gateway !== recovery.client || status.phase !== "connecting")) return;
      if (connection?.mode !== "local") throw new Error("桌面应用仅支持本机网关。");
      if (!isLocalGatewayPort(connection.port)) {
        throw new Error("请输入 1024 到 65535 之间的本机网关端口。");
      }
      const { mode, port } = connection;
      const url = localGatewayUrl(port);
      const target = { mode, url };
      const scopes = connection.manageConnectors
        ? [...OPERATOR_SCOPES, CONNECTOR_SCOPE]
        : OPERATOR_SCOPES;
      const startedAt = performance.now();
      const elapsed = (since = startedAt) => Math.round(performance.now() - since);
      // 只上报诊断字段，连接地址、服务端错误原文和请求内容留在各自的处理流程。
      const report: GatewayDiagnosticSink = (level, event, fields) =>
        onDiagnostic?.(level, event, { mode, port, ...fields });
      report("info", "connect_started", { recovery: Boolean(recovery) });

      // 第一步，关闭旧连接，复用已就绪的本机网关或启动应用管理的进程。
      update({ ...target, phase: "connecting" });
      await reset();
      let managed: typeof local;
      const fail = (error: unknown, cause: string) => {
        report("error", "connection_failed", { cause, elapsedMs: elapsed() });
        update({ ...target, phase: "error", ...connectionError(error) });
        void enqueue(async () => {
          if (gateway === next) await reset();
        }).catch(() => {});
      };

      let next: GatewayClient;
      let failureStage = "device_identity";
      try {
        const identity = loadDeviceIdentity(identityPath);
        failureStage = "local_gateway_start";
        const { token, managed: acquired } = await acquireLocalGateway(
          port,
          runtime,
          (message) => {
            if (managed && local === managed && gateway === next) fail(message, "process_exit");
          },
          report,
        );
        local = managed = acquired;
        let hasConnected = false;
        let interruptedAt = recovery?.startedAt;
        let handshakeStartedAt = startedAt;

        // 设备签名和网关认证全部在主进程完成，渲染进程只接收状态。
        failureStage = "socket_start";
        const readTaskFile = trackTaskFiles(runtime.stateDir);
        next = new GatewayClient({
          url,
          token,
          clientName: "gateway-client",
          clientDisplayName: name,
          clientVersion: "0.1.0",
          platform: process.platform,
          mode: "backend",
          role: "operator",
          caps: ["tool-events"],
          scopes,
          minProtocol: MIN_GATEWAY_PROTOCOL,
          maxProtocol: PROTOCOL_VERSION,
          deviceIdentity: identity,
          hostDeps: {
            ...deviceSigning,
            loadDeviceAuthToken: () => null,
            storeDeviceAuthToken: () => {},
            clearDeviceAuthToken: () => {},
          },
          onHelloOk: (hello) => {
            if (gateway !== next) return;
            if (interruptedAt === undefined) {
              report("info", "handshake_succeeded", {
                durationMs: elapsed(handshakeStartedAt),
                elapsedMs: elapsed(),
              });
            } else {
              report("info", "reconnected", { durationMs: elapsed(interruptedAt) });
              interruptedAt = undefined;
            }
            hasConnected = true;
            clearTimeout(deadline);
            clearTimeout(reusedGatewayRestart);
            reusedGatewayRestart = undefined;
            const canManage =
              connection.manageConnectors === true && hello.auth?.scopes?.includes(CONNECTOR_SCOPE);
            update({
              ...target,
              phase: "connected",
              canManageConnectors: canManage,
              canManageScheduledTasks: canManage,
            });
          },
          onConnectError: (error) => {
            if (gateway !== next || status.phase === "error") return;
            // 传输错误可以重试，网关明确拒绝握手时展示原因。
            if (error instanceof GatewayClientRequestError && !error.retryable)
              fail(error, "handshake_rejected");
          },
          onReconnectPaused: ({ reason }) => {
            if (gateway === next && status.phase !== "error") fail(reason, "reconnect_paused");
          },
          onClose: (code) => {
            if (gateway !== next || status.phase === "error") return;
            report("warn", "socket_closed", { closeCode: code });
            if (hasConnected || code === 1012 || reusedGatewayRestart) {
              const recoveryStartedAt = (interruptedAt ??= performance.now());
              update({
                ...target,
                phase: "connecting",
                message:
                  code === 1012 || reusedGatewayRestart
                    ? "网关正在重启，等待重新连接…"
                    : "连接中断，正在重连…",
              });
              if (!managed && code === 1012 && !reusedGatewayRestart) {
                // 复用的网关可能随上一个桌面进程退出。先等它自行恢复，再检查本机端口。
                report("info", "local_gateway_handoff_scheduled", {
                  delayMs: REUSED_GATEWAY_RESTART_GRACE_MS,
                });
                reusedGatewayRestart = setTimeout(() => {
                  void connect(connection, { client: next, startedAt: recoveryStartedAt }).catch(
                    (error) => {
                      if (gateway === next) fail(error, "local_gateway_handoff");
                    },
                  );
                }, REUSED_GATEWAY_RESTART_GRACE_MS);
              }
            }
          },
          onEvent: (event) => {
            if (gateway !== next) return;
            const taskFile = readTaskFile(event);
            if (taskFile) publish({ taskFile });
            const chat = readChatEvent(event);
            if (chat) publish({ chat });
            const sessionChanged = readSessionChange(event);
            if (sessionChanged) publish({ sessionChanged });
            if (isCronChange(event)) publish({ cronChanged: true });
          },
          onGap: () => {
            if (gateway === next) publish({ gap: true });
          },
        });
        gateway = next;
        function openSocket() {
          handshakeStartedAt = performance.now();
          deadline = setTimeout(() => {
            if (gateway === next) fail("等待网关响应超时。", "handshake_timeout");
          }, 15_000);
          next.start();
        }

        // 第二步，本机进程就绪后再握手。就绪检查放在队列外，用户仍可取消连接。
        if (managed) {
          const ownedGateway = managed;
          const readiness = new AbortController();
          waitingForReadiness = readiness;
          void waitForLocalGateway(port, readiness.signal)
            .then(() => {
              if (gateway !== next || readiness.signal.aborted || status.phase === "error") return;
              ownedGateway.markReady();
              report("info", "local_gateway_ready", {
                pid: ownedGateway.pid,
                elapsedMs: elapsed(),
              });
              waitingForReadiness = undefined;
              update({ ...target, phase: "connecting", message: "正在连接网关…" });
              openSocket();
            })
            .catch((error) => {
              if (gateway === next && !readiness.signal.aborted && status.phase !== "error")
                fail(error, "readiness_timeout");
            });
        } else {
          openSocket();
        }
      } catch (error) {
        report("error", "connection_failed", {
          cause: error instanceof LocalGatewayPortInUseError ? "port_in_use" : failureStage,
          elapsedMs: elapsed(),
        });
        update({ ...target, phase: "error", message: errorMessage(error) });
        await reset();
      }
    });

  return {
    getStatus: async () => status,
    async listLibrary(appId, offset) {
      if (!gateway?.connected || status.phase !== "connected")
        throw new Error("请连接本机网关后重试。");
      return listLibrary(gateway, appId, offset);
    },
    async listSessionLibrary(appId, sessionKey) {
      if (!gateway?.connected || status.phase !== "connected")
        throw new Error("请连接本机网关后重试。");
      return listSessionLibrary(gateway, appId, sessionKey);
    },
    async getLibraryDownload(appId, reference) {
      const client = gateway;
      if (!client?.connected || status.phase !== "connected")
        throw new Error("请连接本机网关后重试。");
      const download = await getLibraryDownload(client, appId, reference, status.url);
      if (client !== gateway || !client.connected) throw new Error("网关连接已变更，请重试。");
      return download;
    },
    async requestExtension(request) {
      const client = gateway;
      function assertCurrent() {
        if (!client?.connected || client !== gateway || status.phase !== "connected") {
          throw new Error("网关未连接，请重连后重试。");
        }
        if (!status.canManageConnectors) {
          throw new Error("当前连接需要网关管理员授权。");
        }
      }
      assertCurrent();
      return requestDesktopExtension(client!, request, assertCurrent, runtime.stateDir);
    },
    async listMcpConnectors() {
      if (!gateway?.connected || status.phase !== "connected" || !status.canManageConnectors) {
        throw new Error("当前连接没有管理连接器的权限。");
      }
      return readMcpConnectors(await gateway.request("config.get", {}));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    disconnect: () =>
      enqueue(async () => {
        update({ phase: "idle" });
        await reset();
      }),
    connect: (connection) => connect(connection),
    async request(method, input) {
      if (!gateway?.connected || status.phase !== "connected") throw new Error("网关未连接。");
      return gateway.request(method, input);
    },
  };
}
