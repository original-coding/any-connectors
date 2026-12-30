#!/usr/bin/env bash
# Any Connectors 发布流程入口：发布前检查 + 发布包构建（构建逻辑在 scripts/release.mjs）。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
RUN="$ROOT/scripts/run.sh"

usage() {
  cat <<'USAGE'
用法: bash scripts/release.sh [--skip-checks] [release.mjs 选项]

发布流程: 基于当前项目状态执行 npm ci、npm test、包版本检查与 node scripts/check-docs.mjs，再构建 Linux Docker Compose 与 Windows 托盘安装包。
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
  "$RUN" node "$ROOT/scripts/release.mjs" --help
  exit 0
fi

cd "$ROOT"
if [ "$RUN_CHECKS" -eq 1 ]; then
  echo "== 安装依赖 =="
  "$RUN" npm ci --no-audit --no-fund
  echo "== 自动化测试 =="
  "$RUN" npm test
  echo "== 包版本检查 =="
  "$RUN" node scripts/check-package-versions.mjs
  echo "== 文档检查 =="
  "$RUN" node scripts/check-docs.mjs
fi

exec "$RUN" node "$ROOT/scripts/release.mjs" "${ARGS[@]}"
