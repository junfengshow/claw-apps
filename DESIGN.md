---
version: alpha
name: Claw Apps
description: 以中国红标出关键操作的 OpenClaw 工作台。
colors:
  primary: "#DE2910"
  surface: "#FCF7F5"
  panel: "#FFFDFC"
  ink: "#2C211E"
  muted: "#695B55"
  line: "#EBDCD5"
  danger: "#983E34"
typography:
  sans:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, PingFang SC, Microsoft YaHei, sans-serif"
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace"
rounded:
  control: "9px"
  card: "15px"
  chat: "19px"
spacing:
  settings-padding: "20px"
  settings-width: "940px"
---

# Claw Apps 设计约定

## 概览

蝶恋花是面向简体中文用户的桌面和 Web Agent 工作台。会话界面保持连续阅读。设置界面像一组带标签的工具面板，用户可以扫描配置项并快速确认当前状态。图标底色和主操作沿用产品的中国红。

[共享主题](packages/ui/src/styles/theme.css)定义颜色、控件高度和圆角。[基础样式](packages/ui/src/styles/base.css)统一键盘焦点、滚动条颜色和减弱动效的处理。[设置样式](packages/ui/src/styles/settings.css)定义卡片和响应布局。这里的数值反映实现，浅色和暗色统一在共享 CSS 中维护。

## 颜色

`surface` 用于工作区底色，`panel` 用于卡片和记录区，`line` 用于分隔。正文和次要信息分别使用 `ink` 和 `muted`。主操作的 `primary` 对应主题变量 `--accent`。风险状态使用对应语义色，并同时给出可读标签。

### 汽车助手

[汽车助手主题](apps/desktop-car/src/renderer/theme.css)覆盖共享配色。浅色使用暖象牙底和焦橘主操作，深色使用深棕底和琥珀橘主操作。两种主题沿用共享的危险、成功和连接状态颜色。橘色汽车图标用于启动页、侧栏和应用安装包。

加载时用熔岩橙四门轿跑和琥珀灯带铺满窗口。轿跑驶入展台，打开两扇前门后随转台转动。状态文字位于画面的暗部，窄窗口靠底部布局。视频可以暂停，系统启用减弱动效时展示静态封面。

侧栏「新建任务」打开主 Agent 的普通会话，「助理」打开同一 Agent 的本地助理页。点击「修车.养车」分组会打开它的任务首页，类别和场景排在输入框上方，模板列在下方。「汽车选购」任务首页在输入框下方显示可换行的购车模板。两个首页的标题与聊天图标同排居中，选中模板时填入可编辑的草稿。 [任务首页](apps/desktop-car/src/renderer/pages/new-task/index.tsx)

「发现」页的标题和导航固定在内容区顶部，正文独立滚动。页面使用山路首图，筛选面板与车型卡片沿用汽车助手主题。较窄的内容区将筛选放到首图下方。按品牌或车系搜索可叠加预算、车身和动力条件，结果即时更新。 [汽车助手发现页](apps/desktop-car/src/renderer/pages/cars)

## 字体

正文、标题和控件使用主题的无衬线字体及系统中文回退。时间和记录计数使用等宽数字。日志字段的 JSON 值使用系统等宽字体，长内容可以换行和选择。

## 布局

设置页最大宽度为 940 px，卡片使用共享内边距。窄窗口把竖向分类切换到页头下方，保留分类顺序与键盘操作。独立日志窗口的表头和翻页操作可见，记录区拥有自己的滚动范围。

侧栏的最近会话在只有一个 Agent 时平铺。多个 Agent 时以名称分组，会话在所属组下缩进。分组标题带加号并打开所属 Agent 的新任务，会话各自保留打开和删除操作。 [共享侧栏](packages/views/src/components/workspace-sidebar.tsx)

Desktop 和 Web 的「发现」在工作台内容区直接显示「作品展示」。长页独立滚动，页内导航和阅读进度跟随内容区。页面使用衬线标题、杂志分栏和暖纸色底，示例内容可替换。入场、滚动揭幕和悬停动效尊重系统减弱动效设置。 [发现页](packages/views/src/pages/discover/index.tsx) · [长页组件](packages/views/src/pages/discover/showcase)

## 层次与形状

底色、面板和细边框形成主要层次。控件和面板分别使用 `--radius-control` 与 `--radius-card`。日志级别标记保持紧凑，和同行记录文字一起阅读。

## 组件

- 主操作和辅助操作复用共享 `Button`。设置分类使用图标配文字，日志详情将系统窗口按钮融入页头，页头空白处可以拖动窗口。
- 设置卡显示用途、最近记录和打开详情的操作。详情窗口用时间、来源、级别和事件组织记录，原始字段从事件行展开。来源和级别沿用设置页的原生下拉控件，组合筛选从第一页开始。
- 读取日志时保留表头和工具栏。无记录显示空状态，失败信息位于相关操作附近，刷新可重新读取。
- 清空日志和删除会话使用共享确认对话框。打开后焦点落在取消按钮，确认按钮使用危险操作色。
- 图标使用 Lucide 线条样式。过渡限于交互控件的颜色，记录切换即时生效。
