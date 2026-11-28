import { useEffect, useState } from "react";
import { useAgents, useApp } from "./gateway";
import { useSessions } from "./sessions";
import { useTheme } from "./theme";

export function useWorkspace(agentId?: string) {
  const app = useApp();
  const { roster, loading } = useAgents(app, app.status);
  const { agents, defaultId, error } = roster;
  const defaultAgent = agents.find((agent) => agent.id === defaultId) ?? agents[0];
  const currentAgent = agents.find((agent) => agent.id === agentId);
  const currentAgentId = currentAgent?.id;
  const [lastAgentId, setLastAgentId] = useState<string>();
  const selectedAgent = currentAgent ?? agents.find((agent) => agent.id === lastAgentId) ?? defaultAgent;
  const sessionList = useSessions(selectedAgent?.id);
  const themeSettings = useTheme();

  useEffect(() => {
    // 进入设置或功能页时，最近会话仍属于上一次打开的助理。
    if (currentAgentId) setLastAgentId(currentAgentId);
  }, [currentAgentId]);

  return { agents, defaultAgent, currentAgent, selectedAgent, sessionList, themeSettings, loading, error };
}

export type WorkspaceState = ReturnType<typeof useWorkspace>;
