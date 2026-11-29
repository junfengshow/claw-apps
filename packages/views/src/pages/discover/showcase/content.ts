import studio from "./assets/studio.jpg";
import process from "./assets/process.jpg";
import coast from "./assets/coast.jpg";
import mug from "./assets/mug.jpg";
import notebook from "./assets/notebook.jpg";
import tote from "./assets/tote.jpg";

export type ShowcaseImage = { src: string; alt: string; width: number; height: number };

export type ShowcaseProject = {
  id: string;
  category: string;
  title: string;
  summary: string;
  detail: string;
  image: ShowcaseImage;
};

export interface ShowcaseContent {
  brand: string;
  introduction: string;
  hero: {
    title: readonly string[];
    description: string;
    image: ShowcaseImage;
    caption: string;
  };
  work: { title: string; introduction: string; projects: readonly ShowcaseProject[] };
  approach: {
    title: string;
    introduction: string;
    image: ShowcaseImage;
    steps: readonly { title: string; description: string }[];
  };
  services: readonly { title: string; description: string }[];
  story: {
    title: string;
    paragraphs: readonly string[];
    image: ShowcaseImage;
    caption: string;
  };
  questions: readonly { question: string; answer: string }[];
}

const studioImage = { src: studio, alt: "临海工作室内的石桌和窗影", width: 1440, height: 960 };
const processImage = {
  src: process,
  alt: "桌面上的杯形草图、纸张和陶釉样片",
  width: 1440,
  height: 960,
};
const coastImage = { src: coast, alt: "雾中海岸的礁石和草间步道", width: 1440, height: 960 };

// 五种主题共用这份示例内容。接入其它页面时可传入同结构的数据。
export const showcaseExample: ShowcaseContent = {
  brand: "岸线设计",
  introduction: "器物、出版与空间",
  hero: {
    title: ["让日常", "有自己的尺度。"],
    description:
      "我们是一间独立设计工作室。通过器物、书和空间，探索普通的一天还能怎样被使用、记录和感受。",
    image: studioImage,
    caption: "工作室的下午 · 岸线设计",
  },
  work: {
    title: "选集",
    introduction: "从一只适手的杯子，到一本可以随身携带的书。每个项目从一个具体的使用场景开始。",
    projects: [
      {
        id: "mug",
        category: "器物",
        title: "晨光杯",
        summary: "一只可以舒适握住的蓝釉陶杯。",
        detail:
          "先用纸样比较握把的尺寸，再用三次试烧核对釉色和手感。最后保留了厚实的圆柄和略向内收的杯口，方便每天端起和放下。",
        image: { src: mug, alt: "暖色背景上的蓝釉圆柄陶杯", width: 660, height: 660 },
      },
      {
        id: "field-notes",
        category: "出版",
        title: "海边散步手册",
        summary: "把沿海的一段漫步写成可翻阅的页码。",
        detail:
          "书页按出发、停留、回程三段组织。地图只标出几个可以坐下的位置，留给读者自己选择路线和停留的时间。",
        image: coastImage,
      },
      {
        id: "tote",
        category: "器物",
        title: "赶集布袋",
        summary: "为走路去市场的人做一只结实的袋子。",
        detail:
          "把提手从袋口两侧延伸到底部，便于分散承重。保留平整的底面，空袋能折起来，放在门口或塞进外套口袋。",
        image: { src: tote, alt: "苔绿色厚棉帆布袋", width: 660, height: 660 },
      },
      {
        id: "paper",
        category: "出版",
        title: "留一页随身本",
        summary: "可以在站台上写下一行字的小本。",
        detail:
          "封面用布料包裹，内页选择容易翻开的装订。页码和网格做得很轻，允许使用者在手边留下一些片段而不必先决定写什么。",
        image: { src: notebook, alt: "砖红布面与米白内页的随身笔记本", width: 660, height: 660 },
      },
      {
        id: "material",
        category: "研究",
        title: "桌面材料档案",
        summary: "将釉色、纸张和织物样本整理为可比对的记录。",
        detail:
          "收集得到的样片按光线、质地和实际用途排序。把不同日光下的观察放在相邻页，保留了尺寸、批次和替代材料。",
        image: processImage,
      },
      {
        id: "room",
        category: "研究",
        title: "窗边的工作台",
        summary: "用一张桌子重新理解房间里的动线和光。",
        detail:
          "用同一张模型桌试了三个月。它既是试样台，也是临时的会面桌。空间方案的起点是光从哪边来，以及谁会在这里停留。",
        image: studioImage,
      },
    ],
  },
  approach: {
    title: "从观察，到成形",
    introduction: "先弄清人在什么时候、怎样使用它，再回答材料和形式的问题。",
    image: processImage,
    steps: [
      { title: "观察使用", description: "记录真实场景的动作、限制和习惯，先把问题说清楚。" },
      { title: "做出样品", description: "把想法做成图稿、纸样或实物，在可以比较的方案里做选择。" },
      {
        title: "验证与交付",
        description: "检查光线、比例及细节，整理使用说明、规格和后续维护记录。",
      },
    ],
  },
  services: [
    { title: "器物与材料", description: "从日用品概念、样品试作到小批量生产文件。" },
    { title: "编辑与出版", description: "整理由文字、照片和图示构成的展册、书籍和品牌记录。" },
    { title: "空间与陈列", description: "为展览、工作台和小型门店设计可以被使用的场景。" },
  ],
  story: {
    title: "把海边的节奏带回桌面",
    paragraphs: [
      "清晨的潮水退下以后，礁石之间会留出几段只能慢慢走的路。我们带着一个很小的本子，只记下可以坐下的位置和那天光的方向。",
      "回到工作室之后，这个过程变成一张桌子的摆放、一册书的次序和杯口的一道弧线。每一件事都留出一点空，让下一次使用可以和第一次不一样。",
    ],
    image: coastImage,
    caption: "沿岸记录 · 雾中的小径",
  },
  questions: [
    {
      question: "项目通常从哪里开始？",
      answer: "先整理用途、使用的人和希望完成的时间，再约一次集中讨论，确认本次需要解决的问题。",
    },
    {
      question: "没有成品照片也能一起做吗？",
      answer:
        "可以从场景照片、草图和现有样品开始。它们用于理解条件，后续再补充适合发布的成品影像。",
    },
    {
      question: "交付会包含哪些材料？",
      answer: "交付范围按项目确认，常见材料包括设计稿、规格说明、应用示例和需要继续验证的事项。",
    },
  ],
};
