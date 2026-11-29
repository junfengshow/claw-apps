import { execFileSync } from "node:child_process";
import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  bundledRuntimePath,
  preparedRuntimePath,
  RUNTIME_MANIFEST,
  runtimeAgentsPath,
  runtimePluginLinkPath,
} from "../src/runtime/layout.ts";

export async function bundleOpenClawRuntime(resourcesDir) {
  const source = preparedRuntimePath(join(import.meta.dirname, ".."));
  const destination = bundledRuntimePath(resourcesDir);

  // 第一步，保留 npm 依赖的相对链接。安装版使用各自主进程产物中的 Agent 模板。
  const agents = runtimeAgentsPath(source);
  const pluginLink = runtimePluginLinkPath(source);
  await cp(source, destination, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (path) => path !== agents && path !== pluginLink,
  });

  // 第二步，验证安装包中的独立 Node.js 能够执行 OpenClaw CLI，并给成品首次启动留出校验时间。
  const manifest = JSON.parse(await readFile(join(destination, RUNTIME_MANIFEST), "utf8"));
  execFileSync(
    join(destination, manifest.nodeExecutable),
    [join(destination, manifest.openclawEntry), "--version"],
    { cwd: destination, stdio: "inherit", timeout: 120_000 },
  );
}
