import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router";
import { readGatewayPreferences, type GatewayAdapter } from "@claw-apps/openclaw/gateway";
import type { ChannelSettingsAdapter } from "@claw-apps/openclaw/settings/channels";
import type { ModelSettingsAdapter } from "@claw-apps/openclaw/settings/models";
import logo from "@claw-apps/ui/icons/logo/logo-red-52.png";
import { AppProvider, GatewayStartup } from "@claw-apps/views";
import "@claw-apps/ui/styles.css";
import { DESKTOP_LOGS_HASH, type RendererLogEvent } from "../shared/desktop-logs";
import { DesktopLogDetailsPage } from "./pages/log-details";
import { DesktopRoutes } from "./routes";
import "./window.css";

declare global {
  interface Window {
    clawGateway: GatewayAdapter;
    clawModelSettings: ModelSettingsAdapter;
    clawChannelSettings: ChannelSettingsAdapter;
    clawUsesInsetTitleBar: boolean;
  }
}

// 只转发异常类别，错误原文和堆栈仍由当前页面处理。
function reportRendererError(event: RendererLogEvent, error: unknown) {
  const name = error instanceof Error ? error.name : undefined;
  window.clawDesktopLogs?.rendererError(event, typeof name === "string" ? name : undefined);
}
window.addEventListener("error", (event) => reportRendererError("script_error", event.error));
window.addEventListener("unhandledrejection", (event) =>
  reportRendererError("unhandled_rejection", event.reason),
);

const root = createRoot(document.getElementById("root")!);
const insetTitleBar = window.clawUsesInsetTitleBar;

if (window.location.hash === DESKTOP_LOGS_HASH) {
  // 日志窗口直接渲染详情页，跳过工作台的网关启动流程。
  document.documentElement.dataset.titleBar = insetTitleBar ? "inset" : "overlay";
  document.title = "日志详情";
  root.render(<DesktopLogDetailsPage />);
} else {
  const id = "desktop";
  const { mode, port, manageConnectors } = readGatewayPreferences(id, true);
  const startGateway =
    mode === "local"
      ? () => window.clawGateway.connect({ mode: "local", port, manageConnectors })
      : undefined;

  // 窗口布局在首次渲染前就留出原生按钮的位置。
  if (insetTitleBar) document.documentElement.dataset.titleBar = "inset";

  root.render(
    <>
      {insetTitleBar && <div className="desktop-window-drag" aria-hidden="true" />}
      <HashRouter>
        <link rel="icon" type="image/png" href={logo} />
        <AppProvider
          id={id}
          name="清贫乐"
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
