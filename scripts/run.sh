#!/usr/bin/env bash
# 使用项目 Node 环境运行任意命令；项目 Node 缺失时自动准备。
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "用法: ./scripts/run.sh <command> [args...]" >&2
  exit 2
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
NODE_DIR="$ROOT/.tools/node24"
EXPECTED="v$(tr -d ' \r\n' < "$ROOT/.node-version")"
if [ ! -x "$NODE_DIR/bin/node" ] || [ "$("$NODE_DIR/bin/node" -v 2>/dev/null)" != "$EXPECTED" ]; then
  bash "$ROOT/scripts/setup-env.sh"
fi
# shellcheck source=scripts/env.sh
. "$ROOT/scripts/env.sh"
exec "$@"
