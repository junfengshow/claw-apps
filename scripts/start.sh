#!/usr/bin/env bash

set -euo pipefail

target="${1:-desktop}"
if [[ $# -gt 1 || ( "$target" != desktop && "$target" != web ) ]]; then
  printf '用法：%s [desktop|web]\n' "$0" >&2
  exit 2
fi

repo_dir="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
app_dir="$repo_dir/apps/$target"

# 第一步，安装目标应用的依赖，同时准备它链接的共享包。
pnpm -C "$app_dir" install --frozen-lockfile

# 第二步，桌面端先准备随包网关运行时，再启动对应的开发进程。
if [[ "$target" == desktop ]]; then
  pnpm -C "$app_dir" runtime:prepare
  exec pnpm -C "$app_dir" dev
fi

gateway_ready() {
  node -e 'fetch("http://127.0.0.1:18789/readyz", { signal: AbortSignal.timeout(1000) })
    .then((response) => process.exit(response.ok ? 0 : 1), () => process.exit(1))'
}

# 第二步，Web 端复用已就绪的本机网关，或启动并管理自己的网关。
if gateway_ready; then
  exec pnpm -C "$app_dir" dev
fi

"$repo_dir/scripts/gateway.sh" run &
gateway_pid=$!
web_pid=""

cleanup() {
  if [[ -n "$web_pid" ]]; then kill -TERM "$web_pid" 2>/dev/null || true; fi
  kill -TERM "$gateway_pid" 2>/dev/null || true
  if [[ -n "$web_pid" ]]; then wait "$web_pid" 2>/dev/null || true; fi
  wait "$gateway_pid" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# 第三步，等待网关真正接受连接，避免页面先发起握手并报连接失败。
until gateway_ready; do
  if ! kill -0 "$gateway_pid" 2>/dev/null; then
    printf '本机网关未能启动，请检查上方的网关日志。\n' >&2
    exit 1
  fi
  sleep 0.25
done

pnpm -C "$app_dir" dev &
web_pid=$!
wait "$web_pid"
