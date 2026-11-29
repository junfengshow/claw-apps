import type { LogLevel, LogScope } from "@claw-apps/desktop-logger/contract";
import type { DesktopLogEntry } from "@claw-apps/desktop-logger/reader";

export const DESKTOP_LOGS_HASH = "#/logs";

export const DESKTOP_LOGS_IPC = {
  summary: "desktop-logs:summary",
  openDetails: "desktop-logs:open-details",
  page: "desktop-logs:page",
  clear: "desktop-logs:clear",
  changed: "desktop-logs:changed",
  rendererError: "desktop-logs:renderer-error",
} as const;

export type DesktopLogSummary = Pick<DesktopLogEntry, "time" | "event" | "scope">;
export type DesktopLogSource = LogScope | "all";
export type DesktopLogLevel = LogLevel | "all";
export type RendererLogEvent = "script_error" | "unhandled_rejection";

export type DesktopLogPage = {
  entries: DesktopLogEntry[];
  total: number;
  page: number;
  pageSize: number;
};

export interface DesktopLogs {
  summary(): Promise<DesktopLogSummary | null>;
  openDetails(): Promise<void>;
  page(
    page: number,
    refresh?: boolean,
    source?: DesktopLogSource,
    level?: DesktopLogLevel,
  ): Promise<DesktopLogPage>;
  clear(): Promise<void>;
  onChanged(listener: () => void): () => void;
  rendererError(event: RendererLogEvent, errorType?: string): void;
}

declare global {
  interface Window {
    clawDesktopLogs: DesktopLogs;
  }
}
