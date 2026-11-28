import { accessSync, constants } from "node:fs";
import { createRequire } from "node:module";

// Electron 45 在加载包入口时按需下载二进制，electron-vite 启动时直接读取已生成的 path.txt。
if (!process.env.ELECTRON_EXEC_PATH) {
  const require = createRequire(import.meta.url);
  accessSync(require("electron"), constants.X_OK);
}
