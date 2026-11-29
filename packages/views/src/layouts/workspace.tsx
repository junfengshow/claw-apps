import { PanelLeft, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Link, Outlet, useMatch, useSearchParams } from "react-router";
import logo from "@claw-apps/ui/icons/logo/logo-red-52.png";
import { WorkspaceSidebar } from "../components/workspace-sidebar";
import { useApp } from "../hooks/gateway";
import { useWorkspace } from "../hooks/workspace";
import type { WorkspaceFeature } from "../pages/features";

// 两端共用工作区布局，功能导航和页面路由由各端声明。
export function WorkspaceLayout({ features }: { features: readonly WorkspaceFeature[] }) {
  const { name } = useApp();
  const route = useMatch("/agents/:agentId");
  const assistant = useMatch("/assistants");
  const [search] = useSearchParams();
  const workspace = useWorkspace(route?.params.agentId ?? (assistant ? search.get("agent") ?? undefined : undefined));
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
        <WorkspaceSidebar workspace={workspace} features={features} onNavigate={closeMenu} />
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
