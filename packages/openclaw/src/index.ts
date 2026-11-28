import type { ChannelsStatusResult } from "@openclaw/gateway-client/browser";

export const DEFAULT_GATEWAY_PORT = 18789;
export const DEFAULT_GATEWAY_URL = `ws://127.0.0.1:${DEFAULT_GATEWAY_PORT}`;
export const OPERATOR_SCOPES = ["operator.read", "operator.write"];

export type GatewayConnection =
  | { mode: "local"; port: number }
  | { mode: "remote"; url: string; token: string };

export type GatewayPreferences = { mode: GatewayConnection["mode"]; url: string; port: number };

export function gatewayPreferencesKey(appId: string) {
  return `claw-apps:${appId}:gateway`;
}

export function readGatewayPreferences(appId: string, supportsLocalGateway = false): GatewayPreferences {
  const defaults: GatewayPreferences = {
    mode: supportsLocalGateway ? "local" : "remote",
    url: DEFAULT_GATEWAY_URL,
    port: DEFAULT_GATEWAY_PORT,
  };
  try {
    const saved = JSON.parse(localStorage.getItem(gatewayPreferencesKey(appId)) ?? "null") as Partial<GatewayPreferences> | null;
    if (saved) {
      return {
        mode: supportsLocalGateway && saved.mode === "local" ? "local" : "remote",
        url: typeof saved.url === "string" ? saved.url : defaults.url,
        port: typeof saved.port === "number" ? saved.port : defaults.port,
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
    };

export interface Agent {
  id: string;
  name?: string;
  identity?: { name?: string; emoji?: string; theme?: string };
}

export interface Session {
  key: string;
  updatedAt?: number | null;
  label?: string;
  displayName?: string;
  derivedTitle?: string;
  title?: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

export interface ChatEvent {
  runId: string;
  sessionKey: string;
  state: "delta" | "final" | "error" | "aborted";
  message?: unknown;
  deltaText?: string;
  replace?: boolean;
  errorMessage?: string;
}

export interface ChatHistory {
  sessionId?: string;
  messages: unknown[];
  inFlightRun?: { runId: string; text?: string };
}

interface GatewayMethods {
  "agents.list": { input: Record<string, never>; output: { agents: Agent[]; defaultId: string } };
  "channels.status": { input: { probe: false }; output: ChannelsStatusResult };
  "sessions.list": {
    input: { agentId: string; search: string; limit: number; includeDerivedTitles: boolean };
    output: { sessions: Session[] };
  };
  "sessions.create": {
    input: { key: string; displayName: string };
    output: { key: string; sessionId?: string };
  };
  "chat.history": { input: { sessionKey: string; limit: number }; output: ChatHistory };
  "chat.send": {
    input: { sessionKey: string; message: string; idempotencyKey: string };
    output: { runId: string; status?: string };
  };
  "chat.abort": { input: { sessionKey: string; runId: string }; output: { aborted: boolean } };
}

export type GatewayMethod = keyof GatewayMethods;
export const GATEWAY_METHODS: readonly GatewayMethod[] = [
  "agents.list", "channels.status", "sessions.list", "sessions.create", "chat.history", "chat.send", "chat.abort",
];

export interface GatewayNotice {
  status?: GatewayStatus;
  chat?: ChatEvent;
  gap?: boolean;
}

export interface GatewayAdapter {
  getStatus(): Promise<GatewayStatus>;
  connect(connection: GatewayConnection): Promise<void>;
  disconnect(): Promise<void>;
  subscribe(listener: (notice: GatewayNotice) => void): () => void;
  request<M extends GatewayMethod>(
    method: M,
    input: GatewayMethods[M]["input"],
  ): Promise<GatewayMethods[M]["output"]>;
}

export const GATEWAY_IPC = {
  status: "gateway:status",
  connect: "gateway:connect",
  disconnect: "gateway:disconnect",
  request: "gateway:request",
  notice: "gateway:notice",
} as const;

export function normalizeGatewayUrl(input: string) {
  const url = URL.parse(input.trim());
  if (!url || !["ws:", "wss:"].includes(url.protocol)
    || url.username || url.password || url.search || url.hash) {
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

export function appSessionTag(appId: string) {
  return `claw-${appId.toLowerCase()}:`;
}

export function appSessionPrefix(appId: string, agentId: string) {
  return `agent:${agentId}:${appSessionTag(appId)}`;
}

export function isAppSessionId(value: string) {
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}

export function readChatText(message: unknown): string {
  if (!message || typeof message !== "object") return "";
  const { content, text } = message as { content?: unknown; text?: unknown };
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.flatMap((part) =>
      part?.type === "text" && typeof part.text === "string" ? [part.text] : [],
    ).join("\n");
  }
  return typeof text === "string" ? text : "";
}

export function readChatMessages(messages: unknown[]): ChatMessage[] {
  return messages.flatMap((message) => {
    const role = (message as { role?: unknown } | null)?.role;
    const text = readChatText(message);
    if ((role === "user" || role === "assistant") && text.trim()
      && !(role === "assistant" && text.trim() === "NO_REPLY")) {
      return [{ role, text }];
    }
    return [];
  });
}
