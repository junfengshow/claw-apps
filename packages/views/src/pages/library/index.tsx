import {
  BookOpen,
  Download,
  ExternalLink,
  Eye,
  File,
  Image,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  appSessionPrefix,
  errorMessage,
  type DesktopLibrary,
  type LibraryEntry,
  type LibraryPage as LibraryResult,
} from "@claw-apps/openclaw/gateway";
import { Button, EmptyState } from "@claw-apps/ui";
import { useApp } from "../../hooks/gateway";
import { useArtifactSave } from "../../hooks/save-artifact";
import { ArtifactPreviewDialog } from "../../components/artifact-preview";
import { agentPath } from "../agents";
import { workspaceFeatures } from "../features";
import "./styles.css";

const pageTitle = workspaceFeatures.library.title;
const dateFormat = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
const decimal = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 });

function formatSize(bytes: number) {
  const units = ["B", "KB", "MB", "GB"];
  const unit = bytes > 0 ? Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 3) : 0;
  return `${decimal.format(bytes / 1024 ** unit)} ${units[unit]}`;
}

function entryKey({ reference: { sessionKey, kind, id } }: LibraryEntry) {
  return JSON.stringify([sessionKey, kind, id]);
}

export function LibraryPage({ adapter }: { adapter?: DesktopLibrary }) {
  const { status, id } = useApp();
  const scope = status.phase === "connected" ? status.url : "";
  const searchInput = useRef<HTMLInputElement>(null);
  const requestVersion = useRef(0);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<LibraryResult & { scope: string }>();
  const [loading, setLoading] = useState(false);
  const [readError, setReadError] = useState("");
  const [preview, setPreview] = useState<LibraryEntry>();
  const { save, saving, feedback } = useArtifactSave(adapter);

  const read = useCallback(
    async (offset: number) => {
      if (!adapter || !scope) return;
      const version = ++requestVersion.current;
      setLoading(true);
      setReadError("");
      try {
        const page = await adapter.list(offset);
        if (version !== requestVersion.current) return;
        setResult((previous) => {
          if (!offset || previous?.scope !== scope) return { ...page, scope };
          // 翻页过程中会话可能更新顺序，同一条产物只展示一次。
          const entries = new Map(previous.entries.map((entry) => [entryKey(entry), entry]));
          for (const entry of page.entries) entries.set(entryKey(entry), entry);
          return {
            ...page,
            scope,
            entries: [...entries.values()],
            incomplete: previous.incomplete || page.incomplete,
          };
        });
      } catch (error) {
        if (version === requestVersion.current) setReadError(errorMessage(error));
      } finally {
        if (version === requestVersion.current) setLoading(false);
      }
    },
    [adapter, scope],
  );

  useEffect(() => {
    void read(0);
    return () => {
      requestVersion.current += 1;
    };
  }, [read]);

  useEffect(() => {
    const previous = document.title;
    document.title = `${pageTitle} · ${previous}`;
    return () => {
      document.title = previous;
    };
  }, []);

  const current = result?.scope === scope ? result : undefined;
  const initialLoading = Boolean(adapter && scope && !current && !readError);
  const keyword = query.trim().toLocaleLowerCase("zh-CN");
  const entries = (current?.entries ?? [])
    .filter(({ name, sessionTitle }) =>
      `${name} ${sessionTitle}`.toLocaleLowerCase("zh-CN").includes(keyword),
    )
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));

  return (
    <section className="artifact-library" aria-labelledby="library-heading">
      <header className="artifact-library__header">
        <h1 id="library-heading">{pageTitle}</h1>
        <Button
          variant="secondary"
          onClick={() => void read(0)}
          disabled={!adapter || !scope || loading}
        >
          <RefreshCw size={16} aria-hidden="true" />
          刷新
        </Button>
      </header>
      <div className="artifact-library__body">
        <div className="artifact-library__toolbar">
          <div className="artifact-library__search">
            <Search size={17} aria-hidden="true" />
            <input
              ref={searchInput}
              type="search"
              value={query}
              aria-label="搜索产物"
              placeholder="按文件名或会话搜索"
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button
                type="button"
                className="icon-button"
                aria-label="清除搜索"
                onClick={() => {
                  setQuery("");
                  searchInput.current?.focus();
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
          <span role="status">{loading ? "正在读取…" : current ? `${entries.length} 项` : ""}</span>
        </div>
        {!adapter && (
          <p className="inline-alert" role="alert">
            结果集暂不可用，请重新打开应用。
          </p>
        )}
        {adapter && !scope && (
          <p className="inline-alert" role="status">
            连接本机网关后可以读取产物。<Link to="/settings?tab=gateway">网关设置</Link>
          </p>
        )}
        {scope && readError && (
          <p className="inline-alert" role="alert">
            {readError}
          </p>
        )}
        {current?.incomplete && (
          <p className="inline-alert" role="status">
            部分会话的产物暂时无法读取，可以刷新重试。
          </p>
        )}
        {feedback?.failed && (
          <p className="inline-alert" role="alert">
            {feedback.text}
          </p>
        )}
        <p className="artifact-library__notice" role="status">
          {saving ? "正在保存产物…" : !feedback?.failed && feedback?.text}
        </p>

        {initialLoading ? (
          <p className="page-feedback" role="status">
            正在读取结果…
          </p>
        ) : entries.length > 0 ? (
          <ul className="artifact-library__list" aria-label="产物列表" aria-busy={loading}>
            {entries.map((entry) => {
              const { sessionKey, kind } = entry.reference;
              const agentId = sessionKey.split(":")[1];
              const sessionId = sessionKey.slice(appSessionPrefix(id, agentId).length);
              const Icon = entry.mimeType?.startsWith("image/") ? Image : File;
              return (
                <li className="artifact-library__item" key={entryKey(entry)}>
                  <span className="artifact-library__icon">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <div className="artifact-library__info">
                    <strong>{entry.name}</strong>
                    <div className="artifact-library__meta">
                      <span>{kind === "attachment" ? "附件" : "任务文件"}</span>
                      <span>{entry.sessionTitle}</span>
                      {entry.sizeBytes !== undefined && <span>{formatSize(entry.sizeBytes)}</span>}
                      {entry.updatedAt !== undefined && (
                        <time dateTime={new Date(entry.updatedAt).toISOString()}>
                          {dateFormat.format(entry.updatedAt)}
                        </time>
                      )}
                    </div>
                  </div>
                  <div className="artifact-library__actions">
                    <Link
                      className="button button--ghost"
                      to={agentPath(agentId, sessionId)}
                      aria-label={`打开来源会话 ${entry.sessionTitle}`}
                      title={entry.sessionTitle}
                    >
                      来源会话
                      <ExternalLink size={15} aria-hidden="true" />
                    </Link>
                    {entry.downloadable ? (
                      <>
                        <Button
                          variant="secondary"
                          disabled={!scope}
                          onClick={() => setPreview(entry)}
                          aria-label={`预览 ${entry.name}`}
                        >
                          <Eye size={16} aria-hidden="true" />
                          预览
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={saving || !scope}
                          onClick={() => void save(entry)}
                          aria-label={`保存 ${entry.name}`}
                        >
                          <Download size={16} aria-hidden="true" />
                          保存副本
                        </Button>
                      </>
                    ) : (
                      <span className="artifact-library__meta">暂不可保存</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          current && (
            <EmptyState
              icon={<BookOpen size={27} />}
              title={
                keyword
                  ? "没有匹配的产物"
                  : current.nextOffset !== undefined
                    ? "这批会话暂无产物"
                    : current.incomplete
                      ? "暂未读取到产物"
                      : "暂无结果"
              }
            >
              {keyword && current.nextOffset !== undefined && <p>可以继续加载更早的会话。</p>}
              {!keyword && current.nextOffset === undefined && !current.incomplete && (
                <p>会话交付的附件和任务保存的文件会出现在这里。</p>
              )}
            </EmptyState>
          )
        )}

        {current?.nextOffset !== undefined && (
          <Button
            className="artifact-library__more"
            variant="secondary"
            disabled={loading}
            onClick={() => void read(current.nextOffset!)}
          >
            加载更早的会话产物
          </Button>
        )}
      </div>
      {preview && adapter && (
        <ArtifactPreviewDialog
          adapter={adapter}
          entry={preview}
          onClose={() => setPreview(undefined)}
        />
      )}
    </section>
  );
}
