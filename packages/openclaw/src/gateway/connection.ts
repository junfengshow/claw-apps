// 网关连接参数和每个应用各自保存的连接偏好。
export const DEFAULT_GATEWAY_PORT = 18789;
export const DEFAULT_GATEWAY_URL = `ws://127.0.0.1:${DEFAULT_GATEWAY_PORT}`;
export const GATEWAY_STARTUP_TIMEOUT_MS = 90_000;

export type GatewayConnection = (
  { mode: "local"; port: number } | { mode: "remote"; url: string; token: string }
) & {
  // 沿用已保存的管理员授权选项，定时任务和会话连接器共用同一网关权限。
  manageConnectors?: boolean;
};

export type GatewayPreferences = {
  mode: GatewayConnection["mode"];
  url: string;
  port: number;
  manageConnectors?: boolean;
};

export function gatewayPreferencesKey(appId: string) {
  return `claw-apps:${appId}:gateway`;
}

export function readGatewayPreferences(
  appId: string,
  supportsLocalGateway = false,
): GatewayPreferences {
  const defaults: GatewayPreferences = {
    mode: supportsLocalGateway ? "local" : "remote",
    url: DEFAULT_GATEWAY_URL,
    port: DEFAULT_GATEWAY_PORT,
  };
  try {
    const saved = JSON.parse(
      localStorage.getItem(gatewayPreferencesKey(appId)) ?? "null",
    ) as Partial<GatewayPreferences> | null;
    if (saved) {
      return {
        mode: supportsLocalGateway && saved.mode === "local" ? "local" : "remote",
        url: typeof saved.url === "string" ? saved.url : defaults.url,
        port: typeof saved.port === "number" ? saved.port : defaults.port,
        manageConnectors: saved.manageConnectors === true,
      };
    }
  } catch {
    // 存储不可用时仍允许连接默认网关。
  }
  return defaults;
}

export function isDevelopmentGatewayUrl(url: string) {
  return URL.parse(url.trim())?.href === `${DEFAULT_GATEWAY_URL}/`;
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
