#!/usr/bin/env bash
# Any Connectors 发布流程入口：发布前检查 + 发布包构建（构建逻辑在 scripts/release.mjs）。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
NODE_BIN="${ANY_CONNECTORS_NODE:-$(command -v node || true)}"
if [ -z "$NODE_BIN" ] && [ -x "$ROOT/.tools/node24/bin/node" ]; then
  NODE_BIN="$ROOT/.tools/node24/bin/node"
fi

die() { echo "错误: $*" >&2; exit 1; }

usage() {
  cat <<'USAGE'
用法: bash scripts/release.sh [--skip-checks] [release.mjs 选项]

发布流程: 基于当前项目状态执行 npm ci、npm test 与 node scripts/check-docs.mjs，再构建 Linux Docker Compose 与 Windows 托盘安装包。
当前分支、tag 与提交信息会写入产物元数据；工作区有改动时改动会进入产物并标记 -dirty。
--skip-checks 跳过发布前检查，只构建发布包。
--help         显示本帮助与 scripts/release.mjs 的构建选项。

构建选项（--out、--platform 等）原样传给 scripts/release.mjs。
USAGE
}

RUN_CHECKS=1
SHOW_HELP=0
ARGS=()
for arg in "$@"; do
  case "$arg" in
    --skip-checks) RUN_CHECKS=0 ;;
    --help|-h) SHOW_HELP=1 ;;
    *) ARGS+=("$arg") ;;
  esac
done

if [ "$SHOW_HELP" -eq 1 ]; then
  usage
  if [ -n "$NODE_BIN" ] && [ -x "$NODE_BIN" ]; then
    "$NODE_BIN" "$ROOT/scripts/release.mjs" --help
  fi
  exit 0
fi

[ -n "$NODE_BIN" ] || die "未找到 Node；请设置 ANY_CONNECTORS_NODE，或把满足 engines.node 的 Node 加入 PATH"
NODE_BIN="$(readlink -f "$NODE_BIN")"
[ -x "$NODE_BIN" ] || die "Node 不可执行: $NODE_BIN"
export PATH="$(dirname "$NODE_BIN"):$PATH"

NPM_BIN="$(dirname "$NODE_BIN")/npm"
[ -x "$NPM_BIN" ] || NPM_BIN="$(command -v npm || true)"
[ -n "$NPM_BIN" ] || die "未找到 npm；发布前检查需要 npm，或使用 --skip-checks"

if [ "$RUN_CHECKS" -eq 1 ]; then
  echo "== 安装依赖 =="
  (cd "$ROOT" && "$NPM_BIN" ci --no-audit --no-fund)
  echo "== 自动化测试 =="
  (cd "$ROOT" && "$NPM_BIN" test)
  echo "== 文档检查 =="
  "$NODE_BIN" "$ROOT/scripts/check-docs.mjs"
fi

exec "$NODE_BIN" "$ROOT/scripts/release.mjs" "${ARGS[@]}"
