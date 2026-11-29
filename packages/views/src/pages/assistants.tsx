import { Settings2 } from "lucide-react";
import { useEffect } from "react";
import { Link, useNavigate, useOutletContext, useSearchParams } from "react-router";
import { appSessionPrefix, type Agent } from "@claw-apps/openclaw/gateway";
import { AgentAvatar } from "@claw-apps/ui";
import { ChatPanel } from "../components/chat-panel";
import { useAssistantContext } from "../hooks/assistant-context";
import { useChannels } from "../hooks/channels";
import { useApp } from "../hooks/gateway";
import type { WorkspaceState } from "../hooks/workspace";
import { AgentLanding, agentName, agentPath, sessionName } from "./agents";

export const assistantSettingsPath = "/settings?tab=assistant";

export function AssistantsPage() {
  const { selectedAgent, loading, error, sessionList } = useOutletContext<WorkspaceState>();
  const { status } = useApp();

  if (!selectedAgent) {
    return (
      <section className="workspace">
        <header className="workspace__header assistant-header">
          <h1>本地助理</h1>
          <Link className="button button--secondary" to={assistantSettingsPath}><Settings2 size={16} /> 助理设置</Link>
        </header>
        <AgentLanding loading={loading} error={error} />
      </section>
    );
  }

  const target = status.phase === "idle" ? "" : status.url;
  return <AssistantConversation key={JSON.stringify([target, selectedAgent.id])} agent={selectedAgent}
    sessionList={sessionList} />;
}

function AssistantConversation({ agent, sessionList }: {
  agent: Agent;
  sessionList: WorkspaceState["sessionList"];
}) {
  const { id, status } = useApp();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const { sessionId, busy, setBusy, reset, markUsed } = useAssistantContext(agent.id);
  const { channels, connected, loading, error } = useChannels();
  const online = channels.filter(({ state }) => state === "connected" || state === "running").map(({ name }) => name);
  const summary = online.length ? online.join("、") : !connected ? "网关未连接"
    : loading ? "正在读取通道…" : error ? "通道状态不可用" : "暂无已连接的远程通道";
  const name = agentName(agent);
  const { assistantSessions } = sessionList;
  const requestedKey = search.get("channelSession");
  // 继续使用已选中的会话。首次接入网关会话时，等应用内当前消息或草稿处理完再切换。
  const stayLocal = search.get("source") === "local" && busy;
  const channelSession = assistantSessions.find(({ key }) => key === requestedKey)
    ?? (stayLocal ? undefined : assistantSessions[0]);
  const channelKey = channelSession?.key;
  const localPrefix = appSessionPrefix(id, agent.id);
  const localKey = localPrefix + sessionId;
  const deleted = sessionList.deletedKey === localKey;
  const chatSessions = [...assistantSessions, ...sessionList.sessions]
    .map((session) => ({ key: session.key, label: sessionName(session) }));
  const newSession = () => { void navigate(`${agentPath(agent.id)}?session=${crypto.randomUUID()}`); };
  function selectSession(key: string) {
    if (key.startsWith(localPrefix)) void navigate(`${agentPath(agent.id)}?session=${key.slice(localPrefix.length)}`);
    else setSearch({ agent: agent.id, channelSession: key });
  }

  useEffect(() => {
    if (!connected || sessionList.loading || sessionList.error) return;
    const next = new URLSearchParams({ agent: agent.id });
    next.set(channelKey ? "channelSession" : "source", channelKey ?? "local");
    if (next.toString() !== search.toString()) setSearch(next, { replace: true });
  }, [agent.id, channelKey, connected, search, sessionList.error, sessionList.loading, setSearch]);

  useEffect(() => {
    if (deleted) reset();
  }, [deleted, reset]);

  return (
    <section className="workspace">
      <header className="workspace__header assistant-header">
        <div className="workspace__title">
          <AgentAvatar avatarUrl={agent.identity?.avatarUrl} emoji={agent.identity?.emoji} />
          <div className="workspace__heading">
            <h1>本地助理</h1>
            <span title={summary}>{summary}</span>
          </div>
        </div>
        <div className="assistant-header__actions">
          <Link className="button button--ghost" to={assistantSettingsPath}><Settings2 size={16} /> 助理设置</Link>
        </div>
      </header>
      {status.phase === "error" && <p className="workspace__notice" role="alert">{status.message || "网关连接中断。"}</p>}
      {sessionList.loading ? <p className="page-feedback" role="status">正在读取会话…</p>
        : requestedKey && !channelSession && sessionList.error ? (
          <p className="workspace__notice" role="alert">无法读取助理会话。{sessionList.error}</p>
        )
        : (channelSession || !deleted) && <ChatPanel key={channelKey ?? localKey} sessionKey={channelKey ?? localKey}
          name={name} agentId={agent.id} refreshSessions={sessionList.refresh} sessions={chatSessions}
          avatarUrl={agent.identity?.avatarUrl} emoji={agent.identity?.emoji}
          syncChannelMessages={Boolean(channelSession)} onNewSession={newSession} onSelectSession={selectSession}
          onMessageSent={channelSession ? undefined : markUsed} onBusyChange={channelSession ? undefined : setBusy} />}
    </section>
  );
}
