import type { ChannelsStatusResult } from "@openclaw/gateway-client/browser";
import type { GatewayConnection, GatewayStatus } from "./connection.ts";
import type { CronMethods } from "./scheduled-tasks.ts";

// Web 和 Desktop 共用的网关请求、响应和事件类型。
export const OPERATOR_SCOPES = ["operator.read", "operator.write"];
export const CONNECTOR_SCOPE = "operator.admin";

export type PermissionMode = "read-only" | "guarded" | "workspace" | "full";

export interface SessionToolOverrides {
  mcpServers?: Record<string, boolean>;
  mcpToolsDeny?: Record<string, string[]>;
  skills?: Record<string, boolean>;
  webSearch?: boolean;
}

export interface SessionSettings {
  model?: string | null;
  permissionMode?: PermissionMode | null;
  toolOverrides?: SessionToolOverrides | null;
}

export type SessionSettingsPatch = SessionSettings & {
  key: string;
  expectedSessionId: string;
  expectedToolOverrides?: SessionToolOverrides | null;
};

export interface McpConnector {
  id: string;
  enabled: boolean;
}

export interface GatewayModel {
  id: string;
  provider: string;
  name: string;
  available?: boolean;
  manualSelectionAllowed?: boolean;
}

export interface ChatAttachment {
  type: "image" | "file";
  fileName: string;
  mimeType: string;
  origin: "paste" | "file";
  content: string;
  sizeBytes: number;
}

export interface Agent {
  id: string;
  name?: string;
  identity?: { name?: string; emoji?: string; theme?: string; avatarUrl?: string };
}

export interface Session {
  key: string;
  sessionId?: string;
  updatedAt?: number | null;
  archivedAt?: number;
  label?: string;
  displayName?: string;
  derivedTitle?: string;
  title?: string;
  channel?: string;
  lastChannel?: string;
  origin?: { provider?: string; surface?: string };
  deliveryContext?: { channel?: string };
}

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  attachments?: string[];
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
  defaults?: { model?: string; modelProvider?: string };
  sessionInfo?: {
    model?: string;
    modelProvider?: string;
    modelOverrideSource?: string;
    permissionMode?: PermissionMode;
    toolOverrides?: SessionToolOverrides;
    goal?: { objective: string; status: string };
  };
}

interface GatewayMethods extends CronMethods {
  "agents.list": { input: Record<string, never>; output: { agents: Agent[]; defaultId: string } };
  "channels.status": { input: { probe: false }; output: ChannelsStatusResult };
  "models.list": {
    input: { sessionKey?: string; agentId?: string };
    output: { models: GatewayModel[] };
  };
  "sessions.list": {
    input: { agentId: string; search?: string; limit: number; includeDerivedTitles: boolean; archived?: "all" };
    output: { sessions: Session[] };
  };
  "sessions.subscribe": { input: Record<string, never>; output: { subscribed: boolean } };
  "sessions.create": {
    input: {
      key: string;
      displayName: string;
      model?: string;
      permissionMode?: PermissionMode;
      toolOverrides?: SessionToolOverrides;
    };
    output: { key: string; sessionId?: string };
  };
  "sessions.patch": {
    input: { key: string; expectedSessionId: string; archived: true } | SessionSettingsPatch;
    output: unknown;
  };
  "sessions.delete": {
    input: { key: string; expectedSessionId: string; archivedOnly: true; deleteTranscript: true };
    output: { deleted: boolean };
  };
  "chat.history": { input: { sessionKey: string; limit: number }; output: ChatHistory };
  "chat.send": {
    input: {
      sessionKey: string;
      message: string;
      idempotencyKey: string;
      sessionId?: string;
      deliver?: false;
      attachments?: ChatAttachment[];
      intent?: { kind: "session-goal-start"; version: 1; issuedAtMs: number };
      expectedPermissionMode?: PermissionMode | null;
      expectedToolOverrides?: SessionToolOverrides | null;
    };
    output: { runId: string; status?: string };
  };
  "chat.abort": { input: { sessionKey: string; runId: string }; output: { aborted: boolean } };
}

export type GatewayMethod = keyof GatewayMethods;
export const GATEWAY_METHODS: readonly GatewayMethod[] = [
  "agents.list",
  "channels.status",
  "models.list",
  "sessions.list",
  "sessions.subscribe",
  "sessions.create",
  "sessions.patch",
  "sessions.delete",
  "chat.history",
  "chat.send",
  "chat.abort",
  "cron.list",
  "cron.get",
  "cron.add",
  "cron.update",
  "cron.runs",
];

export interface GatewayNotice {
  status?: GatewayStatus;
  chat?: ChatEvent;
  taskFile?: { sessionKey: string; name: string };
  sessionChanged?: { key?: string };
  cronChanged?: boolean;
  gap?: boolean;
}

export interface GatewayAdapter<TConnection extends GatewayConnection = GatewayConnection> {
  getStatus(): Promise<GatewayStatus>;
  listMcpConnectors(): Promise<McpConnector[]>;
  connect(connection: TConnection): Promise<void>;
  disconnect(): Promise<void>;
  subscribe(listener: (notice: GatewayNotice) => void): () => void;
  request<M extends GatewayMethod>(
    method: M,
    input: GatewayMethods[M]["input"],
  ): Promise<GatewayMethods[M]["output"]>;
}

export const GATEWAY_IPC = {
  status: "gateway:status",
  connectors: "gateway:connectors",
  connect: "gateway:connect",
  disconnect: "gateway:disconnect",
  request: "gateway:request",
  notice: "gateway:notice",
} as const;
