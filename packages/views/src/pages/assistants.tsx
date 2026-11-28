import { Bot, RotateCcw, Settings2 } from "lucide-react";
import { useEffect } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router";
import { appSessionPrefix, type Agent } from "@claw-apps/openclaw";
import { Button } from "@claw-apps/ui";
import { ChatPanel } from "../components/chat-panel";
import { useAssistantContext } from "../hooks/assistant-context";
import { useChannels } from "../hooks/channels";
import { useApp } from "../hooks/gateway";
import type { WorkspaceState } from "../hooks/workspace";
import { AgentLanding, agentName } from "./agents";

export const assistantSettingsPath = "/settings?tab=assistant";

export function AssistantsPage() {
  const { selectedAgent, agents, loading, error, sessionList } = useOutletContext<WorkspaceState>();
  const { status } = useApp();
  const [search, setSearch] = useSearchParams();
  const selectedId = selectedAgent?.id;
  const requestedId = search.get("agent");

  useEffect(() => {
    // 把实际使用的助理写入路由，刷新后继续同一个助理的会话。
    if (selectedId && requestedId !== selectedId) setSearch({ agent: selectedId }, { replace: true });
  }, [requestedId, selectedId, setSearch]);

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
    agents={agents} refreshSessions={sessionList.refresh}
    onSelect={(agentId) => setSearch({ agent: agentId }, { replace: true })} />;
}

function AssistantConversation({ agent, agents, refreshSessions, onSelect }: {
  agent: Agent;
  agents: Agent[];
  refreshSessions: () => void;
  onSelect: (agentId: string) => void;
}) {
  const { id, status } = useApp();
  const { sessionId, busy, setBusy, reset, markUsed } = useAssistantContext(agent.id);
  const { channels, connected, loading, error } = useChannels();
  const online = channels.filter(({ state }) => state === "connected" || state === "running").map(({ name }) => name);
  const summary = online.length ? online.join("、") : !connected ? "网关未连接"
    : loading ? "正在读取通道…" : error ? "通道状态不可用" : "暂无已连接的远程通道";
  const name = agentName(agent);
  const sessionKey = appSessionPrefix(id, agent.id) + sessionId;

  return (
    <section className="workspace">
      <header className="workspace__header assistant-header">
        <div className="workspace__title">
          <span className="agent-avatar" aria-hidden="true">{agent.identity?.emoji || <Bot size={23} strokeWidth={1.6} />}</span>
          <div className="workspace__heading">
            <h1>本地助理</h1>
            <span title={summary}>{summary}</span>
          </div>
        </div>
        <div className="assistant-header__actions">
          {agents.length > 1 && (
            <select aria-label="选择助理" className="assistant-agent" value={agent.id} onChange={(event) => onSelect(event.target.value)}>
              {agents.map((item) => <option key={item.id} value={item.id}>{agentName(item)}</option>)}
            </select>
          )}
          <Button variant="secondary" onClick={reset} disabled={busy || !connected}><RotateCcw size={15} /> 新上下文</Button>
          <Link className="button button--ghost" to={assistantSettingsPath}><Settings2 size={16} /> 助理设置</Link>
        </div>
      </header>
      {status.phase === "error" && <p className="workspace__notice" role="alert">{status.message || "网关连接中断。"}</p>}
      <ChatPanel key={sessionKey} sessionKey={sessionKey} name={name} refreshSessions={refreshSessions}
        onMessageSent={markUsed} onBusyChange={setBusy} />
    </section>
  );
}
