import { Navigate, Route, Routes } from "react-router";
import { DesktopLogSettings } from "@claw-apps/desktop-electron/renderer";
import {
  AgentPage,
  AssistantsPage,
  FeaturePage,
  HomePage,
  NewTaskPage,
  ScheduledTasksPage,
  SettingsPage,
  WorkspaceLayout,
  type WorkspaceFeature,
} from "@claw-apps/views";
import { ExtensionsPage } from "@claw-apps/views/desktop-extensions";
import { LibraryPage } from "@claw-apps/views/desktop-library";

const features: readonly WorkspaceFeature[] = [
  "extensions",
  "scheduled-tasks",
  "library",
  "discover",
];

export function DesktopRoutes() {
  return (
    <Routes>
      <Route element={<WorkspaceLayout features={features} />}>
        <Route index element={<HomePage />} />
        <Route path="tasks/new" element={<NewTaskPage />} />
        <Route path="agents/:agentId" element={<AgentPage />} />
        <Route path="assistants" element={<AssistantsPage />} />
        <Route path="extensions" element={<ExtensionsPage adapter={window.clawExtensions} />} />
        <Route path="scheduled-tasks/:jobId?" element={<ScheduledTasksPage />} />
        <Route path="library" element={<LibraryPage adapter={window.clawLibrary} />} />
        <Route path="discover" element={<FeaturePage feature="discover" />} />
        <Route path="settings" element={<SettingsPage logs={<DesktopLogSettings />} />} />
        <Route path="gateway" element={<Navigate to="/settings?tab=gateway" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
