import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@claw-apps/ui";
import type { ChannelSettingsAdapter, ChannelSettingsRequest, ChannelSetupResult, ManualChannel } from "@claw-apps/openclaw/settings/channels";

const credentialLabels = {
  feishu: ["App ID", "App Secret"],
  qqbot: ["App ID", "App Secret"],
  wecom: ["Bot ID", "Secret"],
};
const emptyCode = { phase: "error", message: "无法访问本机通道配置，请重试。" } as const;

type Props = {
  channel: ManualChannel | "openclaw-weixin";
  name: string;
  guide?: string;
  adapter: ChannelSettingsAdapter;
  onClose: () => void;
  onDone: (restartRequired: boolean) => void;
};

export function ChannelSetupDialog({ channel, name, guide, adapter, onClose, onDone }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const activeSession = useRef<string>(null);
  const canScan = channel === "openclaw-weixin" || channel === "feishu";
  const [mode, setMode] = useState(canScan ? "scan" : "manual");
  const [sessionId, setSessionId] = useState<string>();
  const [result, setResult] = useState<ChannelSetupResult>();
  const [authorizationCode, setAuthorizationCode] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [secret, setSecret] = useState("");
  const [submittingCode, setSubmittingCode] = useState(false);
  const [codeError, setCodeError] = useState("");
  const phase = result?.phase;
  const polling = phase === "starting" || phase === "scan" || phase === "saving";
  const labels = channel === "openclaw-weixin" ? undefined : credentialLabels[channel];

  useEffect(() => { dialog.current?.showModal(); }, []);

  useEffect(() => {
    // 关闭或切换登录方式时，回收本次会话，网关停止等待授权。
    return () => {
      const session = activeSession.current;
      activeSession.current = null;
      if (session) void adapter.request({ action: "cancel", sessionId: session }).catch(() => {});
    };
  }, [adapter]);

  useEffect(() => {
    if (!sessionId || !polling) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const next = await adapter.request({ action: "status", sessionId }).catch(() => emptyCode);
      if (!current || activeSession.current !== sessionId) return;
      setResult(next);
      if (next.phase === "done") onDone(next.restartRequired);
      else if (next.phase !== "error") timer = setTimeout(poll, 1_000);
    };
    timer = setTimeout(poll, 1_000);
    return () => { current = false; clearTimeout(timer); };
  }, [adapter, onDone, polling, sessionId]);

  function stopScan() {
    const previous = activeSession.current;
    activeSession.current = null;
    setSessionId(undefined);
    setResult(undefined);
    setAuthorizationCode("");
    setCodeError("");
    return previous ? adapter.request({ action: "cancel", sessionId: previous }).catch(() => {}) : Promise.resolve();
  }

  async function startScan() {
    if (channel !== "openclaw-weixin" && channel !== "feishu") return;
    const cancelled = stopScan();
    const next = crypto.randomUUID();
    activeSession.current = next;
    setResult({ phase: "starting" });
    await cancelled;
    if (activeSession.current !== next) return;
    const response = await adapter.request({ action: "start", channel, sessionId: next }).catch(() => emptyCode);
    if (activeSession.current === next) {
      setSessionId(next);
      setResult(response);
    } else {
      // 用户可能在启动请求到达前关闭弹窗，再清理一次避免留下后台登录。
      void adapter.request({ action: "cancel", sessionId: next }).catch(() => {});
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let input: ChannelSettingsRequest;
    if (mode === "manual" && channel !== "openclaw-weixin") {
      input = { action: "save", channel, identifier, secret };
      setResult({ phase: "saving" });
    } else if (sessionId && result?.phase === "scan" && result.needsCode) {
      input = { action: "verify", sessionId, code: authorizationCode.trim() };
      setSubmittingCode(true);
      setCodeError("");
    } else return;
    const next = await adapter.request(input).catch(() => emptyCode);
    if (input.action === "verify") {
      setSubmittingCode(false);
      if (activeSession.current !== sessionId) return;
      if (next.phase === "error") {
        setCodeError(next.message);
        return;
      }
      setAuthorizationCode("");
    }
    setResult(next);
    if (next.phase === "done") {
      setSecret("");
      onDone(next.restartRequired);
    }
  }

  return (
    <dialog ref={dialog} className="settings__card channel-setup" aria-labelledby={`${id}-title`}
      onCancel={(event) => { event.preventDefault(); if (phase !== "saving") onClose(); }}>
      <h2 id={`${id}-title`}>连接{name}</h2>
      {channel === "feishu" && phase !== "done" && (
        <div className="channel-setup__modes" aria-label="飞书连接方式" role="group">
          <Button variant="secondary" aria-pressed={mode === "scan"} disabled={phase === "saving"} onClick={() => {
            if (mode === "scan") return;
            setMode("scan");
            setResult(undefined);
          }}>扫码创建</Button>
          <Button variant="secondary" aria-pressed={mode === "manual"} disabled={phase === "saving"} onClick={() => {
            if (mode === "manual") return;
            void stopScan();
            setMode("manual");
          }}>手动填写</Button>
        </div>
      )}
      {phase !== "done" && !polling && (
        <p className="gateway-status__url">首次连接会安装并启用对应的 OpenClaw 通道插件。</p>
      )}
      <form className="channel-setup__form" onSubmit={submit}>
        {result?.phase === "done" ? (
          <p role="status">{result.restartRequired ? "连接配置已保存。重启本机网关后生效。" : "连接配置已保存，网关会加载通道。"}</p>
        ) : mode === "manual" && labels ? (
          <>
            <label className="field">
              <span>{labels[0]}</span>
              <input autoComplete="off" value={identifier} required maxLength={256} disabled={phase === "saving"}
                onChange={(event) => setIdentifier(event.target.value)} />
            </label>
            <label className="field">
              <span>{labels[1]}</span>
              <input type="password" autoComplete="off" value={secret} required maxLength={2048} disabled={phase === "saving"}
                onChange={(event) => setSecret(event.target.value)} />
            </label>
          </>
        ) : result?.phase === "scan" ? (
          <div className="channel-setup__scan">
            <p role="status">{result.needsCode ? "在下方填写微信显示的数字。" : result.scanned ? "已扫码，正在等待微信确认…" : channel === "feishu" ? "使用飞书扫描二维码授权。" : "使用微信扫描二维码。"}</p>
            <div className="channel-setup__qr">
              <QRCodeSVG value={result.qrUrl} size={184} marginSize={2} aria-label={`${name}连接二维码`} />
            </div>
            {result.authorizationUrl && <a href={result.authorizationUrl} target="_blank" rel="noreferrer">继续授权</a>}
            {result.needsCode && (
              <label className="field">
                <span>微信验证码</span>
                <input inputMode="numeric" pattern="[0-9]{1,12}" autoComplete="one-time-code" required maxLength={12}
                  value={authorizationCode} onChange={(event) => setAuthorizationCode(event.target.value)} />
              </label>
            )}
            {result.needsCode && codeError && <p className="status--error" role="alert">{codeError}</p>}
          </div>
        ) : phase === "starting" ? (
          <p role="status">正在准备通道插件和二维码…</p>
        ) : null}
        {result?.phase === "error" && <p className="status--error" role="alert">{result.message}</p>}
        {phase === "saving" && <p role="status">正在保存连接配置…</p>}
        <footer className="channel-setup__actions">
          {guide && <a href={guide} target="_blank" rel="noreferrer">接入指南</a>}
          <Button type="button" variant="secondary" onClick={onClose} disabled={phase === "saving"}>
            {phase === "done" ? "完成" : "取消"}
          </Button>
          {phase !== "done" && mode === "manual" && (
            <Button type="submit" disabled={!identifier.trim() || !secret.trim() || phase === "saving"}>保存并连接</Button>
          )}
          {mode === "scan" && (!phase || phase === "error") && (
            <Button type="button" onClick={() => void startScan()}>{phase === "error" ? "重新获取" : "获取二维码"}</Button>
          )}
          {mode === "scan" && result?.phase === "scan" && result.needsCode && (
            <Button type="submit" disabled={!authorizationCode.trim() || submittingCode}>提交验证码</Button>
          )}
        </footer>
      </form>
    </dialog>
  );
}
