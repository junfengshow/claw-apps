import {
  GATEWAY_CLIENT_IDS,
  GATEWAY_CLIENT_MODES,
  GatewayBrowserDeviceAuthLifecycle,
  GatewayProtocolClient,
  PROTOCOL_VERSION,
  type GatewayBrowserDeviceAuthPlan,
  type GatewayBrowserDeviceIdentity,
  type GatewayBrowserDeviceTokenRecord,
} from "@openclaw/gateway-client/browser";
import { isDevelopmentGatewayUrl, normalizeGatewayUrl, type GatewayStatus } from "./connection.ts";
import { connectionError, isCronChange, MIN_GATEWAY_PROTOCOL, readChatEvent, readSessionChange } from "./events.ts";
import { readMcpConnectors } from "./connectors.ts";
import {
  CONNECTOR_SCOPE,
  GATEWAY_METHODS,
  OPERATOR_SCOPES,
  type GatewayAdapter,
  type GatewayNotice,
} from "./protocol.ts";

const encodeBase64Url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function loadIdentity(appId: string): Promise<GatewayBrowserDeviceIdentity> {
  if (!globalThis.crypto?.subtle) throw new Error("请通过 HTTPS 或 localhost 打开此应用。");

  const algorithm = "Ed25519";
  const storageKey = `claw-apps:${appId}:identity`;
  const saved = localStorage.getItem(storageKey);
  let record: { privateKey: JsonWebKey; publicKey: JsonWebKey };
  if (saved) {
    record = JSON.parse(saved);
  } else {
    const keys = await crypto.subtle.generateKey(algorithm, true, ["sign", "verify"]);
    record = {
      privateKey: await crypto.subtle.exportKey("jwk", keys.privateKey),
      publicKey: await crypto.subtle.exportKey("jwk", keys.publicKey),
    };
    localStorage.setItem(storageKey, JSON.stringify(record));
  }
  const privateKey = await crypto.subtle.importKey("jwk", record.privateKey, algorithm, false, ["sign"]);
  const publicKey = await crypto.subtle.importKey("jwk", record.publicKey, algorithm, true, ["verify"]);
  const raw = await crypto.subtle.exportKey("raw", publicKey);
  const hash = await crypto.subtle.digest("SHA-256", raw);
  return {
    deviceId: Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join(""),
    publicKey: encodeBase64Url(raw),
    sign: async (payload) => encodeBase64Url(
      await crypto.subtle.sign(algorithm, privateKey, new TextEncoder().encode(payload)),
    ),
  };
}

export function createBrowserGateway(appId: string, appName: string): GatewayAdapter {
  let client: GatewayProtocolClient<GatewayBrowserDeviceAuthPlan> | undefined;
  let status: GatewayStatus = { phase: "idle" };
  let identity: Promise<GatewayBrowserDeviceIdentity> | undefined;
  const listeners = new Set<(notice: GatewayNotice) => void>();
  const tokens = new Map<string, GatewayBrowserDeviceTokenRecord>();

  const emit = (notice: GatewayNotice) => listeners.forEach((listener) => listener(notice));
  const update = (next: GatewayStatus) => {
    status = next;
    emit({ status });
  };

  return {
    getStatus: async () => status,
    async listMcpConnectors() {
      if (!client?.connected || status.phase !== "connected" || !status.canManageConnectors) {
        throw new Error("当前连接没有管理连接器的权限。");
      }
      return readMcpConnectors(await client.request("config.get", {}));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async disconnect() {
      const previous = client;
      client = undefined;
      previous?.stop();
      update({ phase: "idle" });
    },
    async connect(connection) {
      if (connection.mode !== "remote") throw new Error("请提供网关地址。");
      const url = normalizeGatewayUrl(connection.url);
      const previous = client;
      client = undefined;
      previous?.stop();

      const target = { mode: "remote", url } as const;
      // Web 聊天客户端使用网关的原生配对规则。满足本机信任条件时，网关在验证令牌和设备签名后自动批准。
      const metadata = {
        id: GATEWAY_CLIENT_IDS.WEBCHAT_UI,
        displayName: appName,
        version: "0.1.0",
        platform: "web",
        mode: GATEWAY_CLIENT_MODES.WEBCHAT,
      };
      const scopes = connection.manageConnectors ? [...OPERATOR_SCOPES, CONNECTOR_SCOPE] : OPERATOR_SCOPES;
      const tokenKey = `${url}|${Boolean(connection.manageConnectors)}`;
      const role = "operator";
      const auth = new GatewayBrowserDeviceAuthLifecycle({
        loadIdentity: () => identity ??= loadIdentity(appId).catch((error) => {
          identity = undefined;
          throw error;
        }),
        tokenStore: {
          load: () => tokens.get(tokenKey) ?? null,
          store: ({ token, scopes }) => { tokens.set(tokenKey, { token, scopes }); },
          clear: () => { tokens.delete(tokenKey); },
        },
      });

      // 第一步，收到网关挑战后签名，建立具备聊天权限的连接。
      let hasConnected = false;
      const next = new GatewayProtocolClient<GatewayBrowserDeviceAuthPlan>({
        createSocket(handlers) {
          const socket = new WebSocket(url);
          const timeout = setTimeout(() => socket.close(), 10_000);
          socket.addEventListener("open", () => {
            clearTimeout(timeout);
            handlers.open();
          });
          socket.addEventListener("message", ({ data }) => {
            if (typeof data === "string") handlers.message(data);
          });
          socket.addEventListener("close", ({ code, reason }) => {
            clearTimeout(timeout);
            handlers.close(code, reason);
          });
          socket.addEventListener("error", () => handlers.error(new Error(isDevelopmentGatewayUrl(url)
            ? "无法连接本机网关。启动网关后请重新连接。"
            : "WebSocket 连接失败")));
          return {
            isOpen: () => socket.readyState === WebSocket.OPEN,
            send: (data) => socket.send(data),
            close: (code, reason) => {
              // 原生 WebSocket 只接受 1000 或 3000–4999 作为客户端主动关闭的状态码。
              socket.close(code === 1000 || (code && code >= 3000 && code <= 4999) ? code : undefined, reason);
            },
          };
        },
        createRequestId: () => crypto.randomUUID(),
        buildConnectPlan: ({ nonce, challengeTs }) => auth.buildPlan({
          client: metadata, role, defaultScopes: scopes,
          token: connection.token.trim() || undefined, nonce, challengeTs,
        }),
        buildConnectParams: (plan) => ({
          minProtocol: MIN_GATEWAY_PROTOCOL, maxProtocol: PROTOCOL_VERSION,
          client: metadata, role, scopes: plan.scopes, device: plan.device, auth: plan.auth,
        }),
        onConnectHello: (hello, { plan }) => auth.acceptHello(hello, plan),
        onConnectFailure: (error, { plan }) => {
          if (plan.selectedAuth.usingStoredDeviceToken) void auth.clearStoredToken(plan);
          return { closeCode: 4008, closeReason: "连接未获授权", stop: true, error };
        },
        onConnectError: (error) => {
          if (client === next) update({ ...target, phase: "error", ...connectionError(error) });
        },
        onSocketFactoryError: (error) => {
          if (client === next) update({ ...target, phase: "error", ...connectionError(error) });
        },
        resolveClose: ({ connectFailure, code }) => ({
          retry: hasConnected && !connectFailure && code !== 1008,
          notify: true,
        }),
        onClose: ({ connectFailure, reason }, { retry }) => {
          if (client !== next || status.phase === "error") return;
          update(retry
            ? { ...target, phase: "connecting", message: "连接中断，正在重连…" }
            : { ...target, phase: "error", ...connectionError(connectFailure?.error ?? (reason || "无法连接网关。")) });
        },
        handshake: { mode: "require-challenge", timeoutMs: 8_000 },
        reconnect: { initialMs: 1_000, multiplier: 2, maxMs: 15_000 },
        // 第二步，握手成功后才允许业务请求，并转发聊天事件给页面。
        onHello: (hello) => {
          if (client !== next) return;
          hasConnected = true;
          const canManage = connection.manageConnectors === true && hello.auth?.scopes?.includes(CONNECTOR_SCOPE);
          update({
            ...target,
            phase: "connected",
            canManageConnectors: canManage,
            canManageScheduledTasks: canManage,
          });
        },
        onEvent: (event) => {
          if (client !== next) return;
          const chat = readChatEvent(event);
          if (chat) emit({ chat });
          const sessionChanged = readSessionChange(event);
          if (sessionChanged) emit({ sessionChanged });
          if (isCronChange(event)) emit({ cronChanged: true });
        },
        onGap: () => { if (client === next) emit({ gap: true }); },
      });
      client = next;
      update({ ...target, phase: "connecting" });
      next.start();
    },
    async request(method, input) {
      // 与桌面网关使用同一组应用操作，Agent 名单仅供读取。
      if (!GATEWAY_METHODS.includes(method)) throw new Error("不支持此网关操作。");
      if (!client?.connected || status.phase !== "connected") throw new Error("网关未连接。");
      return client.request(method, input);
    },
  };
}
