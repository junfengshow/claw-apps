import { execFileSync } from "node:child_process";
import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";
import { bundledRuntimePath, preparedRuntimePath, RUNTIME_MANIFEST } from "../src/desktop/runtime-layout.ts";

export async function bundleOpenClawRuntime(resourcesDir) {
  const source = preparedRuntimePath(join(import.meta.dirname, ".."));
  const destination = bundledRuntimePath(resourcesDir);

  // 第一步，原样复制完整的 npm 安装目录，保留运行时依赖和相对符号链接。
  await cp(source, destination, { recursive: true, verbatimSymlinks: true });

  // 第二步，验证安装包中的独立 Node.js 能够执行 OpenClaw CLI。
  const manifest = JSON.parse(await readFile(join(destination, RUNTIME_MANIFEST), "utf8"));
  execFileSync(join(destination, manifest.nodeExecutable), [
    join(destination, manifest.openclawEntry), "--version",
  ], { cwd: destination, stdio: "inherit", timeout: 30_000 });
}
