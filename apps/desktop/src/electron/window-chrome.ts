import type { BrowserWindowConstructorOptions } from "electron";

// 让工作台和独立窗口的 macOS 系统按钮保持在同一个位置。
export const macInsetTitleBar = {
  titleBarStyle: "hiddenInset",
  trafficLightPosition: { x: 18, y: 14 },
} satisfies BrowserWindowConstructorOptions;
