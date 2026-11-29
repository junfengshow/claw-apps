import { Bot, Paperclip } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ChatComposer, type ChatDraft } from "@claw-apps/chat-composer";
import "@claw-apps/chat-composer/styles.css";
import { ChatOutput } from "@claw-apps/chat-output";
import "@claw-apps/chat-output/styles.css";
import { AgentAvatar } from "@claw-apps/ui";
import { useChat } from "../hooks/chat";
import { useApp } from "../hooks/gateway";

export function ChatPanel({
  sessionKey, name, agentId, avatarUrl, emoji, sessions, onNewSession, onSelectSession,
  refreshSessions, onMessageSent, onBusyChange, syncChannelMessages,
}: {
  sessionKey: string;
  name: string;
  agentId: string;
  avatarUrl?: string;
  emoji?: string;
  sessions: { key: string; label: string }[];
  onNewSession: () => void;
  onSelectSession: (key: string) => void;
  refreshSessions: () => void;
  onMessageSent?: () => void;
  onBusyChange?: (busy: boolean) => void;
  syncChannelMessages?: boolean;
}) {
  const { gateway, status } = useApp();
  const connected = status.phase === "connected";
  const { messages, run, loading, error, session, send, abort } = useChat(sessionKey, refreshSessions, syncChannelMessages);
  const [hasDraft, setHasDraft] = useState(false);
  const timeline = useRef<HTMLDivElement>(null);
  const welcome = messages.length === 0 && !loading && !run;
  const busy = loading || Boolean(run) || hasDraft;
  const loadModels = useCallback(async () => {
    const { models } = await gateway.request("models.list", session.id ? { sessionKey } : { agentId });
    return models;
  }, [agentId, gateway, session.id, sessionKey]);
  const loadConnectors = useCallback(() => gateway.listMcpConnectors(), [gateway]);

  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);

  useEffect(() => {
    if (timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight;
  }, [messages, run]);

  async function submit(draft: ChatDraft) {
    const accepted = await send(draft);
    if (accepted) onMessageSent?.();
    return accepted;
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
            {messages.map(({ role, text, attachments }, index) => (
              <article key={index} className={`message message--${role}`}
                aria-label={role === "user" ? "用户消息" : undefined}>
                {role === "assistant" && <AssistantMessageAuthor name={name} avatarUrl={avatarUrl} emoji={emoji} />}
                {role === "user"
                  ? text && <p className="message__plain">{text}</p>
                  : <ChatOutput text={text} />}
                {attachments && attachments.length > 0 && (
                  <ul className="message__attachments" aria-label="消息附件">
                    {attachments.map((file, index) => <li key={index}><Paperclip size={13} />{file}</li>)}
                  </ul>
                )}
              </article>
            ))}
            {run && (
              <article className="message message--assistant">
                <AssistantMessageAuthor name={name} avatarUrl={avatarUrl} emoji={emoji} />
                {run.text && run.text.trim() !== "NO_REPLY"
                  ? <ChatOutput text={run.text} streaming />
                  : <p className="message__pending" role="status">正在生成回复…</p>}
              </article>
            )}
          </div>
        )}
      </div>
      <ChatComposer name={name} connected={connected} loading={loading} running={Boolean(run)}
        error={error} sessionKey={sessionKey} sessions={sessions} settings={session.settings}
        defaultModel={session.defaultModel} activeGoal={session.goal?.status === "active" ? session.goal.objective : undefined}
        loadModels={loadModels} loadConnectors={connected && status.canManageConnectors ? loadConnectors : undefined}
        connectorSettingsLink={<Link to="/settings?tab=gateway">网关设置</Link>}
        onSubmit={submit} onAbort={() => void abort()} onDraftChange={setHasDraft}
        onNewSession={onNewSession} onSelectSession={onSelectSession} />
    </div>
  );
}

function AssistantMessageAuthor({ name, avatarUrl, emoji }: { name: string; avatarUrl?: string; emoji?: string }) {
  return (
    <header className="message__author">
      <AgentAvatar avatarUrl={avatarUrl} emoji={emoji} size="small" />
      <span>{name}</span>
    </header>
  );
}
