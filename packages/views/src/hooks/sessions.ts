import { useCallback, useEffect, useRef, useState } from "react";
import {
  appSessionPrefix,
  appSessionTag,
  assistantSessionsForAgent,
  errorMessage,
  isAppSessionKey,
  type Session,
} from "@claw-apps/openclaw/gateway";
import { forgetAssistantSession } from "./assistant-context";
import { useApp } from "./gateway";

export function useSessions(agentId?: string) {
  const { id, gateway, status } = useApp();
  const connected = status.phase === "connected";
  const scope = status.phase !== "idle" && agentId ? `${status.url}|${agentId}` : "";
  const [result, setResult] = useState({
    scope: "",
    sessions: [] as Session[],
    assistantSessions: [] as Session[],
    error: "",
    canDelete: false,
  });
  const [deleted, setDeleted] = useState<{ scope: string; key: string }>();
  const activeScope = useRef("");
  const version = useRef(0);

  const refresh = useCallback(() => {
    if (!connected || !agentId || activeScope.current !== scope) return;
    const request = ++version.current;
    const query = { agentId, limit: 50, includeDerivedTitles: true };
    const input = { ...query, search: appSessionTag(id) };
    // 删除分两步完成。读取已归档的会话，让第二步失败后仍可从侧栏重试。
    const local = gateway
      .request("sessions.list", { ...input, archived: "all" })
      .then(({ sessions }) => ({ sessions, canDelete: true }))
      .catch(async (error) => {
        const message = errorMessage(error);
        if (!message.includes("invalid sessions.list params") || !message.includes("archived"))
          throw error;
        // 旧网关拒绝归档筛选时，保留原会话列表。
        const { sessions } = await gateway.request("sessions.list", input);
        return { sessions, canDelete: false };
      });
    // 微信可能使用不带通道名的主会话键，因此按 Agent 读取近期记录，再识别来源。
    void Promise.all([local, gateway.request("sessions.list", query)])
      .then(([{ sessions, canDelete }, channelHistory]) => {
        if (version.current !== request) return;
        const owned = (session: Session) => isAppSessionKey(session.key, id, agentId);
        setResult({
          scope,
          canDelete,
          sessions: sessions.filter(owned).sort(
            (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
          ),
          assistantSessions: assistantSessionsForAgent(channelHistory.sessions, id, agentId),
          error: "",
        });
      })
      .catch((error) => {
        if (version.current === request) {
          setResult((current) => ({
            scope,
            sessions: current.scope === scope ? current.sessions : [],
            assistantSessions: current.scope === scope ? current.assistantSessions : [],
            canDelete: current.scope === scope && current.canDelete,
            error: errorMessage(error),
          }));
        }
      });
  }, [agentId, connected, gateway, id, scope]);

  useEffect(() => {
    activeScope.current = scope;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current = true;
    const schedule = () => {
      if (!current || timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        refresh();
      }, 250);
    };
    const unsubscribe =
      connected && agentId
        ? gateway.subscribe(({ sessionChanged, gap }) => {
            if (
              gap ||
              (sessionChanged &&
                (!sessionChanged.key || sessionChanged.key.startsWith(`agent:${agentId}:`)))
            ) {
              schedule();
            }
          })
        : undefined;
    if (unsubscribe) {
      // 第一步，注册本地事件回调，再向网关订阅，接住页面打开期间的新消息。
      void gateway.request("sessions.subscribe", {}).then(schedule, () => {});
      window.addEventListener("focus", schedule);
    }
    // 第二步，读取已经保存的会话，即使网关版本较旧也能加载列表。
    refresh();
    return () => {
      current = false;
      clearTimeout(timer);
      unsubscribe?.();
      window.removeEventListener("focus", schedule);
      activeScope.current = "";
      version.current++;
    };
  }, [agentId, connected, gateway, refresh, scope]);

  async function remove(session: Session) {
    if (status.phase !== "connected" || !agentId) throw new Error("请连接网关后重试。");
    const prefix = appSessionPrefix(id, agentId);
    const sessionId = session.key.slice(prefix.length);
    if (!isAppSessionKey(session.key, id, agentId) || !session.sessionId) {
      throw new Error("会话已变更，请刷新列表后重试。");
    }
    const { url } = status;
    const input = { key: session.key, expectedSessionId: session.sessionId };
    try {
      // 第一步，先归档并停止该会话正在进行的任务。会话 ID 用于校验网关上的记录。
      if (session.archivedAt === undefined) {
        await gateway.request("sessions.patch", { ...input, archived: true });
      }
      const current = await gateway.getStatus();
      if (current.phase !== "connected" || current.url !== url) {
        throw new Error("网关连接已切换，请重新打开会话列表。");
      }
      // 第二步，用现有写权限删除已归档的会话，由网关清理历史记录。
      await gateway.request("sessions.delete", {
        ...input,
        archivedOnly: true,
        deleteTranscript: true,
      });
      forgetAssistantSession(id, url, agentId, sessionId);
      if (activeScope.current === scope) {
        setDeleted({ scope, key: session.key });
        setResult((current) => ({
          ...current,
          sessions: current.sessions.filter(({ key }) => key !== session.key),
        }));
      }
    } finally {
      if (activeScope.current === scope) refresh();
    }
  }

  // 切换 Agent 或网关时，左栏只显示当前范围内的历史。
  return {
    sessions: result.scope === scope ? result.sessions : [],
    assistantSessions: result.scope === scope ? result.assistantSessions : [],
    loading: connected && result.scope !== scope,
    error: result.scope === scope ? result.error : "",
    canDelete: result.scope === scope && result.canDelete,
    deletedKey: deleted?.scope === scope ? deleted.key : undefined,
    refresh,
    remove,
  };
}
