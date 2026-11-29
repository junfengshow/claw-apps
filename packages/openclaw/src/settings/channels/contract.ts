// 通道配置的请求和结果由界面与本机服务共用。
export type ScanChannel = "openclaw-weixin" | "feishu";
export type ManualChannel = "qqbot" | "wecom" | "feishu";

export type ChannelSettingsRequest =
  | { action: "save"; channel: ManualChannel; identifier: string; secret: string }
  | { action: "start"; channel: ScanChannel; sessionId: string }
  | { action: "verify"; sessionId: string; code: string }
  | { action: "status" | "cancel"; sessionId: string };

export type ChannelSetupResult =
  | { phase: "starting" | "saving" }
  | { phase: "scan"; qrUrl: string; scanned?: boolean; needsCode?: boolean; authorizationUrl?: string }
  | { phase: "done"; restartRequired: boolean }
  | { phase: "error"; message: string };

export interface ChannelSettingsAdapter {
  request(input: ChannelSettingsRequest): Promise<ChannelSetupResult>;
}

export const CHANNEL_SETTINGS_IPC = "claw:channel-settings";
