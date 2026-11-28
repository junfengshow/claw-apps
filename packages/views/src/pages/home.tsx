import { Navigate, useOutletContext } from "react-router";
import type { WorkspaceState } from "../hooks/workspace";
import { AgentLanding, agentPath } from "./agents";

export function HomePage() {
  const { defaultAgent, loading, error } = useOutletContext<WorkspaceState>();
  return defaultAgent
    ? <Navigate to={agentPath(defaultAgent.id)} replace />
    : <AgentLanding loading={loading} error={error} />;
}
