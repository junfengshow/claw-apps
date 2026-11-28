import { app, BrowserWindow, ipcMain, shell, type IpcMainInvokeEvent } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  GATEWAY_IPC, GATEWAY_METHODS, type GatewayConnection, type GatewayMethod,
} from "@claw-apps/openclaw";
import { createDesktopGateway, desktopRuntimePath } from "@claw-apps/openclaw/desktop";
import { localGatewayStateDir } from "@claw-apps/openclaw/local-gateway-config";
import { createLocalModelSettings } from "@claw-apps/openclaw/local-model-settings";
import { MODEL_SETTINGS_IPC, type ModelSettingsUpdate } from "@claw-apps/openclaw/model-settings";

app.setName("Claw Apps");
const rendererUrl = process.env.ELECTRON_RENDERER_URL
  ? new URL(process.env.ELECTRON_RENDERER_URL).href
  : pathToFileURL(join(import.meta.dirname, "../renderer/index.html")).href;
const userData = app.getPath("userData");
const runtime = {
  root: desktopRuntimePath(app.isPackaged ? process.resourcesPath : undefined),
  stateDir: localGatewayStateDir(),
  required: app.isPackaged,
  mainWorkspaceTemplates: join(import.meta.dirname, "agents", "main"),
};
const gateway = createDesktopGateway("Claw Apps Desktop", join(userData, "openclaw-device.json"), runtime);
const modelSettings = createLocalModelSettings(runtime);
let window: BrowserWindow | undefined;
let quitting = false;

function createWindow() {
  const next = new BrowserWindow({
    title: "Claw Apps",
    width: 1240,
    height: 820,
    minWidth: 740,
    minHeight: 560,
    backgroundColor: "#f7f8f6",
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window = next;
  next.on("closed", () => { window = undefined; });
  next.webContents.on("will-navigate", (event) => event.preventDefault());
  next.webContents.setWindowOpenHandler(({ url }) => {
    const target = URL.parse(url);
    if (target && ["https:", "http:"].includes(target.protocol)) {
      void shell.openExternal(target.href).catch(() => {});
    }
    return { action: "deny" };
  });
  void next.loadURL(rendererUrl);
}

function checkSender(event: IpcMainInvokeEvent) {
  const frame = event.senderFrame;
  if (event.sender !== window?.webContents || !frame || frame.parent || frame.url.split("#")[0] !== rendererUrl) {
    throw new Error("无法验证桌面窗口。");
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // 第一步，仅向本应用的渲染页面开放所需的网关和模型配置操作。
  ipcMain.handle(GATEWAY_IPC.status, (event) => {
    checkSender(event);
    return gateway.getStatus();
  });
  ipcMain.handle(GATEWAY_IPC.connect, (event, connection: GatewayConnection) => {
    checkSender(event);
    const local = connection?.mode === "local" && typeof connection.port === "number";
    const remote = connection?.mode === "remote"
      && typeof connection.url === "string" && typeof connection.token === "string";
    if (local || remote) {
      return gateway.connect(connection);
    }
    throw new Error("网关配置无效。");
  });
  ipcMain.handle(GATEWAY_IPC.disconnect, (event) => {
    checkSender(event);
    return gateway.disconnect();
  });
  ipcMain.handle(GATEWAY_IPC.request, (event, method: GatewayMethod, input) => {
    checkSender(event);
    if (!GATEWAY_METHODS.includes(method)) throw new Error("不支持此网关操作。");
    return gateway.request(method, input);
  });
  ipcMain.handle(MODEL_SETTINGS_IPC.load, (event) => {
    checkSender(event);
    return modelSettings.load();
  });
  ipcMain.handle(MODEL_SETTINGS_IPC.save, (event, update: ModelSettingsUpdate) => {
    checkSender(event);
    return modelSettings.save(update);
  });
  gateway.subscribe((notice) => window?.webContents.send(GATEWAY_IPC.notice, notice));

  // 第二步，注册桥接后加载界面，退出前等待本机网关完成回收。
  void app.whenReady().then(createWindow);
  app.on("second-instance", () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on("activate", () => { if (!window && app.isReady() && !quitting) createWindow(); });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
  app.on("before-quit", (event) => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    void gateway.disconnect().catch(console.error).finally(() => app.quit());
  });
}
