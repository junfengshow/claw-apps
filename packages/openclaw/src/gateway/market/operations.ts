import type { GatewayClient } from "@openclaw/gateway-client";
import { errorMessage } from "../connection.ts";
import { marketCatalog, type ExtensionRequest, type MarketStatus } from "./catalog.ts";
import { changeMarketSkill, marketSkillStatus } from "./skills.ts";

type Expert = (typeof marketCatalog.experts)[number];
type Connector = (typeof marketCatalog.connectors)[number];
type Client = Pick<GatewayClient, "request">;
type ExpertEntry = {
  name?: string;
  default?: boolean;
  identity?: { name?: string; emoji?: string };
};
type ConnectorEntry = { command?: string; transport?: string; url?: string };
type MarketSnapshot = {
  hash?: string;
  config?: {
    agents?: { entries?: Record<string, ExpertEntry> };
    mcp?: { servers?: Record<string, ConnectorEntry> };
  };
};

const marketExpertEmoji = "✦";
const roleFile = "SOUL.md";

async function readSnapshot(gateway: Client) {
  return gateway.request<MarketSnapshot>("config.get", {}).catch(() => {
    throw new Error("无法读取网关中的市场安装状态。");
  });
}

async function patchConfig(
  gateway: Client,
  baseHash: string | undefined,
  patch: object,
  replacePaths?: string[],
) {
  if (!baseHash) throw new Error("无法确认网关配置版本，请刷新后重试。");
  await gateway
    .request("config.patch", { raw: JSON.stringify(patch), baseHash, replacePaths })
    .catch((error: unknown) => {
      // 网关的配置错误可能包含第三方地址或凭据，只向页面返回操作提示。
      const message = errorMessage(error);
      if (/config (?:changed|hash mismatch)|base.?hash/i.test(message)) {
        throw new Error("网关配置已变更，请刷新后重试。");
      }
      if (/gateway (?:closed|not connected)|timed out/i.test(message)) {
        throw new Error("请求中断，请在重连后刷新市场，确认操作结果。");
      }
      throw new Error("无法保存市场配置，请检查网关状态和权限。");
    });
}

function arrayPaths(value: unknown, path: string): string[] {
  if (Array.isArray(value)) return [path];
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => arrayPaths(child, `${path}.${key}`));
}

const roleMarker = (item: Expert) => `<!-- claw-market:${item.id} -->`;

function ownsExpert(item: Expert, entry: ExpertEntry) {
  return (
    entry.identity?.emoji === marketExpertEmoji &&
    (entry.identity.name === item.name || entry.name === item.name)
  );
}

async function readRole(gateway: Client, item: Expert) {
  return gateway.request<{
    workspace: string;
    file: { content?: string; hash?: string; missing: boolean };
  }>("agents.files.get", { agentId: item.id, name: roleFile });
}

async function expertStatus(
  gateway: Client,
  item: Expert,
  entry?: ExpertEntry,
): Promise<MarketStatus> {
  if (!entry) return "available";
  if (!ownsExpert(item, entry)) return "conflict";
  const { file } = await readRole(gateway, item);
  return file.content?.startsWith(roleMarker(item)) ? "installed" : "incomplete";
}

function connectorStatus(item: Connector, entry?: ConnectorEntry): MarketStatus {
  if (!entry) return "available";
  return entry.url === item.url && entry.transport === "streamable-http" && !entry.command
    ? "installed"
    : "conflict";
}

async function changeExpert(
  gateway: Client,
  item: Expert,
  snapshot: MarketSnapshot,
  install: boolean,
  assertCurrent: () => void,
) {
  const { id, name } = item;
  const entry = snapshot.config?.agents?.entries?.[id];
  // 第一步，通过网关登记专家，让网关保留原有默认专家和路由。重试沿用市场 ID。
  if (entry && !ownsExpert(item, entry)) {
    throw new Error("网关已有同名专家，市场无法修改该专家。");
  }
  assertCurrent();
  if (!install) {
    if (!entry) return;
    const { defaultId } = await gateway.request<{ defaultId: string }>("agents.list", {});
    if (entry.default || defaultId === id) throw new Error("请先将默认专家切换为其他专家。");
    assertCurrent();
    // 仅移除登记，保留工作区和历史会话，以便重新安装时继续使用。
    return patchConfig(
      gateway,
      snapshot.hash,
      { agents: { entries: { [id]: null } } },
      arrayPaths(entry, `agents.entries.${id}`),
    );
  }
  if (!entry) {
    await gateway.request("agents.create", { agentId: id, name, emoji: marketExpertEmoji });
  }

  // 第二步，给原角色文件补充市场指令和标记。重新安装时保留原工作区的角色内容。
  assertCurrent();
  const { workspace, file } = await readRole(gateway, item);
  const marker = roleMarker(item);
  if (file.content?.startsWith(marker)) return;
  if (!file.missing && !file.hash) throw new Error("网关未返回角色文件版本，请重试。");
  assertCurrent();
  await gateway.request("agents.files.set", {
    agentId: id,
    name: roleFile,
    content: `${marker}\n\n# ${name}\n\n${item.instructions}\n${file.content ? `\n${file.content}` : ""}`,
    expectedWorkspace: workspace,
    ...(file.missing ? { expectedMissing: true } : { expectedHash: file.hash }),
  });
}

export async function requestDesktopExtension(
  gateway: Client,
  request: ExtensionRequest,
  assertCurrent: () => void,
  localStateDir: string,
) {
  const kind = request?.input?.kind;
  if (!kind || !Object.hasOwn(marketCatalog, kind)) throw new Error("市场分类无效。");
  const { method } = request;
  if (!["market.status", "market.install", "market.uninstall"].includes(method)) {
    throw new Error("不支持此市场操作。");
  }
  assertCurrent();

  if (kind === "skills") {
    if (method === "market.status") {
      return Object.fromEntries(
        await Promise.all(
          marketCatalog.skills.map(async (item) => [
            item.id,
            await marketSkillStatus(localStateDir, item),
          ]),
        ),
      );
    }
    const item = marketCatalog.skills.find(({ id }) => id === request.input.id);
    if (!item) throw new Error("此技能不在市场目录中。");
    await changeMarketSkill(localStateDir, item, method === "market.install", assertCurrent);
    // 本机文件变更后刷新网关技能缓存，后续任务立即发现安装或卸载结果。
    void gateway.request("skills.status", { refresh: true }).catch(() => {});
    return;
  }

  const snapshot = await readSnapshot(gateway);
  if (kind === "experts") {
    const entries = snapshot.config?.agents?.entries ?? {};
    if (method === "market.status") {
      return Object.fromEntries(
        await Promise.all(
          marketCatalog.experts.map(async (item) => [
            item.id,
            await expertStatus(gateway, item, entries[item.id]),
          ]),
        ),
      );
    }
    const item = marketCatalog.experts.find(({ id }) => id === request.input.id);
    if (!item) throw new Error("此专家不在市场目录中。");
    return changeExpert(gateway, item, snapshot, method === "market.install", assertCurrent);
  }

  const entries = snapshot.config?.mcp?.servers ?? {};
  if (method === "market.status") {
    return Object.fromEntries(
      marketCatalog.connectors.map((item) => [item.id, connectorStatus(item, entries[item.id])]),
    );
  }
  const item = marketCatalog.connectors.find(({ id }) => id === request.input.id);
  if (!item) throw new Error("此连接器不在市场目录中。");
  const state = connectorStatus(item, entries[item.id]);
  if (state === "conflict") throw new Error("网关已有同名连接器，市场无法修改该连接器。");
  const install = method === "market.install";
  if (state === (install ? "installed" : "available")) return;

  // 只更新市场连接器对应的配置。卸载时确认其下所有数组的删除路径。
  assertCurrent();
  return patchConfig(
    gateway,
    snapshot.hash,
    {
      mcp: {
        servers: {
          [item.id]: install
            ? { url: item.url, transport: "streamable-http", enabled: true }
            : null,
        },
      },
    },
    install ? undefined : arrayPaths(entries[item.id], `mcp.servers.${item.id}`),
  );
}
