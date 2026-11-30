import { isAbsolute, relative, sep } from "node:path";
import type { GatewayNotice } from "../protocol.ts";
import { isTaskPath } from "./task-path.ts";

type ToolEvent = {
  sessionKey?: string;
  runId?: string;
  stream?: string;
  data?: {
    phase?: string;
    name?: string;
    toolCallId?: string;
    isError?: boolean;
    args?: { path?: unknown; file_path?: unknown; filePath?: unknown; file?: unknown };
  };
};

function fileName(path: unknown, stateDir: string) {
  if (typeof path !== "string") return;
  let taskPath = path;
  if (isAbsolute(path)) {
    const [workspace, ...parts] = relative(stateDir, path).split(sep);
    if (!/^workspace(?:-[a-z0-9_-]+)?$/i.test(workspace)) return;
    taskPath = parts.join("/");
  }
  taskPath = taskPath.replaceAll("\\", "/").replace(/^\.\//, "");
  return isTaskPath(taskPath) ? taskPath.split("/").at(-1) : undefined;
}

export function trackTaskFiles(stateDir: string) {
  const writes = new Map<string, Map<string, NonNullable<GatewayNotice["taskFile"]>>>();
  return function read(event: { event: string; payload?: unknown }): GatewayNotice["taskFile"] {
    if (event.event !== "agent" && event.event !== "session.tool" && event.event !== "chat") return;
    const payload = event.payload as (ToolEvent & { state?: string }) | undefined;
    if (!payload || typeof payload.runId !== "string") return;
    const { runId, sessionKey, data } = payload;
    if (event.event === "chat") {
      if (payload.state === "final" || payload.state === "error" || payload.state === "aborted")
        writes.delete(runId);
      return;
    }
    if (
      (event.event === "agent" && payload.stream !== "tool") ||
      !data ||
      typeof data.toolCallId !== "string" ||
      typeof sessionKey !== "string"
    )
      return;
    const { phase, toolCallId, name, args, isError } = data;

    // 第一步，记录写入或修改工具的文件名。不转发工具参数和内容。
    if (phase === "start" && (name === "write" || name === "edit")) {
      const target = fileName(
        args?.path ?? args?.file_path ?? args?.filePath ?? args?.file,
        stateDir,
      );
      if (!target) return;
      const run = writes.get(runId) ?? new Map();
      run.set(toolCallId, { sessionKey, name: target });
      writes.set(runId, run);
      return;
    }
    // 第二步，工具确认成功后再显示文件名。保存仍以网关登记的会话产物为准。
    if (phase !== "result") return;
    const run = writes.get(runId);
    const file = run?.get(toolCallId);
    run?.delete(toolCallId);
    if (!run?.size) writes.delete(runId);
    if (isError === false && file?.sessionKey === sessionKey) return file;
  };
}
