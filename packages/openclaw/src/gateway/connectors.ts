import type { McpConnector } from "./protocol.ts";

type ConfigRead = { config?: { mcp?: { servers?: Record<string, { enabled?: boolean }> } } };

// 只返回开关和名称，连接器命令、地址和认证配置不进入页面。
export function readMcpConnectors(snapshot: ConfigRead): McpConnector[] {
  return Object.entries(snapshot.config?.mcp?.servers ?? {})
    .map(([id, server]) => ({ id, enabled: server.enabled !== false }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
