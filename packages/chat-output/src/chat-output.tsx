import { lazy, Suspense } from "react";
import type { ChatOutputProps } from "./streamdown-output";

// 首次显示助理回复时再加载 Markdown 渲染器，加载期间仍显示收到的文字。
const StreamdownOutput = lazy(() => import("./streamdown-output"));

export function ChatOutput(props: ChatOutputProps) {
  return (
    <Suspense fallback={<div className="chat-output chat-output--plain">{props.text}</div>}>
      <StreamdownOutput {...props} />
    </Suspense>
  );
}
