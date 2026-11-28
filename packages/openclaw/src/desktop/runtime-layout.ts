import { join } from "node:path";

export const RUNTIME_MANIFEST = "runtime-manifest.json";

export function bundledRuntimePath(resourcesDir: string) {
  return join(resourcesDir, "openclaw-runtime");
}

export function preparedRuntimePath(packageDir: string) {
  return bundledRuntimePath(join(packageDir, "out"));
}
