import { ArrowUp, Bot, CircleAlert, Square } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@claw-apps/ui";
import { useApp } from "../hooks/gateway";
import { useChat } from "../hooks/chat";

export function ChatPanel({ sessionKey, name, refreshSessions, onMessageSent, onBusyChange }: {
  sessionKey: string;
  name: string;
  refreshSessions: () => void;
  onMessageSent?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { status } = useApp();
  const connected = status.phase === "connected";
  const { messages, run, loading, error, send, abort } = useChat(sessionKey, refreshSessions);
  const [draft, setDraft] = useState("");
  const timeline = useRef<HTMLDivElement>(null);
  const welcome = messages.length === 0 && !loading && !run;
  const busy = loading || Boolean(run) || Boolean(draft.trim());

  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);

  useEffect(() => {
    if (timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight;
  }, [messages, run]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!connected || !draft.trim() || run || loading) return;
    const text = draft;
    setDraft("");
    void send(text).then((accepted) => {
      if (accepted) onMessageSent?.();
      else setDraft((current) => current || text);
    });
  }

  return (
    <div className={`chat-panel${welcome ? " chat-panel--welcome" : ""}`}>
      {/* 空白会话居中展示输入区，开始聊天后同一个输入框移到底部，保留键盘焦点。 */}
      <div className="timeline" ref={timeline}>
        {welcome && (
          <div className="chat-welcome">
            <span className="chat-welcome__icon" aria-hidden="true"><Bot size={28} strokeWidth={1.6} /></span>
            <h2>和 {name} 聊聊</h2>
          </div>
        )}
        {messages.length === 0 && !run && loading && (
          <p className="page-feedback" role="status">正在读取会话…</p>
        )}
        {(messages.length > 0 || run) && (
          <div className="transcript" role="log" aria-label="会话消息" aria-live="off">
            {messages.map(({ role, text }, index) => (
              <article key={index} className={`message message--${role}`}>
                <span className="message__author">{role === "user" ? "你" : name}</span>
                {role === "user" ? <p className="message__plain">{text}</p> : <MessageContent text={text} />}
              </article>
            ))}
            {run && (
              <article className="message message--assistant">
                <span className="message__author">{name}</span>
                {run.text && run.text.trim() !== "NO_REPLY"
                  ? <MessageContent text={run.text} />
                  : <p className="message__pending" role="status">正在生成回复…</p>}
              </article>
            )}
          </div>
        )}
      </div>
      <div className="composer-wrap">
        {error && <p className="error-line" role="alert"><CircleAlert size={16} /> {error}</p>}
        <form className="composer" onSubmit={submit}>
          <textarea name="message" aria-label="消息" placeholder={connected ? `发送消息给 ${name}` : "等待网关连接"}
            value={draft} rows={2} disabled={!connected}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }} />
          <div className="composer__actions">
            <span className="composer__hint">Shift + Enter 换行</span>
            {run
              ? <Button variant="secondary" onClick={() => void abort()} disabled={!connected}><Square size={15} /> 停止</Button>
              : <Button type="submit" disabled={!connected || loading || !draft.trim()}>发送 <ArrowUp size={16} /></Button>}
          </div>
        </form>
      </div>
    </div>
  );
}

function MessageContent({ text }: { text: string }) {
  return (
    <div className="message__markdown">
      <Markdown remarkPlugins={[remarkGfm]} skipHtml disallowedElements={["img"]}
        components={{
          a: ({ node: _node, href, children, ...props }) =>
            href && /^https?:\/\//i.test(href)
              ? <a {...props} href={href} target="_blank" rel="noreferrer">{children}</a>
              : <span>{children}</span>,
        }}>
        {text}
      </Markdown>
    </div>
  );
}
