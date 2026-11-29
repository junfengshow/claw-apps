import { useCallback, useEffect, useRef, useState } from "react";
import feishuIcon from "@claw-apps/ui/icons/connectors/feishu.png";
import qqIcon from "@claw-apps/ui/icons/connectors/qq.png";
import wecomIcon from "@claw-apps/ui/icons/connectors/qywx.png";
import weixinIcon from "@claw-apps/ui/icons/connectors/weixin.png";
import { useApp } from "./gateway";

type ChannelCatalog = { name: string; description: string; guide: string; icon?: string };
const channelCatalog: Record<string, ChannelCatalog> = {
  "openclaw-weixin": {
    name: "微信助理", description: "在微信对话中发送任务，直接收到助手的处理结果。", guide: "wechat", icon: weixinIcon,
  },
  wecom: {
    name: "企业微信", description: "在企业微信群中 @机器人下发任务，让团队成员一起查看回复。", guide: "wecom", icon: wecomIcon,
  },
  "openclaw-qqbot": {
    name: "QQ 机器人", description: "在 QQ 聊天窗口下达任务，并查看助手的回复和结果。", guide: "qqbot", icon: qqIcon,
  },
  feishu: {
    name: "飞书", description: "接入飞书机器人，成员可在群聊中向助手发送任务并接收回复。", guide: "feishu/setup", icon: feishuIcon,
  },
  telegram: { name: "Telegram", description: "通过 Telegram 机器人发送任务并接收助手回复。", guide: "telegram/setup" },
  whatsapp: { name: "WhatsApp", description: "在 WhatsApp 对话中发送任务并查看处理结果。", guide: "whatsapp" },
  discord: { name: "Discord", description: "在 Discord 服务器中向机器人发送任务，与成员查看回复。", guide: "discord" },
  slack: { name: "Slack", description: "在 Slack 频道中与助手对话，与团队共享任务结果。", guide: "slack/setup" },
};
const featuredChannels = ["openclaw-weixin", "wecom", "openclaw-qqbot", "feishu"];
const channelAliases = new Map([
  ["wechat", "openclaw-weixin"], ["weixin", "openclaw-weixin"], ["qqbot", "openclaw-qqbot"],
  ["wecom-openclaw-plugin", "wecom"], ["openclaw-lark", "feishu"], ["feishu-openclaw-plugin", "feishu"],
]);

type ChannelAccount = { enabled?: boolean; configured?: boolean; connected?: boolean; running?: boolean; lastError?: string | null };
type Snapshot = {
  channelOrder: string[];
  channelLabels: Record<string, string>;
  channelAccounts: Record<string, ChannelAccount[]>;
};

const channelStates = {
  connected: "已连接",
  running: "运行中",
  error: "连接异常",
  configured: "已配置",
  pending: "未接入",
  unknown: "状态未读取",
};

function channelState(accounts: ChannelAccount[]) {
  const enabled = accounts.filter((account) => account.enabled !== false);
  if (enabled.some((account) => account.connected === true)) return "connected";
  if (enabled.some((account) => account.lastError)) return "error";
  if (enabled.some((account) => account.running && account.connected !== false)) return "running";
  return accounts.some((account) => account.configured) ? "configured" : "pending";
}

function summarizeChannels(snapshot?: Snapshot) {
  const known = new Map<string, { label?: string; accounts: ChannelAccount[] }>();
  for (const id of new Set([...(snapshot?.channelOrder ?? []), ...Object.keys(snapshot?.channelAccounts ?? {})])) {
    const key = channelAliases.get(id) ?? id;
    const existing = known.get(key);
    known.set(key, {
      label: existing?.label ?? snapshot?.channelLabels?.[id],
      accounts: [...(existing?.accounts ?? []), ...(snapshot?.channelAccounts?.[id] ?? [])],
    });
  }
  return [...new Set([...featuredChannels, ...known.keys()])].map((id) => {
    const catalog = Object.hasOwn(channelCatalog, id) ? channelCatalog[id] : undefined;
    const reported = known.get(id);
    const state = snapshot ? channelState(reported?.accounts ?? []) : "unknown";
    const name = catalog?.name ?? reported?.label ?? id;
    return {
      id, state, text: channelStates[state], name,
      description: catalog?.description ?? `连接后，可通过 ${name} 与助手对话。`,
      icon: catalog?.icon,
      guide: catalog ? `https://docs.openclaw.ai/channels/${catalog.guide}` : undefined,
    };
  });
}

export function useChannels() {
  const { gateway, status } = useApp();
  const url = status.phase === "connected" ? status.url : "";
  const version = useRef(0);
  const [result, setResult] = useState<{ url: string; snapshot?: Snapshot; loading: boolean; error: string }>();
  const refresh = useCallback(() => {
    if (!url) return;
    const request = ++version.current;
    setResult((current) => ({ url, snapshot: current?.url === url ? current.snapshot : undefined, loading: true, error: "" }));
    // 仅查询已连接网关的运行状态，避免主动触发通道请求。
    void gateway.request("channels.status", { probe: false }).then((snapshot) => {
      if (request === version.current) setResult({ url, snapshot, loading: false, error: "" });
    }).catch(() => {
      if (request === version.current) setResult({ url, loading: false, error: "当前网关无法读取通道状态。" });
    });
  }, [gateway, url]);

  useEffect(() => {
    refresh();
    if (!url) return;
    const sync = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", sync);
    return () => {
      version.current++;
      document.removeEventListener("visibilitychange", sync);
    };
  }, [refresh, url]);

  const current = url && result?.url === url ? result : undefined;
  return {
    channels: summarizeChannels(current?.snapshot),
    loading: Boolean(url && (!current || current.loading)),
    error: current?.error,
    connected: Boolean(url),
    refresh,
  };
}
