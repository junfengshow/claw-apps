import { PanelLeft, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Link, Outlet, useMatch, useSearchParams } from "react-router";
import defaultLogo from "@claw-apps/ui/icons/logo/logo-red-52.png";
import { WorkspaceSidebar, type WorkspaceNavigationItem } from "../components/workspace-sidebar";
import { useApp } from "../hooks/gateway";
import { useWorkspace } from "../hooks/workspace";
import type { WorkspaceFeature } from "../pages/features";

// 工作区布局由各端共用，各端可以声明自己的功能入口。
export function WorkspaceLayout({
  features,
  navigationItems = [],
  entryAgentId,
}: {
  features: readonly WorkspaceFeature[];
  navigationItems?: readonly WorkspaceNavigationItem[];
  entryAgentId?: string;
}) {
  const { name, logo = defaultLogo } = useApp();
  const route = useMatch("/agents/:agentId");
  const assistant = useMatch("/assistants");
  const newTask = useMatch("/tasks/new");
  const [search] = useSearchParams();
  // 顶层入口可绑定指定 Agent。分组链接和已有会话链接仍使用各自的 Agent。
  const agentId =
    route?.params.agentId ?? (assistant || newTask ? search.get("agent") ?? entryAgentId : undefined);
  const workspace = useWorkspace(agentId);
  const [menuOpen, setMenuOpen] = useState(false);
  const sidebarId = useId();
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (menuOpen) closeButton.current?.focus();
  }, [menuOpen]);

  function closeMenu() {
    if (!menuOpen) return;
    setMenuOpen(false);
    menuButton.current?.focus();
  }

  return (
    <div className="app-shell">
      {menuOpen && <button type="button" className="mobile-overlay" aria-label="关闭导航" tabIndex={-1} onClick={closeMenu} />}
      <aside id={sidebarId} className={`sidebar${menuOpen ? " sidebar--open" : ""}`} aria-label="侧栏"
        onKeyDown={(event) => { if (event.key === "Escape") closeMenu(); }}>
        <div className="sidebar__head">
          <Link className="brand" to="/" onClick={closeMenu}>
            <img className="brand__icon" src={logo} alt="" width={34} height={34} />
            <strong>{name}</strong>
          </Link>
          <button ref={closeButton} type="button" className="icon-button sidebar__close" aria-label="关闭导航" onClick={closeMenu}>
            <X size={19} />
          </button>
        </div>
        <WorkspaceSidebar
          workspace={workspace}
          features={features}
          navigationItems={navigationItems}
          onNavigate={closeMenu}
        />
      </aside>
      <main className="app-main">
        <div className="mobile-bar">
          <button ref={menuButton} type="button" className="icon-button" onClick={() => setMenuOpen(true)}
            aria-label="打开导航" aria-controls={sidebarId} aria-expanded={menuOpen}>
            <PanelLeft size={20} />
          </button>
          <strong>{name}</strong>
        </div>
        <Outlet context={workspace} />
      </main>
    </div>
  );
}
