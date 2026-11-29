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
import { readDiscoverPreview } from "@claw-apps/views/discover-preview-route";
import { ShowcaseTemplate } from "@claw-apps/views/discover-template";
import "@claw-apps/ui/styles.css";
import { WebRoutes } from "./routes";
import { webChannelSettings } from "./services/channel-settings";
import { requestLocalGatewayToken } from "./services/gateway-token";
import { webModelSettings } from "./services/model-settings";

function workspace() {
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

  return (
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
    </HashRouter>
  );
}

// 先判断预览入口，只有工作台需要初始化网关和连接偏好。
const preview = readDiscoverPreview(window.location.hash);
const root = createRoot(document.getElementById("root")!);
if (preview) {
  document.title = `${preview.name} · 发现模板`;
  root.render(<ShowcaseTemplate theme={preview.id} />);
} else {
  root.render(workspace());
}
