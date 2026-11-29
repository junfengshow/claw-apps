import { ArrowRight, Cable, CircleAlert, Laptop, Plug, Server } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  DEFAULT_LOCAL_GATEWAY, errorMessage, isDevelopmentGatewayUrl, localGatewayUrl,
  readGatewayPreferences, writeGatewayPreferences,
  type GatewayConnection,
} from "@claw-apps/openclaw/gateway";
import { Button, StatusBadge } from "@claw-apps/ui";
import { useApp } from "../../hooks/gateway";

type Mode = GatewayConnection["mode"];
type GatewayToken = { value: string; localOnly?: boolean };

export function GatewaySettings({ onConnect }: { onConnect?: () => void } = {}) {
  const {
    id, gateway, status, getLocalGatewayToken, supportsLocalGateway = false, localGateway = DEFAULT_LOCAL_GATEWAY,
  } = useApp();
  const tokenInputId = useId();
  const [form, setForm] = useState(() => readGatewayPreferences(id, supportsLocalGateway, localGateway.port));
  const [token, setToken] = useState<GatewayToken>({ value: "" });
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState("");

  const connecting = status.phase === "connecting";
  const active = status.phase === "connected";
  const local = form.mode === "local";
  const canGetToken = getLocalGatewayToken && isDevelopmentGatewayUrl(form.url, localGateway.port);
  const waitingForApproval = status.phase === "error" && status.pairingRequired;

  function changeMode(mode: Mode) {
    setForm({ ...form, mode });
    setFormError("");
  }

  function changeUrl(url: string) {
    setForm({ ...form, url });
    // 切换到其他网关时清除自动取得的令牌，避免将本机凭据发给其他地址。
    if (token.localOnly && !isDevelopmentGatewayUrl(url, localGateway.port)) setToken({ value: "" });
  }

  async function fillLocalGatewayToken() {
    if (!canGetToken || pending || connecting) return;
    setPending(true);
    setFormError("");
    try {
      setToken({ value: await getLocalGatewayToken(), localOnly: true });
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setPending(true);
    try {
      // 未手动填写令牌时，在连接默认本机网关前读取当前令牌。
      const credential = canGetToken && !token.value.trim() ? await getLocalGatewayToken() : token.value;
      const connection: GatewayConnection = local
        ? { mode: "local", port: form.port, manageConnectors: form.manageConnectors }
        : { mode: "remote", url: form.url, token: credential, manageConnectors: form.manageConnectors };
      onConnect?.();
      await gateway.connect(connection);
      try {
        writeGatewayPreferences(id, form, localGateway.port);
      } catch {
        // 地址和端口仅用于下次回填，保存失败不影响当前连接。
      }
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  async function disconnect() {
    setPending(true);
    setFormError("");
    try {
      await gateway.disconnect();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="settings__card" aria-label="OpenClaw 网关">
      <div className="gateway-status">
        <div>
          <h2>OpenClaw 网关</h2>
          {status.phase !== "idle" && status.url && <span className="gateway-status__url">{status.url}</span>}
        </div>
        <StatusBadge phase={waitingForApproval ? "connecting" : status.phase}
          label={waitingForApproval ? "等待批准" : undefined} />
      </div>
      <form className="gateway-form" onSubmit={connect}>
        {supportsLocalGateway && (
          <fieldset className="connection-mode" disabled={pending || connecting}>
            <legend>连接方式</legend>
            <label className={local ? "is-selected" : ""}>
              <input type="radio" name="mode" checked={local} onChange={() => changeMode("local")} />
              <Laptop size={20} /> 启动本机网关
            </label>
            <label className={!local ? "is-selected" : ""}>
              <input type="radio" name="mode" checked={!local} onChange={() => changeMode("remote")} />
              <Server size={20} /> 连接已有网关
            </label>
          </fieldset>
        )}
        {local ? (
          <label className="field">
            <span>本机端口</span>
            <input type="number" min={1024} max={65535} step={1} required value={form.port || ""}
              disabled={pending || connecting}
              onChange={(event) => setForm({ ...form, port: Number(event.target.value) })} />
            <small>本机网关将配置和会话保存在 ~/{localGateway.directoryName}。</small>
          </label>
        ) : (
          <>
            <label className="field">
              <span>WebSocket 地址</span>
              <input type="text" autoComplete="off" spellCheck={false} placeholder={localGatewayUrl(localGateway.port)}
                value={form.url} required disabled={pending || connecting}
                onChange={(event) => changeUrl(event.target.value)} />
            </label>
            <div className="field">
              <label htmlFor={tokenInputId}>网关令牌</label>
              <div className="field__controls">
                <input id={tokenInputId} type="password" autoComplete="off" spellCheck={false}
                  value={token.value} disabled={pending || connecting}
                  onChange={(event) => setToken({ value: event.target.value })} />
                {canGetToken && (
                  <Button variant="secondary" disabled={pending || connecting}
                    onClick={() => void fillLocalGatewayToken()}>获取令牌</Button>
                )}
              </div>
            </div>
          </>
        )}
        <label className="gateway-form__check">
          <input type="checkbox" checked={form.manageConnectors === true} disabled={pending || connecting}
            onChange={(event) => setForm({ ...form, manageConnectors: event.target.checked })} />
          管理定时任务和会话连接器（需要网关管理员授权）
        </label>
        {status.phase === "error" && status.pairingRequired && (
          <p className="gateway-progress" role="status">
            {status.message}
            {status.pairingRequestId && <> 配对编号 <code>{status.pairingRequestId}</code></>}
          </p>
        )}
        {status.phase === "error" && !status.pairingRequired && (
          <div className="inline-alert" role="alert">
            <CircleAlert size={18} />
            <p>{status.message}</p>
          </div>
        )}
        {formError && <p className="error-line" role="alert"><CircleAlert size={16} /> {formError}</p>}
        {connecting && status.message && <p className="gateway-progress" role="status">{status.message}</p>}
        <div className="gateway-actions">
          {connecting ? (
            <Button variant="secondary" onClick={() => void disconnect()} disabled={pending}>取消连接</Button>
          ) : (
            <Button type="submit" disabled={pending}><Plug size={17} /> {active || waitingForApproval ? "重新连接" : local ? "启动并连接" : "连接网关"}</Button>
          )}
          {active && <Button variant="secondary" onClick={() => void disconnect()} disabled={pending}><Cable size={17} /> 断开连接</Button>}
          {active && <Link to="/" className="button button--ghost">打开工作台 <ArrowRight size={16} /></Link>}
        </div>
      </form>
    </section>
  );
}
