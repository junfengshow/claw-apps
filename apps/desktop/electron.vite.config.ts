import { resolve } from "node:path";
import { stageGatewayResources } from "@claw-apps/openclaw/build/desktop-resources";
import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";
import { linkedViteCacheDir } from "../../scripts/vite-cache.mts";

const rendererRoot = resolve("src/renderer");
const packagesDir = resolve("../../packages");

export default defineConfig({
  main: {
    plugins: [{
      name: "claw-apps:gateway-resources",
      writeBundle({ dir }) {
        return stageGatewayResources(dir ?? resolve("out/main"));
      },
    }],
    build: {
      externalizeDeps: {
        // 程序坞 Logo 由主进程构建复制为本地资源，不能按 Node 依赖留到运行时解析。
        exclude: ["@claw-apps/openclaw", "@claw-apps/desktop-logger", "@claw-apps/ui", "electron-log"],
      },
      rollupOptions: { input: resolve("src/electron/main.ts") },
    },
  },
  preload: {
    build: {
      externalizeDeps: { exclude: ["@claw-apps/openclaw"] },
      rollupOptions: {
        input: resolve("src/electron/preload.ts"),
        output: { format: "cjs", entryFileNames: "preload.cjs" },
      },
    },
  },
  renderer: {
    root: rendererRoot,
    base: "./",
    cacheDir: linkedViteCacheDir(process.cwd(), packagesDir),
    plugins: [react()],
    // 共享源码使用当前应用安装的 React 与路由实例，保持 Hooks 和上下文一致。
    resolve: { dedupe: ["react", "react-dom", "react-router"] },
    server: {
      host: "127.0.0.1",
      fs: { allow: [process.cwd(), packagesDir] },
    },
    build: { minify: true, rollupOptions: { input: resolve(rendererRoot, "index.html") } },
  },
});
