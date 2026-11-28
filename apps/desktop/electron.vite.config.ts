import { resolve } from "node:path";
import { stageGatewayResources } from "@claw-apps/openclaw/desktop-build";
import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";

const rendererRoot = resolve("src/renderer");

export default defineConfig({
  main: {
    plugins: [{
      name: "claw-apps:gateway-resources",
      writeBundle({ dir }) {
        return stageGatewayResources(dir ?? resolve("out/main"));
      },
    }],
    build: {
      externalizeDeps: { exclude: ["@claw-apps/openclaw"] },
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
    plugins: [react()],
    // 共享源码使用当前应用安装的 React 与路由实例，保持 Hooks 和上下文一致。
    resolve: { dedupe: ["react", "react-dom", "react-router"] },
    server: {
      host: "127.0.0.1",
      fs: { allow: [process.cwd(), resolve("../../packages")] },
    },
    build: { minify: true, rollupOptions: { input: resolve(rendererRoot, "index.html") } },
  },
});
