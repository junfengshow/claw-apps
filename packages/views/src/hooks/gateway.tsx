import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { errorMessage, type Agent, type DesktopLibrary, type GatewayAdapter, type GatewayStatus, type LocalGatewayProfile } from "@claw-apps/openclaw/gateway";
import type { ChannelSettingsAdapter } from "@claw-apps/openclaw/settings/channels";
import type { ModelSettingsAdapter } from "@claw-apps/openclaw/settings/models";

export interface AppOptions {
  id: string;
  name: string;
  // 启动页与侧栏共用应用提供的品牌图标。
  logo?: string;
  gateway: GatewayAdapter;
  getLocalGatewayToken?: () => Promise<string>;
  modelSettings?: ModelSettingsAdapter;
  channelSettings?: ChannelSettingsAdapter;
  library?: DesktopLibrary;
  localGateway?: LocalGatewayProfile;
  agentIds?: readonly string[];
}

const AppContext = createContext<(AppOptions & {
  status: GatewayStatus;
  agentRoster: ReturnType<typeof useAgents>;
}) | null>(null);

// 只提供网关状态与平台能力，路由和布局由调用方组合。
export function AppProvider({ children, ...options }: AppOptions & { children: ReactNode }) {
  const status = useGatewayStatus(options.gateway);
  const agentRoster = useAgents(options, status);
  return <AppContext.Provider value={{ ...options, status, agentRoster }}>{children}</AppContext.Provider>;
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

function useAgents(options: AppOptions, status: GatewayStatus) {
  const [result, setResult] = useState<{
    connection: Exclude<GatewayStatus, { phase: "idle" }>;
    attempt: number;
    roster: Roster;
  }>();
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);
  const { gateway, agentIds } = options;

  useEffect(() => {
    if (status.phase !== "connected") return;
    let current = true;
    void gateway.request("agents.list", {}).then(({ agents, defaultId }) => {
      if (!current) return;
      if (!Array.isArray(agents)) throw new Error("网关返回的助理列表无效。");
      const visible = agentIds ? agents.filter(({ id }) => agentIds.includes(id)) : agents;
      setResult({ connection: status, attempt, roster: { agents: visible, defaultId } });
    }).catch((error) => {
      if (current) setResult({
        connection: status,
        attempt,
        roster: { agents: [], error: errorMessage(error) || "无法读取助理列表。" },
      });
    });
    return () => { current = false; };
  }, [agentIds, attempt, gateway, status]);

  // 即使重连的是同一地址，也只用本次连接的业务响应确认启动成功。
  const completed = result?.connection === status && result.attempt === attempt ? result.roster : undefined;
  const roster: Roster = status.phase !== "idle" && result?.connection.url === status.url
    ? result.roster
    : { agents: [] };
  return {
    roster,
    loading: status.phase === "connected" && !completed,
    ready: status.phase === "connected" && Boolean(completed && !completed.error),
    error: completed?.error,
    retry,
  };
}
