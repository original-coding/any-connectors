#!/usr/bin/env bash
# Any Connectors Linux 一键安装：加载镜像、生成 Compose 配置并启动容器。
# 约定：以普通用户运行，安装到 $HOME/any-connectors，数据目录挂载到 $HOME/any-connectors/data。
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
IMAGE_ARCHIVE="$SCRIPT_DIR/image/any-connectors-image.tar.gz"
IMAGE_TAG_FILE="$SCRIPT_DIR/image/tag"
COMPOSE_SOURCE="$SCRIPT_DIR/compose.yaml"
MANAGE_SCRIPT="$SCRIPT_DIR/any-connectors.sh"
UNINSTALL_SCRIPT="$SCRIPT_DIR/uninstall.sh"
INSTALL_DOC="$SCRIPT_DIR/INSTALL.md"

DEPLOY_DIR="${HOME:?HOME is not set}/any-connectors"
DATA_DIR="$DEPLOY_DIR/data"
ENV_FILE="$DEPLOY_DIR/.env"
COMPOSE_DEST="$DEPLOY_DIR/compose.yaml"
PORT=4330
PUBLIC_ORIGIN=""

die() { echo "错误: $*" >&2; exit 1; }
note() { echo "$*"; }

usage() {
  cat <<'USAGE'
用法: ./install.sh [--port <port>] [--public-origin <url>]

以普通用户安装到 $HOME/any-connectors，数据目录为 $HOME/any-connectors/data。
首次安装需要能执行 docker 与 docker compose；不需要 root 权限。

--port <port>         首次安装写入的端口（默认 4330）
--public-origin <url> 首次安装写入的公开地址（默认 http://127.0.0.1:<port>）
--help, -h            显示帮助

升级: 用新安装包再次执行 ./install.sh。已有配置保留，镜像更新，数据目录不变。
USAGE
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --port) PORT="${2:?缺少 --port 参数}"; shift 2 ;;
    --public-origin) PUBLIC_ORIGIN="${2:?缺少 --public-origin 参数}"; shift 2 ;;
    --help|-h) usage; exit 0 ;;
    *) die "未知参数: $1（使用 --help 查看用法）" ;;
  esac
done

[ "$(id -u)" -ne 0 ] || die "Linux 版只支持用户目录安装，请以普通用户运行（不要使用 sudo）"
case "$HOME" in
  ''|/) die "HOME 无效: ${HOME:-<empty>}" ;;
esac
case "$PORT" in
  ''|*[!0-9]*) die "--port 必须是数字: $PORT" ;;
esac
[ "$PORT" -ge 1 ] && [ "$PORT" -le 65535 ] || die "--port 超出范围: $PORT"
PUBLIC_ORIGIN="${PUBLIC_ORIGIN:-http://127.0.0.1:$PORT}"

[ -f "$IMAGE_ARCHIVE" ] || die "发布包不完整：缺少 image/any-connectors-image.tar.gz"
[ -f "$IMAGE_TAG_FILE" ] || die "发布包不完整：缺少 image/tag"
[ -f "$COMPOSE_SOURCE" ] || die "发布包不完整：缺少 compose.yaml"
[ -f "$MANAGE_SCRIPT" ] || die "发布包不完整：缺少 any-connectors.sh"
[ -f "$UNINSTALL_SCRIPT" ] || die "发布包不完整：缺少 uninstall.sh"
[ -f "$INSTALL_DOC" ] || die "发布包不完整：缺少 INSTALL.md"
command -v docker >/dev/null 2>&1 || die "未找到 docker；请先安装 Docker Engine"
docker info >/dev/null 2>&1 || die "无法访问 Docker；请将当前用户加入 docker 组并重新登录"
docker compose version >/dev/null 2>&1 || die "需要 Docker Compose v2（docker compose 命令）"

read_env_value() {
  local file="$1" key="$2" value
  value="$(sed -n "s/^${key}=//p" "$file" | tail -n 1 | tr -d '\r')"
  case "$value" in
    \"*\") value="${value#\"}"; value="${value%\"}" ;;
    \'*\') value="${value#\'}"; value="${value%\'}" ;;
  esac
  printf '%s' "$value"
}

set_env_value() {
  local file="$1" key="$2" value="$3" tmp
  tmp="$(mktemp "${file}.tmp.XXXXXX")"
  awk -v key="$key" -v value="$value" '
    BEGIN { replaced = 0 }
    index($0, key "=") == 1 { print key "=" value; replaced = 1; next }
    { print }
    END { if (!replaced) print key "=" value }
  ' "$file" > "$tmp"
  mv "$tmp" "$file"
}

UID_CURRENT="$(id -u)"
GID_CURRENT="$(id -g)"

mkdir -p "$DEPLOY_DIR"
chmod 0755 "$DEPLOY_DIR"

if [ -f "$ENV_FILE" ]; then
  EFFECTIVE_DATA_DIR="$(read_env_value "$ENV_FILE" ANY_CONNECTORS_DATA_DIR)"
  EFFECTIVE_PORT="$(read_env_value "$ENV_FILE" ANY_CONNECTORS_PORT)"
  EFFECTIVE_PUBLIC_ORIGIN="$(read_env_value "$ENV_FILE" ANY_CONNECTORS_PUBLIC_ORIGIN)"
  [ -n "$EFFECTIVE_DATA_DIR" ] || die ".env 缺少 ANY_CONNECTORS_DATA_DIR"
  case "$EFFECTIVE_DATA_DIR" in /*) ;; *) die "ANY_CONNECTORS_DATA_DIR 必须是绝对路径: $EFFECTIVE_DATA_DIR" ;; esac
  case "$EFFECTIVE_PORT" in
    ''|*[!0-9]*) die ".env 中的 ANY_CONNECTORS_PORT 无效: ${EFFECTIVE_PORT:-<empty>}" ;;
  esac
  [ "$EFFECTIVE_PORT" -ge 1 ] && [ "$EFFECTIVE_PORT" -le 65535 ] || die ".env 中的端口超出范围: $EFFECTIVE_PORT"
  [ -n "$EFFECTIVE_PUBLIC_ORIGIN" ] || EFFECTIVE_PUBLIC_ORIGIN="http://127.0.0.1:$EFFECTIVE_PORT"
  set_env_value "$ENV_FILE" ANY_CONNECTORS_UID "$UID_CURRENT"
  set_env_value "$ENV_FILE" ANY_CONNECTORS_GID "$GID_CURRENT"
  note "保留现有配置: $ENV_FILE"
else
  EFFECTIVE_DATA_DIR="$DATA_DIR"
  EFFECTIVE_PORT="$PORT"
  EFFECTIVE_PUBLIC_ORIGIN="$PUBLIC_ORIGIN"
  cat > "$ENV_FILE" <<EOF
ANY_CONNECTORS_DATA_DIR=$EFFECTIVE_DATA_DIR
ANY_CONNECTORS_PORT=$EFFECTIVE_PORT
ANY_CONNECTORS_PUBLIC_ORIGIN=$EFFECTIVE_PUBLIC_ORIGIN
ANY_CONNECTORS_UID=$UID_CURRENT
ANY_CONNECTORS_GID=$GID_CURRENT

# 首次启动前可设置初始 Token；已有 settings.json 时忽略，之后以设置文件为准。
# ANY_CONNECTORS_TOKEN=
# OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK=true
# OOMOL_CONNECT_EGRESS_TRUSTED_HOSTS=
EOF
  note "写入配置: $ENV_FILE"
fi
chmod 0600 "$ENV_FILE"

install -d -m 0700 "$EFFECTIVE_DATA_DIR"
[ -w "$EFFECTIVE_DATA_DIR" ] || die "数据目录不可写: $EFFECTIVE_DATA_DIR"
cp "$COMPOSE_SOURCE" "$COMPOSE_DEST"
chmod 0644 "$COMPOSE_DEST"
cp "$MANAGE_SCRIPT" "$DEPLOY_DIR/any-connectors.sh"
chmod 0755 "$DEPLOY_DIR/any-connectors.sh"
cp "$UNINSTALL_SCRIPT" "$DEPLOY_DIR/uninstall.sh"
chmod 0755 "$DEPLOY_DIR/uninstall.sh"

IMAGE_TAG="$(tr -d '\r\n' < "$IMAGE_TAG_FILE")"
[ -n "$IMAGE_TAG" ] || die "image/tag 为空"
note "加载镜像: $IMAGE_TAG"
docker load -i "$IMAGE_ARCHIVE"
docker tag "$IMAGE_TAG" any-connectors:local

note "启动 Compose 服务..."
(cd "$DEPLOY_DIR" && docker compose up -d)

health_ok() {
  (cd "$DEPLOY_DIR" && docker compose exec -T any-connectors node -e \
    'fetch("http://127.0.0.1:" + process.env.ANY_CONNECTORS_PORT + "/health").then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))') >/dev/null 2>&1
}
ready=0
for _ in $(seq 1 80); do
  if health_ok; then ready=1; break; fi
  sleep 0.25
done
if [ "$ready" -ne 1 ]; then
  (cd "$DEPLOY_DIR" && docker compose logs --tail=80) >&2 || true
  die "服务未就绪；查看上面的 compose 日志"
fi

note ""
note "安装完成。"
note "配置目录: $DEPLOY_DIR"
note "数据目录: $EFFECTIVE_DATA_DIR"
note "配置文件: $ENV_FILE"
note "控制台: http://127.0.0.1:$EFFECTIVE_PORT/"
note "管理脚本: $DEPLOY_DIR/any-connectors.sh"
note "查看 Token: $DEPLOY_DIR/any-connectors.sh token"
note "服务状态: $DEPLOY_DIR/any-connectors.sh status"
note "查看日志: $DEPLOY_DIR/any-connectors.sh logs"
note "安装说明: $INSTALL_DOC"
note "连接器与凭据在 Web 控制台配置；内置连接器包在控制台按需安装。"
