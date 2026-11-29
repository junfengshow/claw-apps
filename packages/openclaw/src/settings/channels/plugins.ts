// 打包和通道设置共用插件 ID 与 npm 包名，版本由运行时依赖锁定。
export const channelPlugins = {
  "openclaw-weixin": { id: "openclaw-weixin", packageName: "@tencent-weixin/openclaw-weixin" },
  qqbot: { id: "openclaw-qqbot", packageName: "@tencent-connect/openclaw-qqbot" },
  wecom: { id: "wecom-openclaw-plugin", packageName: "@wecom/wecom-openclaw-plugin" },
  feishu: { id: "feishu", packageName: "@openclaw/feishu" },
} as const;
