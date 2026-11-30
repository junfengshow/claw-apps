// 预览内容可在主进程和页面之间传递，文件来源由调用方管理。
export type FilePreview =
  | { kind: "text" | "markdown" | "html"; text: string }
  | { kind: "image" | "pdf"; bytes: Uint8Array; mimeType: string }
  | { kind: "unavailable"; reason: "unsupported" | "too-large" | "encoding" };
