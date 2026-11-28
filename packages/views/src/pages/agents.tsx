import { Bot } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useOutletContext, useSearchParams } from "react-router";
import { appSessionPrefix, isAppSessionId, type Agent, type Session } from "@claw-apps/openclaw";
import { EmptyState } from "@claw-apps/ui";
import { ChatPanel } from "../components/chat-panel";
import { useApp } from "../hooks/gateway";
import type { WorkspaceState } from "../hooks/workspace";

export const agentPath = (id: string) => `/agents/${encodeURIComponent(id)}`;

export function agentName(agent: Agent) {
  return agent.identity?.name || agent.name || agent.id;
}

export function AgentLanding({ heading, loading, error }: { heading?: string; loading?: boolean; error?: string }) {
  const { status } = useApp();
  if (loading) return <div className="page-feedback" role="status">正在读取 Agent…</div>;

  const connected = status.phase === "connected";
  let title = "连接 OpenClaw 网关";
  if (status.phase === "connecting") title = "正在连接网关";
  if (connected) title = error ? "无法读取 Agent" : "没有可用的 Agent";
  return (
    <div className="landing">
      <EmptyState icon={<Bot size={36} strokeWidth={1.35} />} title={heading ?? title}>
        {status.phase === "connecting"
          ? heading && <p role="status">{title}…</p>
          : <p>{error ?? (connected ? "请在网关上配置此应用使用的 Agent。" : "在导航底部的「设置」中连接网关。")}</p>}
      </EmptyState>
    </div>
  );
}

type WorkspaceProps = { agent: Agent; sessionList: WorkspaceState["sessionList"] };

export function AgentPage() {
  const { currentAgent, defaultAgent, sessionList, loading, error } = useOutletContext<WorkspaceState>();
  const { status } = useApp();
  if (!currentAgent) {
    return defaultAgent ? <Navigate to="/" replace /> : <AgentLanding loading={loading} error={error} />;
  }

  const target = status.phase === "idle" ? "" : status.url;
  return <AgentWorkspace key={`${target}|${currentAgent.id}`} agent={currentAgent} sessionList={sessionList} />;
}

export function sessionName(session: Session) {
  return session.label || session.displayName || session.derivedTitle || session.title
    || (session.updatedAt ? new Date(session.updatedAt).toLocaleString("zh-CN", {
      month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
    }) : "会话");
}

function AgentWorkspace({ agent, sessionList }: WorkspaceProps) {
  const { id, status } = useApp();
  const [search, setSearch] = useSearchParams();
  const [initialSessionId] = useState(() => crypto.randomUUID());
  const prefix = appSessionPrefix(id, agent.id);
  const routeSessionId = search.get("session");
  const sessionId = routeSessionId && isAppSessionId(routeSessionId) ? routeSessionId : initialSessionId;
  const sessionKey = prefix + sessionId;
  const { sessions, error, refresh } = sessionList;
  const currentSession = sessions.find(({ key }) => key === sessionKey);
  const name = agentName(agent);

  useEffect(() => {
    if (routeSessionId !== sessionId) setSearch({ session: sessionId }, { replace: true });
  }, [routeSessionId, sessionId, setSearch]);

  return (
    <section className="workspace">
      <header className="workspace__header">
        <div className="workspace__title">
          <span className="agent-avatar">{agent.identity?.emoji || <Bot size={23} strokeWidth={1.6} />}</span>
          <div className="workspace__heading">
            <h1>{currentSession ? sessionName(currentSession) : "新会话"}</h1>
            <span>{name}</span>
          </div>
        </div>
      </header>
      {error && <p role="alert" className="workspace__notice">无法读取会话列表。{error}</p>}
      {status.phase === "error" && (
        <p role="alert" className="workspace__notice">
          {status.message || "网关连接中断。"}
        </p>
      )}
      <ChatPanel key={sessionKey} sessionKey={sessionKey} name={name} refreshSessions={refresh} />
    </section>
  );
}
