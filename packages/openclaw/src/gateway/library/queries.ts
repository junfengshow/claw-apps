import type { GatewayClient } from "@openclaw/gateway-client";
import { isAbsolute, relative, sep } from "node:path";
import { appSessionTag, isAppSessionKey } from "../conversations.ts";
import type { Session } from "../protocol.ts";
import type { LibraryDownload, LibraryEntry, LibraryPage, LibraryReference } from "./contract.ts";
import { isTaskPath } from "./task-path.ts";

type Client = Pick<GatewayClient, "request">;

type Artifact = {
  id: string;
  title: string;
  source?: string;
  mimeType?: string;
  sizeBytes?: number;
  download: { mode: "bytes" | "url" | "unsupported" };
};

type SessionFile = {
  path?: string;
  workspacePath?: string;
  name: string;
  kind: string;
  missing: boolean;
  size?: number;
  updatedAtMs?: number;
};

const pageSize = 10;

function sessionAgent(key: unknown, appId: string) {
  if (typeof key !== "string") return;
  const agentId = /^agent:([^:]+):/.exec(key)?.[1];
  return agentId && isAppSessionKey(key, appId, agentId) ? agentId : undefined;
}

function sessionTitle(session: Session) {
  return session.label || session.displayName || session.derivedTitle || session.title || "会话";
}

function readAttachments(gateway: Client, sessionKey: string, agentId: string) {
  return gateway.request<{ artifacts: Artifact[] }>("artifacts.list", {
    sessionKey,
    agentId,
    messageRole: "assistant",
  });
}

async function readTaskFiles(gateway: Client, sessionKey: string, agentId: string) {
  const { root, files } = await gateway.request<{ root?: string; files: SessionFile[] }>(
    "sessions.files.list",
    { sessionKey, agentId },
  );
  return files.flatMap((file) => {
    // 第一步，只收录网关确认存在且由会话写入的文件。
    const reportedPath = file.workspacePath ?? file.path;
    if (file.missing || file.kind !== "modified" || !reportedPath) return [];
    // 第二步，旧记录可能只有原始路径。用网关返回的根目录换算，工作区外的路径仍会被拒绝。
    const path =
      isAbsolute(reportedPath) && root && isAbsolute(root)
        ? relative(root, reportedPath).split(sep).join("/")
        : reportedPath;
    return isTaskPath(path) ? [{ ...file, path }] : [];
  });
}

async function readSessionLibrary(gateway: Client, session: Session, agentId: string) {
  const [attachments, files] = await Promise.allSettled([
    readAttachments(gateway, session.key, agentId),
    readTaskFiles(gateway, session.key, agentId),
  ]);
  const entries: LibraryEntry[] = [];
  const base = {
    sessionTitle: sessionTitle(session),
    updatedAt: session.updatedAt ?? undefined,
  };
  if (attachments.status === "fulfilled") {
    for (const artifact of attachments.value.artifacts) {
      // 外部预览图只是链接。保留网关登记的会话产物及其下载状态。
      if (artifact.source === "session-transcript-preview") continue;
      entries.push({
        ...base,
        reference: { kind: "attachment", sessionKey: session.key, id: artifact.id },
        name: artifact.title,
        mimeType: artifact.mimeType,
        sizeBytes: artifact.sizeBytes,
        downloadable: artifact.download.mode !== "unsupported",
      });
    }
  }
  if (files.status === "fulfilled") {
    for (const file of files.value) {
      entries.push({
        ...base,
        reference: { kind: "file", sessionKey: session.key, id: file.path },
        name: file.name,
        sizeBytes: file.size,
        updatedAt: file.updatedAtMs ?? base.updatedAt,
        downloadable: true,
      });
    }
  }
  return {
    entries,
    incomplete: attachments.status === "rejected" || files.status === "rejected",
  };
}

export async function listSessionLibrary(
  gateway: Client,
  appId: string,
  sessionKey: string,
): Promise<LibraryPage> {
  const agentId = sessionAgent(sessionKey, appId);
  if (!agentId) throw new Error("会话标识无效。");
  return readSessionLibrary(gateway, { key: sessionKey }, agentId);
}

export async function listLibrary(
  gateway: Client,
  appId: string,
  offset: number,
): Promise<LibraryPage> {
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("产物列表页码无效。");

  // 第一步，按当前应用的会话命名空间分页，避免扫入其他应用和通道会话。
  const { sessions } = await gateway.request<{ sessions: Session[] }>("sessions.list", {
    search: appSessionTag(appId),
    includeDerivedTitles: true,
    limit: pageSize,
    offset,
  });
  const sources = sessions.flatMap((session) => {
    const agentId = sessionAgent(session.key, appId);
    return agentId ? [{ session, agentId }] : [];
  });

  // 第二步，逐个会话读取助理附件和任务文件。单项失败时仍保留其余结果。
  const results = await Promise.all(
    sources.map(({ session, agentId }) => readSessionLibrary(gateway, session, agentId)),
  );

  return {
    entries: results.flatMap(({ entries }) => entries),
    nextOffset: sessions.length === pageSize ? offset + sessions.length : undefined,
    incomplete: results.some(({ incomplete }) => incomplete),
  };
}

export async function getLibraryDownload(
  gateway: Client,
  appId: string,
  reference: LibraryReference,
  gatewayUrl: string,
): Promise<LibraryDownload> {
  const agentId = sessionAgent(reference?.sessionKey, appId);
  if (
    !agentId ||
    typeof reference.id !== "string" ||
    !reference.id ||
    reference.id.length > 4096 ||
    (reference.kind !== "attachment" && !(reference.kind === "file" && isTaskPath(reference.id)))
  )
    throw new Error("产物标识无效。");
  const { sessionKey, id, kind } = reference;
  const scope = { sessionKey, agentId };
  let download: {
    url?: string;
    encoding?: string;
    data?: string;
    filename?: string;
    mimeType?: string;
    artifact?: Pick<Artifact, "title" | "mimeType" | "sizeBytes">;
  };
  let file: (SessionFile & { path: string }) | undefined;
  if (kind === "file") {
    // 下载前重新核对会话的文件记录，IPC 不能直接请求任意本机文件。
    const files = await readTaskFiles(gateway, sessionKey, agentId);
    file = files.find(({ path }) => path === id);
    if (!file) throw new Error("任务文件已不可用，请刷新资料页。");
    download = await gateway.request("sessions.files.download", { ...scope, path: id });
  } else {
    download = await gateway.request("artifacts.download", {
      ...scope,
      artifactId: id,
      messageRole: "assistant",
      transport: "http",
    });
  }
  const metadata = {
    name: download.artifact?.title ?? download.filename ?? file?.name,
    mimeType: download.artifact?.mimeType ?? download.mimeType,
    sizeBytes: download.artifact?.sizeBytes ?? file?.size,
  };
  if (download.encoding === "base64" && typeof download.data === "string") {
    return { data: download.data, ...metadata };
  }

  // 网关签发的下载地址必须指向当前本机网关的产物接口。
  const origin = new URL(gatewayUrl);
  origin.protocol = origin.protocol === "wss:" ? "https:" : "http:";
  const url = download.url && URL.parse(download.url, origin);
  if (
    !url ||
    url.origin !== origin.origin ||
    url.username ||
    url.password ||
    !/^\/api\/(?:artifacts\/download|chat\/media\/outgoing)\//.test(url.pathname)
  ) {
    throw new Error("网关未返回可保存的产物。");
  }
  return { url, ...metadata };
}
