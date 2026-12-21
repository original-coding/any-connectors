#!/usr/bin/env bash
# 准备项目 Node 环境：按 .node-version 下载并校验 Node 到 .tools/node24。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
TOOLS_DIR="$ROOT/.tools"
NODE_DIR="$TOOLS_DIR/node24"
VERSION_FILE="$ROOT/.node-version"

die() { echo "错误: $*" >&2; exit 1; }

[ -f "$VERSION_FILE" ] || die "缺少 $VERSION_FILE"
NODE_VERSION="$(tr -d ' \r\n' < "$VERSION_FILE")"
[ -n "$NODE_VERSION" ] || die "$VERSION_FILE 为空"

if [ -x "$NODE_DIR/bin/node" ] && [ "$("$NODE_DIR/bin/node" -v 2>/dev/null)" = "v$NODE_VERSION" ]; then
  echo "项目 Node 已准备: $NODE_DIR (v$NODE_VERSION)"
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

command -v tar >/dev/null 2>&1 || die "缺少 tar"
command -v awk >/dev/null 2>&1 || die "缺少 awk"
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
echo "使用示例: ./scripts/run.sh npm ci"
