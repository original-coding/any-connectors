#!/usr/bin/env bash
# Any Connectors 人工验收环境：独立部署、独立端口/数据目录、不随开发提交自动更新。
# 默认部署目录：仓库 tmp/acceptance；默认端口：4320。
# 开发/自动化验收仍使用仓库工作区、data/default 与 4515/4516；本脚本只管理人工验收环境。
set -euo pipefail

SCRIPT_PATH="${BASH_SOURCE[0]}"
SCRIPT_DIR="$(cd "$(dirname "$SCRIPT_PATH")" && pwd -P)"
IN_TARGET=0
SELF_TARGET=""
ROOT=""
DEFAULT_TARGET=""

if [ -f "$SCRIPT_DIR/deploy.env" ] && [ -d "$SCRIPT_DIR/app" ]; then
  IN_TARGET=1
  SELF_TARGET="$SCRIPT_DIR"
else
  ROOT="$(cd "$SCRIPT_DIR/.." && pwd -P)"
  DEFAULT_TARGET="$ROOT/tmp/acceptance"
fi

NODE_BIN="${ANY_CONNECTORS_NODE:-node}"
TARGET_ARG="${ANY_CONNECTORS_ACCEPTANCE_DIR:-}"
TARGET_POS=""
REF="main"
PORT_OVERRIDE=""
FORCE=0
LINES=100
COMMAND="${1:-help}"
if [ "$COMMAND" = "--help" ] || [ "$COMMAND" = "-h" ]; then COMMAND="help"; fi
if [ "$#" -gt 0 ]; then shift; fi

die() { echo "错误: $*" >&2; exit 1; }
note() { echo "$*"; }
require_cmd() { command -v "$1" >/dev/null 2>&1 || die "缺少命令: $1"; }
health_ok() {
  curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1
}
# Find the process listening on the acceptance port. This also recognizes a server
# started from another shell/process namespace (for example a managed background job),
# where the recorded PID is local to that namespace.
listener_pid() {
  local pid=""
  if command -v ss >/dev/null 2>&1; then
    pid="$(ss -ltnp 2>/dev/null | grep -E "[:.]$PORT[[:space:]]" | sed -n 's/.*pid=\([0-9][0-9]*\).*/\1/p' | head -n 1 || true)"
  fi
  if [ -z "$pid" ] && command -v lsof >/dev/null 2>&1; then
    pid="$(lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null | head -n 1 || true)"
  fi
  if [ -z "$pid" ] && command -v fuser >/dev/null 2>&1; then
    pid="$(fuser "$PORT/tcp" 2>/dev/null | tr -s ' ' '\n' | grep -E '^[0-9]+$' | head -n 1 || true)"
  fi
  [[ "$pid" =~ ^[0-9]+$ ]] && printf '%s\n' "$pid"
}
is_running() {
  # Health is the source of truth: a PID file can be stale or belong to another
  # process namespace, while the listening service is unambiguous.
  health_ok
}
# A PID file entry is only trusted when it points to this app's server, not to an
# unrelated process that reused the same number (for example the shell itself in
# a sandboxed PID namespace).
is_server_pid() {
  local pid="$1"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  [ "$pid" != "$$" ] || return 1
  if [ -r "/proc/$pid/cmdline" ]; then
    tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -q 'src/server\.js' || return 1
    return 0
  fi
  kill -0 "$pid" 2>/dev/null
}
validate_port() {
  [[ "$PORT" =~ ^[0-9]+$ ]] || die "端口必须是数字。"
  [ "$PORT" -ge 1024 ] && [ "$PORT" -le 65535 ] || die "端口必须在 1024-65535 之间。"
  case "$PORT" in
    4310) die "人工验收端口不能使用开发默认端口 4310。" ;;
    4330) die "人工验收端口不能使用 Linux 生产默认端口 4330。" ;;
    4331) die "人工验收端口不能使用 Windows 生产默认端口 4331。" ;;
    4515|4516) die "人工验收端口不能使用自动化验收端口 4515/4516。" ;;
  esac
}
node_compatible() {
  local bin="$1"
  [ -n "$bin" ] || return 1
  command -v "$bin" >/dev/null 2>&1 || [ -x "$bin" ] || return 1
  "$bin" -e 'const [major,minor]=process.versions.node.split(".").map(Number); const ok=(major===22&&minor>=23)||(major===24&&minor>=22)||major>=26; process.exit(ok?0:1)' >/dev/null 2>&1
}
check_node() {
  require_cmd "$NODE_BIN"
  node_compatible "$NODE_BIN" \
    || die "Node.js 版本不满足要求：需要 22.23.4+/24.22.1+/26.12.1+。可用 ANY_CONNECTORS_NODE 指定 Node 路径。"
}
detect_node() {
  local candidate
  if [ -n "${ANY_CONNECTORS_NODE:-}" ]; then
    candidate="$(command -v "$ANY_CONNECTORS_NODE" 2>/dev/null || echo "$ANY_CONNECTORS_NODE")"
    node_compatible "$candidate" || die "ANY_CONNECTORS_NODE 指定的 Node 不满足版本要求: $candidate"
    NODE_BIN="$candidate"
    return 0
  fi
  if [ -n "${ROOT:-}" ] && [ -x "$ROOT/.tools/node24/bin/node" ] && node_compatible "$ROOT/.tools/node24/bin/node"; then
    NODE_BIN="$ROOT/.tools/node24/bin/node"
    return 0
  fi
  if node_compatible node; then NODE_BIN="$(command -v node)"; return 0; fi
  local candidates=()
  if [ -n "${ROOT:-}" ]; then candidates+=("$ROOT"/.tools/node*/bin/node); fi
  candidates+=("$SCRIPT_DIR"/../../.tools/node*/bin/node)
  candidates+=("${HOME:-}"/.nvm/versions/node/*/bin/node)
  for candidate in "${candidates[@]}"; do
    [ -x "$candidate" ] || continue
    if node_compatible "$candidate"; then NODE_BIN="$candidate"; return 0; fi
  done
  die "Node.js 版本不满足要求：需要 22.23.4+/24.22.1+/26.12.1+。先执行 bash scripts/setup-env.sh，或用 ANY_CONNECTORS_NODE 指定 Node 路径。"
}
select_node() {
  if [ -n "${ANY_CONNECTORS_NODE:-}" ]; then
    detect_node
    return 0
  fi
  if [ -n "${DEPLOY_NODE:-}" ] && node_compatible "$DEPLOY_NODE"; then
    NODE_BIN="$DEPLOY_NODE"
    return 0
  fi
  detect_node
}
resolve_target() {
  local candidate="$1"
  [ -n "$candidate" ] || die "需要 --dir <目录>。"
  local parent base
  parent="$(dirname "$candidate")"
  base="$(basename "$candidate")"
  mkdir -p "$parent"
  TARGET="$(cd "$parent" && pwd -P)/$base"
}
load_target() {
  [ -d "$TARGET" ] || die "人工验收环境不存在: $TARGET"
  [ -f "$TARGET/deploy.env" ] || die "目标不是人工验收环境: $TARGET"
  APP_DIR="$TARGET/app"
  DATA_DIR="$TARGET/data"
  PORT=""
  DEPLOY_REF=""
  DEPLOY_COMMIT=""
  DEPLOY_NODE=""
  while IFS='=' read -r key value; do
    case "$key" in
      DEPLOY_APP) APP_DIR="$value" ;;
      DEPLOY_PORT) PORT="$value" ;;
      DEPLOY_REF) DEPLOY_REF="$value" ;;
      DEPLOY_COMMIT) DEPLOY_COMMIT="$value" ;;
      DEPLOY_NODE) DEPLOY_NODE="$value" ;;
    esac
  done < "$TARGET/deploy.env"
  [ -n "$PORT" ] || die "deploy.env 缺少 DEPLOY_PORT。"
  [ -n "$APP_DIR" ] || die "deploy.env 缺少 DEPLOY_APP。"
}
stop_running() {
  local pids=""
  local pid
  if [ -f "$TARGET/server.pid" ]; then
    pid="$(cat "$TARGET/server.pid" 2>/dev/null || true)"
    if is_server_pid "$pid"; then pids="$pids $pid"; fi
  fi
  pid="$(listener_pid || true)"
  if [ -n "$pid" ] && [ "$pid" != "$$" ]; then pids="$pids $pid"; fi
  if [ -z "${pids// /}" ]; then
    rm -f "$TARGET/server.pid"
    return 0
  fi
  # shellcheck disable=SC2086
  kill $pids 2>/dev/null || true
  for _ in $(seq 1 50); do
    health_ok || break
    sleep 0.1
  done
  if health_ok; then
    # shellcheck disable=SC2086
    kill -9 $pids 2>/dev/null || true
    for _ in $(seq 1 20); do
      health_ok || break
      sleep 0.1
    done
  fi
  rm -f "$TARGET/server.pid"
}
start_target() {
  [ -f "$APP_DIR/src/server.js" ] || die "未找到应用快照: $APP_DIR"
  check_node
  if is_running; then
    local running_pid
    running_pid="$(listener_pid || true)"
    [ -n "$running_pid" ] || running_pid="$(cat "$TARGET/server.pid" 2>/dev/null || echo '?')"
    note "人工验收环境已在运行，PID $running_pid。"
    return 0
  fi
  mkdir -p "$DATA_DIR" "$TARGET/logs"
  (
    cd "$APP_DIR"
    nohup env -u ANY_CONNECTORS_TOKEN \
      ANY_CONNECTORS_DATA_DIR="$DATA_DIR" \
      ANY_CONNECTORS_PORT="$PORT" \
      ANY_CONNECTORS_HOST="127.0.0.1" \
      ANY_CONNECTORS_PUBLIC_ORIGIN="http://127.0.0.1:$PORT" \
      "$NODE_BIN" src/server.js >"$TARGET/logs/server.log" 2>&1 &
    echo $! >"$TARGET/server.pid"
  )
  for _ in $(seq 1 100); do
    if health_ok; then
      note "人工验收环境已启动: http://127.0.0.1:$PORT/"
      return 0
    fi
    local started_pid
    started_pid="$(cat "$TARGET/server.pid" 2>/dev/null || true)"
    if ! [[ "$started_pid" =~ ^[0-9]+$ ]] || ! kill -0 "$started_pid" 2>/dev/null; then break; fi
    sleep 0.2
  done
  note "启动失败；最近日志："
  tail -n 20 "$TARGET/logs/server.log" 2>/dev/null || true
  exit 1
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --dir) [ "$#" -ge 2 ] || die "--dir 缺少参数"; TARGET_ARG="$2"; shift 2 ;;
    --ref) [ "$#" -ge 2 ] || die "--ref 缺少参数"; REF="$2"; shift 2 ;;
    --port) [ "$#" -ge 2 ] || die "--port 缺少参数"; PORT_OVERRIDE="$2"; shift 2 ;;
    --force) FORCE=1; shift ;;
    --lines) [ "$#" -ge 2 ] || die "--lines 缺少参数"; LINES="$2"; shift 2 ;;
    -h|--help) COMMAND="help"; shift ;;
    --*) die "未知选项: $1" ;;
    *)
      [ -z "$TARGET_POS" ] || die "多余的参数: $1"
      TARGET_POS="$1"; shift ;;
  esac
done
[ -z "$TARGET_POS" ] || TARGET_ARG="$TARGET_POS"

print_help() {
  local current=""
  if [ -n "${TARGET:-}" ] && [ -f "$TARGET/deploy.env" ]; then
    current="当前部署目录: $TARGET"
  fi
  cat <<HELP
Any Connectors 人工验收环境 — 独立部署与管理

用法:
  ./acceptance-env.sh <命令> [选项]          # 在部署目录内（自动读取本目录 deploy.env）
  bash scripts/acceptance-env.sh <命令> [选项]  # 在开发仓库内管理

人工验收环境默认:
  部署目录:   ${DEFAULT_TARGET:-$(dirname "${SELF_TARGET:-$PWD}")}
  访问地址:   ${PORT:+http://127.0.0.1:$PORT/}${PORT:-（读取 deploy.env）}
  数据目录:   ${DATA_DIR:-（读取 deploy.env）}
  ${current}
  隔离:       独立代码快照、独立数据目录与端口；默认端口 4320；不随开发提交自动更新
  开发/自动化/生产: 开发 data/default:4310；自动化验收 data/acceptance:4515、data/acceptance-ui:4516；生产部署 Linux 4330、Windows 4331

命令:
  deploy       从提交快照创建/更新人工验收环境（默认 tmp/acceptance，端口 4320）
                 --dir <目录>   目标目录（仓库 tmp/ 下或仓库外）
                 --ref <ref>    提交/分支/标签，默认 main（只含已提交内容）
                 --port <端口>  人工验收端口，默认 4320
                 --force        目标目录非空且不是本工具部署时允许覆盖
  status       检查进程与健康状态
  start        启动人工验收环境（不重置数据）
  stop         停止人工验收环境
  reset        停止并删除数据目录（下次启动生成新 Token/主密钥）
  token        输出当前运行时 Token（仅本机终端使用）
  info         输出访问地址、版本、端口与数据目录
  logs         输出服务日志（--lines <n>，默认 100）
  help         显示本帮助

示例:
  bash scripts/acceptance-env.sh deploy                 # 默认 tmp/acceptance，端口 4320
  bash scripts/acceptance-env.sh deploy --ref main      # 从 main 已提交快照部署
  cd tmp/acceptance && ./acceptance-env.sh status
  ./acceptance-env.sh token
  ./acceptance-env.sh reset

注意:
  - 人工验收环境只在明确要求时创建、启动、更新或重置。
  - deploy 默认从 main 的已提交快照部署；当前开发分支可用 --ref 指定。
  - 重部署会停止旧进程并重置人工验收数据；不会触碰开发 data/default 或自动化验收目录。
  - 回环地址（127.0.0.1）始终被 Provider SSRF 保护阻止；本机服务请使用局域网 IP 或解析到局域网 IP 的域名。
HELP
}

case "$COMMAND" in
  help) print_help; exit 0 ;;
esac

if [ "$COMMAND" = "deploy" ]; then
  [ "$IN_TARGET" -eq 0 ] || die "deploy 请在开发仓库执行。"
  resolve_target "${TARGET_ARG:-$DEFAULT_TARGET}"
  ROOT_REAL="$(cd "$ROOT" && pwd -P)"
  case "$TARGET/" in
    "$ROOT_REAL"/tmp/*) ;;
    "$ROOT_REAL"/*) die "人工验收环境只能位于仓库 tmp/ 下（例如 tmp/acceptance）或仓库外。" ;;
  esac
  [ "$TARGET" != "$ROOT_REAL" ] || die "目标目录不能是开发仓库本身。"
  [ "$TARGET" != "$ROOT_REAL/tmp" ] || die "目标目录不能是仓库 tmp/ 本身。"
  PORT="${PORT_OVERRIDE:-4320}"
  validate_port
  [ -z "$PORT_OVERRIDE" ] || PORT="$PORT_OVERRIDE"
  require_cmd git
  require_cmd npm
  require_cmd curl
  detect_node
  PATH="$(dirname "$NODE_BIN"):$PATH"
  export PATH
  COMMIT="$(git -C "$ROOT" rev-parse --verify "$REF^{commit}" 2>/dev/null)" || die "无法解析 git ref: $REF"
  if [ -f "$TARGET/deploy.env" ] && [ -d "$TARGET/app" ]; then
    load_target
    stop_running
  elif [ -e "$TARGET" ] && [ -n "$(ls -A "$TARGET" 2>/dev/null)" ]; then
    [ "$FORCE" -eq 1 ] || die "目标目录非空且不是本工具部署；使用 --force 覆盖。"
    rm -rf "$TARGET"
  fi
  rm -rf "$TARGET/data"
  mkdir -p "$TARGET" "$TARGET/logs" "$TARGET/data"
  rm -rf "$TARGET/app"
  mkdir -p "$TARGET/app"
  git -C "$ROOT" archive --format=tar "$COMMIT" | tar -x -C "$TARGET/app"
  ( cd "$TARGET/app" && npm_config_cache="$TARGET/.npm-cache" npm ci --no-audit --no-fund )
  cat > "$TARGET/deploy.env" <<ENV
DEPLOY_FORMAT=1
DEPLOY_DIR=$TARGET
DEPLOY_APP=$TARGET/app
DEPLOY_PORT=$PORT
DEPLOY_REF=$REF
DEPLOY_COMMIT=$COMMIT
DEPLOY_NODE=$NODE_BIN
ENV
  cp "$ROOT/scripts/acceptance-env.sh" "$TARGET/acceptance-env.sh"
  chmod 0755 "$TARGET/acceptance-env.sh"
  SHORT="${COMMIT:0:8}"
  cat > "$TARGET/DEPLOY-INFO.md" <<INFO
# Any Connectors 人工验收环境

> 由 \`scripts/acceptance-env.sh deploy\` 生成；目标目录自包含，运行的是提交快照，不会随开发提交自动更新。

- 访问地址：\`http://127.0.0.1:$PORT/\`
- 代码快照：\`$REF@$SHORT\`
- 部署目录：\`$TARGET\`（\`app/\` 代码，\`data/\` 独立数据，\`logs/\` 日志）
- 开发/自动化/生产环境：开发 \`data/default\` 端口 \`4310\`；自动验收 \`data/acceptance\` 端口 \`4515\`、\`data/acceptance-ui\` 端口 \`4516\`；生产部署 Linux 端口 \`4330\`、Windows 端口 \`4331\`
- 获取 Token：\`cd $TARGET && ./acceptance-env.sh token\`
- 仅明确要求时创建、启动、更新或重置；重部署会重置本人工验收数据。

\`\`\`bash
cd $TARGET
./acceptance-env.sh status
./acceptance-env.sh token
./acceptance-env.sh logs --lines 100
./acceptance-env.sh stop
\`\`\`
INFO
  chmod 0644 "$TARGET/DEPLOY-INFO.md"
  APP_DIR="$TARGET/app"
  DATA_DIR="$TARGET/data"
  start_target
  note "人工验收环境部署完成: $TARGET ($REF@$SHORT)"
  note "访问: http://127.0.0.1:$PORT/"
  note "Token: cd $TARGET && ./acceptance-env.sh token"
  exit 0
fi

# 非 deploy 命令需要定位已有部署。
TARGET="${TARGET_ARG:-$SELF_TARGET}"
resolve_target "$TARGET"
load_target
select_node
PORT="${PORT_OVERRIDE:-$PORT}"
validate_port
TARGET_DATA="$DATA_DIR"

case "$COMMAND" in
  status)
    if is_running; then
      status_pid="$(listener_pid || true)"
      [ -n "$status_pid" ] || status_pid="$(cat "$TARGET/server.pid" 2>/dev/null || echo '?')"
      note "运行中 (PID $status_pid): http://127.0.0.1:$PORT/"
      note "健康检查: 通过"
    else
      note "已停止: http://127.0.0.1:$PORT/（数据目录 $DATA_DIR）"
    fi
    note "版本: ${DEPLOY_REF:-未知}@${DEPLOY_COMMIT:0:8}"
    ;;
  start) start_target ;;
  stop) stop_running; note "人工验收环境已停止。" ;;
  reset) stop_running; rm -rf "$DATA_DIR"; mkdir -p "$DATA_DIR"; note "人工验收数据已清空；下次启动会生成新的 Token 与主密钥。" ;;
  token)
    [ -f "$DATA_DIR/settings.json" ] || die "尚未启动或数据目录为空；请先 start。"
    check_node
    "$NODE_BIN" -e 'const fs=require("node:fs");const s=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));if(typeof s.runtimeToken!=="string")process.exit(1);process.stdout.write(s.runtimeToken+"\n")' "$DATA_DIR/settings.json"
    ;;
  info)
    note "访问地址: http://127.0.0.1:$PORT/"
    note "部署目录: $TARGET"
    note "数据目录: $DATA_DIR"
    note "版本: ${DEPLOY_REF:-未知}@${DEPLOY_COMMIT:0:8}"
    note "Token: 运行 $TARGET/acceptance-env.sh token"
    ;;
  logs) [ -f "$TARGET/logs/server.log" ] || die "尚无日志。"; tail -n "$LINES" "$TARGET/logs/server.log" ;;
  *) die "未知命令: $COMMAND；运行 --help 查看命令。" ;;
esac
