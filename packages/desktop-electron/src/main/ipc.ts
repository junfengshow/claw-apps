import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import type { LogFields, LogWriter } from "@claw-apps/desktop-logger/contract";
import {
  DESKTOP_EXTENSIONS_IPC,
  DESKTOP_LIBRARY_IPC,
  errorMessage,
  GATEWAY_IPC,
  GATEWAY_METHODS,
  isAppSessionKey,
  isLocalGatewayPort,
  type ExtensionRequest,
  type GatewayAdapter,
  type GatewayMethod,
  type LibraryReference,
  type LocalGatewayConnection,
  type SessionSettingsPatch,
} from "@claw-apps/openclaw/gateway";
import {
  CHANNEL_SETTINGS_IPC,
  type ChannelSettingsRequest,
} from "@claw-apps/openclaw/settings/channels";
import type { createLocalChannelSettings } from "@claw-apps/openclaw/settings/channels/local";
import {
  MODEL_SETTINGS_IPC,
  type ModelSettingsAdapter,
  type ModelSettingsUpdate,
} from "@claw-apps/openclaw/settings/models";
import { readLibraryPreview, saveLibraryFile, type DesktopLibrarySource } from "./library.ts";

const loggedGatewayActions = new Set<GatewayMethod>([
  "sessions.create",
  "sessions.patch",
  "sessions.delete",
  "chat.send",
  "chat.abort",
  "cron.add",
  "cron.update",
]);
const channelActions = ["save", "start", "verify", "status", "cancel"] as const;
const channelNames = ["openclaw-weixin", "feishu", "qqbot", "wecom"] as const;
const succeeded = () => "info" as const;
const isGatewayRestart = (message: string) => message.startsWith("gateway closed (1012):");

async function gatewayReply<T>(request: Promise<T>) {
  try {
    return { ok: true as const, value: await request };
  } catch (error) {
    const message = errorMessage(error);
    // 网关请求可能在退出或重启时中断，交给界面处理，避免 Electron 将其记作 IPC 异常。
    return {
      ok: false as const,
      message: isGatewayRestart(message) ? "网关正在重启，请在重连后确认操作结果。" : message,
    };
  }
}

export function checkDesktopSender(
  event: IpcMainInvokeEvent,
  window: BrowserWindow | undefined,
  rendererUrl: string,
) {
  const frame = event.senderFrame;
  const url = rendererUrl.includes("#") ? frame?.url : frame?.url.split("#")[0];
  if (
    !window ||
    event.sender !== window.webContents ||
    !frame ||
    frame.parent ||
    url !== rendererUrl
  ) {
    throw new Error("无法验证桌面窗口。");
  }
}

export function registerDesktopIpc({
  appId,
  localGatewayPort,
  rendererUrl,
  getWindow,
  gateway,
  modelSettings,
  channelSettings,
  requestExtension,
  library,
  write,
}: {
  appId: string;
  localGatewayPort: number;
  rendererUrl: string;
  getWindow: () => BrowserWindow | undefined;
  gateway: GatewayAdapter<LocalGatewayConnection>;
  modelSettings: ModelSettingsAdapter;
  channelSettings: ReturnType<typeof createLocalChannelSettings>;
  requestExtension?: (request: ExtensionRequest) => Promise<unknown>;
  library?: DesktopLibrarySource;
  write: LogWriter;
}) {
  // 窗口关闭后可能重新创建，每次调用都核对当前窗口和发起请求的主框架。
  function checkSender(event: IpcMainInvokeEvent) {
    checkDesktopSender(event, getWindow(), rendererUrl);
  }

  async function trackOperation<T>(
    scope: "ipc" | "models" | "channels",
    operation: string,
    run: () => Promise<T>,
    resultLevel?: (result: T) => "info" | "error" | undefined,
    fields?: LogFields,
  ) {
    const startedAt = performance.now();
    const duration = () => Math.round(performance.now() - startedAt);
    try {
      const result = await run();
      const level = resultLevel?.(result);
      if (level) {
        // 业务响应可能含凭据，仅根据结果选择级别，只记录已知操作和耗时。
        write(scope, level, level === "error" ? "operation_failed" : "operation_completed", {
          ...fields,
          operation,
          durationMs: duration(),
        });
      }
      return result;
    } catch (error) {
      const restarting = scope === "ipc" && isGatewayRestart(errorMessage(error));
      write(scope, restarting ? "warn" : "error", "operation_failed", {
        ...fields,
        operation,
        durationMs: duration(),
        reason: restarting ? "gateway_restart" : "exception",
      });
      throw error;
    }
  }

  function requestGateway(method: GatewayMethod, input: Parameters<GatewayAdapter["request"]>[1]) {
    return gatewayReply(
      trackOperation(
        "ipc",
        method,
        () => gateway.request(method, input),
        loggedGatewayActions.has(method) ? succeeded : undefined,
      ),
    );
  }

  ipcMain.handle(GATEWAY_IPC.status, (event) => {
    checkSender(event);
    return gateway.getStatus();
  });
  ipcMain.handle(GATEWAY_IPC.connectors, (event) => {
    checkSender(event);
    return gatewayReply(
      trackOperation("ipc", "connectors.list", () => gateway.listMcpConnectors()),
    );
  });
  if (requestExtension) {
    ipcMain.handle(DESKTOP_EXTENSIONS_IPC, (event, request: ExtensionRequest) => {
      checkSender(event);
      return gatewayReply(requestExtension(request));
    });
  }
  if (library) {
    ipcMain.handle(DESKTOP_LIBRARY_IPC.list, (event, offset: number) => {
      checkSender(event);
      return gatewayReply(library.list(offset));
    });
    ipcMain.handle(DESKTOP_LIBRARY_IPC.session, (event, sessionKey: string) => {
      checkSender(event);
      return gatewayReply(library.listSession(sessionKey));
    });
    ipcMain.handle(DESKTOP_LIBRARY_IPC.preview, (event, reference: LibraryReference) => {
      checkSender(event);
      return gatewayReply(library.download(reference).then(readLibraryPreview));
    });
    ipcMain.handle(DESKTOP_LIBRARY_IPC.save, (event, reference: LibraryReference, name: string) => {
      const window = getWindow();
      checkDesktopSender(event, window, rendererUrl);
      return gatewayReply(saveLibraryFile(window!, library, reference, name));
    });
  }
  ipcMain.handle(GATEWAY_IPC.connect, (event, connection: LocalGatewayConnection) => {
    checkSender(event);
    if (connection?.mode !== "local" || !isLocalGatewayPort(connection.port)) {
      throw new Error("本机网关配置无效。");
    }
    // 只转发桌面端所需的端口和管理员选项。
    return gateway.connect({
      mode: "local",
      port: connection.port,
      manageConnectors: connection.manageConnectors === true,
    });
  });
  ipcMain.handle(GATEWAY_IPC.disconnect, (event) => {
    checkSender(event);
    return gateway.disconnect();
  });
  ipcMain.handle(GATEWAY_IPC.request, (event, method: GatewayMethod, input) => {
    checkSender(event);
    if (!GATEWAY_METHODS.includes(method)) throw new Error("不支持此网关操作。");
    // 条件 1，普通会话设置只转发输入框支持的字段。
    if (method === "sessions.patch" && input?.archived !== true) {
      const {
        key,
        expectedSessionId,
        model,
        permissionMode,
        toolOverrides,
        expectedToolOverrides,
      } = (input ?? {}) as SessionSettingsPatch;
      if (
        typeof key !== "string" ||
        !/^agent:[^:]+:.+$/.test(key) ||
        typeof expectedSessionId !== "string" ||
        !expectedSessionId ||
        (permissionMode !== undefined &&
          permissionMode !== null &&
          !["read-only", "guarded", "workspace"].includes(permissionMode))
      ) {
        throw new Error("会话设置无效。");
      }
      return requestGateway(method, {
        key,
        expectedSessionId,
        model,
        permissionMode,
        toolOverrides,
        expectedToolOverrides,
      });
    }
    // 条件 2，归档或删除前校验会话归属，只处理当前应用创建的会话。
    if (method === "sessions.patch" || method === "sessions.delete") {
      const { key, expectedSessionId } = input ?? {};
      const agentId = typeof key === "string" ? key.split(":")[1] : undefined;
      if (
        !agentId ||
        !isAppSessionKey(key, appId, agentId) ||
        typeof expectedSessionId !== "string" ||
        !expectedSessionId
      ) {
        throw new Error("无法删除此会话。");
      }
      // 只允许删除流程需要的归档和历史清理参数。
      const target = { key, expectedSessionId };
      return method === "sessions.patch"
        ? requestGateway(method, { ...target, archived: true })
        : requestGateway(method, { ...target, archivedOnly: true, deleteTranscript: true });
    }
    return requestGateway(method, input);
  });
  ipcMain.handle(MODEL_SETTINGS_IPC.load, (event) => {
    checkSender(event);
    return trackOperation("models", "load", () => modelSettings.load(), succeeded);
  });
  ipcMain.handle(MODEL_SETTINGS_IPC.save, (event, update: ModelSettingsUpdate) => {
    checkSender(event);
    return trackOperation("models", "save", () => modelSettings.save(update), succeeded);
  });
  ipcMain.handle(CHANNEL_SETTINGS_IPC, async (event, input: ChannelSettingsRequest) => {
    checkSender(event);
    const operation = channelActions.find((action) => action === input?.action) ?? "invalid";
    const channel =
      input?.action === "save" || input?.action === "start"
        ? channelNames.find((name) => name === input.channel)
        : undefined;
    return trackOperation(
      "channels",
      operation,
      async () => {
        if (input?.action === "cancel") return channelSettings.request(localGatewayPort, input);
        const status = await gateway.getStatus();
        if (status.phase === "idle") {
          return { phase: "error" as const, message: "连接本机网关后可配置通道。" };
        }
        if (
          status.phase !== "connected" &&
          (input?.action === "save" || input?.action === "start")
        ) {
          return { phase: "error" as const, message: "本机网关尚未就绪，请连接后重试。" };
        }
        return channelSettings.request(Number(new URL(status.url).port) || localGatewayPort, input);
      },
      (result) => {
        if (result.phase === "error") return "error";
        // 扫码轮询只记录终态，取消请求由弹窗清理触发，避免产生重复的正常日志。
        if (operation === "cancel" || (operation === "status" && result.phase !== "done")) return;
        return "info";
      },
      { channel },
    );
  });
  gateway.subscribe((notice) => getWindow()?.webContents.send(GATEWAY_IPC.notice, notice));
}
