import { app, dialog, type BrowserWindow } from "electron";
import { createWriteStream } from "node:fs";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { readFilePreview } from "@claw-apps/file-preview/read";
import type { LibraryDownload, LibraryPage, LibraryReference } from "@claw-apps/openclaw/gateway";

export type DesktopLibrarySource = {
  list(offset: number): Promise<LibraryPage>;
  listSession(sessionKey: string): Promise<LibraryPage>;
  download(reference: LibraryReference): Promise<LibraryDownload>;
};

async function fetchLibraryDownload(url: URL, timeoutMs: number) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => {
    throw new Error("无法从本机网关下载产物，请重试。");
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error("网关中的产物已不可用，请刷新资料页。");
  }
  const size = response.headers.get("content-length");
  return { body: response.body, sizeBytes: size === null ? undefined : Number(size) };
}

export function readLibraryPreview(download: LibraryDownload) {
  if ("data" in download) {
    const { data, ...metadata } = download;
    return readFilePreview({ ...metadata, base64: data });
  }
  // 只在读取时打开网关下载地址，由主进程处理超时和下载错误。
  const { url, ...metadata } = download;
  return readFilePreview({ ...metadata, open: () => fetchLibraryDownload(url, 30_000) });
}

export async function saveLibraryFile(
  window: BrowserWindow,
  library: DesktopLibrarySource,
  reference: LibraryReference,
  name: string,
) {
  if (typeof name !== "string") throw new Error("产物名称无效。");
  const filename = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .slice(0, 180)
    .trim()
    .replace(/[. ]+$/, "");

  // 第一步，由用户选择副本位置。取消时不申请下载权限，也不写本机文件。
  const { canceled, filePath } = await dialog.showSaveDialog(window, {
    title: "保存产物",
    defaultPath: join(app.getPath("downloads"), filename || "任务产物"),
    buttonLabel: "保存",
  });
  if (canceled || !filePath) return false;

  // 第二步，按会话重新获取短期下载授权。临时文件写完后才发布，失败不留下半个副本。
  const download = await library.download(reference);
  const temporary = await mkdtemp(join(dirname(filePath), ".claw-library-"));
  const staged = join(temporary, "download");
  try {
    if ("url" in download) {
      const { body } = await fetchLibraryDownload(download.url, 120_000);
      await pipeline(
        body as ReadableStream<Uint8Array>,
        createWriteStream(staged, { mode: 0o600 }),
      );
    } else {
      await writeFile(staged, Buffer.from(download.data, "base64"), { mode: 0o600 });
    }
    await rename(staged, filePath);
    return true;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
