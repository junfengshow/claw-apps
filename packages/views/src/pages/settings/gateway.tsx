import { ArrowRight, Cable, CircleAlert, Plug } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  DEFAULT_GATEWAY_URL,
  errorMessage,
  isDevelopmentGatewayUrl,
  isLocalGatewayPort,
  readLocalGatewayPreferences,
  readWebGatewayPreferences,
  writeGatewayPreferences,
} from "@claw-apps/openclaw/gateway";
import { Button, StatusBadge } from "@claw-apps/ui";
import { useApp } from "../../hooks/gateway";

type GatewayToken = { value: string; localOnly?: boolean };

export function GatewaySettings({ onConnect }: { onConnect?: () => void } = {}) {
  const { id, gateway, status, getLocalGatewayToken, localGateway } = useApp();
  const tokenInputId = useId();
  const portInputId = useId();
  const portErrorId = useId();
  const portInput = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState(() =>
    localGateway
      ? readLocalGatewayPreferences(id, localGateway.port)
      : readWebGatewayPreferences(id),
  );
  const [token, setToken] = useState<GatewayToken>({ value: "" });
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState("");
  const [portInvalid, setPortInvalid] = useState(false);

  const connecting = status.phase === "connecting";
  const active = status.phase === "connected";
  const local = form.mode === "local";
  const readDevelopmentToken =
    form.mode === "remote" && isDevelopmentGatewayUrl(form.url) ? getLocalGatewayToken : undefined;
  const waitingForApproval = status.phase === "error" && status.pairingRequired;

  function changeUrl(url: string) {
    if (form.mode !== "remote") return;
    setForm({ ...form, url });
    // 切换到其他网关时清除自动取得的令牌，避免将本机凭据发给其他地址。
    if (token.localOnly && !isDevelopmentGatewayUrl(url)) setToken({ value: "" });
  }

  async function fillLocalGatewayToken() {
    if (!readDevelopmentToken || pending || connecting) return;
    setPending(true);
    setFormError("");
    try {
      setToken({ value: await readDevelopmentToken(), localOnly: true });
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || connecting) return;
    setFormError("");
    if (form.mode === "local" && !isLocalGatewayPort(form.port)) {
      setPortInvalid(true);
      portInput.current?.focus();
      return;
    }
    setPending(true);
    try {
      // Web 开发页连接默认网关时可读取令牌。桌面端的本机令牌由主进程读取。
      const connection =
        form.mode === "local"
          ? form
          : {
              ...form,
              token:
                readDevelopmentToken && !token.value.trim()
                  ? await readDevelopmentToken()
                  : token.value,
            };
      onConnect?.();
      await gateway.connect(connection);
      try {
        writeGatewayPreferences(id, form, localGateway?.port);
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
          <h2>{local ? "本机 OpenClaw 网关" : "OpenClaw 网关"}</h2>
          {status.phase !== "idle" && status.url && (
            <span className="gateway-status__url">{status.url}</span>
          )}
        </div>
        <StatusBadge
          phase={waitingForApproval ? "connecting" : status.phase}
          label={waitingForApproval ? "等待批准" : undefined}
        />
      </div>
      <form className="gateway-form" noValidate={local} onSubmit={connect}>
        {local ? (
          <div className="field">
            <label htmlFor={portInputId}>本机端口</label>
            <input
              id={portInputId}
              ref={portInput}
              type="number"
              min={1024}
              max={65535}
              step={1}
              required
              value={form.port || ""}
              aria-invalid={portInvalid || undefined}
              aria-describedby={portInvalid ? portErrorId : undefined}
              disabled={pending || connecting}
              onChange={(event) => {
                setPortInvalid(false);
                setForm({ ...form, port: Number(event.target.value) });
              }}
            />
            {portInvalid && (
              <p id={portErrorId} className="error-line" role="alert">
                请输入 1024 到 65535 之间的整数端口。
              </p>
            )}
            {localGateway && (
              <small>本机网关将配置和会话保存在 ~/{localGateway.directoryName}。</small>
            )}
          </div>
        ) : (
          <>
            <label className="field">
              <span>WebSocket 地址</span>
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder={DEFAULT_GATEWAY_URL}
                value={form.url}
                required
                disabled={pending || connecting}
                onChange={(event) => changeUrl(event.target.value)}
              />
            </label>
            <div className="field">
              <label htmlFor={tokenInputId}>网关令牌</label>
              <div className="field__controls">
                <input
                  id={tokenInputId}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={token.value}
                  disabled={pending || connecting}
                  onChange={(event) => setToken({ value: event.target.value })}
                />
                {readDevelopmentToken && (
                  <Button
                    variant="secondary"
                    disabled={pending || connecting}
                    onClick={() => void fillLocalGatewayToken()}
                  >
                    获取令牌
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
        <label className="gateway-form__check">
          <input
            type="checkbox"
            checked={form.manageConnectors === true}
            disabled={pending || connecting}
            onChange={(event) => setForm({ ...form, manageConnectors: event.target.checked })}
          />
          {id === "desktop" || id === "desktop-car"
            ? "管理专家、技能、连接器和定时任务（需要网关管理员授权）"
            : "管理定时任务和会话连接器（需要网关管理员授权）"}
        </label>
        {status.phase === "error" && status.pairingRequired && (
          <p className="gateway-progress" role="status">
            {status.message}
            {status.pairingRequestId && (
              <>
                {" "}
                配对编号 <code>{status.pairingRequestId}</code>
              </>
            )}
          </p>
        )}
        {status.phase === "error" && !status.pairingRequired && (
          <div className="inline-alert" role="alert">
            <CircleAlert size={18} />
            <p>{status.message}</p>
          </div>
        )}
        {formError && (
          <p className="error-line" role="alert">
            <CircleAlert size={16} /> {formError}
          </p>
        )}
        {connecting && status.message && (
          <p className="gateway-progress" role="status">
            {status.message}
          </p>
        )}
        <div className="gateway-actions">
          {connecting ? (
            <Button variant="secondary" onClick={() => void disconnect()} disabled={pending}>
              取消连接
            </Button>
          ) : (
            <Button type="submit" disabled={pending}>
              <Plug size={17} />{" "}
              {active || waitingForApproval ? "重新连接" : local ? "启动并连接" : "连接网关"}
            </Button>
          )}
          {active && (
            <Button variant="secondary" onClick={() => void disconnect()} disabled={pending}>
              <Cable size={17} /> 断开连接
            </Button>
          )}
          {active && (
            <Link to="/" className="button button--ghost">
              打开工作台 <ArrowRight size={16} />
            </Link>
          )}
        </div>
      </form>
    </section>
  );
}
