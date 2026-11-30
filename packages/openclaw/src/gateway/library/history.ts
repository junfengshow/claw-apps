import { isTaskPath } from "./task-path.ts";

type HistoryMessage = {
  role?: string;
  content?: unknown;
  toolCallId?: string;
  isError?: boolean;
};

type ToolCall = {
  type?: string;
  id?: string;
  name?: string;
  arguments?: PathArgs;
  input?: PathArgs;
  args?: PathArgs;
};

type PathArgs = { path?: unknown; file_path?: unknown; filePath?: unknown; file?: unknown };

// 旧会话可能只保留工具调用和结果。识别确认写入的文件名，仅用于聊天回显。
export function readHistoricalTaskFileNames(messages: unknown[]) {
  const pending = new Map<string, string>();
  const names = new Set<string>();
  for (const message of messages as (HistoryMessage | null)[]) {
    if (message?.role === "assistant" && Array.isArray(message.content)) {
      for (const call of message.content as (ToolCall | null)[]) {
        if (typeof call?.type !== "string" || typeof call.id !== "string") continue;
        const type = call.type.toLowerCase().replace(/[_-]/g, "");
        if (type !== "toolcall" && type !== "tooluse") continue;
        if (call.name !== "write" && call.name !== "edit") continue;
        const args = call.arguments ?? call.input ?? call.args;
        const path = args?.path ?? args?.file_path ?? args?.filePath ?? args?.file;
        if (typeof path !== "string") continue;
        const parts = path.replaceAll("\\", "/").split("/");
        const name = parts.at(-1);
        if (
          isTaskPath(name) &&
          !parts.slice(0, -1).some((part) => /^(?:memory|skills)$/i.test(part))
        ) {
          pending.set(call.id, name);
        }
      }
    } else if (message?.role === "toolResult" && typeof message.toolCallId === "string") {
      const name = pending.get(message.toolCallId);
      pending.delete(message.toolCallId);
      if (name && message.isError === false) names.add(name);
    }
  }
  return [...names];
}
