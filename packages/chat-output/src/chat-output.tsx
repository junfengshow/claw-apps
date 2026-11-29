import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ChatOutputProps } from "./streamdown-output";

// 首次显示助理回复时再加载 Markdown 渲染器，加载期间仍显示收到的文字。
const StreamdownOutput = lazy(() => import("./streamdown-output"));
const characters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(listener: () => void) {
  const media = matchMedia(reducedMotionQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function prefersReducedMotion() {
  return matchMedia(reducedMotionQuery).matches;
}

export function ChatOutput({ animate, ...props }: ChatOutputProps & { animate?: boolean }) {
  return animate ? <TypewriterOutput {...props} /> : <MarkdownOutput {...props} />;
}

function TypewriterOutput({ text, streaming }: ChatOutputProps) {
  const reduceMotion = useSyncExternalStore(
    subscribeReducedMotion,
    prefersReducedMotion,
    () => true,
  );
  const [visible, setVisible] = useState("");
  const revealed = useRef("");

  useEffect(() => {
    // 网关替换正文时立即纠正，减弱动效时直接显示当前收到的全文。
    if (reduceMotion || !text.startsWith(revealed.current)) {
      revealed.current = text;
      setVisible(text);
      return;
    }
    const from = revealed.current.length;
    const remaining = text.length - from;
    if (!remaining) return;

    // 按完整字符揭示新增文本。大段增量加快追赶，避免网关已完成后仍排队很久。
    const segments = characters.segment(text);
    const duration = Math.min(remaining * 22, 440);
    const startedAt = performance.now();
    let frame = requestAnimationFrame(function reveal(now) {
      const count = Math.min(
        remaining,
        Math.max(1, Math.floor(((now - startedAt) / duration) * remaining)),
      );
      const character = segments.containing(from + count - 1)!;
      const end = character.index + character.segment.length;
      revealed.current = text.slice(0, end);
      setVisible(revealed.current);
      if (end < text.length) frame = requestAnimationFrame(reveal);
    });
    return () => cancelAnimationFrame(frame);
  }, [reduceMotion, text]);

  const shown = reduceMotion || !text.startsWith(visible) ? text : visible;
  return <MarkdownOutput text={shown} streaming={streaming || shown !== text} />;
}

function MarkdownOutput(props: ChatOutputProps) {
  return (
    <Suspense fallback={<div className="chat-output chat-output--plain">{props.text}</div>}>
      <StreamdownOutput {...props} />
    </Suspense>
  );
}
