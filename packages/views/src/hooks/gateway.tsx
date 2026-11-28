import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { errorMessage, type Agent, type GatewayAdapter, type GatewayStatus } from "@claw-apps/openclaw";
import type { ModelSettingsAdapter } from "@claw-apps/openclaw/model-settings";

export interface AppOptions {
  id: string;
  name: string;
  gateway: GatewayAdapter;
  getLocalGatewayToken?: () => Promise<string>;
  modelSettings?: ModelSettingsAdapter;
  supportsLocalGateway?: boolean;
  agentIds?: readonly string[];
}

const AppContext = createContext<(AppOptions & { status: GatewayStatus }) | null>(null);

// 只提供网关状态与平台能力，路由和布局由调用方组合。
export function AppProvider({ children, ...options }: AppOptions & { children: ReactNode }) {
  const status = useGatewayStatus(options.gateway);
  return <AppContext.Provider value={{ ...options, status }}>{children}</AppContext.Provider>;
}

export function useApp() {
  return useContext(AppContext)!;
}

export function useGatewayStatus(gateway: GatewayAdapter) {
  const [status, setStatus] = useState<GatewayStatus>({ phase: "idle" });
  useEffect(() => {
    let current = true;
    let noticed = false;
    const unsubscribe = gateway.subscribe((notice) => {
      if (!notice.status) return;
      noticed = true;
      setStatus(notice.status);
    });
    // 先订阅再读取状态，避免页面重载时用旧状态覆盖新事件。
    void gateway.getStatus().then((snapshot) => {
      if (current && !noticed) setStatus(snapshot);
    }).catch((error) => {
      if (current && !noticed) setStatus({
        phase: "error", mode: "remote", url: "", message: errorMessage(error),
      });
    });
    return () => {
      current = false;
      unsubscribe();
    };
  }, [gateway]);
  return status;
}

type Roster = { agents: Agent[]; defaultId?: string; error?: string };

export function useAgents(options: AppOptions, status: GatewayStatus) {
  const [roster, setRoster] = useState<Roster & { url: string }>({ url: "", agents: [] });
  const url = status.phase === "idle" ? "" : status.url;
  const connected = status.phase === "connected";
  const { gateway, agentIds } = options;

  useEffect(() => {
    if (!connected) return;
    let current = true;
    void gateway.request("agents.list", {}).then(({ agents, defaultId }) => {
      if (!current) return;
      const visible = agentIds ? agents.filter(({ id }) => agentIds.includes(id)) : agents;
      setRoster({ url, agents: visible, defaultId });
    }).catch((error) => {
      if (current) setRoster({ url, agents: [], error: errorMessage(error) });
    });
    return () => { current = false; };
  }, [agentIds, connected, gateway, url]);

  return {
    roster: roster.url === url && url ? roster : { agents: [] } as Roster,
    loading: connected && roster.url !== url,
  };
}
