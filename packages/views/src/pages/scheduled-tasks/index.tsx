import {
  AlarmClock,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  History,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import {
  errorMessage,
  type CronJob,
  type CronPage,
  type CronRun,
  type CronSchedule,
  type GatewayAdapter,
} from "@claw-apps/openclaw/gateway";
import { Button, StatusBadge } from "@claw-apps/ui";
import { useApp } from "../../hooks/gateway";
import { TaskForm } from "./task-form";

const basePath = "/scheduled-tasks";
const pageSize = 20;
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});
const numberFormat = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 3 });
const runLabels = { ok: "成功", error: "失败", skipped: "已跳过" } as const;
const deliveryLabels = {
  delivered: "已送达",
  "not-delivered": "未送达",
  unknown: "未知",
  "not-requested": "未配置",
} as const;
const scheduleLabels = {
  at: "单次",
  every: "固定间隔",
  cron: "Cron",
  "on-exit": "命令结束",
  stream: "命令输出",
  event: "外部事件",
} as const;
const intervalUnits = [
  [86_400_000, "天"],
  [3_600_000, "小时"],
  [60_000, "分钟"],
  [1_000, "秒"],
  [1, "毫秒"],
] as const;

function timeLabel(ms?: number) {
  return ms === undefined || !Number.isFinite(new Date(ms).getTime()) ? "—" : dateFormat.format(ms);
}

function scheduleLabel(schedule: CronSchedule) {
  switch (schedule.kind) {
    case "at":
      return timeLabel(Date.parse(schedule.at));
    case "every": {
      const [ms, label] = intervalUnits.find(([ms]) => schedule.everyMs % ms === 0) ?? [1, "毫秒"];
      return `每 ${numberFormat.format(schedule.everyMs / ms)} ${label}`;
    }
    case "cron":
      return schedule.expr;
    case "on-exit":
      return schedule.command;
    case "stream":
      return schedule.command.join(" ");
    case "event":
      return schedule.source;
  }
}

function jobName(job: CronJob) {
  return job.displayName || job.name;
}

function nextRun(job: CronJob) {
  return job.enabled ? (job.nextRunAtMs ?? job.state?.nextRunAtMs) : undefined;
}

function listPath(page: number) {
  return page > 1 ? `${basePath}?page=${page}` : basePath;
}

function useCronQuery<T>(request: (gateway: GatewayAdapter) => Promise<T>, revision: number) {
  const { status, gateway } = useApp();
  const [result, setResult] = useState<{
    connection: typeof status;
    request: typeof request;
    revision: number;
    data?: T;
    error?: string;
  }>();

  useEffect(() => {
    if (status.phase !== "connected") return;
    let current = true;
    // 翻页、切换网关或刷新后，只接收本次读取的结果。
    void request(gateway)
      .then((data) => {
        if (current) setResult({ connection: status, request, revision, data });
      })
      .catch((error) => {
        if (!current) return;
        setResult((previous) => ({
          connection: status,
          request,
          revision,
          data:
            previous?.connection === status && previous.request === request
              ? previous.data
              : undefined,
          error: errorMessage(error),
        }));
      });
    return () => {
      current = false;
    };
  }, [gateway, request, revision, status]);

  const visible = result?.connection === status && result.request === request ? result : undefined;
  const loading = status.phase === "connected" && visible?.revision !== revision;
  return { data: visible?.data, error: loading ? undefined : visible?.error, loading };
}

function usePage() {
  const [search, setSearch] = useSearchParams();
  const { state } = useLocation();
  const requested = Number(search.get("page"));
  const page =
    Number.isSafeInteger(requested * pageSize) && Number.isInteger(requested) && requested > 0
      ? requested
      : 1;
  function changePage(next: number, replace = false) {
    setSearch(
      (params) => {
        const updated = new URLSearchParams(params);
        if (next <= 1) updated.delete("page");
        else updated.set("page", String(next));
        return updated;
      },
      { replace, state },
    );
  }
  return { page, offset: (page - 1) * pageSize, changePage };
}

function Pagination({
  data,
  page,
  rowCount,
  loading,
  changePage,
}: {
  data?: CronPage;
  page: number;
  rowCount: number;
  loading: boolean;
  changePage: (page: number, replace?: boolean) => void;
}) {
  const lastPage = data ? Math.max(1, Math.ceil(data.total / pageSize)) : undefined;
  useEffect(() => {
    if (lastPage !== undefined && !loading && page > lastPage) changePage(lastPage, true);
  }, [changePage, lastPage, loading, page]);

  return (
    <footer className="cron-pagination">
      <span>
        {data && data.total > 0 && rowCount > 0
          ? `${data.offset + 1}–${data.offset + rowCount} / 共 ${data.total} 条`
          : data?.total === 0
            ? "共 0 条"
            : `第 ${page} 页`}
      </span>
      <div className="cron-pagination__actions">
        <Button
          variant="secondary"
          aria-label="上一页"
          disabled={page <= 1 || loading}
          onClick={() => changePage(page - 1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </Button>
        <Button
          variant="secondary"
          aria-label="下一页"
          disabled={!data?.hasMore || loading}
          onClick={() => changePage(page + 1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </Button>
      </div>
    </footer>
  );
}

function ReadFeedback({
  loading,
  error,
  empty,
}: {
  loading: boolean;
  error?: string;
  empty: string;
}) {
  return error ? (
    <p className="page-feedback cron-read-error" role="alert">
      <CircleAlert size={17} aria-hidden="true" />
      {error}
    </p>
  ) : (
    <p className="page-feedback" role="status">
      {loading ? "正在读取…" : empty}
    </p>
  );
}

function JobStatus({ job }: { job: CronJob }) {
  if (job.state?.runningAtMs !== undefined)
    return <StatusBadge phase="connecting" label="运行中" />;
  return job.enabled ? (
    <StatusBadge phase="connected" label="已启用" />
  ) : (
    <StatusBadge phase="idle" label="已停用" />
  );
}

function RunStatus({ status, completionStatus }: Pick<CronRun, "status" | "completionStatus">) {
  if (completionStatus === "failed" || status === "error")
    return <StatusBadge phase="error" label={runLabels.error} />;
  if (status === "skipped") return <StatusBadge phase="idle" label={runLabels.skipped} />;
  if (completionStatus === "unknown") return <StatusBadge phase="connecting" label="结果待确认" />;
  if (status === "ok" || completionStatus === "succeeded")
    return <StatusBadge phase="connected" label={runLabels.ok} />;
  return <span className="cron-muted">—</span>;
}

function TaskList({ revision }: { revision: number }) {
  const paging = usePage();
  const load = useCallback(
    (gateway: GatewayAdapter) =>
      gateway.request("cron.list", {
        includeDisabled: true,
        limit: pageSize,
        offset: paging.offset,
        sortBy: "updatedAtMs",
        sortDir: "desc",
      }),
    [paging.offset],
  );
  const { data, error, loading } = useCronQuery(load, revision);
  const jobs = data?.jobs ?? [];

  return (
    <div className="settings__card cron-card">
      <div className="cron-table-wrap" role="region" aria-label="定时任务列表" tabIndex={0}>
        <table className="cron-table" aria-label="定时任务列表" aria-busy={loading}>
          <thead>
            <tr>
              <th scope="col">任务</th>
              <th scope="col">执行计划</th>
              <th scope="col">状态</th>
              <th scope="col">下次运行</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <tr key={job.id}>
                <th scope="row">
                  <Link
                    className="cron-link"
                    to={`${basePath}/${encodeURIComponent(job.id)}`}
                    state={{ listPage: paging.page }}
                  >
                    {jobName(job)}
                  </Link>
                  {job.description && <small className="cron-row-note">{job.description}</small>}
                </th>
                <td>
                  <span className={job.schedule.kind === "cron" ? "cron-expression" : undefined}>
                    {job.schedule.kind === "on-exit" ||
                    job.schedule.kind === "stream" ||
                    job.schedule.kind === "event"
                      ? scheduleLabels[job.schedule.kind]
                      : scheduleLabel(job.schedule)}
                  </span>
                </td>
                <td>
                  <JobStatus job={job} />
                </td>
                <td className="cron-time">{timeLabel(nextRun(job))}</td>
              </tr>
            ))}
            {(!jobs.length || error) && (
              <tr>
                <td colSpan={4}>
                  <ReadFeedback loading={loading} error={error} empty="暂无定时任务" />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination {...paging} data={data} rowCount={jobs.length} loading={loading} />
    </div>
  );
}

function RunHistory({ jobId, revision }: { jobId?: string; revision: number }) {
  const paging = usePage();
  const load = useCallback(
    (gateway: GatewayAdapter) =>
      gateway.request("cron.runs", {
        scope: jobId ? "job" : "all",
        id: jobId,
        offset: paging.offset,
        limit: pageSize,
        sortDir: "desc",
      }),
    [jobId, paging.offset],
  );
  const { data, error, loading } = useCronQuery(load, revision);
  const runs = data?.entries ?? [];
  const columns = jobId ? 4 : 5;

  return (
    <div className="settings__card cron-card">
      <div className="cron-table-wrap" role="region" aria-label="运行记录表格" tabIndex={0}>
        <table className="cron-table cron-table--runs" aria-label="运行记录" aria-busy={loading}>
          <thead>
            <tr>
              {!jobId && <th scope="col">任务</th>}
              <th scope="col">运行时间</th>
              <th scope="col">状态</th>
              <th scope="col">耗时</th>
              <th scope="col">结果</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run, index) => {
              const hasDetails =
                run.summary || run.error || run.deliveryStatus || run.deliveryError;
              return (
                <tr key={run.runId ?? `${run.jobId}:${run.ts}:${index}`}>
                  {!jobId && <td>{run.jobName || run.jobId}</td>}
                  <td className="cron-time">{timeLabel(run.runAtMs ?? run.ts)}</td>
                  <td>
                    <RunStatus status={run.status} completionStatus={run.completionStatus} />
                  </td>
                  <td className="cron-time">
                    {run.durationMs === undefined
                      ? "—"
                      : `${numberFormat.format(run.durationMs / 1_000)} 秒`}
                  </td>
                  <td>
                    {hasDetails ? (
                      <details className="cron-run-details">
                        <summary>查看结果</summary>
                        {run.error && <p className="cron-result-error">{run.error}</p>}
                        {run.summary && <p>{run.summary}</p>}
                        {run.deliveryStatus && (
                          <p>投递状态 · {deliveryLabels[run.deliveryStatus]}</p>
                        )}
                        {run.deliveryError && (
                          <p className="cron-result-error">{run.deliveryError}</p>
                        )}
                      </details>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
            {(!runs.length || error) && (
              <tr>
                <td colSpan={columns}>
                  <ReadFeedback loading={loading} error={error} empty="暂无运行记录" />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination {...paging} data={data} rowCount={runs.length} loading={loading} />
    </div>
  );
}

function TaskDetails({
  id,
  revision,
  onEdit,
}: {
  id: string;
  revision: number;
  onEdit: (task: CronJob) => void;
}) {
  const {
    status,
    agentRoster: { roster },
  } = useApp();
  const load = useCallback((gateway: GatewayAdapter) => gateway.request("cron.get", { id }), [id]);
  const { data: job, error, loading } = useCronQuery(load, revision);
  const location = useLocation();
  const listPage = (location.state as { listPage?: number } | null)?.listPage ?? 1;

  if (!job)
    return (
      <>
        <Link className="button button--ghost cron-back" to={listPath(listPage)}>
          <ArrowLeft size={16} />
          返回任务列表
        </Link>
        <div className="settings__card">
          <ReadFeedback loading={loading} error={error} empty="无法读取任务" />
        </div>
      </>
    );
  const agentId = job.effectiveAgentId ?? job.agentId ?? roster.defaultId;
  const agent = roster.agents.find(({ id }) => id === agentId);
  const { schedule, payload, delivery } = job;
  const latestStatus = job.lastRunStatus ?? job.state?.lastRunStatus ?? job.state?.lastStatus;
  const lastRunAt = job.lastRunAtMs ?? job.state?.lastRunAtMs;
  const canEdit = status.phase === "connected" && status.canManageScheduledTasks;

  let taskText: string;
  switch (payload.kind) {
    case "agentTurn":
      taskText = payload.message;
      break;
    case "systemEvent":
      taskText = payload.text;
      break;
    case "command":
      taskText = payload.argv.join(" ");
      break;
    case "script":
      taskText = payload.script;
      break;
  }

  return (
    <>
      <Link className="button button--ghost cron-back" to={listPath(listPage)}>
        <ArrowLeft size={16} />
        返回任务列表
      </Link>
      <article className="settings__card cron-detail" aria-labelledby="cron-detail-title">
        <header className="cron-detail__header">
          <div>
            <h2 id="cron-detail-title">{jobName(job)}</h2>
            {job.description && <p>{job.description}</p>}
          </div>
          <Button
            variant="secondary"
            disabled={!canEdit || Boolean(error)}
            onClick={() => onEdit(job)}
          >
            编辑任务
          </Button>
        </header>
        {error && (
          <p className="error-line" role="alert">
            <CircleAlert size={16} />
            {error}
          </p>
        )}
        <dl className="cron-detail__facts">
          <div>
            <dt>状态</dt>
            <dd>
              <JobStatus job={job} />
            </dd>
          </div>
          <div>
            <dt>执行助理</dt>
            <dd>{agent?.identity?.name || agent?.name || agentId || "网关默认助理"}</dd>
          </div>
          <div>
            <dt>执行计划 · {scheduleLabels[schedule.kind]}</dt>
            <dd className={schedule.kind === "cron" ? "cron-expression" : undefined}>
              {scheduleLabel(schedule)}
            </dd>
            {schedule.kind === "cron" && (
              <dd className="cron-muted">{schedule.tz || "网关时区"}</dd>
            )}
          </div>
          <div>
            <dt>下次运行</dt>
            <dd className="cron-time">{timeLabel(nextRun(job))}</dd>
          </div>
          <div>
            <dt>上次运行</dt>
            <dd className="cron-detail__last-run">
              <span className="cron-time">{timeLabel(lastRunAt)}</span>
              {latestStatus && <RunStatus status={latestStatus} />}
            </dd>
          </div>
          <div>
            <dt>结果投递</dt>
            <dd>
              {delivery?.mode === "webhook"
                ? "Webhook"
                : delivery?.mode === "announce"
                  ? delivery.channel || "聊天频道"
                  : delivery?.mode === "none"
                    ? "不主动投递"
                    : "网关默认"}
            </dd>
          </div>
        </dl>
        <div className="cron-detail__content">
          <h3>任务内容</h3>
          <p>{taskText || "—"}</p>
        </div>
      </article>
      <section className="cron-history" aria-labelledby="cron-history-title">
        <h2 id="cron-history-title">
          <History size={17} aria-hidden="true" />
          运行记录
        </h2>
        <RunHistory jobId={id} revision={revision} />
      </section>
    </>
  );
}

export function ScheduledTasksPage() {
  const { jobId } = useParams();
  const [search] = useSearchParams();
  const route = jobId ? `task:${jobId}` : search.get("view") === "runs" ? "runs" : "list";
  return <ScheduledTasksWorkspace key={route} jobId={jobId} runs={route === "runs"} />;
}

function ScheduledTasksWorkspace({ jobId, runs }: { jobId?: string; runs: boolean }) {
  const { gateway, status, agentRoster } = useApp();
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<{ job?: CronJob }>();
  const [feedback, setFeedback] = useState("");
  const [, setSearch] = useSearchParams();
  const { agents, defaultId } = agentRoster.roster;
  const connected = status.phase === "connected";
  const canManage = connected && status.canManageScheduledTasks;
  const refresh = useCallback(() => setRevision((version) => version + 1), []);

  useEffect(() => {
    if (!connected) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // 同一轮运行可能同时发出多个通知，合并为一次读取。
    const unsubscribe = gateway.subscribe(({ cronChanged, gap }) => {
      if ((!cronChanged && !gap) || timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        refresh();
      }, 550);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [connected, gateway, refresh]);

  function finishSave() {
    setFeedback(editor?.job ? "已保存任务修改" : "已创建定时任务");
    if (!editor?.job) {
      setSearch(
        (params) => {
          const next = new URLSearchParams(params);
          next.delete("page");
          return next;
        },
        { replace: true },
      );
    }
    setEditor(undefined);
    refresh();
  }

  let content: ReactNode;
  if (!connected)
    content = (
      <div className="settings__card cron-offline">
        <ReadFeedback
          loading={status.phase === "connecting"}
          empty="连接 OpenClaw 网关后可查看定时任务。"
        />
        <Link className="button button--secondary" to="/settings?tab=gateway">
          网关设置
        </Link>
      </div>
    );
  else if (jobId)
    content = <TaskDetails id={jobId} revision={revision} onEdit={(job) => setEditor({ job })} />;
  else if (runs) content = <RunHistory revision={revision} />;
  else content = <TaskList revision={revision} />;

  return (
    <section className="settings cron-workspace" aria-labelledby="cron-title">
      <header className="settings__heading cron-heading">
        <span className="settings__icon" aria-hidden="true">
          <AlarmClock size={24} strokeWidth={1.65} />
        </span>
        <h1 id="cron-title">定时任务</h1>
        <div className="cron-heading__actions">
          <Button
            variant="secondary"
            disabled={!connected}
            onClick={refresh}
            aria-label="刷新定时任务"
            title="刷新"
          >
            <RefreshCw size={15} aria-hidden="true" />
          </Button>
          {!jobId && !runs && (
            <Button disabled={!canManage || !agents.length} onClick={() => setEditor({})}>
              <Plus size={17} aria-hidden="true" />
              新建任务
            </Button>
          )}
        </div>
      </header>
      {!jobId && (
        <nav className="cron-nav" aria-label="定时任务视图">
          <Link to={basePath} aria-current={!runs ? "page" : undefined}>
            任务列表
          </Link>
          <Link to={`${basePath}?view=runs`} aria-current={runs ? "page" : undefined}>
            运行记录
          </Link>
        </nav>
      )}
      {connected && !runs && !canManage && (
        <p className="cron-notice">
          新建和编辑任务需要管理员授权。<Link to="/settings?tab=gateway">前往网关设置</Link>
        </p>
      )}
      {canManage && !runs && !jobId && !agents.length && (
        <p className="cron-notice" role="status">
          {agentRoster.loading ? "正在读取助理…" : agentRoster.error || "网关暂无可用助理。"}
        </p>
      )}
      {feedback && (
        <p className="cron-notice cron-notice--success" role="status">
          {feedback}
        </p>
      )}
      {content}
      {editor && (
        <TaskForm
          job={editor.job}
          agents={agents}
          defaultAgentId={agents.find(({ id }) => id === defaultId)?.id ?? agents[0]?.id ?? ""}
          onClose={() => setEditor(undefined)}
          onSave={finishSave}
        />
      )}
    </section>
  );
}
