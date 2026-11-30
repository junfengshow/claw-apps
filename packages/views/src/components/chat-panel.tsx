import { Bot, Paperclip } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ChatComposer, type ChatComposerProps, type ChatDraft } from "@claw-apps/chat-composer";
import "@claw-apps/chat-composer/styles.css";
import { ChatOutput } from "@claw-apps/chat-output";
import "@claw-apps/chat-output/styles.css";
import { AgentAvatar } from "@claw-apps/ui";
import { useChat } from "../hooks/chat";
import { useApp } from "../hooks/gateway";
import { ChatArtifacts } from "./chat-artifacts";

export type TaskWelcome = {
  beforeComposer: ReactNode;
  afterComposer: ReactNode;
  draft: NonNullable<ChatComposerProps["draft"]>;
  prepareText: (text: string) => string;
};

export function ChatPanel({
  sessionKey, name, agentId, avatarUrl, emoji, sessions, onNewSession, onSelectSession,
  refreshSessions, onMessageSent, onBusyChange, syncChannelMessages, taskWelcome,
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
  taskWelcome?: TaskWelcome;
}) {
  const { gateway, library, status } = useApp();
  const connected = status.phase === "connected";
  const { messages, historicalFiles, run, loading, error, session, send, abort } = useChat(
    sessionKey,
    refreshSessions,
    syncChannelMessages,
  );
  const [hasDraft, setHasDraft] = useState(false);
  const timeline = useRef<HTMLDivElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const visibleMessages = run
    ? [...messages, { role: "assistant" as const, runId: run.id, text: run.text, attachments: run.attachments }]
    : messages;
  const hasMessages = visibleMessages.length > 0;
  // 有会话消息就挂载文件结果，旧网关未提供会话内部 ID 时也可以查询。
  const showTranscript = hasMessages || Boolean(library && (session.id || historicalFiles.length));
  const resultAttachments = library
    ? visibleMessages.flatMap(({ role, attachments }) =>
        role === "assistant" ? attachments ?? [] : [],
      )
    : [];
  const welcome = messages.length === 0 && !loading && !run;
  const taskStart = welcome ? taskWelcome : undefined;
  const busy = loading || Boolean(run) || hasDraft;
  const loadModels = useCallback(async () => {
    const { models } = await gateway.request("models.list", session.id ? { sessionKey } : { agentId });
    return models;
  }, [agentId, gateway, session.id, sessionKey]);
  const loadConnectors = useCallback(() => gateway.listMcpConnectors(), [gateway]);

  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);

  useEffect(() => {
    const content = transcript.current;
    const viewport = timeline.current;
    if (!content || !viewport) return;
    // 文字显示可能晚于网关事件，跟随内容实际高度，同时保留用户向上翻阅的位置。
    const observer = new ResizeObserver(() => {
      if (followLatest.current) viewport.scrollTop = viewport.scrollHeight;
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [showTranscript]);

  async function submit(draft: ChatDraft) {
    const accepted = await send(draft, taskStart?.prepareText);
    if (accepted) {
      followLatest.current = true;
      if (timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight;
      onMessageSent?.();
    }
    return accepted;
  }

  return (
    <div className={`chat-panel${welcome ? " chat-panel--welcome" : ""}${taskStart ? " chat-panel--task" : ""}`}>
      {/* 空白会话居中展示输入区，开始聊天后同一个输入框移到底部，保留键盘焦点。 */}
      <div className="timeline" ref={timeline} onScroll={({ currentTarget }) => {
        const { scrollHeight, scrollTop, clientHeight } = currentTarget;
        followLatest.current = scrollHeight - scrollTop - clientHeight <= 24;
      }}>
        {welcome && (
          <div className="chat-welcome">
            <span className="chat-welcome__icon" aria-hidden="true"><Bot size={28} strokeWidth={1.6} /></span>
            {taskStart ? <h1>{name}</h1> : <h2>和 {name} 聊聊</h2>}
          </div>
        )}
        {messages.length === 0 && !run && loading && (
          <p className="page-feedback" role="status">正在读取会话…</p>
        )}
        {showTranscript && (
          <div className="transcript" ref={transcript} role="log" aria-label="会话消息" aria-live="off">
            {visibleMessages.map(({ role, text, attachments, runId }, index) => {
              const streaming = runId !== undefined && runId === run?.id;
              const animate = runId !== undefined && index === visibleMessages.length - 1;
              const visibleText = text.trim();
              const hasText = Boolean(visibleText) && visibleText !== "NO_REPLY";
              const pending = streaming && !hasText && !attachments?.length;
              return (
                <article key={runId ?? index} className={`message message--${role}`}
                  aria-label={role === "user" ? "用户消息" : undefined}>
                  {role === "assistant" && <AssistantMessageAuthor name={name} avatarUrl={avatarUrl} emoji={emoji} />}
                  {role === "user"
                    ? text && <p className="message__plain">{text}</p>
                    : pending
                      ? <p className="message__pending" role="status">正在生成回复…</p>
                      : hasText && <ChatOutput text={text} streaming={streaming} animate={animate} />}
                  {attachments && attachments.length > 0 && (
                    <ul className="message__attachments" aria-label="消息附件">
                      {attachments.map((file, index) => <li key={index}><Paperclip size={13} />{file}</li>)}
                    </ul>
                  )}
                </article>
              );
            })}
            {library && (
              <ChatArtifacts
                key={sessionKey}
                sessionKey={sessionKey}
                agentId={agentId}
                attachments={resultAttachments}
                historicalFiles={historicalFiles}
              />
            )}
          </div>
        )}
      </div>
      {taskStart?.beforeComposer}
      <ChatComposer name={name} connected={connected} loading={loading} running={Boolean(run)}
        error={error} sessionKey={sessionKey} sessions={sessions} settings={session.settings}
        draft={taskWelcome?.draft}
        defaultModel={session.defaultModel} activeGoal={session.goal?.status === "active" ? session.goal.objective : undefined}
        loadModels={loadModels} loadConnectors={connected && status.canManageConnectors ? loadConnectors : undefined}
        connectorSettingsLink={<Link to="/settings?tab=gateway">网关设置</Link>}
        onSubmit={submit} onAbort={() => void abort()} onDraftChange={setHasDraft}
        onNewSession={onNewSession} onSelectSession={onSelectSession} />
      {taskStart?.afterComposer}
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
