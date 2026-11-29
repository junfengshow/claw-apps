import { join, resolve } from "node:path";
import { stageGatewayResources } from "@claw-apps/openclaw/build/desktop-resources";
import type { RendererViteConfig, UserConfig } from "electron-vite";
import { linkedViteCacheDir } from "../../../scripts/vite-cache.mts";

export function createDesktopViteConfig(
  appDir: string,
  rendererPlugins: RendererViteConfig["plugins"],
): UserConfig {
  const rendererRoot = join(appDir, "src/renderer");
  const packagesDir = resolve(appDir, "../../packages");

  return {
    main: {
      plugins: [
        {
          name: "claw-apps:gateway-resources",
          writeBundle({ dir }) {
            return stageGatewayResources(dir ?? join(appDir, "out/main"), appDir);
          },
        },
      ],
      build: {
        // 安装包只复制构建产物，主进程依赖与图标一同打包。
        externalizeDeps: false,
        rollupOptions: { input: join(appDir, "src/electron/main.ts") },
      },
    },
    preload: {
      build: {
        // 沙箱 preload 需要一个包含桥接代码的 CommonJS 文件。
        externalizeDeps: false,
        rollupOptions: {
          input: join(appDir, "src/electron/preload.ts"),
          output: { format: "cjs", entryFileNames: "preload.cjs" },
        },
      },
    },
    renderer: {
      root: rendererRoot,
      base: "./",
      cacheDir: linkedViteCacheDir(appDir, packagesDir),
      plugins: rendererPlugins,
      // 共享源码使用当前应用安装的 React 与路由实例，保持 Hooks 和上下文一致。
      resolve: { dedupe: ["react", "react-dom", "react-router"] },
      server: {
        host: "127.0.0.1",
        fs: { allow: [appDir, packagesDir] },
      },
      build: { minify: true, rollupOptions: { input: join(rendererRoot, "index.html") } },
    },
  };
}
