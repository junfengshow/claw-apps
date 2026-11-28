import { Navigate, useOutletContext } from "react-router";
import type { WorkspaceState } from "../hooks/workspace";
import { AgentLanding, agentPath } from "./agents";

export function NewTaskPage() {
  const { selectedAgent, loading, error } = useOutletContext<WorkspaceState>();

  // 回到不带会话 ID 的助理页面，由该页面生成新会话。
  return selectedAgent
    ? <Navigate to={agentPath(selectedAgent.id)} replace />
    : <AgentLanding heading="新建任务" loading={loading} error={error} />;
}
