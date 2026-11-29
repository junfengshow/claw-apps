# 本地插件开发

每个插件放在以插件 ID 命名的子目录，包含 `package.json` 和 `openclaw.plugin.json`。修改微信、飞书、QQ 或企业微信插件时，放入对应插件的开发源码并沿用它的 ID。只修改已编译的入口文件时，可以直接放入可运行的插件包，保留实际使用的入口并移除需要缺失源码的构建脚本。

在仓库根目录运行 `pnpm -C packages/openclaw runtime:prepare`，再重启本机开发网关。准备脚本会在临时目录安装插件依赖，并运行插件声明的 `npm run build`。有 `package-lock.json` 时按锁文件安装。

新插件是否自动启用由其清单里的 `enabledByDefault` 和网关配置决定。需要在网关启动时加载的插件可以在清单里声明 `activation.onStartup`。

删除本地插件源码目录后再运行 `runtime:prepare`，四个通道插件会恢复为锁定的 npm 版本，其余本地插件会从准备好的运行时移除。运行时中的插件也会随 Electron 打包。

如果网关曾显式安装同 ID 的插件，OpenClaw 仍按原有规则选择插件来源。可以用 `./scripts/gateway.sh plugins inspect <插件ID> --json` 查看加载路径。
