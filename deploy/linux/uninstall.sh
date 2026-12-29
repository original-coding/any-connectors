#!/usr/bin/env bash
# Any Connectors Linux 卸载：停止容器、删除安装目录与本地镜像；询问是否清除用户数据，默认保留。
set -euo pipefail

DEPLOY_DIR="${HOME:?HOME is not set}/any-connectors"
ENV_FILE="$DEPLOY_DIR/.env"
DATA_DIR="$DEPLOY_DIR/data"
ASSUME_YES=0
DATA_MODE=""
PRESERVE_TMP=""

die() { echo "错误: $*" >&2; exit 1; }
usage() {
  cat <<'USAGE'
用法: ./uninstall.sh [--yes] [--keep-data | --delete-data]

卸载安装到 $HOME/any-connectors 的 Any Connectors：停止容器、删除程序目录与本地镜像。
默认交互询问是否卸载；卸载后另行询问是否清除用户数据，默认保留。
不撤销远端账号授权。

--yes          跳过卸载确认；未指定数据选项时仍保留用户数据
--keep-data    不询问，保留用户数据
--delete-data  不询问，删除用户数据
--help, -h     显示帮助
USAGE
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --yes) ASSUME_YES=1 ;;
    --keep-data) DATA_MODE="keep" ;;
    --delete-data) DATA_MODE="delete" ;;
    --help|-h) usage; exit 0 ;;
    *) die "未知参数: $1（使用 --help 查看用法）" ;;
  esac
  shift
done

[ -d "$DEPLOY_DIR" ] || die "未找到安装目录: $DEPLOY_DIR"
canonical_path() {
  if command -v realpath >/dev/null 2>&1; then
    realpath -m "$1"
  elif command -v readlink >/dev/null 2>&1; then
    readlink -f "$1" 2>/dev/null || printf '%s' "$1"
  else
    printf '%s' "$1"
  fi
}

read_env_value() {
  local file="$1" key="$2" value
  value="$(sed -n "s/^${key}=//p" "$file" | tail -n 1 | tr -d '\r')"
  case "$value" in
    \"*\") value="${value#\"}"; value="${value%\"}" ;;
    \'*\') value="${value#\'}"; value="${value%\'}" ;;
  esac
  printf '%s' "$value"
}

if [ -f "$ENV_FILE" ]; then
  CONFIGURED_DATA_DIR="$(read_env_value "$ENV_FILE" ANY_CONNECTORS_DATA_DIR)"
  [ -n "$CONFIGURED_DATA_DIR" ] && DATA_DIR="$CONFIGURED_DATA_DIR"
fi
case "$DATA_DIR" in
  /*) ;;
  *) die "数据目录必须是绝对路径: $DATA_DIR" ;;
esac

DEPLOY_REAL="$(canonical_path "$DEPLOY_DIR")"
DATA_REAL="$(canonical_path "$DATA_DIR")"
[ "$DATA_REAL" != "$DEPLOY_REAL" ] || die "数据目录与安装目录相同，无法安全区分程序与数据；请先手动调整 .env。"

ask_yes() {
  local prompt="$1" answer
  read -r -p "$prompt [y/N] " answer || true
  case "$answer" in
    y|Y|yes|YES) return 0 ;;
    *) return 1 ;;
  esac
}

if [ "$ASSUME_YES" -eq 0 ]; then
  if ! ask_yes "将停止并删除 Any Connectors 容器、安装目录与本地镜像，是否继续卸载？"; then
    echo "已取消卸载。"
    exit 0
  fi
fi

if [ "$DATA_MODE" = "delete" ]; then
  DELETE_DATA=1
elif [ "$DATA_MODE" = "keep" ] || [ "$ASSUME_YES" -eq 1 ]; then
  DELETE_DATA=0
elif ask_yes "是否同时清除用户数据（Token、凭据、数据库、已安装 Provider 包）？"; then
  DELETE_DATA=1
else
  DELETE_DATA=0
fi

if [ "$DELETE_DATA" -eq 1 ]; then
  case "$DATA_REAL" in
    ""|"/"|"$HOME"|"$DEPLOY_REAL") die "拒绝自动删除危险数据目录: $DATA_REAL" ;;
  esac
fi

if [ -f "$DEPLOY_DIR/compose.yaml" ]; then
  command -v docker >/dev/null 2>&1 || die "需要 docker 停止容器；先安装/启动 Docker 后再试"
  docker compose version >/dev/null 2>&1 || die "需要 Docker Compose v2（docker compose 命令）"
  (cd "$DEPLOY_DIR" && docker compose down) || die "无法停止容器；请先处理 Docker 服务后重试"
fi
if command -v docker >/dev/null 2>&1; then
  docker image rm any-connectors:local >/dev/null 2>&1 || true
fi

DATA_INSIDE=0
case "$DATA_REAL" in
  "$DEPLOY_REAL"|"$DEPLOY_REAL"/*) DATA_INSIDE=1 ;;
esac

if [ "$DELETE_DATA" -eq 0 ] && [ "$DATA_INSIDE" -eq 1 ] && [ -e "$DATA_REAL" ]; then
  PRESERVE_TMP="${DEPLOY_REAL}.data-preserve.$$"
  mv "$DATA_REAL" "$PRESERVE_TMP"
  trap 'if [ -n "$PRESERVE_TMP" ] && [ -e "$PRESERVE_TMP" ]; then mkdir -p "$(dirname "$DATA_REAL")"; mv "$PRESERVE_TMP" "$DATA_REAL" || true; fi' EXIT
fi

if [ "$DELETE_DATA" -eq 1 ]; then
  rm -rf "$DATA_REAL"
fi
rm -rf "$DEPLOY_DIR"

if [ -n "$PRESERVE_TMP" ] && [ -e "$PRESERVE_TMP" ]; then
  mkdir -p "$(dirname "$DATA_REAL")"
  mv "$PRESERVE_TMP" "$DATA_REAL"
  PRESERVE_TMP=""
fi

if [ "$DELETE_DATA" -eq 1 ]; then
  echo "Any Connectors 安装目录与用户数据已删除：$DATA_REAL"
else
  echo "Any Connectors 安装目录已删除；用户数据保留：$DATA_REAL"
fi
echo "远端账号授权未撤销。"
