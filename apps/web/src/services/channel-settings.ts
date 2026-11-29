import type { ChannelSettingsAdapter, ChannelSetupResult } from "@claw-apps/openclaw/settings/channels";
import { DEV_CHANNEL_SETTINGS_PATH } from "./endpoints";

export const webChannelSettings: ChannelSettingsAdapter = {
  async request(input) {
    const response = await fetch(DEV_CHANNEL_SETTINGS_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      mode: "same-origin",
      cache: "no-store",
      redirect: "error",
      keepalive: input.action === "cancel",
    });
    if (!response.ok) throw new Error("无法访问本机通道配置。");
    return await response.json() as ChannelSetupResult;
  },
};
