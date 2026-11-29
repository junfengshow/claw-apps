import { app } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { LocalGatewayProfile } from "@claw-apps/openclaw/gateway";
import { localGatewayStateDir } from "@claw-apps/openclaw/gateway/local";
import { resolveRuntimePath, type BundledGatewayRuntime } from "@claw-apps/openclaw/runtime";

export function resolveDesktopPaths(mainDir: string) {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  return {
    rendererUrl: devUrl
      ? new URL(devUrl).href
      : pathToFileURL(join(mainDir, "../renderer/index.html")).href,
    preload: join(mainDir, "../preload/preload.cjs"),
  };
}

// 由调用方决定何时初始化网关，运行时与状态目录按当前应用定位。
export function createDesktopRuntime(
  mainDir: string,
  localGateway: LocalGatewayProfile,
  appId: string,
): BundledGatewayRuntime {
  return {
    root: resolveRuntimePath(app.isPackaged ? process.resourcesPath : undefined),
    stateDir: localGatewayStateDir(localGateway.directoryName),
    defaultPort: localGateway.port,
    required: app.isPackaged,
    development: !app.isPackaged,
    mainWorkspaceTemplates: join(mainDir, "agents", "main"),
    agentTemplate: appId,
  };
}
