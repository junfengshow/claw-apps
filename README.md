# Claw Apps

基于 OpenClaw 的 Agent 工作台。桌面端和 Web 端可分别启动和构建。两个客户端都从网关读取 Agent 列表，支持新建、切换会话、流式回复和停止生成。本机网关的数据统一保存在 `~/.claw-apps`，会话历史按应用和 Agent 区分。

## 开发

需要 Node.js 22.19 或更新版本及 pnpm 10。使用本机 Agent 前需要配置模型。

在仓库根目录运行以下命令，默认启动 Electron 桌面端。脚本会安装依赖并准备本机 OpenClaw 网关运行时。

```bash
./scripts/start.sh
```

Web 端的本机开发步骤见[运行 Web 端和网关](#运行-web-端和网关)。各应用在自己的目录中维护 `package.json` 和锁文件。安装应用依赖时也会准备 `packages/` 中的共享包。

```bash
pnpm -C apps/desktop install --frozen-lockfile
pnpm -C apps/desktop typecheck
pnpm -C apps/desktop build
```

Web 端使用 `pnpm -C apps/web` 执行相同的安装、检查和构建命令。桌面构建输出为 `apps/desktop/out`，Web 静态输出为 `apps/web/dist`。

## 打包桌面端

在目标操作系统和 CPU 架构上运行以下命令。打包会下载并校验固定版本的 Node.js，按 npm 锁文件安装 OpenClaw，然后将运行时放入应用的 `resources/openclaw-runtime`。

```bash
pnpm -C apps/desktop run package
```

发行产物位于 `apps/desktop/dist`，macOS 生成 DMG，Windows 生成 NSIS 安装程序，Linux 生成 AppImage。加 `--dir` 可只生成应用目录。

开发时可运行 `pnpm -C packages/openclaw runtime:prepare`。准备好的运行时位于 `packages/openclaw/out/openclaw-runtime`，供桌面开发和打包复用。`pnpm -C apps/desktop runtime:prepare` 也会调用同一个命令。

## 启动本机网关

在桌面端打开左下角的「设置」，在「OpenClaw 网关」中选择「启动本机网关」并点击「启动并连接」。桌面主进程使用随应用提供的 Node.js 和 OpenClaw 启动网关，再通过 SDK 建立连接。默认监听 `127.0.0.1:18789`，断开连接或退出应用时会停止该子进程。

本机网关的共享配置保存在 `~/.claw-apps`。可用 Desktop 或 Web 端的「设置 → 模型与 Provider」配置本机模型，也可调用随包 CLI。以下命令适用于安装到 `/Applications` 的 macOS 应用。

```bash
runtime='/Applications/Claw Apps.app/Contents/Resources/openclaw-runtime'
export OPENCLAW_STATE_DIR="$HOME/.claw-apps"
export OPENCLAW_CONFIG_PATH="$OPENCLAW_STATE_DIR/openclaw.json"
"$runtime/node/bin/node" "$runtime/node_modules/openclaw/openclaw.mjs" configure --section model
```

开发模式也可以通过 `OPENCLAW_BIN` 指定外部 CLI。未准备运行时且未设置该变量时，开发模式从 `PATH` 查找 `openclaw`。

Gateway 启动时会把 [main 的内置模板](packages/openclaw/agents/main)复制到该 Agent 的实际工作区。默认位置是 `~/.claw-apps/workspace`。用户可直接编辑工作区里的副本，后续启动只补齐缺失的文件。

## 运行 Web 端和网关

在仓库根目录运行 `./scripts/start.sh web`，再打开 `http://127.0.0.1:5173`。脚本会复用默认端口上已就绪的网关，或先启动并等待本机网关。首次启动网关时会从[默认配置](packages/openclaw/scripts/local-gateway.defaults.json)生成 `openclaw.json` 和随机令牌。退出 Web 启动脚本时，它会关闭自己启动的网关。也可以单独运行 `./scripts/gateway.sh run` 管理网关。

页面会获取令牌并自动连接默认网关 `ws://127.0.0.1:18789`。网关会自动批准符合本机信任规则的配对。可以在「设置 → OpenClaw 网关」查看连接状态或手动连接。

默认模型是 DeepSeek V4.1 Flash。首次对话前，在「设置 → 模型与 Provider」填写 DeepSeek API Key 并保存。

如果设置页显示「等待批准」，请将配对编号交给网关管理员。管理此项目的本机网关时，管理员可以在仓库根目录核对并批准指定请求：

```bash
./scripts/gateway.sh devices list
./scripts/gateway.sh devices approve <requestId>
```

批准后回到 Web 端重连。在「设置 → 模型与 Provider」可选择默认模型，或配置自定义 Provider 的 API 地址、类型和认证。可以运行 `./scripts/gateway.sh init` 单独生成或定位 `openclaw.json`，也可以运行 `./scripts/gateway.sh token` 在本机终端查看令牌。

两端同时使用时，连同一个网关进程。如果网关由脚本启动，桌面端选择「连接已有网关」，填写 `ws://127.0.0.1:18789` 和共享配置中的令牌。网关的配置、工作区、会话和设备配对都使用 `~/.claw-apps`。升级前的网关数据仍在各自的旧目录。

## 助理

在侧栏打开「助理」即可继续该助理的对话。点击「新上下文」会开启新会话，也可以在「设置 → 助理」设置闲置后的自动切换时间。历史会话可从侧栏重新打开。

「设置 → 助理」会显示网关返回的消息通道状态。本机网关的账号配置、第三方插件安装和授权通过 OpenClaw 管理页完成。

## 目录

| 目录 | 职责 |
| --- | --- |
| `apps/desktop` | Electron 主进程、preload、Desktop 路由和打包 |
| `apps/web` | Web 路由、本机服务适配和构建 |
| `scripts` | 本机应用启动与网关命令 |
| `packages/openclaw` | 网关 SDK 适配、会话类型、本机网关启停、运行时准备与打包资源复制 |
| `packages/ui` | 通用组件和样式 |
| `packages/views` | 可复用的页面内容、布局组件和 Hooks |

Desktop 将主进程和 preload 放在 `src/electron`，将 HTML、React 入口和路由放在 `src/renderer`。Desktop 在 `src/renderer/routes.tsx` 定义路由，Web 在 `src/routes.tsx` 定义路由，两端直接引用 `packages/views` 中的共用页面、布局和组件。

新增 Agent 应用时，在应用入口为 `AppProvider` 传入唯一的 `id`、应用名称和网关适配器。通过 `agentIds` 指定显示的 OpenClaw Agent ID，省略时显示网关返回的所有 Agent。
