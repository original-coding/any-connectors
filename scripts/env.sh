#!/usr/bin/env bash
# 由项目脚本 source：把仓库 Node 放到 PATH 前面。
_any_connectors_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
_any_connectors_node_dir="$_any_connectors_root/.tools/node24"
if [ -x "$_any_connectors_node_dir/bin/node" ]; then
  case ":$PATH:" in
    *":$_any_connectors_node_dir/bin:"*) ;;
    *) PATH="$_any_connectors_node_dir/bin:$PATH" ;;
  esac
  export PATH
fi
if [ -z "${npm_config_cache:-}" ]; then
  npm_config_cache="$_any_connectors_root/tmp/npm-cache"
  export npm_config_cache
fi
mkdir -p "$npm_config_cache" 2>/dev/null || true
unset _any_connectors_root _any_connectors_node_dir
