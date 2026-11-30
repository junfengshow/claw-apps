import { CircleAlert, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  errorMessage,
  GATEWAY_STARTUP_TIMEOUT_MS,
  type GatewayStatus,
} from "@claw-apps/openclaw/gateway";
import { Button } from "@claw-apps/ui";
import defaultLogo from "@claw-apps/ui/icons/logo/logo-red-152.png";
import { useApp } from "../hooks/gateway";
import { useTheme } from "../hooks/theme";
import { GatewaySettings } from "../pages/settings/gateway";

type StartGateway = (signal: AbortSignal) => Promise<void> | void;

// 首次业务请求成功后才挂载应用路由，之后由工作台处理断线和重连。
export function GatewayStartup({
  children,
  startGateway,
  loadingBackground,
}: {
  children: ReactNode;
  startGateway?: StartGateway;
  loadingBackground?: ReactNode;
}) {
  const { gateway, status, agentRoster } = useApp();
  const [entered, setEntered] = useState(false);
  const [attempting, setAttempting] = useState(Boolean(startGateway));
  const [startError, setStartError] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [previousConnection, setPreviousConnection] = useState<GatewayStatus>();
  const attempt = useRef<
    { controller: AbortController; timer: ReturnType<typeof setTimeout> } | undefined
  >(undefined);

  const endAttempt = useCallback(() => {
    const current = attempt.current;
    if (!current) return;
    attempt.current = undefined;
    clearTimeout(current.timer);
    current.controller.abort();
  }, []);

  const start = useCallback(
    async (action: StartGateway, previous?: GatewayStatus) => {
      if (attempt.current) return;
      const controller = new AbortController();
      const { signal } = controller;
      // 第一步，总超时从读取连接状态开始，覆盖启动、握手、重连和读取助理列表。
      const timer = setTimeout(() => {
        endAttempt();
        setAttempting(false);
        setStartError(
          `等待网关就绪超过 ${GATEWAY_STARTUP_TIMEOUT_MS / 1000} 秒。请重试或检查网关设置。`,
        );
        void gateway.disconnect().catch(() => {});
      }, GATEWAY_STARTUP_TIMEOUT_MS);
      attempt.current = { controller, timer };
      setPreviousConnection(previous);
      setAttempting(true);
      setStartError("");
      try {
        await action(signal);
      } catch (error) {
        if (signal.aborted) return;
        endAttempt();
        setStartError(errorMessage(error) || "无法连接网关，请重试。");
        setAttempting(false);
      } finally {
        if (!signal.aborted) setAttempting(false);
      }
    },
    [endAttempt, gateway],
  );

  useEffect(() => {
    if (startGateway)
      void start(async (signal) => {
        // 窗口重载时沿用已有连接。超时后返回的旧请求不能再发起连接。
        const { phase } = await gateway.getStatus();
        signal.throwIfAborted();
        if (phase === "idle" || phase === "error") await startGateway(signal);
      });
    return endAttempt;
  }, [endAttempt, gateway, start, startGateway]);

  const verifying = status.phase === "connected";
  const isCurrentConnection = status !== previousConnection;
  const ready = !startError && isCurrentConnection && agentRoster.ready;
  const connectionError =
    !attempting && isCurrentConnection
      ? verifying
        ? agentRoster.error
        : status.phase === "error"
          ? status.message || "无法连接网关。"
          : undefined
      : undefined;
  useEffect(() => {
    // 第二步，确认本次连接可以读取助理列表，再进入工作台。
    if (ready) {
      endAttempt();
      setEntered(true);
    } else if (connectionError) {
      endAttempt();
    }
  }, [connectionError, endAttempt, ready]);

  if (entered || ready) return children;

  function retry() {
    if (!startError && verifying) void start(agentRoster.retry);
    else if (startGateway) void start(startGateway, status);
    else setShowSettings(true);
  }

  function prepareManualConnection() {
    endAttempt();
    setPreviousConnection(status);
    setStartError("");
    setAttempting(false);
  }

  const error = startError || connectionError;

  return (
    <StartupPage
      loadingBackground={loadingBackground}
      settings={showSettings || (!verifying && !startGateway && !startError)}
      connecting={!error && (attempting || status.phase === "connecting" || agentRoster.loading)}
      progress={
        status.phase === "connecting"
          ? status.message || (status.mode === "remote" ? "正在连接网关…" : "正在启动网关…")
          : verifying
            ? "正在读取助理列表…"
            : "正在启动网关…"
      }
      error={error}
      retry={retry}
      prepareManualConnection={prepareManualConnection}
      openSettings={() => setShowSettings(true)}
      closeSettings={
        showSettings && (startGateway || verifying || startError)
          ? () => setShowSettings(false)
          : undefined
      }
    />
  );
}

function StartupPage({
  loadingBackground,
  settings,
  connecting,
  progress,
  error,
  retry,
  prepareManualConnection,
  openSettings,
  closeSettings,
}: {
  loadingBackground?: ReactNode;
  settings: boolean;
  connecting: boolean;
  progress: string;
  error?: string;
  retry: () => void;
  prepareManualConnection: () => void;
  openSettings: () => void;
  closeSettings?: () => void;
}) {
  const { name, logo = defaultLogo, localGateway } = useApp();
  useTheme();

  return (
    <main className="gateway-startup" aria-label={name}>
      {/* 只有启动中的工作台挂载应用背景，进入设置、报错或完成后释放媒体。 */}
      {!settings && connecting && loadingBackground}
      {settings ? (
        <div className="gateway-startup__settings">
          <h1>{localGateway ? "本机网关设置" : "连接网关"}</h1>
          <GatewaySettings onConnect={prepareManualConnection} />
          {closeSettings && (
            <Button variant="ghost" onClick={closeSettings}>
              返回启动页
            </Button>
          )}
        </div>
      ) : (
        <div className="empty-state gateway-startup__body">
          <img className="gateway-startup__logo" src={logo} alt="" width={76} height={76} />
          <h1>{name}</h1>
          {connecting ? (
            <p className="gateway-startup__progress" role="status">
              <LoaderCircle size={17} aria-hidden="true" />
              {progress}
            </p>
          ) : (
            <>
              <p className="gateway-startup__error" role="alert">
                <CircleAlert size={17} aria-hidden="true" />
                {error || "网关连接未完成。"}
              </p>
              <div className="gateway-startup__actions">
                <Button onClick={retry}>重试</Button>
                <Button variant="secondary" onClick={openSettings}>
                  网关设置
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </main>
  );
}
