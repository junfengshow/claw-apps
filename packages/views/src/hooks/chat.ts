import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, readChatMessages, readChatText, type ChatMessage } from "@claw-apps/openclaw";
import { useApp } from "./gateway";

interface Run {
  id: string;
  text: string;
}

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

export function useChat(sessionKey: string, refreshSessions: () => void) {
  const { gateway, status } = useApp();
  const connected = status.phase === "connected";
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const activeRun = useRef<Run | null>(null);
  const hasSession = useRef(false);
  const historyVersion = useRef(0);
  const runVersion = useRef(0);

  const updateRun = useCallback((next: Run | null) => {
    runVersion.current++;
    activeRun.current = next;
    setRun(next);
  }, []);

  const loadHistory = useCallback(async (restoreRun = false) => {
    const version = ++historyVersion.current;
    const observedRunVersion = runVersion.current;
    try {
      const history = await gateway.request("chat.history", { sessionKey, limit: 100 });
      if (historyVersion.current !== version) return;
      hasSession.current = Boolean(history.sessionId || history.messages.length);
      setMessages(readChatMessages(history.messages));
      // 读取历史期间可能已收到增量，只有回复没有变化时才恢复网关快照中的运行。
      if (restoreRun && runVersion.current === observedRunVersion) {
        const current = history.inFlightRun;
        updateRun(current?.runId ? { id: current.runId, text: current.text ?? "" } : null);
      }
    } catch (error) {
      if (historyVersion.current === version) setError(errorMessage(error));
    } finally {
      if (historyVersion.current === version) setLoading(false);
    }
  }, [gateway, sessionKey, updateRun]);

  useEffect(() => {
    if (!connected) return;
    const unsubscribe = gateway.subscribe(({ chat, gap }) => {
      if (gap) void loadHistory(true);
      if (!chat || chat.sessionKey !== sessionKey) return;
      const current = activeRun.current;

      if (chat.state === "delta") {
        if (current && current.id !== chat.runId) return;
        const previous = current?.text ?? "";
        const next = typeof chat.deltaText === "string"
          ? (chat.replace ? "" : previous) + chat.deltaText
          : readChatText(chat.message) || previous;
        updateRun({ id: chat.runId, text: next });
        return;
      }

      if (!current || current.id === chat.runId) {
        updateRun(null);
        const text = readChatText(chat.message) || current?.text || "";
        if (text.trim() && text.trim() !== "NO_REPLY" && current) {
          setMessages((items) => [...items, { role: "assistant", text }]);
        }
        if (chat.state === "error") setError(chat.errorMessage ?? "Agent 运行失败。");
      }
      void loadHistory();
      refreshSessions();
    });
    void loadHistory(true);
    return () => {
      unsubscribe();
      historyVersion.current++;
    };
  }, [connected, gateway, loadHistory, refreshSessions, sessionKey, updateRun]);

  async function send(text: string) {
    const readRun = () => activeRun.current;
    if (!connected || loading || readRun() || !text.trim()) return false;
    const message = text.trim();
    const idempotencyKey = crypto.randomUUID();

    // 第一步，发送前登记运行 ID，确保响应比 RPC 回执更早时也能接住流式事件。
    historyVersion.current++;
    setError("");
    updateRun({ id: idempotencyKey, text: "" });
    setMessages((items) => [...items, { role: "user", text: message }]);
    try {
      // 第二步，首次发送前保存展示标题。相同标题可以用于不同会话。
      if (!hasSession.current) {
        try {
          await gateway.request("sessions.create", { key: sessionKey, displayName: firstMessageTitle(message) });
          hasSession.current = true;
        } catch (error) {
          // 旧网关没有创建接口时，仍可用原有发送接口建立会话。
          if (!errorMessage(error).includes("unknown method: sessions.create")) throw error;
        }
        const current = await gateway.getStatus();
        if (current.phase !== "connected" || current.url !== status.url) {
          throw new Error("网关连接已切换，请重新发送。");
        }
      }

      const accepted = await gateway.request("chat.send", { sessionKey, message, idempotencyKey });
      hasSession.current = true;
      // 第三步，只更新本次尚未结束的运行。最终状态与历史由网关事件同步。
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
      if (hasSession.current) refreshSessions();
      return false;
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

  return { messages, run, loading, error, send, abort };
}
