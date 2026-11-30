import type { FilePreview } from "@claw-apps/file-preview/contract";

// 资料页用会话内的产物标识请求保存或预览。网关下载凭据留在主进程。
export type LibraryReference = {
  sessionKey: string;
  kind: "attachment" | "file";
  id: string;
};

export type LibraryEntry = {
  reference: LibraryReference;
  name: string;
  sessionTitle: string;
  updatedAt?: number;
  sizeBytes?: number;
  mimeType?: string;
  downloadable: boolean;
};

export type LibraryPage = {
  entries: LibraryEntry[];
  nextOffset?: number;
  incomplete: boolean;
};

export type LibraryPreview = FilePreview;

export type LibraryDownload = ({ data: string } | { url: URL }) & {
  name?: string;
  mimeType?: string;
  sizeBytes?: number;
};

export interface DesktopLibrary {
  list(offset: number): Promise<LibraryPage>;
  listSession(sessionKey: string): Promise<LibraryPage>;
  preview(reference: LibraryReference): Promise<LibraryPreview>;
  save(reference: LibraryReference, name: string): Promise<boolean>;
}

export const DESKTOP_LIBRARY_IPC = {
  list: "desktop-library:list",
  session: "desktop-library:session",
  preview: "desktop-library:preview",
  save: "desktop-library:save",
} as const;
