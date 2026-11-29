import { CircleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  errorMessage,
  type Agent,
  type CronAddInput,
  type CronJob,
  type CronJobPatch,
} from "@claw-apps/openclaw/gateway";
import { Button } from "@claw-apps/ui";
import { useApp } from "../../hooks/gateway";

const units = [
  { label: "天", ms: 86_400_000 },
  { label: "小时", ms: 3_600_000 },
  { label: "分钟", ms: 60_000 },
  { label: "秒", ms: 1_000 },
  { label: "毫秒", ms: 1 },
];

type TimeKind = CronAddInput["schedule"]["kind"];
type FormFields = {
  name: string;
  description: string;
  agentId: string;
  enabled: boolean;
  kind: TimeKind | "external";
  at: string;
  interval: string;
  unit: number;
  expression: string;
  timezone: string;
  task: string;
};
type EditableField = "name" | "agentId" | "at" | "interval" | "expression" | "timezone" | "task";

const localZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;

function dateTimeValue(at: string) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  // datetime-local 使用本地时间。保留秒和毫秒，避免编辑已有任务时丢失精度。
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, -1);
}

function initialFields(job: CronJob | undefined, defaultAgentId: string): FormFields {
  const schedule = job?.schedule;
  const interval = schedule?.kind === "every" ? schedule.everyMs : 0;
  const unit = (interval && units.find(({ ms }) => interval % ms === 0)?.ms) || 60_000;
  const payload = job?.payload;
  return {
    name: job?.displayName ?? job?.name ?? "",
    description: job?.description ?? "",
    agentId: job?.agentId ?? job?.effectiveAgentId ?? defaultAgentId,
    enabled: job?.enabled ?? true,
    kind: !schedule
      ? "every"
      : schedule.kind === "at" || schedule.kind === "every" || schedule.kind === "cron"
        ? schedule.kind
        : "external",
    at: schedule?.kind === "at" ? dateTimeValue(schedule.at) : "",
    interval: interval ? String(interval / unit) : "60",
    unit,
    expression: schedule?.kind === "cron" ? schedule.expr : "",
    timezone: schedule?.kind === "cron" ? (schedule.tz ?? "") : localZone,
    task:
      payload?.kind === "agentTurn"
        ? payload.message
        : payload?.kind === "systemEvent"
          ? payload.text
          : "",
  };
}

function scheduleChanged(fields: FormFields, initial: FormFields) {
  if (fields.kind !== initial.kind) return true;
  switch (fields.kind) {
    case "at":
      return fields.at !== initial.at;
    case "every":
      return Number(fields.interval) * fields.unit !== Number(initial.interval) * initial.unit;
    case "cron":
      return (
        fields.expression.trim() !== initial.expression ||
        fields.timezone.trim() !== initial.timezone
      );
    default:
      return false;
  }
}

function readSchedule(fields: FormFields, job?: CronJob): CronAddInput["schedule"] | undefined {
  switch (fields.kind) {
    case "at":
      return { kind: "at", at: new Date(fields.at).toISOString() };
    case "every":
      return { kind: "every", everyMs: Number(fields.interval) * fields.unit };
    case "cron":
      return {
        kind: "cron",
        expr: fields.expression.trim(),
        tz: fields.timezone.trim() || undefined,
        staggerMs: job?.schedule.kind === "cron" ? job.schedule.staggerMs : undefined,
      };
  }
}

function validate(
  fields: FormFields,
  changingSchedule: boolean,
  editAgent: boolean,
  editTask: boolean,
): [EditableField, string] | undefined {
  if (!fields.name.trim()) return ["name", "请输入任务名称。"];
  if (editAgent && !fields.agentId) return ["agentId", "请选择执行任务的助理。"];
  if (changingSchedule) {
    if (fields.kind === "at" && !(new Date(fields.at).getTime() > Date.now())) {
      return ["at", "请选择晚于当前时间的执行时间。"];
    }
    if (fields.kind === "every") {
      const interval = Number(fields.interval) * fields.unit;
      if (!Number.isSafeInteger(interval) || interval <= 0 || interval > 8_640_000_000_000_000) {
        return ["interval", "请输入有效的执行间隔。"];
      }
    }
    if (fields.kind === "cron") {
      if (![5, 6].includes(fields.expression.trim().split(/\s+/).length)) {
        return ["expression", "请输入 5 段或 6 段 Cron 表达式。"];
      }
      try {
        const timezone = fields.timezone.trim();
        if (timezone) new Intl.DateTimeFormat("zh-CN", { timeZone: timezone });
      } catch {
        return ["timezone", "请输入有效的时区，例如 Asia/Shanghai。"];
      }
    }
  }
  if (editTask && !fields.task.trim()) return ["task", "请输入任务内容。"];
}

export function TaskForm({
  job,
  agents,
  defaultAgentId,
  onClose,
  onSave,
}: {
  job?: CronJob;
  agents: Agent[];
  defaultAgentId: string;
  onClose: () => void;
  onSave: () => void;
}) {
  const { gateway, status } = useApp();
  const dialog = useRef<HTMLDialogElement>(null);
  const [initial] = useState(() => initialFields(job, defaultAgentId));
  const [fields, setFields] = useState(initial);
  const [declarationKey] = useState(() => `claw-apps:${crypto.randomUUID()}`);
  const [pending, setPending] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [invalid, setInvalid] = useState<ReturnType<typeof validate>>();
  const [error, setError] = useState("");
  const [gatewayUrl] = useState(() => (status.phase === "connected" ? status.url : undefined));
  const id = useId();
  const dirty = JSON.stringify(fields) !== JSON.stringify(initial);
  const editTask = !job || job.payload.kind === "agentTurn" || job.payload.kind === "systemEvent";
  // 仅本页创建的独立任务可改执行助理，保留其他任务绑定的会话和身份。
  const editAgent =
    !job ||
    Boolean(
      job.declarationKey?.startsWith("claw-apps:") &&
      job.sessionTarget === "isolated" &&
      job.payload.kind === "agentTurn",
    );
  const canSave =
    status.phase === "connected" && status.url === gatewayUrl && status.canManageScheduledTasks;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (!dirty && !pending) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty, pending]);

  useEffect(() => {
    if (!invalid) return;
    dialog.current?.querySelector<HTMLElement>(`[name="${invalid[0]}"]`)?.focus();
  }, [invalid]);

  function setField<K extends keyof FormFields>(key: K, value: FormFields[K]) {
    setFields((previous) => ({ ...previous, [key]: value }));
    if (invalid?.[0] === key) setInvalid(undefined);
    setError("");
  }

  function cancel() {
    if (pending) return;
    if (discard) setDiscard(false);
    else if (dirty) setDiscard(true);
    else close();
  }

  function close() {
    dialog.current?.close();
    onClose();
  }

  function fieldProps(name: EditableField, hint?: string) {
    return {
      name,
      "aria-invalid": invalid?.[0] === name || undefined,
      "aria-describedby": invalid?.[0] === name ? `${id}-invalid` : hint,
    };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canSave) return;
    setError("");
    // 第一步，只校验新建或改动的计划。已执行的单次任务仍可编辑名称等信息。
    const changingSchedule = !job || scheduleChanged(fields, initial);
    const fieldError = validate(
      fields,
      changingSchedule,
      editAgent,
      editTask && (!job || fields.task !== initial.task),
    );
    setInvalid(fieldError);
    if (fieldError) return;

    setPending(true);
    try {
      // 第二步，编辑仅提交变更项，保留已有任务的投递、模型和其他网关配置。
      const schedule = changingSchedule ? readSchedule(fields, job) : undefined;
      if (job) {
        const patch: CronJobPatch = {};
        if (fields.name !== initial.name) {
          if (job.displayName) patch.displayName = fields.name.trim();
          else patch.name = fields.name.trim();
        }
        if (fields.description !== initial.description)
          patch.description = fields.description.trim();
        if (fields.enabled !== initial.enabled) patch.enabled = fields.enabled;
        if (editAgent && fields.agentId !== initial.agentId) patch.agentId = fields.agentId;
        if (schedule) patch.schedule = schedule;
        if (fields.task !== initial.task) {
          if (job.payload.kind === "agentTurn")
            patch.payload = { kind: "agentTurn", message: fields.task.trim() };
          if (job.payload.kind === "systemEvent")
            patch.payload = { kind: "systemEvent", text: fields.task.trim() };
        }
        if (Object.keys(patch).length)
          await gateway.request("cron.update", {
            id: job.id,
            patch,
            expectedConfigRevision: job.configRevision,
          });
      } else if (schedule) {
        // 同一份新建表单复用声明键，连接中断后重试不会创建第二条任务。
        await gateway.request("cron.add", {
          declarationKey,
          name: fields.name.trim(),
          description: fields.description.trim() || undefined,
          agentId: fields.agentId,
          enabled: fields.enabled,
          schedule,
          sessionTarget: "isolated",
          wakeMode: "now",
          payload: { kind: "agentTurn", message: fields.task.trim() },
          delivery: { mode: "none" },
          deleteAfterRun: false,
        });
      }
      dialog.current?.close();
      onSave();
    } catch (failure) {
      const message = errorMessage(failure);
      if (/definition no longer matches|automation changed/i.test(message)) {
        setError("此任务已在其他位置修改。请关闭编辑、刷新任务后再修改。");
      } else if (/no route-compatible authentication source/i.test(message)) {
        setError("执行助理的模型尚未配置可用凭据。请在「模型与 Provider」中完成配置后重试。");
      } else {
        setError(message);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="cron-dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      {discard ? (
        <div className="cron-dialog__discard">
          <h2 id={`${id}-title`}>放弃未保存的修改？</h2>
          <div className="cron-dialog__actions">
            <Button variant="secondary" autoFocus onClick={() => setDiscard(false)}>
              继续编辑
            </Button>
            <Button onClick={close}>放弃修改</Button>
          </div>
        </div>
      ) : (
        <form
          className="cron-form"
          noValidate
          onSubmit={(event) => void submit(event)}
          aria-busy={pending}
          onKeyDown={(event) => {
            if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
          }}
        >
          <h2 id={`${id}-title`}>{job ? "编辑任务" : "新建定时任务"}</h2>
          <fieldset className="cron-form__fields" disabled={pending}>
            <label className="field">
              <span>任务名称</span>
              <input
                {...fieldProps("name")}
                value={fields.name}
                required
                autoFocus
                onChange={(event) => setField("name", event.target.value)}
              />
            </label>
            {/* 下拉选项和时间选择器沿用平台原生控件，交互由系统提供。 */}
            {editAgent && (
              <label className="field">
                <span>执行助理</span>
                <select
                  {...fieldProps("agentId")}
                  value={fields.agentId}
                  required
                  onChange={(event) => setField("agentId", event.target.value)}
                >
                  <option value="" disabled>
                    请选择助理
                  </option>
                  {initial.agentId && !agents.some(({ id }) => id === initial.agentId) && (
                    <option value={initial.agentId}>{initial.agentId}</option>
                  )}
                  {agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.identity?.name || agent.name || agent.id}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              <span>执行计划</span>
              <select
                value={fields.kind}
                disabled={initial.kind === "external"}
                onChange={(event) => setField("kind", event.target.value as TimeKind)}
              >
                {initial.kind === "external" ? (
                  <option value="external">按外部事件触发</option>
                ) : (
                  <>
                    <option value="every">固定间隔</option>
                    <option value="at">指定时间（一次）</option>
                    <option value="cron">Cron 表达式</option>
                  </>
                )}
              </select>
            </label>
            {fields.kind === "at" && (
              <label className="field">
                <span>执行时间</span>
                <input
                  {...fieldProps("at", `${id}-local-zone`)}
                  type="datetime-local"
                  step="any"
                  required
                  value={fields.at}
                  onChange={(event) => setField("at", event.target.value)}
                />
                <small id={`${id}-local-zone`}>时区 {localZone}</small>
              </label>
            )}
            {fields.kind === "every" && (
              <div className="cron-form__row">
                <label className="field">
                  <span>每隔</span>
                  <input
                    {...fieldProps("interval")}
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={fields.interval}
                    onChange={(event) => setField("interval", event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>时间单位</span>
                  <select
                    value={fields.unit}
                    onChange={(event) => setField("unit", Number(event.target.value))}
                  >
                    {units.map(({ label, ms }) => (
                      <option key={ms} value={ms}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {fields.kind === "cron" && (
              <div className="cron-form__row">
                <label className="field">
                  <span>Cron 表达式</span>
                  <input
                    {...fieldProps("expression")}
                    value={fields.expression}
                    placeholder="0 9 * * 1-5"
                    required
                    spellCheck={false}
                    onChange={(event) => setField("expression", event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>时区</span>
                  <input
                    {...fieldProps("timezone")}
                    value={fields.timezone}
                    placeholder="留空使用网关时区"
                    spellCheck={false}
                    onChange={(event) => setField("timezone", event.target.value)}
                  />
                </label>
              </div>
            )}
            {editTask && (
              <label className="field">
                <span>任务内容</span>
                <textarea
                  {...fieldProps("task")}
                  className="resize-none"
                  value={fields.task}
                  rows={4}
                  required
                  onChange={(event) => setField("task", event.target.value)}
                />
              </label>
            )}
            <label className="field">
              <span>说明（选填）</span>
              <input
                value={fields.description}
                onChange={(event) => setField("description", event.target.value)}
              />
            </label>
            <label className="gateway-form__check">
              <input
                type="checkbox"
                checked={fields.enabled}
                onChange={(event) => setField("enabled", event.target.checked)}
              />
              启用定时任务
            </label>
          </fieldset>
          <div className="cron-dialog__footer">
            {invalid && (
              <p id={`${id}-invalid`} className="error-line" role="alert">
                <CircleAlert size={16} />
                {invalid[1]}
              </p>
            )}
            {error && (
              <p className="error-line" role="alert">
                <CircleAlert size={16} />
                {error}
              </p>
            )}
            {!canSave && (
              <p className="error-line" role="status">
                连接有管理权限的网关后可保存。
              </p>
            )}
            <div className="cron-dialog__actions">
              <Button variant="secondary" disabled={pending} onClick={cancel}>
                取消
              </Button>
              <Button type="submit" disabled={pending || !canSave || Boolean(job && !dirty)}>
                {pending ? "正在保存…" : job ? "保存修改" : "创建任务"}
              </Button>
            </div>
          </div>
        </form>
      )}
    </dialog>
  );
}
