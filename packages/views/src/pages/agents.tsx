import { Bot } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useOutletContext, useSearchParams } from "react-router";
import { appSessionPrefix, isAppSessionId, type Agent, type Session } from "@claw-apps/openclaw/gateway";
import { AgentAvatar, EmptyState } from "@claw-apps/ui";
import { ChatPanel } from "../components/chat-panel";
import { useApp } from "../hooks/gateway";
import type { WorkspaceState } from "../hooks/workspace";

export function agentPath(id: string, sessionId?: string) {
  const path = `/agents/${encodeURIComponent(id)}`;
  return sessionId ? `${path}?${new URLSearchParams({ session: sessionId })}` : path;
}

export function newTaskPath(agentId?: string) {
  return agentId ? `/tasks/new?${new URLSearchParams({ agent: agentId })}` : "/tasks/new";
}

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
  const [search] = useSearchParams();
  if (!currentAgent) {
    return defaultAgent ? <Navigate to="/" replace /> : <AgentLanding loading={loading} error={error} />;
  }

  // 旧版微信历史链接也回到助理页，沿用原有会话键。
  const channelKey = search.get("channelSession");
  if (channelKey !== null) {
    const query = new URLSearchParams({ agent: currentAgent.id, channelSession: channelKey });
    return <Navigate to={`/assistants?${query}`} replace />;
  }

  const target = status.phase === "idle" ? "" : status.url;
  return <AgentWorkspace key={`${target}|${currentAgent.id}`} agent={currentAgent} sessionList={sessionList} />;
}

export function sessionName(session: Session) {
  const title = session.label || session.displayName || session.derivedTitle || session.title;
  if (title) return title;
  return session.updatedAt ? new Date(session.updatedAt).toLocaleString("zh-CN", {
    month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
  }) : "会话";
}

function AgentWorkspace({ agent, sessionList }: WorkspaceProps) {
  const { id, status } = useApp();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const [initialSessionId] = useState(() => crypto.randomUUID());
  const prefix = appSessionPrefix(id, agent.id);
  const routeSessionId = search.get("session");
  const sessionId = routeSessionId && isAppSessionId(routeSessionId) ? routeSessionId : initialSessionId;
  const sessionKey = prefix + sessionId;
  const { sessions, error, refresh, deletedKey } = sessionList;
  const currentSession = sessions.find(({ key }) => key === sessionKey);
  const deleted = deletedKey === sessionKey;
  const name = agentName(agent);

  useEffect(() => {
    // 当前会话删除后换一个 ID，避免聊天面板继续向旧会话发送消息。
    if (deleted) setSearch({ session: crypto.randomUUID() }, { replace: true });
    else if (routeSessionId !== sessionId) setSearch({ session: sessionId }, { replace: true });
  }, [deleted, routeSessionId, sessionId, setSearch]);

  if (deleted) return null;

  return (
    <section className="workspace">
      <header className="workspace__header">
        <div className="workspace__title">
          <AgentAvatar avatarUrl={agent.identity?.avatarUrl} emoji={agent.identity?.emoji} />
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
      <ChatPanel key={sessionKey} sessionKey={sessionKey} name={name} agentId={agent.id} refreshSessions={refresh}
        avatarUrl={agent.identity?.avatarUrl} emoji={agent.identity?.emoji}
        sessions={sessions.map((session) => ({ key: session.key, label: sessionName(session) }))}
        onNewSession={() => void navigate(newTaskPath(agent.id))}
        onSelectSession={(key) => setSearch({ session: key.slice(prefix.length) })} />
    </section>
  );
}
