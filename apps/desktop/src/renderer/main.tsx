import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router";
import type { GatewayAdapter } from "@claw-apps/openclaw";
import type { ModelSettingsAdapter } from "@claw-apps/openclaw/model-settings";
import { AppProvider } from "@claw-apps/views";
import "@claw-apps/ui/styles.css";
import { DesktopRoutes } from "./routes";

declare global {
  interface Window {
    clawGateway: GatewayAdapter;
    clawModelSettings: ModelSettingsAdapter;
  }
}

createRoot(document.getElementById("root")!).render(
  <HashRouter>
    <AppProvider id="desktop" name="Claw Apps" gateway={window.clawGateway}
      modelSettings={window.clawModelSettings} supportsLocalGateway>
      <DesktopRoutes />
    </AppProvider>
  </HashRouter>,
);
