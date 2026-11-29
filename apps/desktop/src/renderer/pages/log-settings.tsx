import { Button } from "@claw-apps/ui";
import { useEffect, useState } from "react";
import type { DesktopLogSummary } from "../../shared/desktop-logs";
import { formatLogTime, logEventLabel, sourceLabels } from "./log-format";
import "./logs.css";

export function DesktopLogSettings() {
  const [result, setResult] = useState<{
    attempt: number;
    summary: DesktopLogSummary | null | "error";
  }>();
  const [attempt, setAttempt] = useState(0);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState(false);
  const summary = result?.attempt === attempt ? result.summary : undefined;

  useEffect(() => window.clawDesktopLogs.onChanged(() => setAttempt((value) => value + 1)), []);

  useEffect(() => {
    let active = true;
    void window.clawDesktopLogs.summary().then(
      (entry) => {
        if (active) setResult({ attempt, summary: entry });
      },
      () => {
        if (active) setResult({ attempt, summary: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  async function openDetails() {
    setOpening(true);
    setOpenError(false);
    try {
      await window.clawDesktopLogs.openDetails();
    } catch {
      setOpenError(true);
    } finally {
      setOpening(false);
    }
  }

  return (
    <section className="settings__card desktop-log-summary" aria-label="应用日志">
      <div className="desktop-log-summary__header">
        <div>
          <h2>应用日志</h2>
          <p>记录桌面运行、页面异常、应用请求、模型和通道配置及网关连接。</p>
        </div>
        <Button
          title="在新窗口打开"
          aria-busy={opening}
          disabled={opening}
          onClick={() => void openDetails()}
        >
          查看详情
        </Button>
      </div>
      <div className="desktop-log-summary__status">
        {summary === "error" ? (
          <>
            <p role="alert">无法读取日志简介。</p>
            <Button variant="ghost" onClick={() => setAttempt((value) => value + 1)}>
              重试
            </Button>
          </>
        ) : (
          <p role="status">
            {summary === undefined ? (
              "正在读取最近记录…"
            ) : summary === null ? (
              "暂无日志记录。"
            ) : (
              <>
                最近记录 <time dateTime={summary.time}>{formatLogTime(summary.time)}</time> ·{" "}
                {sourceLabels[summary.scope]} · {logEventLabel(summary.event)}
              </>
            )}
          </p>
        )}
      </div>
      {openError && (
        <p className="desktop-log-error" role="alert">
          无法打开日志详情，请重试。
        </p>
      )}
    </section>
  );
}
