# Claw Apps

Claw Apps 是基于 OpenClaw 的 Agent 工作台，包含通用桌面应用「蝶恋花」、汽车行业应用「汽车助手」和 Web 端。各应用可独立启动和构建。

## 开发思路

把桌面 Agent 应用常用的网关接入、会话和界面封装成共享包。新的子应用可以直接使用这套工作台，把开发时间集中在行业知识、专用工具和任务流程上。

- **封装 OpenClaw 能力。** `packages/openclaw` 统一处理网关连接、认证、Agent 列表、会话与流式回复，以及模型和通道配置。桌面应用可以随安装包分发 OpenClaw，在本机启动网关。 [OpenClaw 共享包](packages/openclaw)
- **复用桌面工作台。** `packages/desktop-electron` 提供窗口、IPC、preload 桥接和打包能力，`packages/views` 提供会话、定时任务、专家、技能与连接器市场以及结果集页面。各应用在自己的入口选择要用的页面和功能。 [Electron 共享包](packages/desktop-electron) · [共享页面](packages/views)
- **在子应用内实现行业特性。** 子应用可定义自己的品牌、导航、Agent 提示词、知识资料与技能。汽车助手在共享会话和任务界面上加入「汽车选购」「修车.养车」两个专用 Agent、购车和维修任务模板，以及车型发现页和知识库。 [汽车助手源码](apps/desktop-car) · [汽车 Agent 模板](apps/desktop-car/agents)

开发新的行业应用时，可以从现有 Electron 入口起步，先接入共享工作台，再按场景补充 Agent 和业务页面。 [新增桌面应用](#新增桌面应用)

## 应用截图

### 汽车助手 · 新会话

![汽车助手的新会话界面，侧栏包含汽车选购、修车养车、发现和知识库](docs/screenshots/desktop-car-chat.png)

### 蝶恋花 · 专家、技能与连接器市场

![蝶恋花的专家市场，展示代码审阅专家和资料研究专家](docs/screenshots/desktop-extension-market.png)

## 开发

需要 Node.js 22.19 或更新版本及 pnpm 10。使用本机 Agent 前需要配置模型。

在仓库根目录运行以下命令，默认启动 Electron 桌面端。脚本会安装依赖并准备本机 OpenClaw 网关运行时。

```bash
./scripts/start.sh
```

运行橘色主题的汽车助手。

```bash
./scripts/start.sh desktop-car
```

汽车助手的「发现」位于 `/cars`，页面、车型配置、样式和配图在 [汽车助手发现页目录](apps/desktop-car/src/renderer/pages/cars) 中维护。

Web 端的本机开发步骤见[运行 Web 端和网关](#运行-web-端和网关)。每个应用和共享包都在自己的目录中维护 `package.json`、锁文件和 TypeScript 配置。应用通过本地链接引用共享源码，安装应用依赖时会自动准备这些包。

```bash
pnpm -C apps/desktop install --frozen-lockfile
pnpm -C apps/desktop typecheck
pnpm -C apps/desktop build
```

Web 端使用 `pnpm -C apps/web` 执行相同的安装、检查和构建命令。桌面构建输出为 `apps/desktop/out`，Web 静态输出为 `apps/web/dist`。

单独开发共享包时，在对应的 `packages` 子目录下运行 `pnpm install --frozen-lockfile` 和 `pnpm typecheck`。

### 代码格式化

安装对应目录的依赖后，在仓库根目录运行以下命令。每条命令格式化对应目录，并使用仓库的格式规则。

```bash
pnpm -C apps/web format
pnpm -C apps/desktop format
pnpm -C packages/desktop-electron format
pnpm -C packages/openclaw format
pnpm -C packages/ui format
pnpm -C packages/views format
```

将 `format` 换成 `format:check` 可检查格式。

### 新增桌面应用

以 `apps/desktop` 的入口为参考，在 `apps` 下新建应用，通过 `link:../../packages/desktop-electron` 引入共享包。应用在 `src/electron/main.ts` 安排单实例、初始化、窗口和退出流程，在 `src/electron/preload.ts` 显式调用 `exposeDesktopBridge`，在 `src/renderer/main.tsx` 选择启动页面和路由。

需要在主窗口打开前初始化应用时，把对应步骤放在 `await app.whenReady()` 和 `createWindow()` 之间。各应用可以在这里等待自己的服务，也可以在渲染入口替换 `GatewayStartup`。

为新应用设置唯一的小写应用 ID，并在主进程的 IPC、诊断和渲染端的 `AppProvider` 使用同一个值。会话、网关偏好和日志按该 ID 区分。Electron 应用名称用于区分用户数据目录，打包时另设唯一的安装包 `appId`。

构建和打包脚本可以复用现有应用调用的 `createDesktopViteConfig`、`prepareElectron` 和 `packageDesktopApp`。安装依赖时由应用的 `preinstall` 准备共享包。

## 打包桌面端

在目标操作系统和 CPU 架构上运行以下命令。打包会下载并校验固定版本的 Node.js，按 npm 锁文件安装 OpenClaw 和微信、飞书、QQ、企业微信通道插件，然后将运行时放入应用的 `resources/openclaw-runtime`。

```bash
pnpm -C apps/desktop run package
```

发行产物位于 `apps/desktop/dist`，macOS 生成 DMG，Windows 生成 NSIS 安装程序，Linux 生成 AppImage。加 `--dir` 可只生成应用目录。

汽车助手使用 `pnpm -C apps/desktop-car run package`，产物位于 `apps/desktop-car/dist`。

开发时可运行 `pnpm -C packages/openclaw runtime:prepare`。准备好的运行时位于 `packages/openclaw/out/openclaw-runtime`，供桌面开发和打包复用。`pnpm -C apps/desktop runtime:prepare` 也会调用同一个命令。

准备完成后，可以在 `packages/openclaw/out/openclaw-runtime` 下浏览 `agents/main`、`agents/desktop-car` 和 `plugins`。`plugins` 是指向 OpenClaw 实际扩展目录的链接。

### 开发 Agent 和插件

默认提示词在 [packages/openclaw/agents/main](packages/openclaw/agents/main)。各桌面应用可在自己的 `agents/main/` 提供同名文件和 `knowledge/` 下的 Markdown 资料，例如 [apps/desktop-car/agents/main](apps/desktop-car/agents/main) 或 `apps/desktop/agents/main/`。未覆盖的文件沿用默认模板。汽车助手通过提示词直接读取 `knowledge/index.md` 和对应的主题文件。

在 [插件源码目录](packages/openclaw/plugins) 开发插件。修改 Agent 模板或插件后执行 `pnpm -C packages/openclaw runtime:prepare`，再重启由源码启动的本机网关。准备脚本每次都会同步源码，已有的 Node.js 和 OpenClaw 则可以复用。

开发网关首次应用准备好的模板，后续只同步有变更的模板。被替换的工作区文件会备份到所属数据目录的 `development-agents` 子目录。桌面端启动的网关可以在设置里断开后重新启动，由 Web 开发服务或终端启动的网关需要重启对应进程。

## 启动本机网关

Desktop 和 Desktop Car 在启动页自动启动或复用本机网关，握手成功后进入首页。网关使用随安装包提供的 Node.js 和 OpenClaw。网关设置可调整本机端口和管理员选项。断开连接或退出应用时会停止桌面端自己启动的网关。

| 应用 | 本机数据目录 | 默认监听地址 |
| --- | --- | --- |
| Desktop 和 Web 开发服务 | `~/.claw-apps` | `127.0.0.1:18789` |
| Desktop Car | `~/.claw-car` | `127.0.0.1:19789` |

配置、工作区、会话和网关设备配对保存在各自的本机数据目录。可在「设置 → 模型与 Provider」配置本机模型，也可调用随包 CLI。以下是安装到 `/Applications` 的 Desktop 示例。

```bash
runtime='/Applications/Claw Apps.app/Contents/Resources/openclaw-runtime'
export OPENCLAW_STATE_DIR="$HOME/.claw-apps"
export OPENCLAW_CONFIG_PATH="$OPENCLAW_STATE_DIR/openclaw.json"
"$runtime/node/bin/node" "$runtime/node_modules/openclaw/openclaw.mjs" configure --section model
```

使用 Desktop Car 的 CLI 时，将应用路径换成 `/Applications/Claw Car.app`，并将 `OPENCLAW_STATE_DIR` 设为 `$HOME/.claw-car`。

开发模式也可以通过 `OPENCLAW_BIN` 指定外部 CLI。未准备运行时且未设置该变量时，开发模式从 `PATH` 查找 `openclaw`。

Gateway 启动时将当前应用的内置提示词和资料同步到 OpenClaw Agent 工作区。汽车助手默认写入 `~/.claw-car/workspace`，通用桌面端默认写入 `~/.claw-apps/workspace`。安装版会补齐缺失文件。应用提供专用模板时，安装版也会升级原样保留的内置模板，并将被替换的副本备份到 `installed-agents`。

Desktop Car 的本机网关会注册「修车.养车」和「汽车选购」，工作区分别为 `~/.claw-car/workspace-car-repair` 和 `~/.claw-car/workspace-car-selection`。两个 Agent 的 `agent.json` 都声明使用共用的汽车之家报告 Skill，使用 Python 3 生成报告。

「修车.养车」的故障诊断和查找维修厂需要思家车 MCP 服务。取得服务端地址后，可用 Desktop Car 的 CLI 在本机网关注册该服务，再检查它是否提供两个工具。

```bash
openclaw mcp add sijia-car --url '<MCP 服务端地址>' --transport streamable-http \
  --include 'diagnose_fault,recommend_repair_garages'
openclaw mcp doctor sijia-car --probe
```

桌面端的「设置 → 日志」显示最近一条记录。点击「查看详情」可在独立窗口按来源筛选日志。Desktop 诊断日志写入 `~/.claw-apps/logs/desktop/main.log`，Desktop Car 写入 `~/.claw-car/logs/desktop-car/main.log`。每行是一条 JSON 记录，同一次桌面启动的记录共用 `startupId`。文件按 2 MiB 轮转，保留一份 `main.old.log`。网关进程的完整日志位于各自数据目录的 `logs/openclaw-YYYY-MM-DD.log`。

## 运行 Web 端和网关

在仓库根目录运行 `./scripts/start.sh web`，再打开 `http://127.0.0.1:5173`。页面先显示加载状态，由 Web 开发服务启动或复用本机网关，连接成功后进入首页。首次启动网关时会从[默认配置](packages/openclaw/src/gateway/local/defaults.json)生成 `openclaw.json` 和随机令牌。退出 Web 开发服务时，它会关闭自己启动的网关。也可以单独运行 `./scripts/gateway.sh run` 管理网关。

本机开发页面会获取令牌并自动连接默认网关 `ws://127.0.0.1:18789`。网关会自动批准符合本机信任规则的配对。静态部署的 Web 页面需在启动页填写已有网关地址和令牌，连接成功后进入工作台。

默认模型是 DeepSeek V4.1 Flash。首次对话前，在「设置 → 模型与 Provider」填写 DeepSeek API Key 并保存。

如果设置页显示「等待批准」，请将配对编号交给网关管理员。管理此项目的本机网关时，管理员可以在仓库根目录核对并批准指定请求：

```bash
./scripts/gateway.sh devices list
./scripts/gateway.sh devices approve <requestId>
```

批准后回到 Web 端重连。在「设置 → 模型与 Provider」可选择默认模型，或配置自定义 Provider 的 API 地址、类型和认证。可以运行 `./scripts/gateway.sh init` 单独生成或定位 `openclaw.json`，也可以运行 `./scripts/gateway.sh token` 在本机终端查看令牌。

Desktop 和 Web 开发服务可以复用默认端口上已就绪的网关。

## 助理

在侧栏打开「助理」即可继续该助理的对话。接入微信并产生对话后，助理页会显示并使用原有微信会话，应用内输入的回复留在应用中。应用内独立会话的闲置切换时间可在「设置 → 助理」配置。

「设置 → 助理 → 远程通道」会显示网关返回的消息通道状态。使用随包运行时启动本机网关时，微信和飞书可以扫码接入，飞书、QQ 和企业微信也可以填写机器人凭据。插件随运行时分发，账号凭据由各用户在自己的网关中配置。Web 连接远端网关时，在该网关的 OpenClaw 管理页配置通道。

## 专家 · 技能 · 连接器

在 Desktop 或汽车助手的侧栏打开「专家 · 技能 · 连接器」浏览市场目录。安装或卸载前，在「设置 → OpenClaw 网关」勾选管理员授权选项后重新连接。

- **专家**安装后可以直接发起任务。卸载保留工作区和会话数据。
- **技能**安装到本机网关的共享技能目录，可供该网关中的专家使用。
- **连接器**安装后可在会话工具设置中使用。

## 结果集

Desktop 和汽车助手侧栏的「结果集」汇总各自会话中助理交付的附件和网关记录的任务文件。可以按文件名或会话搜索、回到来源会话，或将原始产物另存到本机。

在「结果集」和对话中的文件列表均可预览图片、PDF、静态 HTML、Markdown 和 UTF-8 文本。其他文件可保存副本后打开。

## 发现模板

Desktop 和 Web 的「发现」直接显示作品展示长页。复用时从 `@claw-apps/views/discover-template` 导入 `ShowcaseTemplate`，用 `content` 传入自己的数据。

```tsx
import { ShowcaseTemplate } from "@claw-apps/views/discover-template";

<ShowcaseTemplate content={myContent} />;
```

也可以复制整个 `showcase` 目录到其它 React 应用。默认内容见 [content.ts](packages/views/src/pages/discover/showcase/content.ts)，排版与动效见 [styles.css](packages/views/src/pages/discover/showcase/styles.css)。

## 目录

| 目录 | 职责 |
| --- | --- |
| `apps/desktop/src/electron` | 当前桌面应用的主进程配置和 preload 入口 |
| `apps/desktop/src/renderer` | Desktop 的 React 入口和路由 |
| `apps/desktop-car` | 汽车助手的 Electron 入口、橘色主题和应用图标 |
| `apps/web/src` | Web 的 React 入口、路由和请求适配 |
| `apps/web/dev-server` | 本机开发服务的网关启动、模型和通道接口 |
| `scripts` | 本机应用启动与网关命令 |
| `packages/desktop-electron` | 共用窗口配置、IPC、preload 桥接、日志界面及构建打包 |
| `packages/desktop-logger` | Desktop 主进程共用的本地日志、脱敏和轮转配置 |
| `packages/openclaw/src/gateway` | 共用网关协议、连接偏好及 Web 连接适配 |
| `packages/openclaw/src/gateway/local` | Electron 本机网关连接和身份认证、网关进程启停、配置和 Agent 工作区 |
| `packages/openclaw/src/gateway/market` | Desktop 市场目录、安装与卸载操作 |
| `packages/openclaw/src/runtime` | 运行时目录、CLI 命令、进程环境和 npm 依赖锁文件 |
| `packages/openclaw/src/settings` | 模型和通道配置的接口与本机实现 |
| `packages/openclaw/scripts` | 本机网关命令入口、运行时准备和打包资源复制 |
| `packages/ui` | 通用组件和样式 |
| `packages/chat-composer` | 共用 Agent 输入框、草稿类型、绘图和输入区样式 |
| `packages/chat-output` | 基于 Streamdown 的流式回复和历史 Markdown 渲染 |
| `packages/file-preview` | 共用文件预览弹窗、格式解析和内容渲染 |
| `packages/views` | 可复用的页面内容、布局组件和 Hooks |
| `packages/views/src/pages/settings` | 共用设置页、各设置面板和通道接入弹窗 |

Desktop 和 Web 分别在各自的 `routes.tsx` 定义路由，共用页面、布局和组件由 `packages/views` 导出。

新增 Agent 应用时，在应用入口为 `AppProvider` 传入唯一的 `id`、应用名称和网关适配器。通过 `agentIds` 指定显示的 OpenClaw Agent ID，省略时显示网关返回的所有 Agent。
