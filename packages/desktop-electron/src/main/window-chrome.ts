import {
  shell,
  type BrowserWindowConstructorOptions,
  type WebContents,
  type WebPreferences,
} from "electron";

// 让工作台和独立窗口的 macOS 系统按钮保持在同一个位置。
export const macInsetTitleBar = {
  titleBarStyle: "hiddenInset",
  trafficLightPosition: { x: 18, y: 14 },
} satisfies BrowserWindowConstructorOptions;

// 所有窗口在沙箱中运行，仅通过 preload 提供经过限制的 IPC 接口。
export function windowWebPreferences(preload: string): WebPreferences {
  return { preload, contextIsolation: true, nodeIntegration: false, sandbox: true };
}

// 固定窗口的本机页面。允许外部链接时，也只把 HTTP(S) 地址交给系统打开。
export function configureWindowNavigation(
  contents: WebContents,
  {
    openExternalLinks = false,
    openLocalWindow,
  }: { openExternalLinks?: boolean; openLocalWindow?: (target: URL) => boolean } = {},
) {
  contents.on("will-navigate", (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    const target = URL.parse(url);
    if (
      target &&
      !openLocalWindow?.(target) &&
      openExternalLinks &&
      ["https:", "http:"].includes(target.protocol)
    ) {
      void shell.openExternal(target.href).catch(() => {});
    }
    return { action: "deny" };
  });
}
