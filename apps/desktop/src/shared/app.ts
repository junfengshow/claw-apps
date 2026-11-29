// 主进程和渲染进程共用同一个应用 ID，用于会话归属、日志和本地偏好。
export const desktopApp = {
  id: "desktop",
  name: "Claw Apps",
  displayName: "清贫乐",
} as const;
