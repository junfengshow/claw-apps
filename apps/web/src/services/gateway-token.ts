import { DEFAULT_GATEWAY_URL, isDevelopmentGatewayUrl, readGatewayPreferences, type GatewayAdapter } from "@claw-apps/openclaw";

// 与本机开发服务共用令牌接口地址。
export const DEV_GATEWAY_TOKEN_PATH = "/__claw-apps/dev-gateway-token";

export async function requestLocalGatewayToken(): Promise<string> {
  const response = await fetch(DEV_GATEWAY_TOKEN_PATH, {
    method: "POST",
    mode: "same-origin",
    cache: "no-store",
    redirect: "error",
  });
  if (response.status === 404) throw new Error("本机网关尚未准备好。启动网关后请重新连接。");
  if (!response.ok) throw new Error("无法获取本机开发网关令牌。");

  const { token } = await response.json() as { token: string };
  return token;
}

export async function connectDevelopmentGateway(appId: string, gateway: GatewayAdapter) {
  // 第一步，只对默认本机地址读取令牌，已保存的其他网关由用户手动连接。
  if (!isDevelopmentGatewayUrl(readGatewayPreferences(appId).url)) return;

  // 第二步，取令牌期间若用户已开始连接或断开，以用户的操作为准。
  let changed = false;
  const unsubscribe = gateway.subscribe(({ status }) => { if (status) changed = true; });
  try {
    const token = await requestLocalGatewayToken();
    if (!changed) await gateway.connect({ mode: "remote", url: DEFAULT_GATEWAY_URL, token });
  } catch {
    // 本机配置未就绪时，保留设置页的连接入口供用户重试。
  } finally {
    unsubscribe();
  }
}
