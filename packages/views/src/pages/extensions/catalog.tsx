import { Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { errorMessage } from "@claw-apps/openclaw/gateway";
import { Button } from "@claw-apps/ui";

const pageSize = 24;

export function Catalog<T>({
  label,
  title,
  items,
  itemKey,
  searchText,
  render,
  loading,
  error,
  empty,
  refresh,
  controls,
}: {
  label: string;
  title: string;
  items: readonly T[];
  itemKey: (item: T) => string;
  searchText: (item: T) => string;
  render: (item: T) => ReactNode;
  loading?: boolean;
  error?: string;
  empty: string;
  refresh?: () => void;
  controls?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const heading = useId();
  const [query, setQuery] = useState("");
  const [count, setCount] = useState(pageSize);
  const keyword = query.trim().toLocaleLowerCase("zh-CN");
  const matches = items.filter((item) =>
    searchText(item).toLocaleLowerCase("zh-CN").includes(keyword),
  );

  function search(value: string) {
    setQuery(value);
    setCount(pageSize);
  }

  return (
    <section className="extensions__catalog" aria-labelledby={heading}>
      <div className="extensions__catalog-bar">
        <h2 id={heading}>{title}</h2>
        <div className="extensions__actions">
          {controls}
          {refresh && (
            <Button variant="ghost" onClick={refresh} disabled={loading}>
              刷新
            </Button>
          )}
        </div>
      </div>
      <div className="extensions__filter">
        <div className="extensions__search">
          <Search size={17} aria-hidden="true" />
          <input
            ref={input}
            type="search"
            aria-label={`搜索${label}`}
            placeholder={`搜索${label}`}
            autoComplete="off"
            value={query}
            onChange={(event) => search(event.currentTarget.value)}
          />
          {query && (
            <button
              type="button"
              className="icon-button"
              aria-label="清除搜索"
              title="清除搜索"
              onClick={() => {
                search("");
                input.current?.focus();
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        <span className="extensions__count" role="status">
          {loading ? "正在读取…" : error ? "" : `${matches.length} 项`}
        </span>
      </div>
      {error && (
        <p className="inline-alert" role="alert">
          {error}
        </p>
      )}
      {matches.length ? (
        <ul className="extensions__cards" aria-busy={loading}>
          {matches.slice(0, count).map((item) => (
            <li key={itemKey(item)}>{render(item)}</li>
          ))}
        </ul>
      ) : !loading && !error ? (
        <p className="extensions__feedback">{keyword ? `没有匹配的${label}。` : empty}</p>
      ) : (
        loading && <div className="extensions__feedback" aria-hidden="true" />
      )}
      {matches.length > count && (
        <Button
          variant="secondary"
          className="extensions__more"
          onClick={() => setCount(count + pageSize)}
        >
          加载更多
        </Button>
      )}
    </section>
  );
}

export function useExtensionData<T>(load: (() => Promise<T>) | null) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{
    load: typeof load;
    version: number;
    data?: T;
    error?: string;
  }>();
  const current = result?.load === load ? result : undefined;

  useEffect(() => {
    if (!load) return;
    let active = true;
    // 切换市场分类或网关后，忽略上一轮的安装状态。
    void load()
      .then((data) => {
        if (active) setResult({ load, version, data });
      })
      .catch((error: unknown) => {
        if (active)
          setResult((previous) => ({
            load,
            version,
            data: previous?.load === load ? previous.data : undefined,
            error: errorMessage(error),
          }));
      });
    return () => {
      active = false;
    };
  }, [load, version]);

  const loading = Boolean(load && current?.version !== version);
  return {
    data: current?.data,
    loading,
    error: loading ? undefined : current?.error,
    refresh: () => setVersion((value) => value + 1),
  };
}
