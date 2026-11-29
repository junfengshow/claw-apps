import { Radio, RefreshCw, TimerReset } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { Link } from "react-router";
import { Button } from "@claw-apps/ui";
import { isDevelopmentGatewayUrl } from "@claw-apps/openclaw/gateway";
import { isAssistantIdleHours, useAssistantIdleSettings } from "../../hooks/assistant-context";
import { useChannels } from "../../hooks/channels";
import { useApp } from "../../hooks/gateway";
import { ChannelSetupDialog } from "./channel-setup";

const channelSetupGuide = "https://docs.openclaw.ai/web/control-ui/feature-reference";
const localChannelIds = {
  "openclaw-weixin": "openclaw-weixin", "openclaw-qqbot": "qqbot", wecom: "wecom", feishu: "feishu",
} as const;

function channelManagementUrl(websocketUrl: string) {
  const url = URL.parse(websocketUrl);
  if (!url || url.pathname !== "/" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return;
  // 本机网关的控制台承接账号授权和插件配置，链接不携带网关令牌。
  url.protocol = url.protocol === "wss:" ? "https:" : "http:";
  return new URL("/channels", url.origin).href;
}

function ChannelConnect({ name, connected, url }: { name: string; connected: boolean; url: string }) {
  const className = "button button--primary assistant-channel__connect";
  const label = `连接${name}`;
  // 已连接时使用网关管理页或通道指南，缺少网关连接时先打开网关设置。
  if (connected) {
    return <a className={className} href={url} target="_blank" rel="noreferrer" aria-label={label}>连接</a>;
  }
  return <Link className={className} to="/settings?tab=gateway" aria-label={label}>连接</Link>;
}

function AssistantContextSettings() {
  const { settings, save } = useAssistantIdleSettings();
  const [draftHours, setDraftHours] = useState<string>();
  const id = useId();

  return (
    <section className="settings__card assistant-context" aria-labelledby={`${id}-title`}>
      <div className="assistant-context__row">
        <div className="workspace__title">
          <span className="assistant-channel__icon" aria-hidden="true"><TimerReset size={18} /></span>
          <div>
            <h2 id={`${id}-title`}>上下文管理</h2>
            <p className="gateway-status__url" id={`${id}-description`}>开启后，助理闲置超时会开启新会话，旧记录仍可在最近会话中查看。</p>
          </div>
        </div>
        <input className="assistant-context__switch" type="checkbox" role="switch" checked={settings.enabled}
          aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
          onChange={(event) => save({ ...settings, enabled: event.target.checked })} />
      </div>
      <div className="assistant-context__row">
        <div>
          <label className="assistant-context__label" htmlFor={`${id}-hours`}>自动截断上下文时间</label>
          <p className="gateway-status__url">从最后一次发送消息开始计时。</p>
        </div>
        <div className="field assistant-context__hours">
          <input id={`${id}-hours`} type="number" min={0} step="any" value={draftHours ?? settings.hours}
            aria-describedby={`${id}-unit`} onChange={(event) => setDraftHours(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
            onBlur={(event) => {
              // 编辑结束后才保存，避免将输入中的临时时长应用到计时器。
              const hours = event.currentTarget.valueAsNumber;
              if (isAssistantIdleHours(hours) && hours !== settings.hours) save({ ...settings, hours });
              setDraftHours(undefined);
            }} />
          <span id={`${id}-unit`}>小时</span>
        </div>
      </div>
    </section>
  );
}

export function AssistantSettings() {
  const { status, channelSettings, localGateway } = useApp();
  const { channels, connected, loading, error, refresh } = useChannels();
  const manageUrl = status.phase === "connected" ? channelManagementUrl(status.url) : undefined;
  const localTarget = status.phase !== "idle" &&
    (status.mode === "local" || isDevelopmentGatewayUrl(status.url, localGateway?.port))
    ? status.url : "";
  const [selection, setSelection] = useState<{ id: string; url: string }>();
  const [refreshPending, setRefreshPending] = useState(false);
  const selectedChannel = selection?.url === localTarget && channels.find(({ id }) => id === selection.id);
  const setupChannel = selectedChannel && localChannelIds[selectedChannel.id as keyof typeof localChannelIds];

  const onDone = useCallback((restartRequired: boolean) => {
    refresh();
    setRefreshPending(!restartRequired);
  }, [refresh]);
  useEffect(() => {
    if (!refreshPending || !connected) return;
    const timer = setTimeout(() => { refresh(); setRefreshPending(false); }, 1_500);
    return () => clearTimeout(timer);
  }, [connected, refresh, refreshPending]);
  useEffect(() => {
    if (selection && selection.url !== localTarget) setSelection(undefined);
  }, [selection, localTarget]);

  return (
    <div className="assistant-settings">
      <section aria-labelledby="assistant-channels-title">
        <div className="gateway-status assistant-settings__heading">
          <div>
            <h2 id="assistant-channels-title">远程通道</h2>
            <p className="gateway-status__url">
              接入第三方消息通道，在对应平台向助手发送任务并接收结果。{" "}
              <a href={channelSetupGuide} target="_blank" rel="noreferrer">配置指南</a>
            </p>
          </div>
          <div className="assistant-header__actions">
            <Button variant="ghost" onClick={refresh} disabled={!connected || loading} aria-label="刷新通道状态"><RefreshCw size={16} /></Button>
          </div>
        </div>
        {!connected && (
          <p className="assistant-settings__notice">连接网关后可读取通道状态。 <Link to="/settings?tab=gateway">连接网关</Link></p>
        )}
        {loading && <p className="assistant-settings__notice" role="status">正在读取通道状态…</p>}
        {error && <p className="assistant-settings__notice" role="alert">{error}</p>}
        <ul className="assistant-channels">
          {channels.map((channel) => {
            const action = ["connected", "running", "configured"].includes(channel.state) ? "配置" : "连接";
            return (
              <li className="assistant-channel" key={channel.id}>
                <div className="assistant-channel__header">
                  <span className={`assistant-channel__icon${channel.icon ? " assistant-channel__icon--brand" : ""}`} aria-hidden="true">
                    {channel.icon ? <img src={channel.icon} alt="" width={26} height={26} /> : <Radio size={17} />}
                  </span>
                  <div className="assistant-channel__body">
                    <strong>{channel.name}</strong>
                    <span className={`assistant-channel__status assistant-channel__status--${channel.state}`}>{channel.text}</span>
                  </div>
                  {channelSettings && connected && localTarget && Object.hasOwn(localChannelIds, channel.id) ? (
                    <Button className="assistant-channel__connect" aria-label={`${action}${channel.name}`}
                      onClick={() => setSelection({ id: channel.id, url: localTarget })}>
                      {action}
                    </Button>
                  ) : <ChannelConnect name={channel.name} connected={connected} url={manageUrl ?? channel.guide ?? channelSetupGuide} />}
                </div>
                <p className="assistant-channel__description">{channel.description}</p>
              </li>
            );
          })}
        </ul>
      </section>
      {channelSettings && selectedChannel && setupChannel && (
        <ChannelSetupDialog channel={setupChannel} name={selectedChannel.name} guide={selectedChannel.guide}
          adapter={channelSettings} onClose={() => setSelection(undefined)} onDone={onDone} />
      )}
      <AssistantContextSettings />
    </div>
  );
}
