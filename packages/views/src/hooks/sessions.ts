import { useCallback, useEffect, useRef, useState } from "react";
import {
  appSessionPrefix,
  appSessionTag,
  assistantSessionsForAgent,
  errorMessage,
  isAppSessionKey,
  type GatewayAdapter,
  type Session,
} from "@claw-apps/openclaw/gateway";
import { forgetAssistantSession } from "./assistant-context";
import { useApp } from "./gateway";

const emptySessions = {
  sessions: [] as Session[],
  assistantSessions: [] as Session[],
  error: "",
  assistantError: "",
  canDelete: false,
};

type AgentSessions = typeof emptySessions;
type SessionCache = { scope: string; byAgent: Map<string, AgentSessions> };

async function readTaskSessions(gateway: GatewayAdapter, appId: string, agentId: string) {
  const query = { agentId, limit: 50, includeDerivedTitles: true, search: appSessionTag(appId) };
  // 删除分两步完成。读取已归档的会话，让第二步失败后仍可从侧栏重试。
  const { sessions, canDelete } = await gateway
    .request("sessions.list", { ...query, archived: "all" })
    .then(({ sessions }) => ({ sessions, canDelete: true }))
    .catch(async (error) => {
      const message = errorMessage(error);
      if (!message.includes("invalid sessions.list params") || !message.includes("archived"))
        throw error;
      // 旧网关拒绝归档筛选时，沿用原会话列表。
      const { sessions } = await gateway.request("sessions.list", query);
      return { sessions, canDelete: false };
    });
  return {
    sessions: sessions
      .filter(({ key }) => isAppSessionKey(key, appId, agentId))
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)),
    canDelete,
  };
}

export function useSessions(agentIds: readonly string[]) {
  const { id, gateway, status } = useApp();
  const connected = status.phase === "connected";
  const scope = status.phase === "idle" ? "" : JSON.stringify([id, status.url]);
  const [cache, setCache] = useState<SessionCache>();
  const [deleted, setDeleted] = useState<{ scope: string; key: string }>();
  const active = useRef<{ scope: string; refresh: (agentId: string) => void }>(undefined);

  useEffect(() => {
    if (!connected || !agentIds.length) return;

    const knownAgents = new Set(agentIds);
    const versions = new Map<string, number>();
    const queued = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reading = { scope, refresh };
    active.current = reading;

    function refresh(agentId: string) {
      if (active.current !== reading || !knownAgents.has(agentId)) return;
      const version = (versions.get(agentId) ?? 0) + 1;
      versions.set(agentId, version);
      // 微信可能共用 Agent 的主会话键，因此单独读近期记录，再识别通道来源。
      const channelQuery = { agentId, limit: 50, includeDerivedTitles: true };
      void Promise.allSettled([
        readTaskSessions(gateway, id, agentId),
        gateway
          .request("sessions.list", channelQuery)
          .then(({ sessions }) => assistantSessionsForAgent(sessions, id, agentId)),
      ]).then(([tasks, channels]) => {
        setCache((current) => {
          // 同一个 Agent 只接收最近一次请求的结果，其它分组继续保留各自的缓存。
          if (active.current !== reading || versions.get(agentId) !== version) return current;
          const byAgent = new Map(current?.scope === scope ? current.byAgent : undefined);
          const previous = byAgent.get(agentId) ?? emptySessions;
          byAgent.set(agentId, {
            ...(tasks.status === "fulfilled"
              ? tasks.value
              : {
                  sessions: previous.sessions,
                  canDelete: previous.canDelete,
                }),
            error: tasks.status === "rejected" ? errorMessage(tasks.reason) : "",
            assistantSessions:
              channels.status === "fulfilled" ? channels.value : previous.assistantSessions,
            assistantError: channels.status === "rejected" ? errorMessage(channels.reason) : "",
          });
          return { scope, byAgent };
        });
      });
    }

    function schedule(agentId?: string) {
      if (active.current !== reading) return;
      if (agentId) {
        if (!knownAgents.has(agentId)) return;
        queued.add(agentId);
      } else {
        knownAgents.forEach((knownId) => queued.add(knownId));
      }
      if (!timer) {
        timer = setTimeout(() => {
          timer = undefined;
          queued.forEach(refresh);
          queued.clear();
        }, 250);
      }
    }

    // 第一步，整个工作区只订阅一次。收到带 Agent 的事件时，只刷新该分组。
    const unsubscribe = gateway.subscribe(({ sessionChanged, gap }) => {
      if (gap || (sessionChanged && !sessionChanged.key)) schedule();
      else if (sessionChanged?.key) {
        const agentId = /^agent:([^:]+):/.exec(sessionChanged.key)?.[1];
        if (agentId) schedule(agentId);
      }
    });
    const onFocus = () => schedule();
    void gateway.request("sessions.subscribe", {}).then(
      () => schedule(),
      () => {},
    );
    window.addEventListener("focus", onFocus);

    // 第二步，即使旧网关不支持订阅，也先读每个 Agent 自己的会话列表。
    knownAgents.forEach(refresh);
    return () => {
      active.current = undefined;
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("focus", onFocus);
    };
  }, [agentIds, connected, gateway, id, scope]);

  const refresh = useCallback(
    (agentId: string) => {
      if (active.current?.scope === scope) active.current.refresh(agentId);
    },
    [scope],
  );

  async function remove(agentId: string, session: Session) {
    if (status.phase !== "connected" || active.current?.scope !== scope) {
      throw new Error("请连接网关后重试。");
    }
    if (
      !agentIds.includes(agentId) ||
      !isAppSessionKey(session.key, id, agentId) ||
      !session.sessionId
    ) {
      throw new Error("会话已变更，请刷新列表后重试。");
    }

    const sessionId = session.key.slice(appSessionPrefix(id, agentId).length);
    const { url } = status;
    const input = { key: session.key, expectedSessionId: session.sessionId };
    try {
      // 第一步，先归档并停止该会话的任务。网关会校验实际会话 ID。
      if (session.archivedAt === undefined) {
        await gateway.request("sessions.patch", { ...input, archived: true });
      }
      const current = await gateway.getStatus();
      if (current.phase !== "connected" || current.url !== url) {
        throw new Error("网关连接已切换，请重新打开会话列表。");
      }

      // 第二步，网关确认删除后，只移除所属 Agent 分组里的这一条。
      await gateway.request("sessions.delete", {
        ...input,
        archivedOnly: true,
        deleteTranscript: true,
      });
      forgetAssistantSession(id, url, agentId, sessionId);
      if (active.current?.scope === scope) {
        setDeleted({ scope, key: session.key });
        setCache((previous) => {
          const group = previous?.scope === scope ? previous.byAgent.get(agentId) : undefined;
          if (!group || !previous) return previous;
          const byAgent = new Map(previous.byAgent);
          byAgent.set(agentId, {
            ...group,
            sessions: group.sessions.filter(({ key }) => key !== session.key),
          });
          return { scope, byAgent };
        });
      }
    } finally {
      refresh(agentId);
    }
  }

  function listForAgent(agentId?: string) {
    const snapshot = agentId && cache?.scope === scope ? cache.byAgent.get(agentId) : undefined;
    return { ...(snapshot ?? emptySessions), loading: Boolean(connected && agentId && !snapshot) };
  }

  return {
    listForAgent,
    deletedKey: deleted?.scope === scope ? deleted.key : undefined,
    refresh,
    remove,
    scope,
  };
}
