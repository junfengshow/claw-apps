import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router";
import {
  DESKTOP_LOGS_HASH,
  DesktopLogDetailsPage,
  registerRendererDiagnostics,
} from "@claw-apps/desktop-electron/renderer";
import { readGatewayPreferences } from "@claw-apps/openclaw/gateway";
import { AppProvider, GatewayStartup } from "@claw-apps/views";
import "@claw-apps/ui/styles.css";
import logo from "../../assets/car.png";
import { desktopApp } from "../shared/app.ts";
import { DesktopCarRoutes } from "./routes";
import { CarStartupBackground } from "./startup-background";
import "./theme.css";

// 第一步，初始化页面诊断和根节点。
registerRendererDiagnostics();
const root = createRoot(document.getElementById("root")!);
const insetTitleBar = window.clawUsesInsetTitleBar;

// 第二步，日志窗口直接显示详情。工作台由应用选择启动页面和网关策略。
if (window.location.hash === DESKTOP_LOGS_HASH) {
  document.documentElement.dataset.titleBar = insetTitleBar ? "inset" : "overlay";
  document.title = "日志详情";
  root.render(<DesktopLogDetailsPage />);
} else {
  if (insetTitleBar) document.documentElement.dataset.titleBar = "inset";
  const { id, displayName, localGateway } = desktopApp;
  const { mode, port, manageConnectors } = readGatewayPreferences(id, true, localGateway.port);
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
          logo={logo}
          gateway={window.clawGateway}
          modelSettings={window.clawModelSettings}
          channelSettings={window.clawChannelSettings}
          localGateway={localGateway}
          supportsLocalGateway
        >
          <GatewayStartup startGateway={startGateway} loadingBackground={<CarStartupBackground />}>
            <DesktopCarRoutes />
          </GatewayStartup>
        </AppProvider>
      </HashRouter>
    </>,
  );
}
