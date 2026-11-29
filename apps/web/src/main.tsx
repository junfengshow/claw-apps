import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router";
import {
  DEFAULT_GATEWAY_URL,
  isDevelopmentGatewayUrl,
  readGatewayPreferences,
} from "@claw-apps/openclaw/gateway";
import { createBrowserGateway } from "@claw-apps/openclaw/gateway/browser";
import logo from "@claw-apps/ui/icons/logo/logo-red-52.png";
import { AppProvider, GatewayStartup } from "@claw-apps/views";
import "@claw-apps/ui/styles.css";
import { WebRoutes } from "./routes";
import { webChannelSettings } from "./services/channel-settings";
import { requestLocalGatewayToken } from "./services/gateway-token";
import { webModelSettings } from "./services/model-settings";

const id = "web";
const name = "清贫乐";
const gateway = createBrowserGateway(id, name);
const localDevelopment =
  import.meta.env.DEV && ["127.0.0.1", "localhost"].includes(window.location.hostname);
const gatewayPreferences = readGatewayPreferences(id);
const startGateway =
  localDevelopment && isDevelopmentGatewayUrl(gatewayPreferences.url)
    ? async (signal: AbortSignal) => {
        const token = await requestLocalGatewayToken(signal);
        signal.throwIfAborted();
        await gateway.connect({
          mode: "remote",
          url: DEFAULT_GATEWAY_URL,
          token,
          manageConnectors: gatewayPreferences.manageConnectors,
        });
      }
    : undefined;

createRoot(document.getElementById("root")!).render(
  <HashRouter>
    <link rel="icon" type="image/png" href={logo} />
    <AppProvider
      id={id}
      name={name}
      gateway={gateway}
      getLocalGatewayToken={localDevelopment ? requestLocalGatewayToken : undefined}
      channelSettings={localDevelopment ? webChannelSettings : undefined}
      modelSettings={localDevelopment ? webModelSettings : undefined}
    >
      <GatewayStartup startGateway={startGateway}>
        <WebRoutes />
      </GatewayStartup>
    </AppProvider>
  </HashRouter>,
);
