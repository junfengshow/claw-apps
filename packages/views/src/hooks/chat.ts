import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatDraft, DraftAttachment } from "@claw-apps/chat-composer";
import {
  errorMessage, readChatAttachments, readChatMessages, readChatText, readHistoricalTaskFileNames,
  type ChatAttachment, type ChatHistory, type ChatMessage, type SessionSettings, type SessionSettingsPatch,
} from "@claw-apps/openclaw/gateway";
import { useApp } from "./gateway";

interface Run {
  id: string;
  text: string;
  attachments?: string[];
  local?: boolean;
}

type TranscriptMessage = ChatMessage & { runId?: string };

const sessionTitleLength = 20;
const characters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function firstMessageTitle(message: string) {
  let count = 0;
  // 按用户看到的字符截取，保留完整的组合字符和 emoji。
  for (const { index } of characters.segment(message)) {
    if (count === sessionTitleLength) return message.slice(0, index).trimEnd();
    count++;
  }
  return message;
}

function modelRef(model?: string, provider?: string) {
  return model && provider ? `${provider}/${model}` : model;
}

function mergeAttachments(previous?: string[], next?: string[]) {
  return [...new Set([...(previous ?? []), ...(next ?? [])])];
}

function readSessionSettings(info: ChatHistory["sessionInfo"]): SessionSettings {
  return {
    model: info?.modelOverrideSource && info.modelOverrideSource !== "default"
      ? modelRef(info.model, info.modelProvider)
      : null,
    permissionMode: info?.permissionMode ?? null,
    toolOverrides: info?.toolOverrides ?? null,
  };
}

async function encodeAttachment({ file, origin }: DraftAttachment): Promise<ChatAttachment> {
  const content = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1]);
    reader.onerror = () => reject(new Error(`无法读取附件「${file.name}」。`));
    reader.readAsDataURL(file);
  });
  const mimeType = file.type || "application/octet-stream";
  return { type: mimeType.startsWith("image/") ? "image" : "file", fileName: file.name,
    mimeType, content, origin, sizeBytes: file.size };
}

export function useChat(sessionKey: string, refreshSessions: () => void, syncChannelMessages = false) {
  const { gateway, library, status } = useApp();
  const connected = status.phase === "connected";
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [historicalFiles, setHistoricalFiles] = useState<string[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [session, setSession] = useState<{ id?: string; settings: SessionSettings; defaultModel?: string;
    goal?: NonNullable<ChatHistory["sessionInfo"]>["goal"] }>({ settings: {} });
  const sessionInfo = useRef(session);
  const activeRun = useRef<Run | null>(null);
  const materialized = useRef(false);
  const preparing = useRef(false);
  const historyVersion = useRef(0);
  const runVersion = useRef(0);

  const updateRun = useCallback((next: Run | null) => {
    runVersion.current++;
    activeRun.current = next;
    setRun(next);
  }, []);

  const updateSession = useCallback((next: typeof session) => {
    sessionInfo.current = next;
    setSession(next);
  }, []);

  const loadHistory = useCallback(async (restoreRun = false) => {
    const version = ++historyVersion.current;
    const observedRunVersion = runVersion.current;
    try {
      const history = await gateway.request("chat.history", { sessionKey, limit: 100 });
      if (historyVersion.current !== version) return;
      materialized.current = Boolean(history.sessionId || history.messages.length);
      if (library) setHistoricalFiles(readHistoricalTaskFileNames(history.messages));
      updateSession({
        id: history.sessionId,
        settings: readSessionSettings(history.sessionInfo),
        defaultModel: modelRef(history.defaults?.model, history.defaults?.modelProvider),
        goal: history.sessionInfo?.goal,
      });
      setMessages((items) => {
        const stored: TranscriptMessage[] = readChatMessages(history.messages);
        const latest = items.at(-1);
        const saved = stored.at(-1);
        // 历史确认了同一条回复时沿用运行 ID，让正在显示的文字继续打完。
        if (latest?.runId && saved?.role === "assistant" &&
          (saved.text === latest.text || (!latest.text && latest.attachments?.some(
            (file) => saved.attachments?.includes(file),
          )))) {
          stored[stored.length - 1] = {
            ...saved,
            runId: latest.runId,
            attachments: mergeAttachments(latest.attachments, saved.attachments),
          };
        } else if (latest?.runId && latest.attachments?.length && saved?.role !== "assistant") {
          // 附件可能先于历史投影到达，保留刚显示的文件回复。
          stored.push(latest);
        }
        return stored;
      });
      // 读取历史期间可能已收到增量，只有回复没有变化时才恢复网关快照中的运行。
      if (restoreRun && runVersion.current === observedRunVersion) {
        const current = history.inFlightRun;
        updateRun(current?.runId ? {
          id: current.runId,
          text: current.text ?? "",
          attachments: activeRun.current?.id === current.runId ? activeRun.current.attachments : undefined,
          local: activeRun.current?.id === current.runId && activeRun.current.local,
        } : null);
      }
    } catch (error) {
      if (historyVersion.current === version) setError(errorMessage(error));
    } finally {
      if (historyVersion.current === version) setLoading(false);
    }
  }, [gateway, library, sessionKey, updateRun, updateSession]);

  useEffect(() => {
    if (!connected) return;
    let historyRefresh: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = gateway.subscribe(({ chat, gap, sessionChanged }) => {
      if (gap) void loadHistory(true);
      if (syncChannelMessages && sessionChanged?.key === sessionKey && !historyRefresh) {
        // 微信消息从网关历史同步。应用正在发送时，等本次回复结束再读取，保留输入回显。
        historyRefresh = setTimeout(() => {
          historyRefresh = undefined;
          if (!activeRun.current?.local) void loadHistory(true);
        }, 250);
      }
      if (!chat || chat.sessionKey !== sessionKey) return;
      const current = activeRun.current;
      if (syncChannelMessages && current?.local && current.id !== chat.runId) return;

      if (chat.state === "delta") {
        if (current && current.id !== chat.runId) return;
        const previous = current?.text ?? "";
        const incoming = readChatAttachments(chat.message);
        const snapshot = readChatText(chat.message);
        // 完整快照已包含本次增量。只有没有快照时，才拼接增量或按替换标记重置正文。
        const next = chat.message != null
          ? snapshot || (incoming.length && !chat.replace ? previous : "")
          : (chat.replace ? "" : previous) + (chat.deltaText ?? "");
        updateRun({
          ...current, id: chat.runId, text: next,
          attachments: mergeAttachments(current?.attachments, incoming),
        });
        return;
      }

      if (!current || current.id === chat.runId) {
        updateRun(null);
        let text = readChatText(chat.message) || current?.text || "";
        if (text.trim() === "NO_REPLY") text = "";
        const attachments = mergeAttachments(current?.attachments, readChatAttachments(chat.message));
        if ((current && text.trim()) || attachments.length) {
          // 正常完成时沿用流式消息的 ID，即使网关只发了最终正文，也能逐步显示。
          setMessages((items) => {
            const reply = {
              role: "assistant" as const, text, attachments,
              runId: chat.state === "final" ? chat.runId : undefined,
            };
            return items.at(-1)?.runId === chat.runId ? items : [...items, reply];
          });
        }
        if (chat.state === "error") setError(chat.errorMessage ?? "Agent 运行失败。");
      }
      void loadHistory();
      refreshSessions();
    });
    void loadHistory(true);
    return () => {
      clearTimeout(historyRefresh);
      unsubscribe();
      historyVersion.current++;
    };
  }, [connected, gateway, loadHistory, refreshSessions, sessionKey, syncChannelMessages, updateRun]);

  async function send(draft: ChatDraft, prepareText?: (text: string) => string) {
    const readRun = () => activeRun.current;
    const draftText = draft.text.trim();
    const text = draft.goal ? draftText.normalize("NFC") : draftText;
    if (!connected || loading || preparing.current || readRun() || (!text && (draft.goal || !draft.files.length))) {
      return false;
    }
    // 任务选项只补充发送给网关的首条普通消息，会话标题仍取自用户草稿或附件。
    const message = draft.goal ? text : prepareText?.(text) ?? text;
    const idempotencyKey = crypto.randomUUID();
    preparing.current = true;

    setError("");
    try {
      // 第一步，先读取本地文件，读取失败时不创建会话，也不修改会话设置。
      const attachments = await Promise.all(draft.files.map(encodeAttachment));
      const previous = sessionInfo.current;
      const patch: SessionSettings = { ...draft.settings };
      if (Object.keys(draft.connectors).length) {
        patch.toolOverrides = {
          ...previous.settings.toolOverrides,
          mcpServers: { ...previous.settings.toolOverrides?.mcpServers, ...draft.connectors },
        };
      }
      const hasSettings = Object.keys(patch).length > 0;
      const ensureConnection = async () => {
        const current = await gateway.getStatus();
        if (current.phase !== "connected" || current.url !== status.url) {
          throw new Error("网关连接已切换，请重新发送。");
        }
      };
      await ensureConnection();
      if (readRun()) throw new Error("会话正在生成回复，请稍后发送。");

      // 第二步，新会话创建时附带设置。已有会话用当前 ID 更新，连接器变更保留其他工具配置。
      let sessionId = previous.id;
      if (!syncChannelMessages && !materialized.current) {
        try {
          const created = await gateway.request("sessions.create", {
            key: sessionKey,
            displayName: firstMessageTitle(text || attachments[0]?.fileName || "新会话"),
            ...(patch.model ? { model: patch.model } : {}),
            ...(patch.permissionMode ? { permissionMode: patch.permissionMode } : {}),
            ...(patch.toolOverrides ? { toolOverrides: patch.toolOverrides } : {}),
          });
          sessionId = created.sessionId;
          materialized.current = true;
        } catch (error) {
          // 旧网关可以用原发送接口建立普通会话。显式设置需要网关确认生效。
          if (hasSettings || !errorMessage(error).includes("unknown method: sessions.create")) throw error;
        }
      } else if (hasSettings) {
        if (!sessionId) throw new Error("无法识别当前会话，请刷新后重试。");
        const input: SessionSettingsPatch = { key: sessionKey, expectedSessionId: sessionId, ...patch };
        if (patch.toolOverrides) input.expectedToolOverrides = previous.settings.toolOverrides ?? null;
        for (const wait of [250, 500, 0]) {
          try {
            await gateway.request("sessions.patch", input);
            break;
          } catch (error) {
            // 最终消息可能先于运行资源释放到达，短暂等候后重试权限变更。
            if (!wait || !errorMessage(error).includes("cannot apply permissions while active")) throw error;
            await new Promise((resolve) => setTimeout(resolve, wait));
            await ensureConnection();
          }
        }
      }
      if (hasSettings || sessionId !== previous.id) {
        updateSession({ ...previous, id: sessionId, settings: { ...previous.settings, ...patch } });
      }
      await ensureConnection();
      if (readRun()) throw new Error("会话正在生成回复，请稍后发送。");

      // 第三步，先登记运行再发送，接住比 RPC 回执更早到达的增量。助理页的回复也留在应用内。
      historyVersion.current++;
      updateRun({ id: idempotencyKey, text: "", local: true });
      setMessages((items) => [...items, { role: "user", text: message, attachments: attachments.map(({ fileName }) => fileName) }]);
      const accepted = await gateway.request("chat.send", {
        sessionKey, message, idempotencyKey, deliver: false,
        ...(hasSettings && sessionId ? { sessionId } : {}),
        ...(attachments.length ? { attachments } : {}),
        ...(draft.goal ? { intent: { kind: "session-goal-start", version: 1, issuedAtMs: Date.now() } } : {}),
        ...(patch.permissionMode !== undefined ? { expectedPermissionMode: patch.permissionMode } : {}),
        ...(patch.toolOverrides ? { expectedToolOverrides: patch.toolOverrides } : {}),
      });
      materialized.current = true;
      // 最终状态由网关事件同步，只更新尚未结束的本次运行。
      const current = readRun();
      if (current?.id === idempotencyKey && accepted.runId !== idempotencyKey) {
        updateRun({ ...current, id: accepted.runId });
      }
      refreshSessions();
      return true;
    } catch (error) {
      if (readRun()?.id === idempotencyKey) updateRun(null);
      setError(errorMessage(error));
      void loadHistory();
      if (materialized.current) refreshSessions();
      return false;
    } finally {
      preparing.current = false;
    }
  }

  async function abort() {
    const current = activeRun.current;
    if (!current) return;
    try {
      const result = await gateway.request("chat.abort", { sessionKey, runId: current.id });
      if (!result.aborted) void loadHistory(true);
    } catch (error) {
      setError(errorMessage(error));
    }
  }

  return { messages, historicalFiles, run, loading, error, session, send, abort };
}
