import { app, BrowserWindow, shell } from "electron";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createDesktopLogger } from "@claw-apps/desktop-logger";
import type { LogWriter } from "@claw-apps/desktop-logger/contract";
import { createDesktopGateway } from "@claw-apps/openclaw/gateway/desktop";
import { localGatewayStateDir } from "@claw-apps/openclaw/gateway/local";
import { resolveRuntimePath } from "@claw-apps/openclaw/runtime";
import { createLocalChannelSettings } from "@claw-apps/openclaw/settings/channels/local";
import { createLocalModelSettings } from "@claw-apps/openclaw/settings/models/local";
import dockIcon from "@claw-apps/ui/icons/logo/logo-red.png?asset";
import { registerDesktopIpc } from "./ipc";
import { observeRenderer, safeErrorType } from "./diagnostics";
import { registerDesktopLogs } from "./logs";
import { registerDesktopShortcuts } from "./shortcuts";
import { macInsetTitleBar } from "./window-chrome";

app.setName("Claw Apps");
const rendererUrl = process.env.ELECTRON_RENDERER_URL
  ? new URL(process.env.ELECTRON_RENDERER_URL).href
  : pathToFileURL(join(import.meta.dirname, "../renderer/index.html")).href;
const userData = app.getPath("userData");
const preload = join(import.meta.dirname, "../preload/preload.cjs");
const runtime = {
  root: resolveRuntimePath(app.isPackaged ? process.resourcesPath : undefined),
  stateDir: localGatewayStateDir(),
  required: app.isPackaged,
  development: !app.isPackaged,
  mainWorkspaceTemplates: join(import.meta.dirname, "agents", "main"),
};
const modelSettings = createLocalModelSettings(runtime);
const channelSettings = createLocalChannelSettings(runtime);
let window: BrowserWindow | undefined;
let quitting = false;

function createWindow(write: LogWriter) {
  const next = new BrowserWindow({
    title: "Claw Apps",
    width: 1240,
    height: 820,
    minWidth: 740,
    minHeight: 560,
    // macOS 使用内嵌标题栏，将原生窗口按钮留在左上角。
    ...(process.platform === "darwin" && macInsetTitleBar),
    // 窗口加载前使用浅色主题的背景色。
    backgroundColor: "#fcf7f5",
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window = next;
  observeRenderer(next.webContents, "workspace", write);
  next.on("closed", () => {
    channelSettings.cancelSessions();
    window = undefined;
  });
  next.webContents.on("will-navigate", (event) => event.preventDefault());
  next.webContents.setWindowOpenHandler(({ url }) => {
    const target = URL.parse(url);
    if (target && ["https:", "http:"].includes(target.protocol)) {
      void shell.openExternal(target.href).catch(() => {});
    }
    return { action: "deny" };
  });
  void next.loadURL(rendererUrl).catch(() => {
    // 主框架加载失败由 did-fail-load 记录。
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // 第一步，获得单实例锁后初始化日志，桌面端和网关共用本次启动标识。
  const startupId = randomUUID();
  const logger = createDesktopLogger({ appId: "desktop", logsDir: join(runtime.stateDir, "logs") });
  const write: LogWriter = (scope, level, event, fields) =>
    logger.write(scope, level, event, { ...fields, startupId });
  write("desktop", "info", "startup_started", {
    version: app.getVersion(),
    packaged: app.isPackaged,
  });
  // 监听主进程异常的同时保留 Node 原有的退出行为。
  process.on("uncaughtExceptionMonitor", (error, origin) => {
    write("desktop", "error", "main_process_error", { origin, errorType: safeErrorType(error?.name) });
  });
  app.on("child-process-gone", (_event, { type, reason, exitCode }) => {
    if (reason !== "clean-exit") write("desktop", "error", "child_process_exited", { type, reason, exitCode });
  });
  const gateway = createDesktopGateway(
    "Claw Apps Desktop",
    join(userData, "openclaw-device.json"),
    runtime,
    (level, event, fields) => write("gateway", level, event, fields),
  );

  // 第二步，注册桥接后加载界面，退出前等待本机网关完成回收。
  registerDesktopIpc({ rendererUrl, getWindow: () => window, gateway, modelSettings, channelSettings, write });
  registerDesktopLogs({
    rendererUrl,
    getWindow: () => window,
    preload,
    filePath: logger.filePath,
    clearLogs: logger.clear,
    write,
  });
  void app.whenReady().then(() => {
    write("desktop", "info", "electron_ready");
    // 安装版由应用包提供图标；开发和预览使用 Electron 时在启动后设置程序坞图标。
    if (!app.isPackaged) app.dock?.setIcon(dockIcon);
    registerDesktopShortcuts();
    createWindow(write);
  });
  app.on("second-instance", () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on("activate", () => { if (!window && app.isReady() && !quitting) createWindow(write); });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
  app.on("before-quit", (event) => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    write("desktop", "info", "shutdown_started");
    channelSettings.cancelSessions();
    void gateway.disconnect()
      .then(
        () => write("desktop", "info", "shutdown_completed"),
        () => write("desktop", "error", "shutdown_failed"),
      )
      .finally(() => app.quit());
  });
}
