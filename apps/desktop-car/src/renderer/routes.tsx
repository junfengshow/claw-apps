import { BookOpen, CarFront } from "lucide-react";
import { Navigate, Route, Routes } from "react-router";
import { DesktopLogSettings } from "@claw-apps/desktop-electron/renderer";
import {
  AgentPage,
  AssistantsPage,
  HomePage,
  ScheduledTasksPage,
  SettingsPage,
  WorkspaceLayout,
  type WorkspaceFeature,
} from "@claw-apps/views";
import { ExtensionsPage } from "@claw-apps/views/desktop-extensions";
import { LibraryPage } from "@claw-apps/views/desktop-library";

import { desktopApp } from "../shared/app.ts";
import { CarDiscoverPage } from "./pages/cars";
import { CarKnowledgePage } from "./pages/knowledge";
import { CarNewTaskPage } from "./pages/new-task";

const features: readonly WorkspaceFeature[] = [
  "extensions",
  "scheduled-tasks",
  "library",
  // "discover",
];

// 侧栏入口与路由共用同一份定义，确保入口指向对应页面。
const navigationItems = [
  { path: "/cars", title: "发现", Icon: CarFront, Page: CarDiscoverPage },
  { path: "/knowledge", title: "知识库", Icon: BookOpen, Page: CarKnowledgePage },
];

export function DesktopCarRoutes() {
  return (
    <Routes>
      <Route
        element={
          <WorkspaceLayout
            features={features}
            navigationItems={navigationItems}
            entryAgentId={desktopApp.agents.main}
          />
        }
      >
        <Route index element={<HomePage />} />
        <Route path="tasks/new" element={<CarNewTaskPage />} />
        <Route path="agents/:agentId" element={<AgentPage />} />
        <Route path="assistants" element={<AssistantsPage />} />
        <Route path="extensions" element={<ExtensionsPage adapter={window.clawExtensions} />} />
        <Route path="scheduled-tasks/:jobId?" element={<ScheduledTasksPage />} />
        <Route path="library" element={<LibraryPage adapter={window.clawLibrary} />} />
        {navigationItems.map(({ path, Page }) => (
          <Route key={path} path={path} element={<Page />} />
        ))}
        <Route path="settings" element={<SettingsPage logs={<DesktopLogSettings />} />} />
        <Route path="gateway" element={<Navigate to="/settings?tab=gateway" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
