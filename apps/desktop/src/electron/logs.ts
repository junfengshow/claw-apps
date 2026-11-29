import { readDesktopLogs, type DesktopLogEntry } from "@claw-apps/desktop-logger/reader";
import { isLogLevel, isLogScope, type LogWriter } from "@claw-apps/desktop-logger/contract";
import { BrowserWindow, ipcMain } from "electron";
import { DESKTOP_LOGS_HASH, DESKTOP_LOGS_IPC, type DesktopLogPage } from "../shared/desktop-logs";
import { observeRenderer, safeErrorType } from "./diagnostics";
import { checkDesktopSender } from "./ipc";
import { macInsetTitleBar } from "./window-chrome";

const PAGE_SIZE = 50;

export function registerDesktopLogs({
  rendererUrl,
  getWindow,
  preload,
  filePath,
  clearLogs,
  write,
}: {
  rendererUrl: string;
  getWindow: () => BrowserWindow | undefined;
  preload: string;
  filePath: string;
  clearLogs: () => void;
  write: LogWriter;
}) {
  const detailsUrl = new URL(DESKTOP_LOGS_HASH, rendererUrl).href;
  let detailsWindow: BrowserWindow | undefined;
  let snapshot: Promise<DesktopLogEntry[]> | undefined;

  ipcMain.handle(DESKTOP_LOGS_IPC.summary, async (event) => {
    checkDesktopSender(event, getWindow(), rendererUrl);
    const [entry] = await readDesktopLogs(filePath, 1);
    return entry ? { time: entry.time, event: entry.event, scope: entry.scope } : null;
  });

  ipcMain.on(DESKTOP_LOGS_IPC.rendererError, (event, kind: unknown, errorType: unknown) => {
    if (kind !== "script_error" && kind !== "unhandled_rejection") return;
    const isDetail = event.sender === detailsWindow?.webContents;
    try {
      checkDesktopSender(
        event,
        isDetail ? detailsWindow : getWindow(),
        isDetail ? detailsUrl : rendererUrl,
      );
    } catch {
      return;
    }
    write("renderer", "error", kind, {
      window: isDetail ? "logs" : "workspace",
      errorType: safeErrorType(errorType),
    });
  });

  ipcMain.handle(DESKTOP_LOGS_IPC.openDetails, async (event) => {
    const parent = getWindow();
    checkDesktopSender(event, parent, rendererUrl);
    if (detailsWindow) {
      if (detailsWindow.isMinimized()) detailsWindow.restore();
      detailsWindow.focus();
      return;
    }

    // 第一步，准备独立的日志窗口，注册退出清理，再加载指定的本机页面。
    const next = new BrowserWindow({
      title: "日志详情",
      width: 920,
      height: 680,
      minWidth: 560,
      minHeight: 440,
      parent,
      show: false,
      ...(process.platform === "darwin"
        ? macInsetTitleBar
        : { titleBarStyle: "hidden", titleBarOverlay: true }),
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    detailsWindow = next;
    observeRenderer(next.webContents, "logs", write);
    next.once("closed", () => {
      detailsWindow = undefined;
      snapshot = undefined;
    });
    next.webContents.on("will-navigate", (navigation) => navigation.preventDefault());
    next.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

    // 第二步，页面加载完成后显示窗口。失败时回收窗口，允许从设置页重试。
    try {
      await next.loadURL(detailsUrl);
      next.show();
    } catch {
      if (!next.isDestroyed()) next.destroy();
      throw new Error("无法打开日志详情。");
    }
  });

  ipcMain.handle(
    DESKTOP_LOGS_IPC.page,
    async (
      event,
      page: number,
      refresh = false,
      source: unknown = "all",
      level: unknown = "all",
    ): Promise<DesktopLogPage> => {
      checkDesktopSender(event, detailsWindow, detailsUrl);
      if (!Number.isSafeInteger(page) || page < 0) throw new Error("日志页码无效。");
      if (source !== "all" && !isLogScope(source)) throw new Error("日志来源无效。");
      if (level !== "all" && !isLogLevel(level)) throw new Error("日志级别无效。");

      // 翻页共用快照，避免新写入和轮转导致日志跨页重复或遗漏。
      if (refresh === true || !snapshot) {
        const current = readDesktopLogs(filePath);
        snapshot = current;
        void current.catch(() => {
          if (snapshot === current) snapshot = undefined;
        });
      }
      const entries = await snapshot;
      const records = entries.filter(
        (entry) =>
          (source === "all" || entry.scope === source) &&
          (level === "all" || entry.level === level),
      );
      const currentPage = Math.min(page, Math.max(0, Math.ceil(records.length / PAGE_SIZE) - 1));
      return {
        entries: records.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE),
        total: records.length,
        page: currentPage,
        pageSize: PAGE_SIZE,
      };
    },
  );

  ipcMain.handle(DESKTOP_LOGS_IPC.clear, (event) => {
    checkDesktopSender(event, detailsWindow, detailsUrl);
    try {
      clearLogs();
    } finally {
      // 清空可能只完成其中一个文件，失败后也要重新读取两处显示的日志。
      snapshot = undefined;
      getWindow()?.webContents.send(DESKTOP_LOGS_IPC.changed);
    }
  });
}
