#!/usr/bin/env bash
# 准备项目 Node 环境。
# 默认安装列表：指定版本的 Node（.tools/node24）+ UI 检查依赖 playwright-core（tmp/ui-deps）。
# 全量安装列表：默认列表 + 可选系统依赖（通过 apt 安装到系统，不进入项目目录）。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
TOOLS_DIR="$ROOT/.tools"
NODE_DIR="$TOOLS_DIR/node24"
UI_DEPS_DIR="$ROOT/tmp/ui-deps"
UI_PLAYWRIGHT_VERSION="1.60.0"
VERSION_FILE="$ROOT/.node-version"
FULL_PACKAGES=(
  ca-certificates curl git tar gzip mawk coreutils
  docker.io docker-compose-v2
)

FULL=0
LIST=0

die() { echo "错误: $*" >&2; exit 1; }

usage() {
  cat <<'USAGE'
用法: bash scripts/setup-env.sh [选项]

默认安装列表:
  准备项目 Node（按 .node-version 下载到 .tools/node24）与 UI 检查依赖
  playwright-core（安装到 tmp/ui-deps）。
  默认模式假定系统已有 curl/wget、tar、gzip、awk、sha256sum、git、docker 等运行依赖。
  建议以普通用户运行；需要安装系统依赖时由脚本内部调用 sudo，不要用 sudo 运行整个脚本。

全量安装列表:
  在默认列表之外，按需把缺失的可选系统依赖通过 apt 安装到系统：
  ca-certificates curl git tar gzip mawk coreutils docker.io docker-compose-v2
  只安装缺失项；已有 docker/docker compose（例如 Docker CE）时不会安装 docker.io。

选项:
  --full        使用全量安装列表，通过 sudo 将缺失的系统依赖安装到系统
  --list        显示默认与全量安装列表
  --help, -h    显示本帮助
USAGE
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --full) FULL=1 ;;
    --list) LIST=1 ;;
    --help|-h) usage; exit 0 ;;
    *) die "未知参数: $1（使用 --help 查看用法）" ;;
  esac
  shift
done

[ -f "$VERSION_FILE" ] || die "缺少 $VERSION_FILE"
NODE_VERSION="$(tr -d ' \r\n' < "$VERSION_FILE")"
[ -n "$NODE_VERSION" ] || die "$VERSION_FILE 为空"

if [ "$LIST" -eq 1 ]; then
  echo "默认安装列表:"
  echo "  - Node v$NODE_VERSION -> $NODE_DIR"
  echo "  - UI 检查依赖 playwright-core@$UI_PLAYWRIGHT_VERSION -> $UI_DEPS_DIR"
  echo "全量安装列表:"
  echo "  - Node v$NODE_VERSION -> $NODE_DIR"
  echo "  - UI 检查依赖 playwright-core@$UI_PLAYWRIGHT_VERSION -> $UI_DEPS_DIR"
  echo "  - 系统包（apt，安装到系统；只安装缺失项）: ${FULL_PACKAGES[*]}"
  exit 0
fi

if [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ]; then
  echo "提示: 已通过 sudo 运行；建议以普通用户运行，仅让脚本在安装系统依赖时使用 sudo。"
fi

if [ "$(id -u)" -eq 0 ]; then
  SUDO=()
else
  if command -v sudo >/dev/null 2>&1; then SUDO=(sudo); else SUDO=(); fi
fi
TARGET_USER=""
if [ "$(id -u)" -ne 0 ]; then
  TARGET_USER="$(id -un)"
elif [ -n "${SUDO_USER:-}" ] && [ "${SUDO_USER}" != "root" ]; then
  TARGET_USER="$SUDO_USER"
fi

run_root() {
  if [ "${#SUDO[@]}" -gt 0 ]; then
    "${SUDO[@]}" "$@"
  else
    "$@"
  fi
}

ensure_base_tools() {
  local missing=()
  if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then missing+=(curl); fi
  for tool in tar gzip awk; do
    command -v "$tool" >/dev/null 2>&1 || missing+=("$tool")
  done
  if ! command -v sha256sum >/dev/null 2>&1 && ! command -v shasum >/dev/null 2>&1; then missing+=(sha256sum); fi
  if [ "${#missing[@]}" -gt 0 ]; then
    die "缺少系统运行依赖: ${missing[*]}。在 Ubuntu 22.04 上可执行 bash scripts/setup-env.sh --full 安装可选系统依赖，或手动安装。"
  fi
}

warn_optional_tools() {
  local missing=()
  command -v git >/dev/null 2>&1 || missing+=(git)
  command -v docker >/dev/null 2>&1 || missing+=(docker)
  if command -v docker >/dev/null 2>&1 && ! docker compose version >/dev/null 2>&1; then
    missing+=(docker-compose-v2)
  fi
  if [ "${#missing[@]}" -gt 0 ]; then
    echo "提示: 缺少可选系统依赖: ${missing[*]}"
    echo "默认安装列表准备项目 Node 与 UI 检查依赖；在 Ubuntu 22.04 上可执行 bash scripts/setup-env.sh --full 安装系统依赖。"
  elif command -v docker >/dev/null 2>&1 && ! docker info >/dev/null 2>&1; then
    echo "提示: docker 已安装但当前用户暂时无法访问 Docker daemon；请确认 daemon 已启动，加入 docker 组后需重新登录。"
  fi
}

install_full_packages() {
  command -v apt-get >/dev/null 2>&1 || die "--full 仅支持 apt 系统（Ubuntu/Debian）"
  if [ "$(id -u)" -ne 0 ] && [ "${#SUDO[@]}" -eq 0 ]; then
    die "安装系统依赖需要 root 或 sudo"
  fi
  echo "安装列表: 全量（项目 Node + 系统可选依赖；只安装缺失项）"

  local missing=()
  command -v curl >/dev/null 2>&1 || missing+=(curl)
  if [ ! -f /etc/ssl/certs/ca-certificates.crt ]; then missing+=(ca-certificates); fi
  command -v git >/dev/null 2>&1 || missing+=(git)
  command -v tar >/dev/null 2>&1 || missing+=(tar)
  command -v gzip >/dev/null 2>&1 || missing+=(gzip)
  command -v awk >/dev/null 2>&1 || missing+=(mawk)
  if ! command -v sha256sum >/dev/null 2>&1 && ! command -v shasum >/dev/null 2>&1; then missing+=(coreutils); fi

  local docker_ce=0
  if command -v dpkg >/dev/null 2>&1; then
    for package in containerd.io docker-ce docker-ce-cli docker-compose-plugin; do
      if dpkg -s "$package" >/dev/null 2>&1; then docker_ce=1; break; fi
    done
  fi
  if ! command -v docker >/dev/null 2>&1; then
    if [ "$docker_ce" -eq 1 ]; then
      echo "提示: 检测到 Docker CE 相关包但找不到 docker 命令；跳过 docker.io（会与 containerd.io 冲突）。"
    else
      missing+=(docker.io)
    fi
  fi
  if command -v docker >/dev/null 2>&1; then
    if ! docker compose version >/dev/null 2>&1; then
      if [ "$docker_ce" -eq 1 ] && dpkg -s docker-compose-plugin >/dev/null 2>&1; then
        echo "提示: Docker CE 的 compose 插件已安装但不可用；跳过 docker-compose-v2，请检查 docker compose。"
      else
        missing+=(docker-compose-v2)
      fi
    fi
  elif [ "$docker_ce" -eq 0 ]; then
    missing+=(docker-compose-v2)
  fi

  if [ "${#missing[@]}" -eq 0 ]; then
    echo "系统可选依赖已就绪"
  else
    echo "安装缺失系统依赖: ${missing[*]}"
    run_root env DEBIAN_FRONTEND=noninteractive apt-get update -y
    run_root env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${missing[@]}"
  fi

  if [ -n "$TARGET_USER" ]; then
    if ! id -nG "$TARGET_USER" | tr ' ' '\n' | grep -qx docker; then
      if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
        if ! getent group docker >/dev/null 2>&1; then run_root groupadd docker; fi
        run_root usermod -aG docker "$TARGET_USER"
        echo "已将 $TARGET_USER 加入 docker 组；重新登录后 docker 权限生效。"
      fi
    fi
  fi
  if command -v docker >/dev/null 2>&1 && ! docker info >/dev/null 2>&1; then
    if [ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1; then
      run_root systemctl enable --now docker >/dev/null 2>&1 || echo "提示: 未能通过 systemctl 启动 Docker，请手动检查 docker 服务。"
    else
      echo "提示: 当前环境未运行 systemd，未自动启动 Docker daemon。"
    fi
  elif ! command -v docker >/dev/null 2>&1; then
    echo "提示: 未找到 docker 命令；已跳过 Docker 服务启动。"
  fi
}

ensure_ui_deps() {
  local package_file="$UI_DEPS_DIR/node_modules/playwright-core/package.json"
  local installed=""
  if [ -f "$package_file" ]; then
    installed="$("$NODE_DIR/bin/node" -e "try{process.stdout.write(String(require(process.argv[1]).version))}catch{}" "$package_file" 2>/dev/null || true)"
  fi
  if [ "$installed" = "$UI_PLAYWRIGHT_VERSION" ]; then
    echo "UI 检查依赖已准备: playwright-core@$UI_PLAYWRIGHT_VERSION ($UI_DEPS_DIR)"
    return 0
  fi
  mkdir -p "$UI_DEPS_DIR"
  cat > "$UI_DEPS_DIR/package.json" <<EOF
{
  "name": "any-connectors-ui-deps",
  "private": true,
  "dependencies": {
    "playwright-core": "$UI_PLAYWRIGHT_VERSION"
  }
}
EOF
  echo "安装 UI 检查依赖 playwright-core@$UI_PLAYWRIGHT_VERSION -> $UI_DEPS_DIR"
  (
    cd "$UI_DEPS_DIR"
    PATH="$NODE_DIR/bin:$PATH" npm_config_cache="${npm_config_cache:-$ROOT/tmp/npm-cache}" \
      npm install --no-audit --no-fund --ignore-scripts --package-lock=false --prefer-offline
  )
}

if [ "$FULL" -eq 1 ]; then
  install_full_packages
else
  echo "安装列表: 默认（项目 Node + UI 检查依赖）"
fi

ensure_base_tools

if [ -x "$NODE_DIR/bin/node" ] && [ "$("$NODE_DIR/bin/node" -v 2>/dev/null)" = "v$NODE_VERSION" ]; then
  echo "项目 Node 已准备: $NODE_DIR (v$NODE_VERSION)"
  ensure_ui_deps
  warn_optional_tools
  exit 0
fi

case "$(uname -s)" in
  Linux) PLATFORM=linux ;;
  *) die "项目环境脚本仅支持 Linux（发布构建需要 Linux；Windows 托盘包由 Linux 交叉构建）" ;;
esac
case "$(uname -m)" in
  x86_64|amd64) ARCH=x64 ;;
  aarch64|arm64) ARCH=arm64 ;;
  *) die "不支持的 CPU 架构: $(uname -m)" ;;
esac

if command -v sha256sum >/dev/null 2>&1; then
  sha256_file() { sha256sum "$1" | awk '{print $1}'; }
elif command -v shasum >/dev/null 2>&1; then
  sha256_file() { shasum -a 256 "$1" | awk '{print $1}'; }
else
  die "缺少 sha256sum 或 shasum"
fi
if command -v curl >/dev/null 2>&1; then
  download_file() { curl -fsSL "$1" -o "$2"; }
elif command -v wget >/dev/null 2>&1; then
  download_file() { wget -qO "$2" "$1"; }
else
  die "缺少 curl 或 wget"
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
FILE_NAME="node-v${NODE_VERSION}-${PLATFORM}-${ARCH}.tar.gz"
BASE_URL="https://nodejs.org/dist/v${NODE_VERSION}"

echo "下载项目 Node v$NODE_VERSION..."
download_file "$BASE_URL/SHASUMS256.txt" "$TMP/SHASUMS256.txt"
EXPECTED="$(awk -v file="$FILE_NAME" '$2 == file { print $1; exit }' "$TMP/SHASUMS256.txt")"
[ -n "$EXPECTED" ] || die "SHASUMS256.txt 中没有 $FILE_NAME"
download_file "$BASE_URL/$FILE_NAME" "$TMP/$FILE_NAME"
ACTUAL="$(sha256_file "$TMP/$FILE_NAME")"
[ "$ACTUAL" = "$EXPECTED" ] || die "Node 压缩包 SHA-256 校验失败: $FILE_NAME"
tar -xzf "$TMP/$FILE_NAME" -C "$TMP"
EXTRACTED="$TMP/node-v${NODE_VERSION}-${PLATFORM}-${ARCH}"
[ -x "$EXTRACTED/bin/node" ] || die "解压后缺少 $EXTRACTED/bin/node"
[ "$("$EXTRACTED/bin/node" -v)" = "v$NODE_VERSION" ] || die "解压后的 Node 版本不匹配"

mkdir -p "$TOOLS_DIR"
rm -rf "$NODE_DIR"
mv "$EXTRACTED" "$NODE_DIR"
echo "项目 Node 已准备: $NODE_DIR (v$NODE_VERSION)"
ensure_ui_deps
echo "使用示例: ./scripts/run.sh npm ci"
warn_optional_tools
