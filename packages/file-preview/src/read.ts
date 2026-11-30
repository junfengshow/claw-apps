import { Buffer } from "node:buffer";
import type { FilePreview } from "./contract.ts";

export type FilePreviewSource = {
  name?: string;
  mimeType?: string;
  sizeBytes?: number;
} & (
  | { base64: string }
  | { open: () => Promise<{ body: ReadableStream<Uint8Array>; sizeBytes?: number }> }
);

const MiB = 1024 * 1024;
const imageTypes = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
};
const imageMimes = new Set(Object.values(imageTypes));
const textExtensions = new Set([
  "txt",
  "log",
  "csv",
  "tsv",
  "json",
  "xml",
  "yaml",
  "yml",
  "ini",
  "toml",
  "css",
  "js",
  "jsx",
  "ts",
  "tsx",
  "py",
  "sh",
  "sql",
]);

function previewFormat({ name, mimeType }: FilePreviewSource) {
  const extension = name?.split(".").at(-1)?.toLowerCase() ?? "";
  const mime = mimeType?.split(";")[0].trim().toLowerCase() ?? "";
  if (mime === "application/pdf" || extension === "pdf") {
    return { kind: "pdf", mimeType: "application/pdf", limit: 20 * MiB } as const;
  }
  const image = imageMimes.has(mime)
    ? mime
    : Object.hasOwn(imageTypes, extension)
      ? imageTypes[extension as keyof typeof imageTypes]
      : "";
  if (image) return { kind: "image", mimeType: image, limit: 12 * MiB } as const;
  if (
    mime === "text/html" ||
    mime === "application/xhtml+xml" ||
    ["html", "htm"].includes(extension)
  ) {
    return { kind: "html", limit: MiB } as const;
  }
  if (mime === "text/markdown" || ["md", "markdown"].includes(extension)) {
    return { kind: "markdown", limit: MiB } as const;
  }
  if (
    mime.startsWith("text/") ||
    ["application/json", "application/xml"].includes(mime) ||
    textExtensions.has(extension)
  ) {
    return { kind: "text", limit: MiB } as const;
  }
}

async function readPreviewBytes(source: FilePreviewSource, limit: number) {
  if (source.sizeBytes !== undefined && source.sizeBytes > limit) return;
  if ("base64" in source) {
    if (Buffer.byteLength(source.base64, "base64") > limit) return;
    return Buffer.from(source.base64, "base64");
  }

  const { body, sizeBytes } = await source.open();
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (sizeBytes !== undefined && sizeBytes > limit) return;
    for (;;) {
      const part = await reader.read();
      if (part.done) return Buffer.concat(chunks, size);
      size += part.value.byteLength;
      // 即使缺少长度头，也按实收字节限制预览体积。
      if (size > limit) return;
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function readFilePreview(source: FilePreviewSource): Promise<FilePreview> {
  // 第一步，按文件信息选择渲染方式和上限，跳过不支持的文件。
  const format = previewFormat(source);
  if (!format) return { kind: "unavailable", reason: "unsupported" };
  const bytes = await readPreviewBytes(source, format.limit);
  if (!bytes) return { kind: "unavailable", reason: "too-large" };

  // 第二步，返回适合直接渲染的文本或字节。
  if (format.kind === "image" || format.kind === "pdf") {
    return { kind: format.kind, bytes: new Uint8Array(bytes), mimeType: format.mimeType };
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (text.includes("\0")) return { kind: "unavailable", reason: "encoding" };
    return { kind: format.kind, text };
  } catch {
    return { kind: "unavailable", reason: "encoding" };
  }
}
