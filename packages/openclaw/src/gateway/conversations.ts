import type { ChatMessage, Session } from "./protocol.ts";

// 会话按应用和 Agent 隔离，聊天历史统一转换为页面使用的消息格式。
export function appSessionTag(appId: string) {
  return `claw-${appId.toLowerCase()}:`;
}

export function appSessionPrefix(appId: string, agentId: string) {
  return `agent:${agentId}:${appSessionTag(appId)}`;
}

export function isAppSessionId(value: string) {
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}

export function isAppSessionKey(key: string, appId: string, agentId: string) {
  const prefix = appSessionPrefix(appId, agentId);
  return key.startsWith(prefix) && isAppSessionId(key.slice(prefix.length));
}

const weChatChannels = new Set(["openclaw-weixin", "weixin", "wechat"]);

export function isWeChatSession(session: Session) {
  // 共享主会话的键没有通道名，用网关记录的来源判断微信会话。
  return /^agent:[^:]+:direct:[^:]+@im\.wechat$/i.test(session.key) || [
    session.origin?.provider, session.origin?.surface, session.channel,
    session.deliveryContext?.channel, session.lastChannel, session.key.split(":")[2],
  ].some((channel) => channel && weChatChannels.has(channel));
}

export function assistantSessionsForAgent(sessions: Session[], appId: string, agentId: string) {
  const prefix = `agent:${agentId}:`;
  const mainKey = prefix + "main";
  // 应用发消息后，网关可能更新来源。主会话仍属于同一助理，两端按原键继续打开。
  return sessions
    .filter((session) => session.key.startsWith(prefix) && !isAppSessionKey(session.key, appId, agentId)
      && (session.key === mainKey || isWeChatSession(session)))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

export function readChatText(message: unknown): string {
  if (!message || typeof message !== "object") return "";
  const { content, text } = message as { content?: unknown; text?: unknown };
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .flatMap((part) =>
        part?.type === "text" && typeof part.text === "string" ? [part.text] : [],
      )
      .join("\n");
  }
  return typeof text === "string" ? text : "";
}

export function readChatAttachments(message: unknown): string[] {
  const { content, __openclaw } = (message ?? {}) as {
    content?: unknown;
    __openclaw?: { media?: unknown };
  };
  // 媒体可能随历史元数据返回，也可能直接出现在流式消息的内容块里。
  const readNames = (items: unknown, key: "kind" | "type") => Array.isArray(items)
    ? items.flatMap((item) => {
        if (!item) return [];
        const kind = item[key];
        const fallback = kind === "image" ? "图片" : kind === "audio" ? "音频"
          : kind === "video" ? "视频" : kind === "file" || kind === "document" ? "文件" : "";
        if (key === "type" && !fallback) return [];
        const name = [item.fileName, item.filename, item.name, item.title].find(
          (value) => typeof value === "string" && value.trim(),
        );
        return name ? [name] : fallback ? [fallback] : [];
      })
    : [];
  const mediaNames = readNames(__openclaw?.media, "kind");
  // 历史媒体元数据通常带完整文件名，内容块在缺少元数据时补位。
  return [...new Set(mediaNames.length ? mediaNames : readNames(content, "type"))];
}

export function readChatMessages(messages: unknown[]): ChatMessage[] {
  return messages.flatMap((message) => {
    const role = (message as { role?: unknown } | null)?.role;
    if (role !== "user" && role !== "assistant") return [];
    let text = readChatText(message);
    if (role === "assistant" && text.trim() === "NO_REPLY") text = "";
    const attachments = readChatAttachments(message);
    if (text.trim() || attachments.length) {
      return [{ role, text, ...(attachments.length ? { attachments } : {}) }];
    }
    return [];
  });
}
