export const LOG_SCOPES = ["desktop", "renderer", "gateway", "ipc", "models", "channels"] as const;
export const LOG_LEVELS = ["info", "warn", "error"] as const;
export type LogScope = (typeof LOG_SCOPES)[number];
export type LogLevel = (typeof LOG_LEVELS)[number];
export type LogFields = Readonly<Record<string, string | number | boolean | null | undefined>>;
export type LogWriter = (
  scope: LogScope,
  level: LogLevel,
  event: string,
  fields?: LogFields,
) => void;

export function isLogScope(value: unknown): value is LogScope {
  return LOG_SCOPES.some((scope) => scope === value);
}

export function isLogLevel(value: unknown): value is LogLevel {
  return LOG_LEVELS.some((level) => level === value);
}
