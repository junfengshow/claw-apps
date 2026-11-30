import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  CarFront,
  ChevronDown,
  Search,
  X,
} from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@claw-apps/ui";
import { carDiscoverContent as content } from "./content";
import "./styles.css";

const filterGroups = [
  { key: "budget", label: "预算" },
  { key: "body", label: "车身" },
  { key: "power", label: "动力" },
] as const;
type CarFilters = Partial<Record<(typeof filterGroups)[number]["key"], string>>;

function normalizeSearch(value: string) {
  return value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

export function CarDiscoverPage() {
  const id = useId();
  const search = useRef<HTMLInputElement>(null);
  const vehicles = useRef<HTMLElement>(null);
  const guides = useRef<HTMLElement>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<CarFilters>({});
  const groups = filterGroups.map((group) => ({
    ...group,
    options: [...new Set(content.vehicles.map((vehicle) => vehicle[group.key]))].sort((a, b) =>
      a.localeCompare(b, "zh-CN", { numeric: true }),
    ),
  }));
  const keyword = normalizeSearch(query);
  const hasFilters = Boolean(query) || groups.some(({ key }) => filters[key]);
  const matches = content.vehicles.filter((vehicle) => {
    // 品牌或车系名命中后，还需同时满足每个已选条件。
    const name = normalizeSearch(`${vehicle.brand} ${vehicle.name}`);
    return (
      name.includes(keyword) &&
      groups.every(({ key }) => !filters[key] || vehicle[key] === filters[key])
    );
  });

  function jumpTo(section: HTMLElement | null) {
    // 工作台使用 HashRouter，区块跳转直接移动焦点并滚动，避免修改应用路由。
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: "start" });
  }

  function reset() {
    setQuery("");
    setFilters({});
    search.current?.focus();
  }

  return (
    <div className="car-discover">
      <header className="car-discover__header">
        <div className="car-discover__frame car-discover__header-inner">
          <div className="car-discover__brand">
            <span className="car-discover__mark">
              <CarFront size={22} aria-hidden="true" />
            </span>
            <strong>汽车发现</strong>
          </div>
          <nav className="car-discover__nav" aria-label="汽车发现">
            <button type="button" onClick={() => jumpTo(vehicles.current)}>
              精选车型
            </button>
            {content.guides.length > 0 && (
              <button type="button" onClick={() => jumpTo(guides.current)}>
                购车指南
              </button>
            )}
            <a href={content.newsHref} target="_blank" rel="noopener noreferrer">
              汽车资讯 <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </nav>
        </div>
      </header>

      <div className="car-discover__scroll">
        <div className="car-discover__frame">
          <div className="car-discover__intro">
            <div className="car-discover__hero">
              <img src={content.hero.image} alt="" fetchPriority="high" />
              <div className="car-discover__hero-copy">
                <h1>{content.hero.title}</h1>
                <p>{content.hero.description}</p>
                <Button
                  onClick={() => jumpTo(vehicles.current)}
                  className="car-discover__hero-link"
                >
                  浏览车型 <ArrowDown size={16} aria-hidden="true" />
                </Button>
              </div>
            </div>

            <section className="car-discover__finder" aria-labelledby={`${id}-finder`}>
              <div className="car-discover__finder-header">
                <h2 id={`${id}-finder`}>快速选车</h2>
                {hasFilters && (
                  <Button variant="ghost" onClick={reset}>
                    重置
                  </Button>
                )}
              </div>
              <div className="car-discover__search">
                <Search size={17} aria-hidden="true" />
                <input
                  ref={search}
                  type="search"
                  aria-label="搜索品牌或车系"
                  placeholder="搜索品牌或车系"
                  autoComplete="off"
                  value={query}
                  onChange={(event) => setQuery(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    // 输入法还在确认候选词时，回车只用于完成组词。
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                      jumpTo(vehicles.current);
                    }
                  }}
                />
                {query && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="清除搜索"
                    title="清除搜索"
                    onClick={() => {
                      setQuery("");
                      search.current?.focus();
                    }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
              {groups.map(({ key, label, options }) => (
                <div
                  className="car-discover__filter"
                  role="group"
                  aria-labelledby={`${id}-${key}`}
                  key={key}
                >
                  <span id={`${id}-${key}`}>{label}</span>
                  <div className="car-discover__options">
                    {[undefined, ...options].map((option) => (
                      <button
                        key={option ?? ""}
                        type="button"
                        aria-pressed={filters[key] === option}
                        onClick={() => setFilters((current) => ({ ...current, [key]: option }))}
                      >
                        {option ?? "不限"}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <Button onClick={() => jumpTo(vehicles.current)} className="car-discover__submit">
                查看车型 <ArrowRight size={16} aria-hidden="true" />
              </Button>
            </section>
          </div>

          <section
            ref={vehicles}
            className="car-discover__section"
            tabIndex={-1}
            aria-labelledby={`${id}-models`}
          >
            <div className="car-discover__section-header">
              <h2 id={`${id}-models`}>精选车型</h2>
              <span className="car-discover__meta" role="status">
                {matches.length} 款车型
              </span>
            </div>
            {matches.length > 0 ? (
              <>
                <ul className="car-discover__cars">
                  {matches.map(({ href, image, brand, name, body, budget, power }) => (
                    <li key={href}>
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="car-discover__car"
                      >
                        <img
                          src={image}
                          alt=""
                          width={836}
                          height={470}
                          loading="lazy"
                          decoding="async"
                        />
                        <div className="car-discover__car-body">
                          <p className="car-discover__meta">
                            {brand} · {body} · {power}
                          </p>
                          <h3>{name}</h3>
                          <p className="car-discover__budget">{budget}</p>
                          <ArrowUpRight size={18} aria-hidden="true" />
                        </div>
                      </a>
                    </li>
                  ))}
                </ul>
                {content.vehicleNote && <p className="car-discover__note">{content.vehicleNote}</p>}
              </>
            ) : (
              <div className="car-discover__empty">
                <p>{hasFilters ? "没有匹配的车型，试试其他关键词或筛选条件。" : "暂无车型。"}</p>
                {hasFilters && (
                  <Button variant="secondary" onClick={reset}>
                    重置筛选
                  </Button>
                )}
              </div>
            )}
          </section>

          {content.guides.length > 0 && (
            <section
              ref={guides}
              className="car-discover__section"
              tabIndex={-1}
              aria-labelledby={`${id}-guides`}
            >
              <div className="car-discover__section-header">
                <h2 id={`${id}-guides`}>购车指南</h2>
              </div>
              <div className="car-discover__guides">
                {content.guides.map(({ topic, title, summary }) => (
                  <details key={title} className="car-discover__guide">
                    <summary>
                      <span className="car-discover__guide-topic">{topic}</span>
                      <strong>{title}</strong>
                      <ChevronDown size={18} aria-hidden="true" />
                    </summary>
                    <p>{summary}</p>
                  </details>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
