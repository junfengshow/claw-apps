import { existsSync } from "node:fs";
import { cp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import { appAgentTemplatesPath } from "../src/runtime/layout.ts";

export async function stageGatewayResources(outputDir: string, appDir: string) {
  const require = createRequire(import.meta.url);
  const sdkRequire = createRequire(require.resolve("@openclaw/gateway-client"));
  const webSocket = dirname(sdkRequire.resolve("ws/package.json"));
  const packageDir = dirname(require.resolve("@claw-apps/openclaw/package.json"));

  const source = appAgentTemplatesPath(appDir);
  const destination = join(outputDir, "agents", basename(appDir));
  // 第一步，清空此前的应用模板产物，源文件移除后也能生效。
  await rm(destination, { recursive: true, force: true });
  // 第二步，随包保留共享默认模板和当前应用的所有内置 Agent 文件。
  await Promise.all([
    cp(webSocket, join(outputDir, "node_modules", "ws"), { recursive: true }),
    cp(join(packageDir, "agents", "main"), join(outputDir, "agents", "main"), { recursive: true }),
    existsSync(source) && cp(source, destination, { recursive: true }),
  ]);
}
