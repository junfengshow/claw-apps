#!/usr/bin/env bash

set -euo pipefail

target="${1:-desktop}"
if [[ $# -gt 1 || ( "$target" != desktop && "$target" != desktop-car && "$target" != web ) ]]; then
  printf '用法：%s [desktop|desktop-car|web]\n' "$0" >&2
  exit 2
fi

repo_dir="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
app_dir="$repo_dir/apps/$target"

# 第一步，安装目标应用的依赖，同时准备它链接的共享包。
pnpm -C "$app_dir" install --frozen-lockfile

# 第二步，准备运行时后启动应用，由应用的启动页触发本机网关。
pnpm -C "$repo_dir/packages/openclaw" runtime:prepare
exec pnpm -C "$app_dir" dev
