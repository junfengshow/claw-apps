// 本机和 Web 网关共用的连接参数与状态。
export const DEFAULT_GATEWAY_PORT = 18789;
export const DEFAULT_GATEWAY_URL = localGatewayUrl(DEFAULT_GATEWAY_PORT);
export const GATEWAY_STARTUP_TIMEOUT_MS = 90_000;

export type LocalGatewayProfile = { directoryName: string; port: number };

export const DEFAULT_LOCAL_GATEWAY: LocalGatewayProfile = {
  directoryName: ".claw-apps",
  port: DEFAULT_GATEWAY_PORT,
};

export function localGatewayUrl(port: number) {
  return `ws://127.0.0.1:${port}`;
}

type GatewayPermissions = {
  // 沿用已保存的管理员授权选项，定时任务和会话连接器共用同一网关权限。
  manageConnectors?: boolean;
};

export type LocalGatewayConnection = { mode: "local"; port: number } & GatewayPermissions;
export type RemoteGatewayConnection = {
  mode: "remote";
  url: string;
  token: string;
} & GatewayPermissions;
export type GatewayConnection = LocalGatewayConnection | RemoteGatewayConnection;

export function isLocalGatewayPort(port: unknown): port is number {
  return typeof port === "number" && Number.isInteger(port) && port >= 1024 && port <= 65535;
}

export function isDevelopmentGatewayUrl(url: string, port = DEFAULT_GATEWAY_PORT) {
  return URL.parse(url.trim())?.href === `${localGatewayUrl(port)}/`;
}

export type GatewayStatus =
  | { phase: "idle" }
  | {
      phase: "connecting" | "connected" | "error";
      mode: GatewayConnection["mode"];
      url: string;
      message?: string;
      pairingRequired?: boolean;
      pairingRequestId?: string;
      canManageConnectors?: boolean;
      canManageScheduledTasks?: boolean;
    };

export function normalizeGatewayUrl(input: string) {
  const url = URL.parse(input.trim());
  if (
    !url ||
    !["ws:", "wss:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("请输入 WebSocket 地址，地址中请勿包含凭据、查询参数或片段。");
  }

  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol === "ws:" && !loopback) {
    throw new Error("远端网关请使用 wss://，或通过 SSH 转发连接本机地址。");
  }
  return url.href;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
