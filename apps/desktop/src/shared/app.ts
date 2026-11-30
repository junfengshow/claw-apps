import { DEFAULT_LOCAL_GATEWAY } from "@claw-apps/openclaw/gateway";

// 主进程和渲染进程共用应用 ID 和本机网关配置。
export const desktopApp = {
  id: "desktop",
  name: "Claw Apps",
  displayName: "蝶恋花",
  localGateway: DEFAULT_LOCAL_GATEWAY,
} as const;
