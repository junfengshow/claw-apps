import { ArrowUpRight } from "lucide-react";
import { useEffect, type MouseEvent } from "react";
import { useApp } from "../../hooks/gateway";
import { discoverPreviewHash } from "./preview-route";
import { showcaseThemes, type ShowcaseTheme } from "./showcase/themes";
import studio from "./showcase/assets/studio.jpg";
import "./discover.css";

function PreviewArt({ theme }: { theme: ShowcaseTheme }) {
  return (
    <div className="discover-card__art" data-preview-theme={theme} aria-hidden="true">
      <div className="discover-art__bar">
        <span>岸线设计</span>
        <i />
      </div>
      <div className="discover-art__hero">
        <div>
          <strong>
            让日常
            <br />
            有自己的尺度。
          </strong>
          <i />
        </div>
        <img src={studio} alt="" width={1440} height={960} loading="lazy" />
      </div>
    </div>
  );
}

function openPreview(event: MouseEvent<HTMLAnchorElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  event.preventDefault();
  window.open(
    event.currentTarget.href,
    "_blank",
    "popup,width=1180,height=820,noopener,noreferrer",
  );
}

export function DiscoverPage() {
  const { name } = useApp();

  useEffect(() => {
    const title = document.title;
    document.title = `发现 · ${name}`;
    return () => {
      document.title = title;
    };
  }, [name]);

  return (
    <div className="discover-page">
      <div className="discover-frame">
        <header className="discover-header">
          <h1>发现</h1>
          <p>用同一组内容比较五套长页风格。点击卡片打开大预览。</p>
        </header>
        <ul className="discover-cards" aria-label="页面主题">
          {showcaseThemes.map(({ id, name, description }) => (
            <li key={id}>
              <a
                className="discover-card"
                href={discoverPreviewHash(id)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={openPreview}
                aria-label={`${name}，在新窗口打开`}
              >
                <PreviewArt theme={id} />
                <div className="discover-card__body">
                  <h2>{name}</h2>
                  <p>{description}</p>
                  <ArrowUpRight size={19} aria-hidden="true" />
                </div>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
