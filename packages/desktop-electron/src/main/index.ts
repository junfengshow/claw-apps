export { createDesktopDiagnostics, observeMainProcess, observeRenderer } from "./diagnostics.ts";
export { registerDesktopIpc } from "./ipc.ts";
export { registerDesktopLogs } from "./logs.ts";
export { createDesktopRuntime, resolveDesktopPaths } from "./paths.ts";
export { registerDesktopShortcuts } from "./shortcuts.ts";
export {
  configureWindowNavigation,
  macInsetTitleBar,
  windowWebPreferences,
} from "./window-chrome.ts";
