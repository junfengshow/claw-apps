# Claw Apps

基于 OpenClaw 的 Agent 工作台。桌面端和 Web 端可分别启动和构建。两个客户端都从网关读取 Agent 列表，支持新建、切换会话、流式回复和停止生成。本机网关的数据统一保存在 `~/.claw-apps`，会话历史按应用和 Agent 区分。

## 开发

需要 Node.js 22.19 或更新版本及 pnpm 10。使用本机 Agent 前需要配置模型。

在仓库根目录运行以下命令，默认启动 Electron 桌面端。脚本会安装依赖并准备本机 OpenClaw 网关运行时。

```bash
./scripts/start.sh
```

Web 端的本机开发步骤见[运行 Web 端和网关](#运行-web-端和网关)。每个应用和共享包都在自己的目录中维护 `package.json`、锁文件和 TypeScript 配置。应用通过本地链接引用共享源码，安装应用依赖时会自动准备这些包。

```bash
pnpm -C apps/desktop install --frozen-lockfile
pnpm -C apps/desktop typecheck
pnpm -C apps/desktop build
```

Web 端使用 `pnpm -C apps/web` 执行相同的安装、检查和构建命令。桌面构建输出为 `apps/desktop/out`，Web 静态输出为 `apps/web/dist`。

单独开发共享包时，在 `packages/openclaw`、`packages/ui` 或 `packages/views` 下运行 `pnpm install --frozen-lockfile` 和 `pnpm typecheck`。

### 代码格式化

安装对应目录的依赖后，在仓库根目录运行以下命令。每条命令格式化对应目录，并使用仓库的格式规则。

```bash
pnpm -C apps/web format
pnpm -C apps/desktop format
pnpm -C packages/openclaw format
pnpm -C packages/ui format
pnpm -C packages/views format
```

将 `format` 换成 `format:check` 可检查格式。

## 打包桌面端

在目标操作系统和 CPU 架构上运行以下命令。打包会下载并校验固定版本的 Node.js，按 npm 锁文件安装 OpenClaw 和微信、飞书、QQ、企业微信通道插件，然后将运行时放入应用的 `resources/openclaw-runtime`。

```bash
pnpm -C apps/desktop run package
```

发行产物位于 `apps/desktop/dist`，macOS 生成 DMG，Windows 生成 NSIS 安装程序，Linux 生成 AppImage。加 `--dir` 可只生成应用目录。

开发时可运行 `pnpm -C packages/openclaw runtime:prepare`。准备好的运行时位于 `packages/openclaw/out/openclaw-runtime`，供桌面开发和打包复用。`pnpm -C apps/desktop runtime:prepare` 也会调用同一个命令。

准备完成后，可以在 `packages/openclaw/out/openclaw-runtime` 下浏览 `agents/main` 和 `plugins`。`plugins` 是指向 OpenClaw 实际扩展目录的链接。

### 开发 Agent 和插件

在 [Agent 源码目录](packages/openclaw/agents/main) 修改默认助理模板，在 [插件源码目录](packages/openclaw/plugins) 开发插件。改完执行 `pnpm -C packages/openclaw runtime:prepare`，再重启由源码启动的本机网关。准备脚本每次都会同步源码，已有的 Node.js 和 OpenClaw 则可以复用。

开发网关首次应用准备好的模板，后续只同步有变更的模板。被替换的工作区文件会备份到 `~/.claw-apps/development-agents`。桌面端启动的网关可以在设置里断开后重新启动，由 Web 开发服务或终端启动的网关需要重启对应进程。

## 启动本机网关

桌面端打开后会在启动页自动启动或复用本机网关，握手成功后进入首页。桌面主进程使用随应用提供的 Node.js 和 OpenClaw，默认监听 `127.0.0.1:18789`。启动失败时可在启动页重试或打开网关设置。断开连接或退出应用时会停止桌面端自己启动的网关。

本机网关的共享配置保存在 `~/.claw-apps`。可用 Desktop 或 Web 端的「设置 → 模型与 Provider」配置本机模型，也可调用随包 CLI。以下命令适用于安装到 `/Applications` 的 macOS 应用。

```bash
runtime='/Applications/Claw Apps.app/Contents/Resources/openclaw-runtime'
export OPENCLAW_STATE_DIR="$HOME/.claw-apps"
export OPENCLAW_CONFIG_PATH="$OPENCLAW_STATE_DIR/openclaw.json"
"$runtime/node/bin/node" "$runtime/node_modules/openclaw/openclaw.mjs" configure --section model
```

开发模式也可以通过 `OPENCLAW_BIN` 指定外部 CLI。未准备运行时且未设置该变量时，开发模式从 `PATH` 查找 `openclaw`。

Gateway 启动时会把 [main 的内置模板](packages/openclaw/agents/main)复制到该 Agent 的实际工作区。默认位置是 `~/.claw-apps/workspace`。用户可直接编辑工作区里的副本，后续启动只补齐缺失的文件。

桌面端的「设置 → 日志」显示最近一条记录。点击「查看详情」可在独立窗口按来源筛选桌面运行、页面渲染、应用请求、模型配置、通道配置和网关日志。诊断日志写入 `~/.claw-apps/logs/desktop/main.log`，每行是一条 JSON 记录，同一次桌面启动的记录共用 `startupId`。文件按 2 MiB 轮转，保留一份 `main.old.log`。网关进程的完整日志可在 `~/.claw-apps/logs/openclaw-YYYY-MM-DD.log` 中按时间核对。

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

两端可以复用默认端口上已就绪的网关。网关的配置、工作区、会话和设备配对都使用 `~/.claw-apps`。升级前的网关数据仍在各自的旧目录。

## 助理

在侧栏打开「助理」即可继续该助理的对话。接入微信并产生对话后，助理页会显示并使用原有微信会话，应用内输入的回复留在应用中。应用内独立会话的闲置切换时间可在「设置 → 助理」配置。

「设置 → 助理 → 远程通道」会显示网关返回的消息通道状态。使用随包运行时启动本机网关时，微信和飞书可以扫码接入，飞书、QQ 和企业微信也可以填写机器人凭据。插件随运行时分发，账号凭据由各用户在自己的网关中配置。连接远端网关时，在该网关的 OpenClaw 管理页配置通道。

## 目录

| 目录 | 职责 |
| --- | --- |
| `apps/desktop/src/electron` | 主进程窗口生命周期、IPC 处理、preload 桥接 |
| `apps/desktop/src/renderer` | Desktop 的 React 入口和路由 |
| `apps/web/src` | Web 的 React 入口、路由和请求适配 |
| `apps/web/dev-server` | 本机开发服务的网关启动、模型和通道接口 |
| `scripts` | 本机应用启动与网关命令 |
| `packages/desktop-logger` | Desktop 主进程共用的本地日志、脱敏和轮转配置 |
| `packages/openclaw/src/gateway` | 网关协议、连接适配及本机网关启停和 Agent 工作区 |
| `packages/openclaw/src/runtime` | 运行时目录、CLI 命令、进程环境和 npm 依赖锁文件 |
| `packages/openclaw/src/settings` | 模型和通道配置的接口与本机实现 |
| `packages/openclaw/scripts` | 本机网关命令入口、运行时准备和打包资源复制 |
| `packages/ui` | 通用组件和样式 |
| `packages/chat-composer` | 共用 Agent 输入框、草稿类型、绘图和输入区样式 |
| `packages/chat-output` | 基于 Streamdown 的流式回复和历史 Markdown 渲染 |
| `packages/views` | 可复用的页面内容、布局组件和 Hooks |
| `packages/views/src/pages/settings` | 共用设置页、各设置面板和通道接入弹窗 |

Desktop 和 Web 分别在各自的 `routes.tsx` 定义路由，共用页面、布局和组件由 `packages/views` 导出。

新增 Agent 应用时，在应用入口为 `AppProvider` 传入唯一的 `id`、应用名称和网关适配器。通过 `agentIds` 指定显示的 OpenClaw Agent ID，省略时显示网关返回的所有 Agent。
