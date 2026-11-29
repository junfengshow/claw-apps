import { app, type WebContents } from "electron";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { createDesktopLogger } from "@claw-apps/desktop-logger";
import type { LogWriter } from "@claw-apps/desktop-logger/contract";

const errorTypes = [
  "Error",
  "TypeError",
  "ReferenceError",
  "SyntaxError",
  "RangeError",
  "URIError",
  "EvalError",
  "AggregateError",
  "AbortError",
];

export function safeErrorType(value: unknown) {
  return typeof value === "string" && errorTypes.includes(value) ? value : "unknown";
}

// 同一次启动的桌面端和网关诊断共用一个启动标识。
export function createDesktopDiagnostics(appId: string, stateDir: string) {
  const startupId = randomUUID();
  const logger = createDesktopLogger({ appId, logsDir: join(stateDir, "logs") });
  const write: LogWriter = (scope, level, event, fields) =>
    logger.write(scope, level, event, { ...fields, startupId });
  return { ...logger, write };
}

export function observeMainProcess(write: LogWriter) {
  // 记录主进程异常，同时保留 Node 原有的退出行为。
  process.on("uncaughtExceptionMonitor", (error, origin) => {
    write("desktop", "error", "main_process_error", {
      origin,
      errorType: safeErrorType(error?.name),
    });
  });
  app.on("child-process-gone", (_event, { type, reason, exitCode }) => {
    if (reason !== "clean-exit")
      write("desktop", "error", "child_process_exited", { type, reason, exitCode });
  });
}

export function observeRenderer(
  contents: WebContents,
  window: "workspace" | "logs",
  write: LogWriter,
) {
  // 浏览器事件可能带地址、路径和错误原文，仅记录可归类的诊断字段。
  contents.on("did-fail-load", (_event, errorCode, _description, _url, isMainFrame) => {
    if (isMainFrame && errorCode !== -3)
      write("renderer", "error", "window_load_failed", { window, errorCode });
  });
  contents.on("preload-error", (_event, _path, error) => {
    write("renderer", "error", "preload_failed", { window, errorType: safeErrorType(error.name) });
  });
  contents.on("render-process-gone", (_event, { reason, exitCode }) => {
    if (reason !== "clean-exit")
      write("renderer", "error", "renderer_exited", { window, reason, exitCode });
  });
}
