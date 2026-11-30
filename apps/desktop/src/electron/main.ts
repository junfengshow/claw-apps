import { app, BrowserWindow } from "electron";
import { join } from "node:path";
import {
  configureWindowNavigation,
  createDesktopDiagnostics,
  createDesktopRuntime,
  macInsetTitleBar,
  observeMainProcess,
  observeRenderer,
  registerDesktopIpc,
  registerDesktopLogs,
  registerDesktopShortcuts,
  resolveDesktopPaths,
  windowWebPreferences,
} from "@claw-apps/desktop-electron/main";
import { createDesktopGateway } from "@claw-apps/openclaw/gateway/desktop";
import { createLocalChannelSettings } from "@claw-apps/openclaw/settings/channels/local";
import { createLocalModelSettings } from "@claw-apps/openclaw/settings/models/local";
import dockIcon from "../../assets/dock-icon.png?asset";
import { desktopApp } from "../shared/app.ts";
import { discoverWindowOpener } from "./discover-window.ts";

async function start() {
  // 第一步，先设置应用名，让 Electron 使用对应的用户目录和单实例锁。
  const { id, name, localGateway } = desktopApp;
  app.setName(name);
  const userData = app.getPath("userData");
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  // 第二步，初始化当前应用的本机网关、诊断和设置服务。
  const { rendererUrl, preload } = resolveDesktopPaths(import.meta.dirname);
  const runtime = createDesktopRuntime(import.meta.dirname, localGateway, id);
  const { filePath, clear, write } = createDesktopDiagnostics(id, runtime.stateDir);
  observeMainProcess(write);
  write("desktop", "info", "startup_started", {
    version: app.getVersion(),
    packaged: app.isPackaged,
  });
  const gateway = createDesktopGateway(
    "Claw Apps Desktop",
    join(userData, "openclaw-device.json"),
    runtime,
    (level, event, fields) => write("gateway", level, event, fields),
  );
  const modelSettings = createLocalModelSettings(runtime);
  const channelSettings = createLocalChannelSettings(runtime);
  let mainWindow: BrowserWindow | undefined;
  let startupCompleted = false;
  let quitting = false;
  let shutdownCompleted = false;

  function createWindow() {
    const next = new BrowserWindow({
      title: name,
      width: 1240,
      height: 820,
      minWidth: 740,
      minHeight: 560,
      // 首次绘制前沿用当前应用浅色主题的背景色。
      backgroundColor: "#fcf7f5",
      ...(process.platform === "darwin" && macInsetTitleBar),
      webPreferences: windowWebPreferences(preload),
    });
    mainWindow = next;
    observeRenderer(next.webContents, "workspace", write);
    configureWindowNavigation(next.webContents, {
      openExternalLinks: true,
      openLocalWindow: discoverWindowOpener(next, rendererUrl),
    });
    next.on("closed", () => {
      channelSettings.cancelSessions();
      mainWindow = undefined;
    });
    void next.loadURL(rendererUrl).catch(() => {
      // 主框架加载失败由 did-fail-load 记录。
    });
  }

  // 第三步，在加载界面前注册 IPC 和生命周期事件。
  const getWindow = () => mainWindow;
  registerDesktopIpc({
    appId: id,
    localGatewayPort: localGateway.port,
    rendererUrl,
    getWindow,
    gateway,
    modelSettings,
    channelSettings,
    requestExtension: gateway.requestExtension,
    library: {
      list: (offset) => gateway.listLibrary(id, offset),
      listSession: (sessionKey) => gateway.listSessionLibrary(id, sessionKey),
      download: (reference) => gateway.getLibraryDownload(id, reference),
    },
    write,
  });
  registerDesktopLogs({ rendererUrl, getWindow, preload, filePath, clearLogs: clear, write });

  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.on("activate", () => {
    if (startupCompleted && !mainWindow && !quitting) createWindow();
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  app.on("before-quit", (event) => {
    if (shutdownCompleted) return;
    event.preventDefault();
    // 网关回收期间也拦住重复退出，清理完成后再让 Electron 退出。
    if (quitting) return;
    quitting = true;
    write("desktop", "info", "shutdown_started");
    channelSettings.cancelSessions();
    void gateway
      .disconnect()
      .then(
        () => write("desktop", "info", "shutdown_completed"),
        () => write("desktop", "error", "shutdown_failed"),
      )
      .finally(() => {
        shutdownCompleted = true;
        app.quit();
      });
  });

  // 第四步，Electron 就绪后完成当前应用的启动准备，再放行窗口创建。
  await app.whenReady();
  write("desktop", "info", "electron_ready");
  // 打包版由系统读取应用图标，开发版在这里加载同一张素材。
  if (!app.isPackaged) app.dock?.setIcon(dockIcon);
  registerDesktopShortcuts();
  if (quitting) return;
  startupCompleted = true;
  createWindow();
}

void start();
