import { GATEWAY_STARTUP_TIMEOUT_MS } from "@claw-apps/openclaw/gateway";
import { DEV_GATEWAY_TOKEN_PATH } from "./endpoints";

export async function requestLocalGatewayToken(
  signal = AbortSignal.timeout(GATEWAY_STARTUP_TIMEOUT_MS),
): Promise<string> {
  const response = await fetch(DEV_GATEWAY_TOKEN_PATH, {
    method: "POST",
    mode: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
  }).catch((error) => {
    if (signal.reason?.name === "TimeoutError") throw new Error("等待本机网关响应超时，请重试。");
    if (signal.aborted) throw error;
    throw new Error("无法连接本机 Web 服务，请检查服务状态后重试。", { cause: error });
  });
  if (!response.ok) {
    const result = (await response.json().catch(() => undefined)) as { error?: string } | undefined;
    throw new Error(result?.error || "无法启动或连接本机网关。");
  }

  const { token } = (await response.json()) as { token: string };
  return token;
}
