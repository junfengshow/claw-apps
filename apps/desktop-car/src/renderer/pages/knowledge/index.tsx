import { BookOpen, CarFront, Lightbulb, ShieldCheck, Signpost, Wrench } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type UIEvent,
} from "react";
import { Link, useSearchParams } from "react-router";
import { Button } from "@claw-apps/ui";
import mountainRoad from "../cars/assets/mountain-road.jpg";
import { knowledgeTopics } from "./content";
import "./styles.css";

const topicIcons = {
  buying: CarFront,
  insurance: ShieldCheck,
  maintenance: Wrench,
  "traffic-rules": Signpost,
};

function KnowledgeReader({
  topic,
  titleRef,
}: {
  topic: (typeof knowledgeTopics)[number];
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const id = useId();
  const chapters = useRef<(HTMLElement | null)[]>([]);
  const [activeChapter, setActiveChapter] = useState(0);

  function followReadingPosition(event: UIEvent<HTMLDivElement>) {
    // 章节标题进入阅读区顶部时，目录高亮跟随当前章节。
    const readingLine = event.currentTarget.getBoundingClientRect().top + 72;
    const index = chapters.current.findLastIndex(
      (chapter) => chapter && chapter.getBoundingClientRect().top <= readingLine,
    );
    setActiveChapter(Math.max(0, index));
  }

  function jumpToChapter(index: number) {
    const chapter = chapters.current[index];
    // 第一步，聚焦章节标题。第二步，只滚动正文，保留当前栏目地址。
    chapter?.querySelector("h3")?.focus({ preventScroll: true });
    chapter?.scrollIntoView({ block: "start" });
  }

  return (
    <div className="car-knowledge__scroll" onScroll={followReadingPosition}>
      <article
        className="car-knowledge__frame car-knowledge__article"
        aria-labelledby={`${id}-topic`}
      >
        <header className="car-knowledge__cover">
          <img src={mountainRoad} alt="" width={1500} height={844} />
          <div className="car-knowledge__cover-copy">
            <h2 id={`${id}-topic`} tabIndex={-1} ref={titleRef}>
              {topic.title}
            </h2>
            <p>{topic.description}</p>
          </div>
        </header>

        <div className="car-knowledge__layout">
          <nav className="car-knowledge__contents" aria-label="本栏目录">
            <p>本栏目录</p>
            <ol>
              {topic.chapters.map(({ id, title }, index) => (
                <li key={id}>
                  <Button
                    variant="ghost"
                    aria-current={activeChapter === index ? "location" : undefined}
                    onClick={() => jumpToChapter(index)}
                  >
                    <span className="car-knowledge__number" aria-hidden="true">
                      0{index + 1}
                    </span>
                    {title}
                  </Button>
                </li>
              ))}
            </ol>
          </nav>

          <div className="car-knowledge__chapters">
            {topic.chapters.map((chapter, index) => (
              <section
                className="car-knowledge__chapter"
                key={chapter.id}
                ref={(element) => {
                  chapters.current[index] = element;
                }}
                aria-labelledby={`${id}-${chapter.id}`}
              >
                <h3 id={`${id}-${chapter.id}`} tabIndex={-1}>
                  <span className="car-knowledge__number" aria-hidden="true">
                    0{index + 1}
                  </span>
                  <span>{chapter.title}</span>
                </h3>
                <ul className="car-knowledge__entries">
                  {chapter.entries.map(({ title, text }) => (
                    <li key={title}>
                      <h4>{title}</h4>
                      <p>{text}</p>
                    </li>
                  ))}
                </ul>
                <div className="car-knowledge__tip">
                  <Lightbulb size={18} aria-hidden="true" />
                  <p>{chapter.reminder}</p>
                </div>
              </section>
            ))}
          </div>
        </div>
      </article>
    </div>
  );
}

export function CarKnowledgePage() {
  const [search] = useSearchParams();
  const topic = knowledgeTopics.find(({ id }) => id === search.get("topic")) ?? knowledgeTopics[0];
  const titleRef = useRef<HTMLHeadingElement>(null);
  const previousTopic = useRef(topic.id);

  useLayoutEffect(() => {
    // 滚动区随栏目重新创建。栏目切换后把焦点移到正文标题，首次进入时保留原有焦点。
    if (previousTopic.current === topic.id) return;
    previousTopic.current = topic.id;
    titleRef.current?.focus({ preventScroll: true });
  }, [topic.id]);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${topic.title} · 知识库 · ${previousTitle}`;
    return () => {
      document.title = previousTitle;
    };
  }, [topic.title]);

  return (
    <div className="car-knowledge">
      <header className="car-knowledge__header">
        <div className="car-knowledge__frame car-knowledge__header-inner">
          <h1>
            <BookOpen size={22} aria-hidden="true" /> 知识库
          </h1>
          <nav className="car-knowledge__topics" aria-label="知识库栏目">
            {knowledgeTopics.map(({ id, title }) => {
              const Icon = topicIcons[id];
              return (
                <Link
                  key={id}
                  to={id === knowledgeTopics[0].id ? "/knowledge" : `/knowledge?topic=${id}`}
                  aria-current={topic.id === id ? "page" : undefined}
                >
                  <Icon size={17} aria-hidden="true" />
                  {title}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <KnowledgeReader key={topic.id} topic={topic} titleRef={titleRef} />
    </div>
  );
}
