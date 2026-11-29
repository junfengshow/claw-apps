import { randomUUID } from "node:crypto";
import { link, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export async function readLocalFileIfPresent(path: string) {
  try {
    return await readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

async function publishLocalFile(
  path: string,
  contents: string | Buffer,
  publish: (staged: string, destination: string) => Promise<void>,
) {
  // 先在目标所在目录写完临时文件，再发布到正式路径，读者始终拿到完整文件。
  const staged = join(dirname(path), `.claw-apps-${randomUUID()}.tmp`);
  try {
    await writeFile(staged, contents, { mode: 0o600, flag: "wx" });
    await publish(staged, path);
  } finally {
    await rm(staged, { force: true });
  }
}

// 硬链接只在目标缺失时成功，并发初始化时保留先写入的文件。
export async function writeLocalFileIfMissing(path: string, contents: string | Buffer) {
  try {
    await publishLocalFile(path, contents, link);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
}

export function replaceLocalFile(path: string, contents: string | Buffer) {
  return publishLocalFile(path, contents, rename);
}
