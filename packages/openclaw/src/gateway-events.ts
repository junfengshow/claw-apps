import { readPairingConnectErrorDetails } from "@openclaw/gateway-client/browser";
import { errorMessage, type ChatEvent, type GatewayStatus } from "./index";

export const MIN_GATEWAY_PROTOCOL = 3;

export function connectionError(error: unknown) {
  const details = (error as { details?: unknown } | null)?.details;
  const pairing = readPairingConnectErrorDetails(details);
  const message = errorMessage(error);
  const pairingRequired = Boolean(pairing) || /pairing required/i.test(message);

  return {
    message: pairingRequired ? "请联系网关管理员批准此设备，批准后重新连接。" : message,
    pairingRequired,
    pairingRequestId: pairing?.requestId,
  } satisfies Partial<GatewayStatus>;
}

export function readChatEvent(event: { event: string; payload?: unknown }) {
  if (event.event !== "chat" || !event.payload || typeof event.payload !== "object") return;
  const chat = event.payload as ChatEvent;
  if (typeof chat.sessionKey === "string" && typeof chat.runId === "string"
    && ["delta", "final", "error", "aborted"].includes(chat.state)) return chat;
}
