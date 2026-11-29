import { isLogLevel, isLogScope, LOG_LEVELS, LOG_SCOPES } from "@claw-apps/desktop-logger/contract";
import { Button, DestructiveActionDialog } from "@claw-apps/ui";
import { useTheme } from "@claw-apps/views";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DesktopLogLevel, DesktopLogPage, DesktopLogSource } from "../../shared/desktop-logs";
import { formatLogTime, logEventLabel, sourceLabels } from "./log-format";
import "./logs.css";

const levelLabels = { info: "信息", warn: "警告", error: "错误" };
type LogFilters = { source: DesktopLogSource; level: DesktopLogLevel };
type PageRequest = LogFilters & { page: number; refresh: boolean };
const defaultFilters: LogFilters = { source: "all", level: "all" };

export function DesktopLogDetailsPage() {
  useTheme();
  const scroller = useRef<HTMLDivElement>(null);
  const [request, setRequest] = useState<PageRequest>({
    ...defaultFilters,
    page: 0,
    refresh: false,
  });
  const [result, setResult] = useState<{ request: PageRequest; data: DesktopLogPage | null }>();
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [cleared, setCleared] = useState(false);
  // 级别、来源和页码同时属于一次请求，只显示与当前请求对应的记录。
  const page = result?.request === request ? result.data : undefined;
  const pending = page === undefined;
  const first = page ? page.page * page.pageSize : 0;
  const end = first + (page?.entries.length ?? 0);
  const filtered = request.source !== "all" || request.level !== "all";

  useEffect(() => {
    let active = true;
    void window.clawDesktopLogs
      .page(request.page, request.refresh, request.source, request.level)
      .then(
        (data) => {
          if (active) setResult({ request, data });
        },
        () => {
          if (active) setResult({ request, data: null });
        },
      );
    return () => {
      active = false;
    };
  }, [request]);

  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [page]);

  function selectFilters(filters: Partial<LogFilters>) {
    setCleared(false);
    setRequest((current) => ({ ...current, ...filters, page: 0, refresh: false }));
  }

  function refresh() {
    setCleared(false);
    setRequest((current) => ({ ...current, page: 0, refresh: true }));
  }

  async function clearLogs() {
    try {
      await window.clawDesktopLogs.clear();
      setCleared(true);
    } finally {
      // 清空作用于全部应用日志，重读时保留当前筛选并回到第一页。
      setRequest((current) => ({ ...current, page: 0, refresh: true }));
    }
  }

  return (
    <main className="desktop-log-details">
      <header className="desktop-log-details__header">
        <h1>日志详情</h1>
        <div className="desktop-log-details__actions">
          <label className="field desktop-log-details__filter">
            <span>来源</span>
            <select
              value={request.source}
              onChange={(event) => {
                const source = event.target.value;
                if (source === "all" || isLogScope(source)) selectFilters({ source });
              }}
            >
              <option value="all">全部来源</option>
              {LOG_SCOPES.map((source) => (
                <option key={source} value={source}>
                  {sourceLabels[source]}
                </option>
              ))}
            </select>
          </label>
          <label className="field desktop-log-details__filter">
            <span>级别</span>
            <select
              value={request.level}
              onChange={(event) => {
                const level = event.target.value;
                if (level === "all" || isLogLevel(level)) selectFilters({ level });
              }}
            >
              <option value="all">全部级别</option>
              {LOG_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {levelLabels[level]}
                </option>
              ))}
            </select>
          </label>
          <Button variant="secondary" disabled={pending} onClick={refresh}>
            刷新
          </Button>
          <Button
            variant="secondary"
            className="desktop-log-details__clear"
            onClick={() => {
              setCleared(false);
              setConfirmingClear(true);
            }}
          >
            清空日志
          </Button>
        </div>
      </header>
      <div
        ref={scroller}
        className="desktop-log-details__records"
        role="region"
        aria-label="日志记录"
        aria-busy={pending}
        tabIndex={0}
      >
        <table className="desktop-log-table" aria-label="应用日志">
          <thead>
            <tr>
              <th scope="col">时间</th>
              <th scope="col">来源</th>
              <th scope="col">级别</th>
              <th scope="col">事件</th>
            </tr>
          </thead>
          <tbody>
            {page?.entries.map((entry, index) => (
              <tr key={`${page.page}:${entry.time}:${index}`}>
                <td>
                  <time dateTime={entry.time}>{formatLogTime(entry.time)}</time>
                </td>
                <td>{sourceLabels[entry.scope]}</td>
                <td>
                  <span className="desktop-log-level" data-level={entry.level}>
                    {levelLabels[entry.level]}
                  </span>
                </td>
                <td>
                  <details>
                    <summary>
                      {logEventLabel(entry.event, entry.fields.operation)}
                      {typeof entry.fields.closeCode === "number" && (
                        <> ({entry.fields.closeCode})</>
                      )}
                    </summary>
                    <pre>{JSON.stringify(entry, null, 2)}</pre>
                  </details>
                </td>
              </tr>
            ))}
            {!page?.entries.length && (
              <tr>
                <td colSpan={4}>
                  {page === null ? (
                    <p className="desktop-log-details__message desktop-log-error" role="alert">
                      无法读取日志，请刷新重试。
                    </p>
                  ) : pending ? (
                    <p className="desktop-log-details__message" role="status">
                      正在读取日志…
                    </p>
                  ) : filtered ? (
                    <div className="desktop-log-details__message desktop-log-details__empty">
                      <p role="status">没有符合筛选条件的日志。</p>
                      <Button variant="ghost" onClick={() => selectFilters(defaultFilters)}>
                        重置筛选
                      </Button>
                    </div>
                  ) : (
                    <p className="desktop-log-details__message" role="status">
                      暂无日志记录。
                    </p>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <footer className="desktop-log-details__footer">
        <p role="status">
          {cleared && <span className="desktop-log-success">已清空日志</span>}
          {page && (page.total > 0 ? `第 ${first + 1}–${end} 条，共 ${page.total} 条` : "共 0 条")}
        </p>
        <nav aria-label="日志分页">
          <Button
            variant="secondary"
            disabled={!page || page.page === 0}
            onClick={() => page && setRequest({ ...request, page: page.page - 1, refresh: false })}
          >
            上一页
          </Button>
          <Button
            variant="secondary"
            disabled={!page || end >= page.total}
            onClick={() => page && setRequest({ ...request, page: page.page + 1, refresh: false })}
          >
            下一页
          </Button>
        </nav>
      </footer>
      {confirmingClear && (
        <DestructiveActionDialog
          title="清空日志"
          description="当前应用日志和轮转归档都会被清空，涵盖所有来源和级别。清空后无法恢复。"
          confirmLabel="清空日志"
          pendingLabel="正在清空…"
          failureMessage={() => "无法清空全部日志，请重试。"}
          onConfirm={clearLogs}
          onClose={() => setConfirmingClear(false)}
        />
      )}
    </main>
  );
}
