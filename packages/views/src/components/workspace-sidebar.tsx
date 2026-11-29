import { Bot, MessageSquare, Plus, Settings, Trash2, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, useMatch, useSearchParams } from "react-router";
import { appSessionPrefix, type Session } from "@claw-apps/openclaw/gateway";
import { useApp } from "../hooks/gateway";
import type { WorkspaceState } from "../hooks/workspace";
import { agentName, agentPath, newTaskPath, sessionName } from "../pages/agents";
import { workspaceFeatures, type WorkspaceFeature } from "../pages/features";
import { SessionDeleteDialog } from "./session-delete-dialog";

const sessionDate = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" });

export type WorkspaceNavigationItem = {
  path: string;
  title: string;
  Icon: LucideIcon;
};

type RecentWorkspace = Pick<
  WorkspaceState,
  | "currentAgent"
  | "sessionGroups"
  | "sessionScope"
  | "refreshSessions"
  | "removeSession"
  | "loading"
  | "error"
>;

export function WorkspaceSidebar({
  workspace,
  features,
  navigationItems,
  onNavigate,
}: {
  workspace: RecentWorkspace;
  features: readonly WorkspaceFeature[];
  navigationItems: readonly WorkspaceNavigationItem[];
  onNavigate: () => void;
}) {
  const items = [
    ...features.map((feature) => ({ path: `/${feature}`, ...workspaceFeatures[feature] })),
    ...navigationItems,
  ];

  return (
    <>
      <nav className="sidebar__navigation" aria-label="工作台">
        <Link
          className="button button--secondary sidebar__new"
          to={newTaskPath()}
          onClick={onNavigate}
        >
          <Plus size={18} aria-hidden="true" /> 新建任务
        </Link>
        <NavLink className="sidebar__link" to="/assistants" onClick={onNavigate}>
          <Bot size={17} aria-hidden="true" /> 助理
        </NavLink>
        {items.map(({ path, title, Icon }) => (
          <NavLink key={path} to={path} className="sidebar__link" onClick={onNavigate}>
            <Icon size={17} aria-hidden="true" /> {title}
          </NavLink>
        ))}
      </nav>
      <RecentSessions key={workspace.sessionScope} workspace={workspace} onNavigate={onNavigate} />
      <div className="sidebar__footer">
        <NavLink to="/settings" className="sidebar__link" onClick={onNavigate}>
          <Settings size={17} aria-hidden="true" /> 设置
        </NavLink>
      </div>
    </>
  );
}

function RecentSessions({
  workspace,
  onNavigate,
}: {
  workspace: RecentWorkspace;
  onNavigate: () => void;
}) {
  const { id, status } = useApp();
  const { sessionGroups, currentAgent, refreshSessions, removeSession, loading, error } = workspace;
  const [search] = useSearchParams();
  const sessionRoute = useMatch("/agents/:agentId");
  const taskRoute = useMatch("/tasks/new");
  const currentSessionId = search.get("session");
  const currentSessionKey =
    sessionRoute && currentAgent && currentSessionId
      ? appSessionPrefix(id, currentAgent.id) + currentSessionId
      : undefined;
  const currentTaskAgent = taskRoute ? search.get("agent") : undefined;
  const [deleting, setDeleting] = useState<{ agentId: string; session: Session }>();
  const deletionGroup =
    deleting && sessionGroups.find(({ agent }) => agent.id === deleting.agentId);
  const deletionTarget =
    deleting && deletionGroup
      ? (deletionGroup.sessions.find(
          ({ key, sessionId }) =>
            key === deleting.session.key && sessionId === deleting.session.sessionId,
        ) ?? deleting.session)
      : undefined;
  const grouped = sessionGroups.length > 1;

  return (
    <>
      <nav className="sidebar__content" aria-label="最近会话">
        <h2>最近会话</h2>
        {sessionGroups.map((group) => {
          const { agent } = group;
          const sessions = (
            <RecentSessionList
              group={group}
              currentSessionKey={currentSessionKey}
              connected={status.phase === "connected"}
              onNavigate={onNavigate}
              onRetry={() => refreshSessions(agent.id)}
              onDelete={(session) => setDeleting({ agentId: agent.id, session })}
            />
          );
          // 单 Agent 沿用平铺列表。多个 Agent 时，分组标题就是该 Agent 的新建任务入口。
          if (!grouped) return <div key={agent.id}>{sessions}</div>;
          const name = agentName(agent);
          const label = `为「${name}」新建任务`;
          return (
            <section key={agent.id} className="recent-group" aria-label={name}>
              <Link
                className="sidebar__link recent-group__new"
                to={newTaskPath(agent.id)}
                onClick={onNavigate}
                aria-label={label}
                title={label}
                aria-current={currentTaskAgent === agent.id ? "page" : undefined}
              >
                <Bot size={16} aria-hidden="true" />
                <span className="sidebar__label">{name}</span>
                <Plus size={15} className="recent-group__plus" aria-hidden="true" />
              </Link>
              <div className="recent-group__list">{sessions}</div>
            </section>
          );
        })}
        {sessionGroups.length === 0 && (
          <p className="sidebar__empty" role="status">
            {loading ? "正在读取会话…" : error ? "无法读取会话" : "暂无会话"}
          </p>
        )}
      </nav>
      {deleting && deletionTarget && (
        <SessionDeleteDialog
          session={deletionTarget}
          remove={(session) => removeSession(deleting.agentId, session)}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}

function RecentSessionList({
  group,
  currentSessionKey,
  connected,
  onNavigate,
  onRetry,
  onDelete,
}: {
  group: WorkspaceState["sessionGroups"][number];
  currentSessionKey?: string;
  connected: boolean;
  onNavigate: () => void;
  onRetry: () => void;
  onDelete: (session: Session) => void;
}) {
  const { id } = useApp();
  const { agent, sessions, canDelete, error, loading } = group;
  const sessionPrefix = appSessionPrefix(id, agent.id);

  return (
    <>
      {sessions.map((session) => {
        const sessionId = session.key.slice(sessionPrefix.length);
        const active = currentSessionKey === session.key;
        const title = sessionName(session);
        const updatedAt = new Date(session.updatedAt ?? NaN);
        return (
          <div key={session.key} className="recent-session">
            <Link
              className={`sidebar__link recent-link${active ? " is-active" : ""}`}
              to={agentPath(agent.id, sessionId)}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              title={title}
            >
              <MessageSquare size={15} aria-hidden="true" />
              <span className="sidebar__label">{title}</span>
              {Number.isFinite(updatedAt.getTime()) && (
                <time dateTime={updatedAt.toISOString()}>{sessionDate.format(updatedAt)}</time>
              )}
            </Link>
            {canDelete && session.sessionId && (
              <button
                type="button"
                className="icon-button recent-session__delete"
                aria-label={`删除会话「${title}」`}
                title="删除会话"
                disabled={!connected}
                onClick={() => onDelete(session)}
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        );
      })}
      {error ? (
        <div className="recent-group__feedback">
          <p className="sidebar__empty" role="status">
            无法读取会话
          </p>
          {connected && (
            <button
              type="button"
              className="button button--ghost recent-group__retry"
              onClick={onRetry}
              aria-label={`重试读取「${agentName(agent)}」的会话`}
            >
              重试
            </button>
          )}
        </div>
      ) : (
        !sessions.length && (
          <p className="sidebar__empty" role={loading ? "status" : undefined}>
            {loading ? "正在读取会话…" : "暂无会话"}
          </p>
        )
      )}
    </>
  );
}
