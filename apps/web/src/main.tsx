import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router";
import { createBrowserGateway } from "@claw-apps/openclaw/browser";
import { AppProvider } from "@claw-apps/views";
import "@claw-apps/ui/styles.css";
import { WebRoutes } from "./routes";
import { connectDevelopmentGateway, requestLocalGatewayToken } from "./services/gateway-token";
import { webModelSettings } from "./services/model-settings";

const id = "web";
const name = "Claw Apps";
const gateway = createBrowserGateway(id, name);
const localDevelopment = import.meta.env.DEV && ["127.0.0.1", "localhost"].includes(window.location.hostname);

createRoot(document.getElementById("root")!).render(
  <HashRouter>
    <AppProvider id={id} name={name} gateway={gateway}
      getLocalGatewayToken={localDevelopment ? requestLocalGatewayToken : undefined}
      modelSettings={localDevelopment ? webModelSettings : undefined}>
      <WebRoutes />
    </AppProvider>
  </HashRouter>,
);

if (localDevelopment) void connectDevelopmentGateway(id, gateway);
