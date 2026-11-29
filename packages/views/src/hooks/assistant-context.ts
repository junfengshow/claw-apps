import { useCallback, useEffect, useState } from "react";
import { isAppSessionId } from "@claw-apps/openclaw/gateway";
import { useApp } from "./gateway";

const HOUR_MS = 3_600_000;
const MAX_TIMEOUT_MS = 2 ** 31 - 1;
const DEFAULT_IDLE_HOURS = 6;
type AssistantIdleSettings = { enabled: boolean; hours: number };
type AssistantContext = { sessionId: string; lastUsedAt: number };

function readStorage(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeStorage(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* 存储不可用时保留当前页面的状态。 */ }
}

export function isAssistantIdleHours(value: unknown): value is number {
  return typeof value === "number" && value > 0 && Number.isFinite(value * HOUR_MS);
}

export function useAssistantIdleSettings() {
  const { id } = useApp();
  const key = `claw-apps:${id}:assistant-idle`;
  const [settings, setSettings] = useState<AssistantIdleSettings>(() => {
    try {
      const saved = JSON.parse(readStorage(key) ?? "null") as Partial<AssistantIdleSettings> | null;
      if (typeof saved?.enabled === "boolean" && isAssistantIdleHours(saved.hours)) {
        return { enabled: saved.enabled, hours: saved.hours };
      }
    } catch { /* 无效设置回退到旧版记录。 */ }

    // 旧版用分钟保存时长，0 表示关闭。迁移时保留用户已选的开关和时长。
    const hours = Number(readStorage(`${key}-minutes`)) / 60;
    return isAssistantIdleHours(hours) ? { enabled: true, hours } : { enabled: false, hours: DEFAULT_IDLE_HOURS };
  });

  function save(next: AssistantIdleSettings) {
    setSettings(next);
    writeStorage(key, JSON.stringify(next));
  }
  return { settings, save };
}

function newContext(): AssistantContext {
  return { sessionId: crypto.randomUUID(), lastUsedAt: 0 };
}

function readSavedContext(key: string): AssistantContext | undefined {
  const stored = readStorage(key);
  if (stored) {
    try {
      const context = JSON.parse(stored) as AssistantContext | null;
      if (context && typeof context.sessionId === "string" && isAppSessionId(context.sessionId)
        && Number.isFinite(context.lastUsedAt) && context.lastUsedAt >= 0) return context;
    } catch { /* 已失效的记录使用新会话。 */ }
  }
}

function assistantContextKey(id: string, url: string, agentId: string) {
  return `claw-apps:${id}:assistant:${encodeURIComponent(url)}:${encodeURIComponent(agentId)}`;
}

export function forgetAssistantSession(id: string, url: string, agentId: string, sessionId: string) {
  const key = assistantContextKey(id, url, agentId);
  if (readSavedContext(key)?.sessionId !== sessionId) return;
  try { localStorage.removeItem(key); } catch { /* 存储不可用时仍可切换当前页面的会话。 */ }
}

export function useAssistantContext(agentId: string) {
  const { id, status } = useApp();
  const url = status.phase === "idle" ? "" : status.url;
  const key = assistantContextKey(id, url, agentId);
  const { settings: { enabled, hours } } = useAssistantIdleSettings();
  const [context, setContext] = useState(() => readSavedContext(key) ?? newContext());
  const [busy, setBusy] = useState(true);
  const { sessionId, lastUsedAt } = context;

  useEffect(() => { writeStorage(key, JSON.stringify(context)); }, [context, key]);

  const reset = useCallback(() => {
    setBusy(true);
    setContext(newContext());
  }, []);

  const markUsed = useCallback(() => {
    setContext((current) => current.sessionId === sessionId ? { ...current, lastUsedAt: Date.now() } : current);
  }, [sessionId]);

  useEffect(() => {
    // 条件 1，开启闲置切换并且有对话。条件 2，网关已连接，会话已加载且没有草稿或运行。
    if (!enabled || !lastUsedAt || busy || status.phase !== "connected") return;
    const deadline = lastUsedAt + hours * HOUR_MS;
    let timer: ReturnType<typeof setTimeout>;

    // 定时器分段等待长时长，到期后使用新会话键，旧会话仍保存在最近会话中。
    function scheduleReset() {
      timer = setTimeout(() => {
        if (Date.now() >= deadline) reset();
        else scheduleReset();
      }, Math.max(0, Math.min(deadline - Date.now(), MAX_TIMEOUT_MS)));
    }
    scheduleReset();
    return () => clearTimeout(timer);
  }, [busy, enabled, hours, lastUsedAt, reset, status.phase]);

  return { sessionId, busy, setBusy, reset, markUsed };
}
