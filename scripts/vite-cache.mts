import { createHash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function linkedViteCacheDir(appDir: string, packagesDir: string) {
  const hash = createHash("sha256");
  // Vite 只读取应用的锁文件。共享包独立安装后，用各自的锁文件区分预构建缓存。
  for (const lockfile of globSync("*/pnpm-lock.yaml", { cwd: packagesDir }).sort()) {
    hash.update(lockfile);
    hash.update(readFileSync(join(packagesDir, lockfile)));
  }
  return join(appDir, "node_modules", `.vite-${hash.digest("hex").slice(0, 12)}`);
}
