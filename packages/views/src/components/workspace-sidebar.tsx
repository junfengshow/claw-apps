import { Bot, MessageSquare, Plus, Settings } from "lucide-react";
import { Link, NavLink, useSearchParams } from "react-router";
import { appSessionPrefix } from "@claw-apps/openclaw";
import { useApp } from "../hooks/gateway";
import type { WorkspaceState } from "../hooks/workspace";
import { agentPath, sessionName } from "../pages/agents";
import { workspaceFeatures, type WorkspaceFeature } from "../pages/features";

const sessionDate = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" });

export function WorkspaceSidebar({ workspace, features, onNavigate }: {
  workspace: Pick<WorkspaceState, "currentAgent" | "selectedAgent" | "sessionList">;
  features: readonly WorkspaceFeature[];
  onNavigate: () => void;
}) {
  const { id } = useApp();
  const { currentAgent, selectedAgent, sessionList } = workspace;
  const [search] = useSearchParams();
  const currentSessionId = search.get("session");
  const sessionPrefix = selectedAgent ? appSessionPrefix(id, selectedAgent.id) : "";

  return (
    <>
      <nav className="sidebar__navigation" aria-label="工作台">
        <NavLink className="button button--secondary sidebar__new" to="/tasks/new" onClick={onNavigate}>
          <Plus size={18} /> 新建任务
        </NavLink>
        <NavLink className="sidebar__link" to="/assistants" onClick={onNavigate}>
          <Bot size={17} /> 助理
        </NavLink>
        {features.map((feature) => {
          const { title, Icon } = workspaceFeatures[feature];
          return (
            <NavLink key={feature} to={`/${feature}`} className="sidebar__link" onClick={onNavigate}>
              <Icon size={17} /> {title}
            </NavLink>
          );
        })}
      </nav>
      <nav className="sidebar__content" aria-label="最近会话">
        <h2>最近会话</h2>
        {selectedAgent && sessionList.sessions.map((session) => {
          const sessionId = session.key.slice(sessionPrefix.length);
          const active = Boolean(currentAgent) && currentSessionId === sessionId;
          const title = sessionName(session);
          const updatedAt = new Date(session.updatedAt ?? NaN);
          return (
            <Link key={session.key} className={`sidebar__link recent-link${active ? " is-active" : ""}`}
              to={`${agentPath(selectedAgent.id)}?session=${sessionId}`} onClick={onNavigate}
              aria-current={active ? "page" : undefined} title={title}>
              <MessageSquare size={15} />
              <span className="sidebar__label">{title}</span>
              {Number.isFinite(updatedAt.getTime()) && (
                <time dateTime={updatedAt.toISOString()}>{sessionDate.format(updatedAt)}</time>
              )}
            </Link>
          );
        })}
        {!sessionList.sessions.length && <p className="sidebar__empty">暂无会话</p>}
      </nav>
      <div className="sidebar__footer">
        <NavLink to="/settings" className="sidebar__link" onClick={onNavigate}>
          <Settings size={17} /> 设置
        </NavLink>
      </div>
    </>
  );
}
