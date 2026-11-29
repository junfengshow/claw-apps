import { open } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isLogLevel, isLogScope, type LogLevel, type LogScope } from "./contract.ts";

export type DesktopLogEntry = {
  time: string;
  level: LogLevel;
  scope: LogScope;
  event: string;
  fields: Record<string, unknown>;
};

async function readLogFile(path: string) {
  try {
    const file = await open(path, "r");
    try {
      const { dev, ino } = await file.stat();
      return { id: `${dev}:${ino}`, text: await file.readFile("utf8") };
    } finally {
      await file.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

function parseRecord(line: string): DesktopLogEntry | undefined {
  try {
    const { time, level, scope, event, ...fields } = JSON.parse(line);
    if (
      typeof time === "string" &&
      Number.isFinite(Date.parse(time)) &&
      isLogLevel(level) &&
      isLogScope(scope) &&
      typeof event === "string"
    ) {
      return { time, level, scope, event, fields };
    }
  } catch {
    // 活动文件正在写入时，跳过尚未完整写入的一行。
  }
}

export function desktopLogArchivePath(filePath: string) {
  return join(dirname(filePath), "main.old.log");
}

export async function readDesktopLogs(filePath: string, limit = Infinity) {
  const archivePath = desktopLogArchivePath(filePath);
  let [current, archive] = await Promise.all([readLogFile(filePath), readLogFile(archivePath)]);
  // 轮转可能发生在打开两个文件之间。若两个句柄指向同一文件，重新读取活动文件。
  if (current && current.id === archive?.id) {
    archive = current;
    current = await readLogFile(filePath);
  }

  const records: DesktopLogEntry[] = [];
  for (const file of [current, current && current.id === archive?.id ? undefined : archive]) {
    if (!file) continue;
    const lines = file.text.trimEnd().split("\n");
    for (let index = lines.length - 1; index >= 0 && records.length < limit; index -= 1) {
      const record = parseRecord(lines[index]);
      if (record) records.push(record);
    }
    if (records.length >= limit) break;
  }
  return records;
}
