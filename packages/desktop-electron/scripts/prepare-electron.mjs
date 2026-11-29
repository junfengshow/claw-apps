import { accessSync, constants } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

export function prepareElectron(appDir) {
  if (process.env.ELECTRON_EXEC_PATH) return;

  // Electron 45 按需下载二进制，electron-vite 启动时直接读取当前应用的 path.txt。
  const require = createRequire(join(appDir, "package.json"));
  accessSync(require("electron"), constants.X_OK);
}
