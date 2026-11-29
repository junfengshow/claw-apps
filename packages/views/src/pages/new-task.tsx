import { useEffect, useState } from "react";
import {
  Navigate,
  useLocation,
  useNavigate,
  useOutletContext,
  useSearchParams,
} from "react-router";
import { appSessionPrefix } from "@claw-apps/openclaw/gateway";
import { ChatPanel, type TaskWelcome } from "../components/chat-panel";
import { useApp } from "../hooks/gateway";
import type { WorkspaceState } from "../hooks/workspace";
import { AgentLanding, agentName, agentPath, newTaskPath, sessionName } from "./agents";

export function NewTaskPage({ welcome }: { welcome?: TaskWelcome }) {
  const { selectedAgent: agent, sessionList, loading, error } = useOutletContext<WorkspaceState>();
  const location = useLocation();
  const [search] = useSearchParams();
  if (!agent) {
    return (
      <AgentLanding
        heading="新建任务"
        loading={loading}
        error={error ?? (search.has("agent") ? "该助理当前不可用，请从侧栏重新选择。" : undefined)}
      />
    );
  }

  return (
    <TaskConversation
      key={`${location.key}:${agent.id}`}
      agent={agent}
      sessionList={sessionList}
      welcome={welcome}
    />
  );
}

function TaskConversation({
  agent,
  sessionList,
  welcome,
}: {
  agent: NonNullable<WorkspaceState["selectedAgent"]>;
  sessionList: WorkspaceState["sessionList"];
  welcome?: TaskWelcome;
}) {
  const { id, status } = useApp();
  const navigate = useNavigate();
  const [sessionId] = useState(() => crypto.randomUUID());
  const prefix = appSessionPrefix(id, agent.id);
  const sessionKey = prefix + sessionId;
  const deleted = sessionList.deletedKey === sessionKey;

  useEffect(() => {
    // 侧栏删除当前任务后，用新的会话键重新打开起始页。
    if (deleted) void navigate(newTaskPath(agent.id), { replace: true });
  }, [agent.id, deleted, navigate]);

  if (deleted) return null;
  if (!welcome) return <Navigate to={agentPath(agent.id, sessionId)} replace />;

  // 起始页与发送后的对话使用同一个面板，首条消息的输出可以继续显示。
  return (
    <section className="workspace" aria-label="新建任务">
      {status.phase === "error" && (
        <p className="workspace__notice" role="alert">
          {status.message || "网关连接中断。"}
        </p>
      )}
      <ChatPanel
        sessionKey={sessionKey}
        name={agentName(agent)}
        agentId={agent.id}
        avatarUrl={agent.identity?.avatarUrl}
        emoji={agent.identity?.emoji}
        taskWelcome={welcome}
        refreshSessions={sessionList.refresh}
        sessions={sessionList.sessions.map((session) => ({
          key: session.key,
          label: sessionName(session),
        }))}
        onNewSession={() => void navigate(newTaskPath(agent.id))}
        onSelectSession={(key) => void navigate(agentPath(agent.id, key.slice(prefix.length)))}
      />
    </section>
  );
}
