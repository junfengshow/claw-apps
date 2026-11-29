import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router";
import { readGatewayPreferences } from "@claw-apps/openclaw/gateway";
import logo from "@claw-apps/ui/icons/logo/logo-red-52.png";
import { AppProvider, GatewayStartup } from "@claw-apps/views";
import { readDiscoverPreview } from "@claw-apps/views/discover-preview-route";
import { ShowcaseTemplate } from "@claw-apps/views/discover-template";
import "@claw-apps/ui/styles.css";
import {
  DESKTOP_LOGS_HASH,
  DesktopLogDetailsPage,
  registerRendererDiagnostics,
} from "@claw-apps/desktop-electron/renderer";
import { desktopApp } from "../shared/app.ts";
import { DesktopRoutes } from "./routes";

// 第一步，初始化页面诊断和根节点。
registerRendererDiagnostics();
const root = createRoot(document.getElementById("root")!);
const insetTitleBar = window.clawUsesInsetTitleBar;
const preview = readDiscoverPreview(window.location.hash);

// 第二步，模板和日志直接渲染。正常工作台才启动网关。
if (preview) {
  document.title = `${preview.name} · 发现模板`;
  root.render(<ShowcaseTemplate theme={preview.id} />);
} else if (window.location.hash === DESKTOP_LOGS_HASH) {
  document.documentElement.dataset.titleBar = insetTitleBar ? "inset" : "overlay";
  document.title = "日志详情";
  root.render(<DesktopLogDetailsPage />);
} else {
  if (insetTitleBar) document.documentElement.dataset.titleBar = "inset";
  const { id, displayName } = desktopApp;
  const { mode, port, manageConnectors } = readGatewayPreferences(id, true);
  const startGateway =
    mode === "local"
      ? () => window.clawGateway.connect({ mode: "local", port, manageConnectors })
      : undefined;

  root.render(
    <>
      {insetTitleBar && <div className="desktop-window-drag" aria-hidden="true" />}
      <HashRouter>
        <link rel="icon" type="image/png" href={logo} />
        <AppProvider
          id={id}
          name={displayName}
          gateway={window.clawGateway}
          modelSettings={window.clawModelSettings}
          channelSettings={window.clawChannelSettings}
          supportsLocalGateway
        >
          <GatewayStartup startGateway={startGateway}>
            <DesktopRoutes />
          </GatewayStartup>
        </AppProvider>
      </HashRouter>
    </>,
  );
}
