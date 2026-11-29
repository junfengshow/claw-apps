import { cp } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

export async function stageGatewayResources(outputDir: string) {
  const require = createRequire(import.meta.url);
  const sdkRequire = createRequire(require.resolve("@openclaw/gateway-client"));
  const webSocket = dirname(sdkRequire.resolve("ws/package.json"));
  const packageDir = dirname(require.resolve("@claw-apps/openclaw/package.json"));

  // 主进程运行时需要完整的 ws 包和可复制到用户工作区的 Agent 模板。
  await Promise.all([
    cp(webSocket, join(outputDir, "node_modules", "ws"), { recursive: true }),
    cp(join(packageDir, "agents", "main"), join(outputDir, "agents", "main"), { recursive: true }),
  ]);
}
