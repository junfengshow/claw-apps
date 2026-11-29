import type { LogWriter } from "@claw-apps/desktop-logger/contract";
import type { WebContents } from "electron";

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
