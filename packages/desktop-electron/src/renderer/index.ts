import type { RendererLogEvent } from "../contract.ts";
import { DesktopLogDetailsPage } from "./log-details.tsx";
import "./window.css";

export { DESKTOP_LOGS_HASH } from "../contract.ts";
export { DesktopLogDetailsPage };
export { DesktopLogSettings } from "./log-settings.tsx";

// 应用可以在首次渲染前开启诊断，只把错误类别交给主进程。
export function registerRendererDiagnostics() {
  function reportError(event: RendererLogEvent, error: unknown) {
    const name = error instanceof Error ? error.name : undefined;
    window.clawDesktopLogs?.rendererError(event, typeof name === "string" ? name : undefined);
  }
  window.addEventListener("error", (event) => reportError("script_error", event.error));
  window.addEventListener("unhandledrejection", (event) =>
    reportError("unhandled_rejection", event.reason),
  );
}
