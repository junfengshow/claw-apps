import electronLog from "electron-log/node";
import { rmSync } from "node:fs";
import { join } from "node:path";
import type { LogFields, LogLevel, LogScope } from "./contract.ts";
import { desktopLogArchivePath } from "./reader.ts";

export type { LogLevel, LogScope } from "./contract.ts";

const SENSITIVE_FIELD =
  /token|password|secret|credential|authorization|cookie|api[-_]?key|payload/i;
const MAX_FIELD_LENGTH = 256;

// 主进程统一写入本应用的日志，多个应用各自轮转自己的文件。
export function createDesktopLogger({ appId, logsDir }: { appId: string; logsDir: string }) {
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(appId)) throw new Error("日志应用 ID 无效。");

  const filePath = join(logsDir, appId, "main.log");
  const log = electronLog.create({ logId: appId });
  const { file } = log.transports;
  // 即使指定了文件路径，electron-log 仍会先读取应用名；显式配置可从任意目录启动。
  file.setAppName(appId);
  file.resolvePathFn = () => filePath;
  file.format = "{text}";
  file.level = "info";
  file.maxSize = 2 * 1024 * 1024;
  file.writeOptions = { ...file.writeOptions, mode: 0o600 };
  log.transports.console.level = false;
  if (log.transports.ipc) log.transports.ipc.level = false;
  log.transports.remote.level = false;

  return {
    filePath,
    clear() {
      // 第一步，删除同一应用的轮转归档。若归档无法删除，先保留活动日志。
      rmSync(desktopLogArchivePath(filePath), { force: true });
      // 第二步，通过写入器清空活动日志并重置轮转计数。与同步写入保持同一执行顺序。
      if (!file.getFile().clear()) throw new Error("无法清空活动日志。");
    },
    write(scope: LogScope, level: LogLevel, event: string, fields: LogFields = {}) {
      // 调用方只传诊断字段；写盘前再遮蔽常见凭据字段并限制单个字段长度。
      const safeFields = Object.fromEntries(
        Object.entries(fields).map(([key, value]) => [
          key,
          SENSITIVE_FIELD.test(key)
            ? "[REDACTED]"
            : typeof value === "string"
              ? value.slice(0, MAX_FIELD_LENGTH)
              : value,
        ]),
      );
      log[level](
        JSON.stringify({
          ...safeFields,
          time: new Date().toISOString(),
          level,
          appId,
          scope,
          event,
        }),
      );
    },
  };
}
