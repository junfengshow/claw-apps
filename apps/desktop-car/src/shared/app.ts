// 主进程、渲染进程和安装包使用同一份应用身份配置。
export const desktopApp = {
  id: "desktop-car",
  name: "Claw Car",
  displayName: "汽车助手",
  bundleId: "com.clawapps.desktopcar",
  agents: { main: "main", repair: "car-repair", selection: "car-selection" },
  // 本机网关使用独立目录和默认端口，主进程与设置页沿用同一份配置。
  localGateway: { directoryName: ".claw-car", port: 19789 },
} as const;
