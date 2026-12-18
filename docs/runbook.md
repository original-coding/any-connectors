# 运行手册

> 启动、配置、Provider 包人工分发、Agent 接入与验收环境。产品行为见 [functional-design.md](functional-design.md)，实现路线见 [implementation-plan.md](implementation-plan.md)。

## 1. 前置条件

- Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`；本仓库实测 24.22.1。
- npm 可访问 registry（仅安装依赖时需要）。
- 浏览器使用现代 Chrome/Firefox；控制台不依赖 CDN 或前端构建链。

## 2. 安装与启动

```sh
npm install                       # 安装依赖并准备运行时/可选 Provider
npm start                         # 默认 http://127.0.0.1:4310，数据目录 data/default
npm run token                     # 在另一个终端查看当前本地运行时 Token
```

浏览器打开 `http://127.0.0.1:4310`，输入 Token 进入控制台。Token 不在标准输出/日志中打印；保存在 `data/default/settings.json`，按本地秘密处理。

可用环境变量：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `ANY_CONNECTORS_PORT` | `4310` | 监听端口 |
| `ANY_CONNECTORS_HOST` | `127.0.0.1` | 只允许回环地址 |
| `ANY_CONNECTORS_DATA_DIR` | `data/default` | 数据目录 |
| `ANY_CONNECTORS_PUBLIC_ORIGIN` | `http://127.0.0.1:<port>` | OAuth 回调等公开地址 |
| `ANY_CONNECTORS_TOKEN` | 自动生成 | 仅在尚无 `settings.json` 时作为初始运行时 Token；之后以设置文件为准，轮换后重启不会被覆盖 |
| `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK` | 默认开启 | 允许 Provider 访问 RFC1918/内网地址；显式设为非真值（如 `false`）关闭。回环/链路本地/云元数据始终阻止 |
| `OOMOL_CONNECT_EGRESS_TRUSTED_HOSTS` | 未设置 | 逗号分隔可信主机名，用于企业 VPN 映射到私有地址的 DNS 解析；不改变回环/元数据阻止 |

开发示例：

```sh
ANY_CONNECTORS_PORT=4410 ANY_CONNECTORS_DATA_DIR=data/dev npm start
ANY_CONNECTORS_PORT=4410 ANY_CONNECTORS_DATA_DIR=data/dev npm run token
```

## 3. 数据与安全

数据目录结构：

```text
<dataDir>/
  settings.json      # 单一运行时 Token 与设置（0600）
  master.key         # 本地加密主密钥（0600）
  runtime/           # OpenConnector SQLite 与运行时数据
  packages/          # 已安装 Provider 包
  logs/              # 最小脱敏运行日志
```

- 数据目录包含全部本地凭据，等同敏感数据；不要放入仓库或共享目录。
- 日志只记录事件、服务/动作、错误码与脱敏字段；不记录请求/响应正文、凭据或 runs。
- 服务只监听回环。Provider 网络默认允许内网；如需关闭，设置 `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK=false` 并重启。回环/链路本地/云元数据地址始终被 OpenConnector 拒绝；`127.0.0.1`、`localhost` 与解析到回环的域名不可用。本机服务请使用局域网 IP，或解析到局域网 IP 的自定义域名。
- 数据备份：停止服务后复制整个数据目录；恢复：还原数据目录后启动。重置：停止服务后删除数据目录，重新启动会生成新的 Token 与主密钥。
- Token 轮换：控制台「Agent 接入」或 `POST /api/agent/token/rotate`；旧 Token 立即失效。

## 4. Provider 包与人工分发

仓库内置可选包：`github`、`hackernews`、`wecom_bot`、`wecom_mcp`、`zentao`。通过控制台「连接器」→「安装 Provider 包」导入，或调用 API：

```sh
# 安装仓库内置可选包
curl -sS -X POST http://127.0.0.1:4310/api/packages/install \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"service":"hackernews"}'
# 从本机目录或 zip 安装
curl -sS -X POST http://127.0.0.1:4310/api/packages/install \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"path":"/absolute/path/to/package"}'
curl -sS -X POST http://127.0.0.1:4310/api/packages/install \
  -H "Authorization: Bearer $TOKEN" -F file=@provider-package.zip
```

- 安装后在连接器详情配置单连接；Provider 声明了 `credentialValidation` 时保存前运行校验，失败不覆盖已有连接；未声明校验能力的连接允许保存，但控制台标记“未验证”。
- 禁用/启用/卸载：控制台连接器详情，或 `/api/connectors/:service/{enable,disable}`、`DELETE /api/packages/:service`。禁用保留连接；卸载删除包与对应本地连接；远端账号授权不自动撤销。
- 包可以自带 `node_modules`；详见 [Provider 包规范](connector-packages.md)。

### 4.1 连接器接入

- **凭据类**：详情页选择鉴权方式，填写字段并保存；字段说明、官网与帮助链接按 Provider 实际提供展示。
- **OAuth**：在详情页填写 OAuth 客户端配置（`clientId`/`clientSecret` 等）并保存；按页面提示在 Provider 侧登记回调地址（默认 `<publicOrigin>/oauth/callback`）；点击“开始 OAuth 授权”打开授权页，完成后回到控制台刷新连接状态。GitHub OAuth 为人工验证项。
- **企业微信机器人**：详情页可扫码创建并绑定 API 模式智能机器人（二维码 5 分钟有效，扫码结果只读取一次，Secret 不返回浏览器）；也可按官网/字段链接手动填写 webhook 密钥，或选择自定义凭据填写 Bot ID 与 Secret。扫码失败/过期时可回退手动填写。
- **企业微信 MCP**：按详情页的官网/接入帮助链接填写 MCP URL；内置路径使用真实 URL 验证；内网/本地测试可使用「添加远端 MCP」。
- **自定义远端 MCP**：控制台「添加远端 MCP」或 `POST /api/mcp-services`；支持 Streamable HTTP / SSE 与 no-auth/headers/OAuth；保存后自动发现工具，后续可“测试并同步工具”。

## 5. Agent 接入

- **MCP**：`http://127.0.0.1:4310/mcp`，无状态 POST JSON-RPC；4 个工具：`list_apps`、`search_actions`、`get_action_guide`、`execute_action`；`GET /mcp/tools` 可查看工具摘要。
- **HTTP**：`http://127.0.0.1:4310/v1`；包含 `/v1/health`、`/v1/providers`、`/v1/actions`、`/v1/actions/search`、`/v1/actions/:actionId` 等；动作指南见 `/api/actions/:actionId/agent.md`。
- **OpenAPI**：`http://127.0.0.1:4310/openapi.json`。
- 所有 Agent 与 `/api/*` 请求使用同一个 `Authorization: Bearer <token>`。
- 发现顺序：`list_apps` 找连接器 → `search_actions` 找工具 → `get_action_guide` 取说明与 schema → `execute_action` 调用。

示例：

```sh
curl -sS http://127.0.0.1:4310/v1/providers -H "Authorization: Bearer $TOKEN"
curl -sS "http://127.0.0.1:4310/v1/actions/search?query=item&limit=2" -H "Authorization: Bearer $TOKEN"
curl -sS -X POST http://127.0.0.1:4310/v1/actions/hackernews.get_item \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"input":{"id":8863}}'
curl -sS http://127.0.0.1:4310/api/actions/hackernews.get_item/agent.md -H "Authorization: Bearer $TOKEN"
```

MCP 工具调用示例（`curl` 直接调用 `/mcp`）：

```sh
curl -sS -X POST http://127.0.0.1:4310/mcp \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

## 6. 测试与验收环境

### 6.1 开发、自动化验收与人工验收环境

| 环境 | 代码来源 | 数据目录 | 端口 | 更新方式 |
| --- | --- | --- | --- | --- |
| 开发 | 当前工作区 | `data/default` | 4310 | `npm start` / 手动开发 |
| 自动化验收 | 当前工作区 | `data/acceptance` | 4515 | `npm run verify`（结束后清理） |
| UI 自动化检查 | 当前工作区 | `data/acceptance-ui` | 4516 | `npm run test:ui`（结束后清理） |
| 人工验收 | 提交快照 `<target>/app` | `<target>/data`（默认 `tmp/acceptance/data`） | 4320 | 仅明确要求时 `scripts/acceptance-env.sh deploy` |

人工验收环境默认位于 `tmp/acceptance`，不随开发提交自动更新；开发提交、自动测试与浏览器检查不会触碰它。完整规则见 [acceptance-env.md](acceptance-env.md)。

```sh
bash scripts/acceptance-env.sh deploy --ref main      # 人工验收环境部署/更新（从提交快照）
cd tmp/acceptance && ./acceptance-env.sh token         # 该环境 Token
./acceptance-env.sh status
./acceptance-env.sh stop
./acceptance-env.sh reset                              # 只清理该环境的数据
```

### 6.2 自动化测试与验收

```sh
npm test                                  # 离线自动化测试
ANY_CONNECTORS_NETWORK_TESTS=1 npm test   # 额外执行未修改 Hacker News 外网动作
npm run check                             # 文档相对链接检查
npm run verify                            # 测试 + 文档检查 + 独立验收环境
npm run test:ui                           # 无头 Chrome UI 检查（需要 playwright-core）
```

`npm run verify` 运行测试、文档检查、独立验收环境（`data/acceptance`、端口 `4515`）与无头 UI 检查；完成后清理自动化验收数据，不读取/覆盖 `data/default` 与人工验收环境。UI 检查使用 `data/acceptance-ui` 与端口 `4516`；缺少本机 Chrome 与 `playwright-core` 时明确跳过。

测试/验收不打印 Token；不要把真实凭据放入测试数据。真实 GitHub OAuth、真实企业微信（扫码、MCP URL）、真实禅道 21.7.9 属于人工验证项，自动化使用假服务。

## 7. 排障

- 启动失败：确认 Node 版本、端口是否被占用、数据目录是否可写；查看 `<dataDir>/logs/app.log`（脱敏）。
- 401：运行 `npm run token` 重新获取 Token；Token 轮换后旧值立即失效。
- 连接保存失败：检查 Provider 的 URL/Token/权限；错误只显示脱敏状态；禅道可先确认 `projects_list` 所需 REST 权限。
- 禅道/内网 MCP 连接失败：确认服务监听在内网地址/主机名而非回环（默认可访问内网；若显式设置了 `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK=false` 请移除），且 DNS 解析为局域网地址；OpenConnector 始终阻止 `127.0.0.1` 与解析到回环的域名。企业微信内置 `wecom_mcp` 校验器不接受私有/回环地址，内网测试使用自定义 MCP 服务。
- 内置 Provider 不可安装：默认构建只保留 GitHub、Hacker News、企业微信机器人、企业微信 MCP 四个内置可选 Provider；自定义 Provider 通过目录/zip 人工导入。
- 数据：重置时停止服务并删除数据目录；备份/恢复按第 3 节复制/还原数据目录。
