import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import { GATEWAY_IPC, type GatewayAdapter, type GatewayNotice } from "@claw-apps/openclaw";
import { MODEL_SETTINGS_IPC, type ModelSettingsAdapter } from "@claw-apps/openclaw/model-settings";

const gateway: GatewayAdapter = {
  getStatus: () => ipcRenderer.invoke(GATEWAY_IPC.status),
  connect: (connection) => ipcRenderer.invoke(GATEWAY_IPC.connect, connection),
  disconnect: () => ipcRenderer.invoke(GATEWAY_IPC.disconnect),
  request: (method, input) => ipcRenderer.invoke(GATEWAY_IPC.request, method, input),
  subscribe(listener) {
    const receive = (_: IpcRendererEvent, notice: GatewayNotice) => listener(notice);
    ipcRenderer.on(GATEWAY_IPC.notice, receive);
    return () => { ipcRenderer.removeListener(GATEWAY_IPC.notice, receive); };
  },
};

contextBridge.exposeInMainWorld("clawGateway", gateway);

const modelSettings: ModelSettingsAdapter = {
  load: () => ipcRenderer.invoke(MODEL_SETTINGS_IPC.load),
  save: (update) => ipcRenderer.invoke(MODEL_SETTINGS_IPC.save, update),
};

contextBridge.exposeInMainWorld("clawModelSettings", modelSettings);
