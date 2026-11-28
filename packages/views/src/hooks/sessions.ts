import { useCallback, useEffect, useRef, useState } from "react";
import { appSessionPrefix, appSessionTag, errorMessage, isAppSessionId, type Session } from "@claw-apps/openclaw";
import { useApp } from "./gateway";

export function useSessions(agentId?: string) {
  const { id, gateway, status } = useApp();
  const connected = status.phase === "connected";
  const scope = status.phase !== "idle" && agentId ? `${status.url}|${agentId}` : "";
  const [result, setResult] = useState({ scope: "", sessions: [] as Session[], error: "" });
  const version = useRef(0);

  const refresh = useCallback(() => {
    if (!connected || !agentId) return;
    const request = ++version.current;
    void gateway.request("sessions.list", {
      agentId, search: appSessionTag(id), limit: 50, includeDerivedTitles: true,
    }).then(({ sessions }) => {
      if (version.current !== request) return;
      // 按完整前缀匹配当前客户端与 Agent 的会话。
      const prefix = appSessionPrefix(id, agentId);
      setResult({
        scope,
        sessions: sessions
          .filter(({ key }) => key.startsWith(prefix) && isAppSessionId(key.slice(prefix.length)))
          .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)),
        error: "",
      });
    }).catch((error) => {
      if (version.current === request) {
        setResult((current) => ({
          scope,
          sessions: current.scope === scope ? current.sessions : [],
          error: errorMessage(error),
        }));
      }
    });
  }, [agentId, connected, gateway, id, scope]);

  useEffect(() => {
    refresh();
    return () => { version.current++; };
  }, [refresh]);

  // 切换 Agent 或网关时，左栏只显示当前范围内的历史。
  return {
    sessions: result.scope === scope ? result.sessions : [],
    error: result.scope === scope ? result.error : "",
    refresh,
  };
}
