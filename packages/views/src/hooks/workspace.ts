import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "./gateway";
import { useSessions } from "./sessions";
import { useTheme } from "./theme";

export function useWorkspace(agentId?: string) {
  const { roster, loading } = useApp().agentRoster;
  const { agents, defaultId, error } = roster;
  const defaultAgent = agents.find((agent) => agent.id === defaultId) ?? agents[0];
  const currentAgent = agents.find((agent) => agent.id === agentId);
  const currentAgentId = currentAgent?.id;
  const [lastAgentId, setLastAgentId] = useState<string>();
  // 入口明确指定 Agent 时按 ID 选择。找不到时交给页面显示不可用状态。
  const selectedAgent =
    agentId === undefined
      ? (agents.find((agent) => agent.id === lastAgentId) ?? defaultAgent)
      : currentAgent;
  const selectedAgentId = selectedAgent?.id;
  const agentIds = useMemo(() => agents.map(({ id }) => id), [agents]);
  const { listForAgent, deletedKey, refresh, remove, scope } = useSessions(agentIds);
  const refreshSelectedSessions = useCallback(() => {
    if (selectedAgentId) refresh(selectedAgentId);
  }, [refresh, selectedAgentId]);
  const selectedSessions = listForAgent(selectedAgentId);
  const sessionList = {
    ...selectedSessions,
    error: selectedSessions.error || selectedSessions.assistantError,
    refresh: refreshSelectedSessions,
    deletedKey,
  };
  const sessionGroups = agents.map((agent) => ({ agent, ...listForAgent(agent.id) }));
  const themeSettings = useTheme();

  useEffect(() => {
    // 没有指定 Agent 的入口沿用上一次选择。
    if (currentAgentId) setLastAgentId(currentAgentId);
  }, [currentAgentId]);

  return {
    agents,
    defaultAgent,
    currentAgent,
    selectedAgent,
    sessionList,
    sessionGroups,
    sessionScope: scope,
    refreshSessions: refresh,
    removeSession: remove,
    themeSettings,
    loading,
    error,
  };
}

export type WorkspaceState = ReturnType<typeof useWorkspace>;
