import { BrowserWindow } from "electron";
import { configureWindowNavigation } from "@claw-apps/desktop-electron/main";
import { readDiscoverPreview } from "@claw-apps/views/discover-preview-route";

export function discoverWindowOpener(parent: BrowserWindow, rendererUrl: string) {
  return (target: URL) => {
    // 只接受当前应用的入口和已注册的预览路由。
    const previewUrl = new URL(rendererUrl);
    previewUrl.hash = target.hash;
    if (previewUrl.href !== target.href || !readDiscoverPreview(target.hash)) return false;

    const preview = new BrowserWindow({
      parent,
      width: 1180,
      height: 820,
      minWidth: 380,
      minHeight: 480,
      show: false,
      autoHideMenuBar: true,
      // 模板组件只展示本地内容，预览窗口使用无桥接的沙箱。
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    configureWindowNavigation(preview.webContents);
    void preview
      .loadURL(target.href)
      .then(() => {
        if (!preview.isDestroyed()) preview.show();
      })
      .catch(() => {
        if (!preview.isDestroyed()) preview.destroy();
      });
    return true;
  };
}
