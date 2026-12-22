#!/usr/bin/env bash
# Any Connectors 宿主机管理脚本（Docker Compose 部署）。
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
ENV_FILE="$DIR/.env"

die() { echo "错误: $*" >&2; exit 1; }

usage() {
  cat <<'USAGE'
用法: ./any-connectors.sh <命令> [参数]

命令:
  token                 输出当前运行时 Token
  url                   输出控制台地址
  data                  输出宿主机数据目录
  status                查看 Compose 服务状态
  start | up            启动/应用配置（等待健康检查）
  stop                  停止服务
  restart               重建并重启服务（等待健康检查）
  down                  停止并删除容器（保留数据）
  logs                  跟随查看服务日志
  help                  显示本帮助

脚本安装后位于 ~/any-connectors/any-connectors.sh。
USAGE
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

require_compose() {
  command -v docker >/dev/null 2>&1 || die "未找到 docker；请先安装 Docker Engine"
  docker info >/dev/null 2>&1 || die "无法访问 Docker；请确认当前用户有 docker 权限"
  docker compose version >/dev/null 2>&1 || die "需要 Docker Compose v2（docker compose 命令）"
  [ -f "$DIR/compose.yaml" ] || die "未找到 $DIR/compose.yaml；请先执行安装脚本"
}

compose() {
  (cd "$DIR" && docker compose "$@")
}

health_ok() {
  compose exec -T any-connectors node -e \
    'fetch("http://127.0.0.1:" + process.env.ANY_CONNECTORS_PORT + "/health").then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))' >/dev/null 2>&1
}

wait_health() {
  for _ in $(seq 1 80); do
    if health_ok; then return 0; fi
    sleep 0.25
  done
  return 1
}

COMMAND="${1:-help}"
if [ "$#" -gt 0 ]; then shift; fi

case "$COMMAND" in
  help|-h|--help) usage; exit 0 ;;
esac

[ -f "$ENV_FILE" ] || die "未找到 $ENV_FILE；请先在发布包中执行 ./install.sh"

DATA_DIR="$(read_env_value "$ENV_FILE" ANY_CONNECTORS_DATA_DIR)"
[ -n "$DATA_DIR" ] || DATA_DIR="$DIR/data"
PORT="$(read_env_value "$ENV_FILE" ANY_CONNECTORS_PORT)"
case "$PORT" in
  ''|*[!0-9]*) PORT=4330 ;;
esac

case "$COMMAND" in
  token)
    SETTINGS="$DATA_DIR/settings.json"
    [ -f "$SETTINGS" ] || die "未找到 $SETTINGS；请先启动服务"
    TOKEN="$(sed -n 's/.*"runtimeToken"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$SETTINGS" | head -n 1)"
    [ -n "$TOKEN" ] || die "无法从 $SETTINGS 读取 Token"
    printf '%s\n' "$TOKEN"
    ;;
  url)
    printf 'http://127.0.0.1:%s/\n' "$PORT"
    ;;
  data)
    printf '%s\n' "$DATA_DIR"
    ;;
  status)
    require_compose
    compose ps
    ;;
  start|up)
    require_compose
    compose up -d
    if ! wait_health; then
      compose logs --tail=80 >&2 || true
      die "服务未就绪"
    fi
    echo "服务已启动"
    ;;
  restart)
    require_compose
    compose up -d --force-recreate
    if ! wait_health; then
      compose logs --tail=80 >&2 || true
      die "服务未就绪"
    fi
    echo "服务已重启"
    ;;
  stop)
    require_compose
    compose stop
    ;;
  down)
    require_compose
    compose down
    ;;
  logs)
    require_compose
    compose logs -f
    ;;
  *)
    usage >&2
    exit 1
    ;;
esac
