import { setTimeout as delay } from "node:timers/promises";

// 根据 OpenClaw 的就绪探针判断，端口已监听时仍可能在初始化。
export async function isLocalGatewayReady(port: number, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(1_000);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/readyz`, {
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.ok) return (await response.json())?.ready === true;
    await response.body?.cancel();
  } catch {
    // 连接拒绝、请求超时或响应格式不符都表示网关尚未就绪。
  }
  return false;
}

export async function waitForLocalGateway(port: number, signal: AbortSignal) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    if (await isLocalGatewayReady(port, signal)) return;
    await delay(250, undefined, { signal }).catch((error) => {
      signal.throwIfAborted();
      throw error;
    });
  }
  throw new Error("等待本机网关启动超时，请检查 OpenClaw 配置。");
}
