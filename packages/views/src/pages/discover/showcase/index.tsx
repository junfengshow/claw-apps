import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import {
  showcaseExample,
  type ShowcaseContent,
  type ShowcaseImage,
  type ShowcaseProject,
} from "./content";
import "./styles.css";

export { showcaseExample, type ShowcaseContent } from "./content";

const navigation = [
  { id: "work", label: "作品" },
  { id: "approach", label: "方法" },
  { id: "story", label: "手记" },
  { id: "faq", label: "常见问题" },
] as const;

type Section = (typeof navigation)[number]["id"] | "top";

function Photo({ image, eager = false }: { image: ShowcaseImage; eager?: boolean }) {
  return <img {...image} loading={eager ? "eager" : "lazy"} decoding="async" />;
}

// 可通过 content 替换展示内容。嵌入工作台时在内容区滚动。
export function ShowcaseTemplate({
  content = showcaseExample,
  embedded = false,
}: {
  content?: ShowcaseContent;
  embedded?: boolean;
}) {
  const id = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const lastProject = useRef<HTMLButtonElement>(null);
  const [filter, setFilter] = useState<string>();
  const [project, setProject] = useState<ShowcaseProject>();
  const categories = [...new Set(content.work.projects.map(({ category }) => category))];
  const selected = filter && categories.includes(filter) ? filter : undefined;
  const projects = selected
    ? content.work.projects.filter(({ category }) => category === selected)
    : content.work.projects;
  const sectionId = (section: Section) => `${id}-${section}`;

  useEffect(() => {
    const node = root.current;
    if (
      !node ||
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;

    // 第一帧先保留可读内容。观察器准备好后，新增或尚未进入视口的区块才参与揭幕。
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-visible", "");
          observer.unobserve(entry.target);
        }
      },
      { root: viewport.current, rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    node
      .querySelectorAll("[data-reveal]:not([data-visible])")
      .forEach((element) => observer.observe(element));
    node.setAttribute("data-reveal-ready", "");
    return () => {
      observer.disconnect();
      node.removeAttribute("data-reveal-ready");
    };
  }, [selected, content, embedded]);

  useEffect(() => {
    const node = root.current;
    const bar = progress.current;
    const scrollArea = viewport.current;
    if (!node || !bar) return;
    const scrollTarget = scrollArea ?? window;
    let frame = 0;
    const update = () => {
      frame = 0;
      // 工作台的进度以内容区高度为准，独立展示按窗口计算。
      const { top, height } = node.getBoundingClientRect();
      const offset = scrollArea?.scrollTop ?? -top;
      const scrollHeight = scrollArea?.scrollHeight ?? height;
      const visibleHeight = scrollArea?.clientHeight ?? window.innerHeight;
      const length = Math.max(1, scrollHeight - visibleHeight);
      bar.style.transform = `scaleX(${Math.max(0, Math.min(1, offset / length))})`;
    };
    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(update);
    }

    const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(schedule);
    resize?.observe(node);
    if (scrollArea) resize?.observe(scrollArea);
    update();
    scrollTarget.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      resize?.disconnect();
      scrollTarget.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [selected, content, embedded]);

  useEffect(() => {
    if (project && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [project]);

  function jump(event: MouseEvent<HTMLAnchorElement>, section: Section) {
    event.preventDefault();
    const target = document.getElementById(sectionId(section));
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }

  function openProject(event: MouseEvent<HTMLButtonElement>, item: ShowcaseProject) {
    lastProject.current = event.currentTarget;
    setProject(item);
  }

  // 工作台外层已有主内容地标，独立展示时由模板提供。
  const Content = embedded ? "div" : "main";
  const page = (
    <div className="showcase" ref={root} id={sectionId("top")} tabIndex={-1}>
      <div className="showcase-progress" aria-hidden="true">
        <div ref={progress} />
      </div>
      <header className="showcase-nav">
        <div className="showcase-wrap showcase-nav__inner">
          <a
            className="showcase-brand"
            href={`#${sectionId("top")}`}
            onClick={(event) => jump(event, "top")}
          >
            <span aria-hidden="true" /> {content.brand}
          </a>
          <nav aria-label="展示页">
            {navigation.map(({ id, label }) => (
              <a key={id} href={`#${sectionId(id)}`} onClick={(event) => jump(event, id)}>
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <Content>
        <section className="showcase-hero">
          <div className="showcase-wrap showcase-hero__layout">
            <div className="showcase-hero__copy">
              <p className="showcase-eyebrow">{content.introduction}</p>
              <h1>
                {content.hero.title.map((line, index) => (
                  <span key={index}>{line}</span>
                ))}
              </h1>
              <p className="showcase-hero__description">{content.hero.description}</p>
              <div className="showcase-actions">
                <a
                  className="showcase-link"
                  href={`#${sectionId("work")}`}
                  onClick={(event) => jump(event, "work")}
                >
                  查看作品 <span aria-hidden="true">↘</span>
                </a>
                <a
                  className="showcase-text-link"
                  href={`#${sectionId("approach")}`}
                  onClick={(event) => jump(event, "approach")}
                >
                  了解工作方法
                </a>
              </div>
            </div>
            <figure className="showcase-hero__visual">
              <div className="showcase-hero__frame">
                <Photo image={content.hero.image} eager />
              </div>
              <figcaption>{content.hero.caption}</figcaption>
            </figure>
          </div>
        </section>

        <section
          className="showcase-wrap showcase-section showcase-work"
          id={sectionId("work")}
          tabIndex={-1}
        >
          <header className="showcase-section__head" data-reveal="">
            <h2>{content.work.title}</h2>
            <p>{content.work.introduction}</p>
          </header>
          <div className="showcase-work__bar">
            <div className="showcase-filters" role="group" aria-label="作品分类">
              <button type="button" aria-pressed={!selected} onClick={() => setFilter(undefined)}>
                全部
              </button>
              {categories.map((category) => (
                <button
                  key={category}
                  type="button"
                  aria-pressed={selected === category}
                  onClick={() => setFilter(category)}
                >
                  {category}
                </button>
              ))}
            </div>
            <span className="showcase-count" role="status">
              {projects.length} 件作品
            </span>
          </div>
          <ul className="showcase-projects">
            {projects.map((item) => (
              <li key={item.id} data-reveal="">
                <button
                  type="button"
                  className="showcase-project"
                  aria-haspopup="dialog"
                  onClick={(event) => openProject(event, item)}
                >
                  <span className="showcase-project__media">
                    <Photo image={item.image} />
                  </span>
                  <span className="showcase-project__copy">
                    <span className="showcase-eyebrow">{item.category}</span>
                    <strong>{item.title}</strong>
                    <span className="showcase-project__summary">{item.summary}</span>
                    <span className="showcase-project__open" aria-hidden="true">
                      ↗
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {projects.length === 0 && <p className="showcase-empty">作品正在整理中。</p>}
        </section>

        <section className="showcase-approach" id={sectionId("approach")} tabIndex={-1}>
          <div className="showcase-wrap showcase-section">
            <header className="showcase-section__head" data-reveal="">
              <h2>{content.approach.title}</h2>
              <p>{content.approach.introduction}</p>
            </header>
            <div className="showcase-approach__layout">
              <div className="showcase-approach__photo" data-reveal="">
                <Photo image={content.approach.image} />
              </div>
              <ol className="showcase-steps">
                {content.approach.steps.map(({ title, description }, index) => (
                  <li key={title} data-reveal="">
                    <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                    <div>
                      <h3>{title}</h3>
                      <p>{description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section className="showcase-wrap showcase-section showcase-services">
          <h2 data-reveal="">合作方向</h2>
          <ul>
            {content.services.map(({ title, description }) => (
              <li key={title} data-reveal="">
                <h3>{title}</h3>
                <p>{description}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="showcase-story" id={sectionId("story")} tabIndex={-1}>
          <div className="showcase-wrap showcase-section showcase-story__layout">
            <figure data-reveal="">
              <Photo image={content.story.image} />
              <figcaption>{content.story.caption}</figcaption>
            </figure>
            <div data-reveal="">
              <p className="showcase-eyebrow">工作室手记</p>
              <h2>{content.story.title}</h2>
              {content.story.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </div>
        </section>

        <section
          className="showcase-wrap showcase-section showcase-faq"
          id={sectionId("faq")}
          tabIndex={-1}
        >
          <h2 data-reveal="">常见问题</h2>
          <div>
            {content.questions.map(({ question, answer }) => (
              <details key={question} name={`${id}-question`} data-reveal="">
                <summary>
                  {question}
                  <span aria-hidden="true">＋</span>
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </Content>

      <footer className="showcase-footer">
        <div className="showcase-wrap">
          <strong>{content.brand}</strong>
          <a
            className="showcase-text-link"
            href={`#${sectionId("top")}`}
            onClick={(event) => jump(event, "top")}
          >
            返回顶部 ↑
          </a>
        </div>
      </footer>

      <dialog
        className="showcase-dialog"
        ref={dialog}
        aria-labelledby={`${id}-project-title`}
        onClose={() => {
          setProject(undefined);
          lastProject.current?.focus();
        }}
      >
        {project && (
          <>
            <header>
              <span className="showcase-eyebrow">{project.category}</span>
              <button
                className="showcase-close"
                autoFocus
                type="button"
                onClick={() => dialog.current?.close()}
              >
                关闭
              </button>
            </header>
            <Photo image={project.image} eager />
            <h2 id={`${id}-project-title`}>{project.title}</h2>
            <p>{project.detail}</p>
          </>
        )}
      </dialog>
    </div>
  );

  return embedded ? (
    <div className="showcase-viewport" ref={viewport}>
      {page}
    </div>
  ) : (
    page
  );
}
