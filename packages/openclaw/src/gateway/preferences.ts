import {
  DEFAULT_GATEWAY_PORT,
  DEFAULT_GATEWAY_URL,
  isLocalGatewayPort,
  type LocalGatewayConnection,
  type RemoteGatewayConnection,
} from "./connection.ts";

type WebGatewayPreferences = Omit<RemoteGatewayConnection, "token">;
type SavedPreferences = {
  mode?: string;
  port?: number;
  defaultPort?: number;
  url?: string;
  manageConnectors?: boolean;
};

export function gatewayPreferencesKey(appId: string) {
  return `claw-apps:${appId}:gateway`;
}

function readSavedPreferences(appId: string): SavedPreferences {
  try {
    return JSON.parse(localStorage.getItem(gatewayPreferencesKey(appId)) ?? "null") ?? {};
  } catch {
    // 存储不可用时沿用当前应用的默认设置。
    return {};
  }
}

export function readLocalGatewayPreferences(
  appId: string,
  defaultPort = DEFAULT_GATEWAY_PORT,
): LocalGatewayConnection {
  const saved = readSavedPreferences(appId);
  // 旧版本记录的默认端口随应用更新，自定义本机端口继续使用。
  const followsDefault = saved.port === (saved.defaultPort ?? DEFAULT_GATEWAY_PORT);
  return {
    mode: "local",
    port: isLocalGatewayPort(saved.port) && !followsDefault ? saved.port : defaultPort,
    // 旧版远程连接的管理员偏好不沿用到本机网关。
    manageConnectors: saved.mode === "local" && saved.manageConnectors === true,
  };
}

export function readWebGatewayPreferences(appId: string): WebGatewayPreferences {
  const saved = readSavedPreferences(appId);
  return {
    mode: "remote",
    url: typeof saved.url === "string" ? saved.url : DEFAULT_GATEWAY_URL,
    manageConnectors: saved.manageConnectors === true,
  };
}

export function writeGatewayPreferences(
  appId: string,
  preferences: LocalGatewayConnection | WebGatewayPreferences,
  defaultPort = DEFAULT_GATEWAY_PORT,
) {
  const { mode, manageConnectors } = preferences;
  // 只持久化当前端的连接偏好，令牌由各端独立管理。
  const saved =
    preferences.mode === "local"
      ? { mode, port: preferences.port, defaultPort, manageConnectors }
      : { mode, url: preferences.url, manageConnectors };
  localStorage.setItem(gatewayPreferencesKey(appId), JSON.stringify(saved));
}
