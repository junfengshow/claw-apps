export const showcaseThemes = [
  { id: "editorial", name: "编辑印刷", description: "衬线大标题、杂志分栏和图片揭幕。" },
  { id: "night", name: "午夜展厅", description: "暗色全幅影像、舞台灯效和展品浮起。" },
  { id: "collage", name: "拼贴色块", description: "撞色色块、错位作品卡和弹性入场。" },
  { id: "organic", name: "自然留白", description: "拱形图窗、舒展留白和轻柔浮现。" },
  { id: "blueprint", name: "蓝图网格", description: "蓝白方格、图纸标注和逐行扫描。" },
] as const;

export type ShowcaseTheme = (typeof showcaseThemes)[number]["id"];
