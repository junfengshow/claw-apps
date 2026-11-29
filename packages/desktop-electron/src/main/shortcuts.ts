import { Menu, type MenuItemConstructorOptions } from "electron";

const shortcuts = {
  toggleDevTools: { role: "toggleDevTools", accelerator: "Command+I" },
} satisfies Record<string, MenuItemConstructorOptions>;

// 桌面应用快捷键由原生菜单统一注册，仅在应用获得焦点时生效。
export function registerDesktopShortcuts() {
  if (process.platform !== "darwin") return;

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "appMenu" },
      { role: "fileMenu" },
      { role: "editMenu" },
      {
        role: "viewMenu",
        submenu: [
          { role: "reload" },
          { role: "forceReload" },
          shortcuts.toggleDevTools,
          // 保留 Electron 默认组合键，菜单中展示项目配置的快捷键。
          { role: "toggleDevTools", visible: false, acceleratorWorksWhenHidden: true },
          { type: "separator" },
          { role: "resetZoom" },
          { role: "zoomIn" },
          { role: "zoomOut" },
          { type: "separator" },
          { role: "togglefullscreen" },
        ],
      },
      { role: "windowMenu" },
    ]),
  );
}
