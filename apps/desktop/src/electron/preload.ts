import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import { GATEWAY_IPC, type GatewayAdapter, type GatewayNotice } from "@claw-apps/openclaw/gateway";
import {
  CHANNEL_SETTINGS_IPC,
  type ChannelSettingsAdapter,
} from "@claw-apps/openclaw/settings/channels";
import { MODEL_SETTINGS_IPC, type ModelSettingsAdapter } from "@claw-apps/openclaw/settings/models";
import { DESKTOP_LOGS_IPC, type DesktopLogs } from "../shared/desktop-logs";

contextBridge.exposeInMainWorld("clawUsesInsetTitleBar", process.platform === "darwin");

async function requestGateway(channel: string, ...args: unknown[]) {
  const reply = await ipcRenderer.invoke(channel, ...args);
  if (!reply.ok) throw new Error(reply.message);
  return reply.value;
}

const gateway: GatewayAdapter = {
  getStatus: () => ipcRenderer.invoke(GATEWAY_IPC.status),
  listMcpConnectors: () => requestGateway(GATEWAY_IPC.connectors),
  connect: (connection) => ipcRenderer.invoke(GATEWAY_IPC.connect, connection),
  disconnect: () => ipcRenderer.invoke(GATEWAY_IPC.disconnect),
  request: (method, input) => requestGateway(GATEWAY_IPC.request, method, input),
  subscribe(listener) {
    const receive = (_: IpcRendererEvent, notice: GatewayNotice) => listener(notice);
    ipcRenderer.on(GATEWAY_IPC.notice, receive);
    return () => {
      ipcRenderer.removeListener(GATEWAY_IPC.notice, receive);
    };
  },
};

contextBridge.exposeInMainWorld("clawGateway", gateway);

const modelSettings: ModelSettingsAdapter = {
  load: () => ipcRenderer.invoke(MODEL_SETTINGS_IPC.load),
  save: (update) => ipcRenderer.invoke(MODEL_SETTINGS_IPC.save, update),
};

contextBridge.exposeInMainWorld("clawModelSettings", modelSettings);

const channelSettings: ChannelSettingsAdapter = {
  request: (input) => ipcRenderer.invoke(CHANNEL_SETTINGS_IPC, input),
};

contextBridge.exposeInMainWorld("clawChannelSettings", channelSettings);

const logs: DesktopLogs = {
  summary: () => ipcRenderer.invoke(DESKTOP_LOGS_IPC.summary),
  openDetails: () => ipcRenderer.invoke(DESKTOP_LOGS_IPC.openDetails),
  page: (page, refresh, source, level) =>
    ipcRenderer.invoke(DESKTOP_LOGS_IPC.page, page, refresh, source, level),
  clear: () => ipcRenderer.invoke(DESKTOP_LOGS_IPC.clear),
  onChanged(listener) {
    const receive = () => listener();
    ipcRenderer.on(DESKTOP_LOGS_IPC.changed, receive);
    return () => {
      ipcRenderer.removeListener(DESKTOP_LOGS_IPC.changed, receive);
    };
  },
  rendererError: (event, errorType) =>
    ipcRenderer.send(DESKTOP_LOGS_IPC.rendererError, event, errorType),
};

contextBridge.exposeInMainWorld("clawDesktopLogs", logs);
