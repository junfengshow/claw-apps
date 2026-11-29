import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { linkedViteCacheDir } from "../../scripts/vite-cache.mts";
import { devGatewaySettings } from "./dev-server/gateway-settings.ts";

const LOCAL_WEB_PORT = 5173;
const packagesDir = resolve("../../packages");

export default defineConfig({
  base: "./",
  cacheDir: linkedViteCacheDir(process.cwd(), packagesDir),
  plugins: [react(), devGatewaySettings()],
  // 共享源码使用当前应用安装的 React 与路由实例，保持 Hooks 和上下文一致。
  resolve: { dedupe: ["react", "react-dom", "react-router"] },
  server: {
    host: "127.0.0.1",
    port: LOCAL_WEB_PORT,
    strictPort: true,
    fs: { allow: [process.cwd(), packagesDir] },
  },
});
