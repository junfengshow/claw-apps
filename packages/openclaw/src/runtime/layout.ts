import { dirname, join } from "node:path";

export const RUNTIME_MANIFEST = "runtime-manifest.json";
// 记录开发源码覆盖的插件 ID，下一次准备时据此恢复或移除已删除的插件。
export const LOCAL_PLUGIN_INDEX = ".claw-apps-local-plugins.json";

export function bundledRuntimePath(resourcesDir: string) {
  return join(resourcesDir, "openclaw-runtime");
}

export function preparedRuntimePath(packageDir: string) {
  return bundledRuntimePath(join(packageDir, "out"));
}

export function runtimeAgentsPath(runtimeDir: string) {
  return join(runtimeDir, "agents");
}

export function appAgentTemplatesPath(appDir: string) {
  return join(appDir, "agents");
}

export function runtimePluginLinkPath(runtimeDir: string) {
  return join(runtimeDir, "plugins");
}

export function bundledPluginsPath(runtimeDir: string, openclawEntry: string) {
  return join(runtimeDir, dirname(openclawEntry), "dist", "extensions");
}

export function bundledPluginPath(runtimeDir: string, openclawEntry: string, id: string) {
  return join(bundledPluginsPath(runtimeDir, openclawEntry), id);
}
