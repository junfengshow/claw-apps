#!/usr/bin/env bash

set -euo pipefail

usage() {
  printf '%s\n' \
    "用法：$0 run（首次自动生成本机配置）" \
    "      $0 init（只生成配置）" \
    "      $0 <token|OpenClaw 命令> [参数]"
}

# 兼容旧的本机调用方式，默认直接启动网关。
if [[ "${1:-}" == dev ]]; then shift; fi
if [[ $# -eq 0 ]]; then set -- run; fi
case "$1" in
  -h|--help) usage; exit 0 ;;
  init|run|token) [[ $# -eq 1 ]] || { usage >&2; exit 2; } ;;
esac

repo_dir="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
openclaw_dir="$repo_dir/packages/openclaw"

# 第一步，执行网关命令前按需准备依赖和桌面端使用的固定版本运行时。
if [[ "$1" != init ]]; then
  if [[ ! -d "$openclaw_dir/node_modules/cross-spawn" ]]; then
    pnpm -C "$repo_dir/packages" --filter @claw-apps/openclaw install --frozen-lockfile >&2
  fi
  if [[ "$1" == run || ! -f "$openclaw_dir/out/openclaw-runtime/runtime-manifest.json" ]]; then
    node "$openclaw_dir/scripts/prepare-runtime.mjs" >&2
  fi
fi

# 第二步，将命令交给共享网关入口，该入口负责数据目录和进程生命周期。
umask 077
exec node "$openclaw_dir/scripts/local-gateway.ts" "$@"
