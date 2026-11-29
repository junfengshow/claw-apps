import {
  ArrowUp, Check, ChevronDown, CircleAlert, Cpu, MessageSquare, Paperclip, PenLine, Plug,
  Plus, Shield, Square, Target, X,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  errorMessage, type ChatAttachment, type GatewayModel, type McpConnector, type PermissionMode, type SessionSettings,
} from "@claw-apps/openclaw/gateway";
import { Button } from "@claw-apps/ui";
import { ChatSketch } from "./chat-sketch";

const permissionOptions: { value: PermissionMode | null; label: string; hint?: string }[] = [
  { value: null, label: "默认权限" },
  { value: "read-only", label: "只读", hint: "查看资料与文件" },
  { value: "guarded", label: "按需审批", hint: "依网关策略审批命令" },
  { value: "workspace", label: "工作区", hint: "允许在工作区内编辑" },
];

const maxFiles = 10;
const maxImageBytes = 6 * 1024 ** 2;
const maxTotalBytes = 18 * 1024 ** 2;

type Menu = "add" | "sketch" | "sessions" | "permission" | "connectors" | "model";
type Entry = { key: string; label: string };
type Catalog<T> = { items?: T[]; error?: string };

export type DraftAttachment = { id: string; file: File; origin: ChatAttachment["origin"] };

export interface ChatDraft {
  text: string;
  goal: boolean;
  files: DraftAttachment[];
  settings: Pick<SessionSettings, "model" | "permissionMode">;
  connectors: Record<string, boolean>;
}

export interface ChatComposerProps {
  name: string;
  connected: boolean;
  loading: boolean;
  running: boolean;
  error: string;
  sessionKey: string;
  sessions: Entry[];
  settings: SessionSettings;
  defaultModel?: string;
  activeGoal?: string;
  loadModels: () => Promise<GatewayModel[]>;
  loadConnectors?: () => Promise<McpConnector[]>;
  connectorSettingsLink?: ReactNode;
  onSubmit: (draft: ChatDraft) => Promise<boolean>;
  onAbort: () => void;
  onDraftChange?: (hasDraft: boolean) => void;
  onNewSession: () => void;
  onSelectSession: (key: string) => void;
}

// 输入区管理草稿和工具菜单，会话读写由调用方处理。
export function ChatComposer({
  name, connected, loading, running, error, sessionKey, sessions, settings, defaultModel, activeGoal,
  loadModels, loadConnectors, connectorSettingsLink, onSubmit, onAbort, onDraftChange, onNewSession, onSelectSession,
}: ChatComposerProps) {
  const [text, setText] = useState("");
  const [goal, setGoal] = useState(false);
  const [files, setFiles] = useState<DraftAttachment[]>([]);
  const [model, setModel] = useState<string | null>();
  const [permission, setPermission] = useState<PermissionMode | null>();
  const [connectors, setConnectors] = useState<Record<string, boolean>>({});
  const [models, setModels] = useState<Catalog<GatewayModel>>({});
  const [connectorCatalog, setConnectorCatalog] = useState<Catalog<McpConnector>>({});
  const [menu, setMenu] = useState<Menu>();
  const [placement, setPlacement] = useState<"above" | "below">("above");
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [fileError, setFileError] = useState("");
  const [sessionTarget, setSessionTarget] = useState<Entry>();
  const form = useRef<HTMLFormElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const popupId = useId();
  const hasDraft = Boolean(text.trim() || files.length || goal || model !== undefined ||
    permission !== undefined || Object.keys(connectors).length);
  const canSend = connected && !loading && !running && !pending && Boolean(text.trim() || (!goal && files.length));
  const canEdit = connected && !pending;
  const canConfigure = canEdit && !loading && !running;
  const modelValue = model === undefined ? settings.model ?? null : model;
  const permissionValue = permission === undefined ? settings.permissionMode ?? null : permission;
  const selectedModel = models.items?.find((entry) => modelKey(entry) === (modelValue ?? defaultModel));
  const modelLabel = modelValue ? selectedModel?.name ?? modelValue : "默认模型";
  const permissionLabel = permissionOptions.find(({ value }) => value === permissionValue)?.label ?? "完全访问";

  useEffect(() => { onDraftChange?.(hasDraft || pending); }, [hasDraft, onDraftChange, pending]);

  useEffect(() => {
    if (menu !== "model" && menu !== "connectors") return;
    let current = true;
    if (menu === "model") {
      void loadModels().then(
        (items) => { if (current) setModels({ items }); },
        (error) => { if (current) setModels({ error: errorMessage(error) }); },
      );
    } else if (loadConnectors) {
      void loadConnectors().then(
        (items) => { if (current) setConnectorCatalog({ items }); },
        (error) => { if (current) setConnectorCatalog({ error: errorMessage(error) }); },
      );
    }
    return () => { current = false; };
  }, [loadConnectors, loadModels, menu, retry]);

  useEffect(() => {
    if (!menu) return;
    const panel = popup.current;
    (panel?.querySelector<HTMLElement>("button:not(:disabled), input:not(:disabled), a") ?? panel)?.focus();
    function dismiss(event: PointerEvent) {
      if (!form.current?.contains(event.target as Node)) setMenu(undefined);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [menu]);

  useEffect(() => {
    if (sessionTarget) popup.current?.querySelector<HTMLElement>("button")?.focus();
  }, [sessionTarget]);

  function openMenu(next: Menu, trigger: HTMLButtonElement) {
    setSessionTarget(undefined);
    if (menu === next) { setMenu(undefined); return; }
    menuTrigger.current = trigger;
    const bounds = trigger.getBoundingClientRect();
    setPlacement(bounds.top < 300 && window.innerHeight - bounds.bottom > bounds.top ? "below" : "above");
    if (next === "model") setModels((current) => ({ items: current.items }));
    if (next === "connectors") setConnectorCatalog((current) => ({ items: current.items }));
    setMenu(next);
  }

  function closeMenu(focus?: "input" | "trigger") {
    setMenu(undefined);
    if (focus === "input") textarea.current?.focus();
    if (focus === "trigger") menuTrigger.current?.focus();
  }

  function addFiles(incoming: File[], origin: DraftAttachment["origin"] = "file") {
    if (!canEdit) return;
    const additions: DraftAttachment[] = [];
    let size = files.reduce((total, item) => total + item.file.size, 0);
    let reason = "";
    for (const file of incoming) {
      if (!file.size) {
        reason = `附件「${file.name}」为空。`;
        continue;
      }
      if (file.type.startsWith("image/") && file.size > maxImageBytes) {
        reason = `图片「${file.name}」超过 6 MB。`;
        continue;
      }
      if (files.length + additions.length >= maxFiles || size + file.size > maxTotalBytes) {
        reason = "每条消息最多添加 10 个附件，合计不超过 18 MB。";
        break;
      }
      additions.push({ id: crypto.randomUUID(), file, origin });
      size += file.size;
    }
    setFileError(reason);
    setFiles([...files, ...additions]);
  }

  function changeSession(target: Entry) {
    if (target.key === sessionKey) { closeMenu("input"); return; }
    if (hasDraft) { setSessionTarget(target); return; }
    navigateToSession(target);
  }

  function navigateToSession(target: Entry) {
    if (target.key) onSelectSession(target.key);
    else onNewSession();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend || submitting.current) return;
    submitting.current = true;
    closeMenu();
    setPending(true);
    try {
      // 草稿在网关接受后才清空，准备附件或发送失败时可直接重试。
      const accepted = await onSubmit({
        text, goal, files, connectors,
        settings: {
          ...(model !== undefined ? { model } : {}),
          ...(permission !== undefined ? { permissionMode: permission } : {}),
        },
      });
      if (accepted) {
        setText("");
        setGoal(false);
        setFiles([]);
        setModel(undefined);
        setPermission(undefined);
        setConnectors({});
        setFileError("");
      }
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function pickModel(next: string | null) {
    setModel(next === (settings.model ?? null) ? undefined : next);
    closeMenu("input");
  }

  function toggleConnector({ id, enabled }: McpConnector, checked: boolean) {
    setConnectors((current) => {
      const next = { ...current };
      if (checked === (settings.toolOverrides?.mcpServers?.[id] ?? enabled)) delete next[id];
      else next[id] = checked;
      return next;
    });
  }

  return (
    <div className="composer-wrap">
      {error && <p className="error-line" role="alert"><CircleAlert size={16} /> {error}</p>}
      <form ref={form} className="composer" onSubmit={(event) => void submit(event)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && menu) { event.preventDefault(); closeMenu("trigger"); }
        }}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("Files")) {
            event.preventDefault();
            event.dataTransfer.dropEffect = canEdit ? "copy" : "none";
          }
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          addFiles(Array.from(event.dataTransfer.files));
        }}>
        <input ref={fileInput} type="file" multiple hidden
          onChange={(event) => {
            addFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
            textarea.current?.focus();
          }} />
        {activeGoal && <p className="composer__goal" title={activeGoal}><Target size={15} /><span>{activeGoal}</span></p>}
        {(goal || files.length > 0) && (
          <ul className="composer__chips" aria-label="本条消息的内容">
            {goal && <li className="composer__chip composer__chip--goal">
              <Target size={15} /><span>目标</span>
              <button type="button" aria-label="取消目标模式" disabled={pending} onClick={() => setGoal(false)}><X size={14} /></button>
            </li>}
            {files.map(({ id, file }) => (
              <li key={id} className="composer__chip" title={file.name}>
                <Paperclip size={14} /><span>{file.name}</span>
                <button type="button" aria-label={`移除附件 ${file.name}`} disabled={pending}
                  onClick={() => { setFiles(files.filter((entry) => entry.id !== id)); setFileError(""); }}><X size={14} /></button>
              </li>
            ))}
          </ul>
        )}
        {fileError && <p className="composer__notice" role="alert">{fileError}</p>}
        <textarea ref={textarea} name="message" aria-label={goal ? "目标" : "消息"} value={text} rows={2}
          disabled={!connected} readOnly={pending} maxLength={goal ? 16000 : undefined}
          placeholder={!connected ? "等待网关连接" : goal ? "描述要完成的目标" : `发送消息给 ${name}`}
          onChange={(event) => setText(event.target.value)}
          onPaste={(event) => {
            const pasted = Array.from(event.clipboardData.files);
            if (!pasted.length || !canEdit) return;
            if (!event.clipboardData.getData("text/plain")) event.preventDefault();
            addFiles(pasted, "paste");
          }}
          onKeyDown={(event) => {
            // 中文输入法确认候选词时保留回车，Shift + Enter 用于换行。
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }} />
        <div className="composer__actions">
          <button type="button" className="composer__tool composer__tool--add" aria-label="添加内容"
            title="添加内容" aria-expanded={menu === "add" || menu === "sketch" || menu === "sessions"}
            aria-controls={popupId} disabled={pending} onClick={(event) => openMenu("add", event.currentTarget)}>
            <Plus size={20} />
          </button>
          <button type="button" className="composer__tool" aria-label={`权限 · ${permissionLabel}`}
            title={permissionLabel} aria-expanded={menu === "permission"} aria-controls={popupId}
            disabled={!canConfigure} onClick={(event) => openMenu("permission", event.currentTarget)}>
            <Shield size={16} /><span>{permissionLabel}</span><ChevronDown size={12} />
          </button>
          <button type="button" className="composer__tool" aria-label="连接器"
            title="连接器" aria-expanded={menu === "connectors"} aria-controls={popupId}
            disabled={!canConfigure} onClick={(event) => openMenu("connectors", event.currentTarget)}>
            <Plug size={16} /><span>连接器</span>
          </button>
          <button type="button" className="composer__tool composer__tool--model" aria-label={`模型 · ${modelLabel}`}
            title={modelValue ?? selectedModel?.name ?? defaultModel ?? modelLabel}
            aria-expanded={menu === "model"} aria-controls={popupId} disabled={!canConfigure}
            onClick={(event) => openMenu("model", event.currentTarget)}>
            <Cpu size={16} /><span>{modelLabel}</span><ChevronDown size={12} />
          </button>
          {running
            ? <Button className="composer__send" variant="secondary" aria-label="停止生成" title="停止生成"
              onClick={onAbort} disabled={!connected}><Square size={16} /></Button>
            : <Button className="composer__send" type="submit" aria-label="发送消息" title="发送消息（Enter）"
              disabled={!canSend || (goal && text.trim().length > 16000)}><ArrowUp size={20} /></Button>}
          {menu && (
            <div ref={popup} id={popupId} tabIndex={-1}
              className={`composer__popover composer__popover--${placement} composer__popover--${menu}`}>
              {menu === "add" && (
                <>
                  <button type="button" className="composer__option" disabled={!canEdit}
                    onClick={() => { closeMenu(); fileInput.current?.click(); }}><Paperclip size={16} />上传附件</button>
                  <button type="button" className="composer__option" disabled={!canEdit || Boolean(activeGoal)}
                    onClick={() => { setGoal(true); closeMenu("input"); }}><Target size={16} />设置目标</button>
                  <button type="button" className="composer__option" disabled={!canEdit} onClick={() => setMenu("sketch")}>
                    <PenLine size={16} />绘图
                  </button>
                  <button type="button" className="composer__option" onClick={() => setMenu("sessions")}>
                    <MessageSquare size={16} />会话
                  </button>
                </>
              )}
              {menu === "sketch" && <ChatSketch onAttach={(file) => { addFiles([file]); closeMenu("input"); }} />}
              {menu === "sessions" && (
                <>
                  <h3>会话</h3>
                  {sessionTarget ? (
                    <>
                      <p className="composer__menu-note">切换到「{sessionTarget.label}」会清空当前草稿。</p>
                      <div className="composer__popover-actions">
                        <Button variant="ghost" onClick={() => setSessionTarget(undefined)}>返回</Button>
                        <Button variant="secondary" onClick={() => navigateToSession(sessionTarget)}>切换</Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <button type="button" className="composer__option" onClick={() => changeSession({ key: "", label: "新会话" })}>
                        <Plus size={16} />新建会话
                      </button>
                      {sessions.map((entry) => (
                        <button type="button" key={entry.key} className="composer__option" onClick={() => changeSession(entry)}
                          aria-current={entry.key === sessionKey ? "true" : undefined} title={entry.label}>
                          <MessageSquare size={15} /><span>{entry.label}</span>{entry.key === sessionKey && <Check size={14} />}
                        </button>
                      ))}
                    </>
                  )}
                </>
              )}
              {menu === "permission" && (
                <>
                  <h3>会话权限</h3>
                  {permissionOptions.map(({ value, label, hint }) => (
                    <button type="button" key={label} disabled={!canConfigure} className="composer__option"
                      aria-pressed={permissionValue === value}
                      onClick={() => {
                        setPermission(value === (settings.permissionMode ?? null) ? undefined : value);
                        closeMenu("input");
                      }}>
                      <span>{label}{hint && <small>{hint}</small>}</span>{permissionValue === value && <Check size={15} />}
                    </button>
                  ))}
                </>
              )}
              {menu === "model" && (
                <>
                  <h3>会话模型</h3>
                  <button type="button" className="composer__option" aria-pressed={modelValue === null}
                    disabled={!canConfigure} onClick={() => pickModel(null)}>
                    <span>默认模型{defaultModel && <small>{defaultModel}</small>}</span>{modelValue === null && <Check size={15} />}
                  </button>
                  {models.items?.map((entry) => {
                    const key = modelKey(entry);
                    return <button type="button" key={key} className="composer__option"
                      disabled={!canConfigure || entry.available === false || entry.manualSelectionAllowed === false}
                      aria-pressed={modelValue === key} onClick={() => pickModel(key)}>
                      <span>{entry.name}<small>{key}</small></span>{modelValue === key && <Check size={15} />}
                    </button>;
                  })}
                  <CatalogFeedback catalog={models} empty="网关暂无可选模型。"
                    onRetry={() => { setModels({}); setRetry(retry + 1); }} />
                </>
              )}
              {menu === "connectors" && (
                <>
                  <h3>会话连接器</h3>
                  {loadConnectors ? (
                    <>
                      {connectorCatalog.items?.map((connector) => (
                        <label className="composer__option" key={connector.id}>
                          <input type="checkbox" disabled={!canConfigure}
                            checked={connectors[connector.id] ?? settings.toolOverrides?.mcpServers?.[connector.id] ?? connector.enabled}
                            onChange={(event) => toggleConnector(connector, event.target.checked)} />
                          <span>{connector.id}</span>
                        </label>
                      ))}
                      <CatalogFeedback catalog={connectorCatalog} empty="网关暂无已配置的 MCP 连接器。"
                        onRetry={() => { setConnectorCatalog({}); setRetry(retry + 1); }} />
                    </>
                  ) : (
                    <p className="composer__menu-note">在{connectorSettingsLink ?? "网关设置"}启用连接器管理后重新连接。</p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </form>
    </div>
  );
}

function modelKey(model: GatewayModel) {
  return `${model.provider}/${model.id}`;
}

function CatalogFeedback({ catalog, empty, onRetry }: {
  catalog: Catalog<unknown>;
  empty: string;
  onRetry: () => void;
}) {
  if (catalog.error) return <div className="composer__menu-note" role="alert">
    {catalog.error}<Button variant="ghost" onClick={onRetry}>重试</Button>
  </div>;
  if (!catalog.items) return <p className="composer__menu-note" role="status">正在读取…</p>;
  return catalog.items.length === 0 ? <p className="composer__menu-note">{empty}</p> : null;
}
