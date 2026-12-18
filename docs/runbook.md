# 运行手册

> 当前最小运行时已实现。所有命令都在仓库根目录执行。开发与验收使用独立端口/数据目录；不要把生产/个人凭据放入验收数据。

## 1. 前置条件

- Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`；当前实测 24.22.1。
- npm 可访问 registry（仅安装依赖时需要）。
- 不需要 Go、Python、Docker 或外部数据库。
- 浏览器使用现代 Chrome/Firefox；UI 不依赖 CDN 或前端构建链。

## 2. 安装与启动

```sh
npm install                       # 安装依赖，并在 postinstall 中裁剪 OpenConnector Provider
npm start                         # 默认 http://127.0.0.1:4310，数据目录 data/default
npm run token                     # 在另一个终端查看当前本地运行时 Token
```

浏览器打开 `http://127.0.0.1:4310`，输入 Token 进入控制台。Token 不在标准输出/日志中打印；它保存在 `data/default/settings.json`，请按本地秘密处理。

可用环境变量：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `ANY_CONNECTORS_PORT` | `4310` | 监听端口 |
| `ANY_CONNECTORS_HOST` | `127.0.0.1` | 只允许回环地址 |
| `ANY_CONNECTORS_DATA_DIR` | `data/default` | 数据目录 |
| `ANY_CONNECTORS_PUBLIC_ORIGIN` | `http://127.0.0.1:<port>` | OAuth 回调等的公开地址 |
| `ANY_CONNECTORS_TOKEN` | 自动生成 | 仅在尚无 `settings.json` 时作为初始运行时 Token；之后以设置文件为准，轮换后重启不会被环境变量覆盖 |
| `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK` | 本项目默认开启 | 未设置时允许 Provider 访问 RFC1918/内网地址；显式设为非真值（如 `false`）关闭。回环/链路本地/云元数据始终阻止 |
| `OOMOL_CONNECT_EGRESS_TRUSTED_HOSTS` | 未设置 | 使用 OpenConnector 原语义：逗号分隔的可信主机名，用于企业 VPN 映射到私有/基准地址的 DNS 解析；不改变回环/元数据阻止 |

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
  logs/app.log       # 最小脱敏运行日志
```

- 备份文件包含运行时数据库、Provider 包（含包自带依赖）、设置和主密钥，等同于本机全部凭据；不要放入仓库或共享目录。
- 日志只记录事件、服务/动作、错误码与脱敏字段；不记录请求/响应正文、凭据或 runs。
- 服务只监听回环。本项目默认允许 Provider 访问内网；如需关闭，设置 `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK=false` 并重启。回环/链路本地/云元数据地址始终会被 OpenConnector 拒绝；`127.0.0.1`、`localhost` 和解析到回环的域名不可用。本机服务请使用局域网 IP，或解析到局域网 IP 的自定义域名。

## 4. 备份、恢复、重置与 Token 轮换

控制台「设置」页提供对应按钮，也可用 API（需 `Authorization: Bearer <token>`）：

```sh
curl -sS -X POST http://127.0.0.1:4310/api/backup -H "Authorization: Bearer $TOKEN" -o backup.zip
# 恢复（上传 zip；恢复会校验格式/完整性/settings/master key，失败回滚；API 不再重复确认）
curl -sS -X POST http://127.0.0.1:4310/api/restore -H "Authorization: Bearer $TOKEN" -F file=@backup.zip
# 重置（需明确确认；生成新的 Token 与主密钥）
curl -sS -X POST http://127.0.0.1:4310/api/reset -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"confirm":"RESET"}'
# Token 轮换
curl -sS -X POST http://127.0.0.1:4310/api/agent/token/rotate -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{}'
```

`$TOKEN` 请从本机运行 `npm run token` 获取，不要在命令行历史/文档/验收证据中保存真实 Token。重置只删除当前 `ANY_CONNECTORS_DATA_DIR` 内已知条目，不删除外部数据。

## 5. Provider 包与连接

仓库内置可选包：`github`、`hackernews`、`wecom_bot`、`wecom_mcp`、`zentao`。通过 UI「安装 Provider 包」安装，或调用 API：

```sh
# 安装仓库内置包
curl -sS -X POST http://127.0.0.1:4310/api/packages/install \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"service":"hackernews"}'
# 从本机目录或 zip 安装
curl -sS -X POST http://127.0.0.1:4310/api/packages/install \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"path":"/absolute/path/to/package"}'
curl -sS -X POST http://127.0.0.1:4310/api/packages/install \
  -H "Authorization: Bearer $TOKEN" -F file=@provider-package.zip
```

- 安装后在连接器详情中配置单连接；Provider 声明了 `credentialValidation` 时保存前会运行校验，失败不会覆盖已有连接。未声明校验能力的连接允许保存，但控制台会标记“未验证”，不能当作已测试。
- 远端 MCP：UI「添加远端 MCP」或 `POST /api/mcp-services`；支持 no-auth/headers/OAuth；连接后自动发现工具，后续可“测试并同步工具”（`POST /api/connectors/:service/test` / `sync`）。
- 企业微信机器人：安装 `wecom_bot` 包。详情页可直接扫码创建并绑定 API 模式智能机器人（5 分钟有效，扫码结果只读取一次，Secret 不返回浏览器），也可按官网/字段链接手动填写群 webhook 密钥，或选择自定义凭据填写 Bot ID 与 Secret。扫码失败/过期/保存失败时，企业微信中可能已创建机器人，可在企业微信管理端找到后手动填写。
- 企业微信 MCP：安装 `wecom_mcp` 包，按详情页的官网/接入帮助链接填写 MCP URL；内置路径由人工使用真实 URL 验证（上游校验器不接受私有/回环假地址）；通用“添加远端 MCP”路径有自动化测试，也可用于内网企业微信 MCP。
- 禁用包保留连接；卸载包删除包与对应本地连接；远端账号授权不自动撤销。

## 5.1 GitHub OAuth 人工接入验收

1. 安装 `github` Provider 包，打开连接器详情。
2. 在连接方式中选择 OAuth。
3. 在 GitHub 创建 OAuth App，Homepage URL 填本机控制台地址，Authorization callback URL 填详情页显示的 `expectedRedirectUri`（默认 `http://127.0.0.1:4310/oauth/callback`）。
4. 在控制台填写 clientId/clientSecret 并保存 OAuth 客户端配置；secret 不会回显。
5. 点击“开始 OAuth 授权”，打开弹窗中的 Provider 授权页面并完成授权。
6. 回到控制台刷新连接器详情；连接应显示为已连接/OAuth 已授权，并可调试只读动作。

GitHub OAuth 是人工验收门；本地自动化只验证客户端配置保存与授权 URL 生成，不替代真实授权。不要把真实 clientId/clientSecret 写入仓库或验收记录。

## 6. Agent 接入

- MCP：`http://127.0.0.1:4310/mcp`，仅 4 个工具（`list_connectors`、`search_actions`、`get_action_guide`、`execute_action`）；无状态 POST JSON-RPC。
- HTTP：`http://127.0.0.1:4310/v1`；等价能力由 `/v1/connectors`、`/v1/actions/search`、`/v1/actions/:id/guide`、`/v1/actions/:id`（POST）提供。
- OpenAPI：`http://127.0.0.1:4310/openapi.json`（或 `/v1/openapi.json`）。
- 所有 Agent 与 `/api/*` 请求使用同一个 `Authorization: Bearer <token>`。
- 示例：

```sh
curl -sS http://127.0.0.1:4310/v1/connectors -H "Authorization: Bearer $TOKEN"
curl -sS "http://127.0.0.1:4310/v1/actions/search?query=item&limit=2" -H "Authorization: Bearer $TOKEN"
curl -sS -X POST http://127.0.0.1:4310/v1/actions/hackernews.get_item \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"input":{"id":8863}}'
```

## 7. 测试与验收环境

### 7.1 开发、自动化验收与人工验收环境

| 环境 | 代码来源 | 数据目录 | 端口 | 更新方式 |
| --- | --- | --- | --- | --- |
| 开发 | 当前工作区 | `data/default` | 4310 | `npm start` / 手动开发 |
| 自动化验收 | 当前工作区 | `data/acceptance` | 4515 | `npm run verify`（结束后清理） |
| UI 自动化检查 | 当前工作区 | `data/acceptance-ui` | 4516 | `npm run test:ui`（结束后清理） |
| 人工验收 | 提交快照 `<target>/app` | `<target>/data`（默认 `tmp/acceptance/data`） | 4320 | 仅明确要求时 `scripts/acceptance-env.sh deploy` |

人工验收环境默认位于 `tmp/acceptance`，不随开发提交自动更新；开发提交、自动测试和浏览器检查不会触碰它。不要在人工验收环境上运行 `npm test`、`npm run verify` 或 `npm run test:ui`。完整命令见 [acceptance-env.md](acceptance-env.md)。

```sh
bash scripts/acceptance-env.sh deploy --ref main      # 人工验收环境部署/更新（从提交快照）
cd tmp/acceptance && ./acceptance-env.sh token         # 该环境 Token
./acceptance-env.sh status
./acceptance-env.sh stop
./acceptance-env.sh reset                              # 只清理该环境的数据
```

### 7.2 自动化测试与隔离验收

```sh
npm test                                  # 离线自动化测试（共 25 个用例）
ANY_CONNECTORS_NETWORK_TESTS=1 npm test   # 额外执行未修改 Hacker News 外网动作
npm run check                             # Markdown 相对链接 + ticket 状态
npm run verify                            # 测试 + 文档检查 + 独立验收环境
npm run test:ui                           # 可选：无头 Chrome UI 检查（需要 playwright-core）
```

`npm run verify` 启动 `data/acceptance`、端口 `4515` 的独立进程，检查健康、鉴权、包安装、Agent 搜索和 MCP 4 元工具；完成后停止进程并删除验收数据。它不读取/覆盖 `data/default` 与人工验收环境。`npm run test:ui` 使用 `data/acceptance-ui` 与端口 `4516`，截图输出到 `data/acceptance-ui-result.png`；需要本机 Chrome 与 `playwright-core`，不满足时脚本明确跳过。

测试/验收不打印 Token；不要把真实凭据放入测试数据。真实企业微信扫码、真实禅道、真实企业微信 MCP、真实 GitHub OAuth 尚未在自动化中验证，见 [验收记录](acceptance-record.md)。

## 8. 排障

- 启动失败：确认 Node 版本、端口是否被占用、数据目录是否可写；查看 `logs/app.log`（脱敏）。
- 401：运行 `npm run token` 重新获取 Token；Token 轮换后旧值立即失效。
- 连接保存失败：检查 Provider 的 URL/Token/权限；禅道可先直接验证 `projects_list` 所需 REST 权限；错误只显示脱敏状态。
- 禅道/内网 MCP 连接失败：确认服务监听在内网地址/主机名而非回环（默认可访问内网；若显式设置了 `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK=false` 请移除），且 DNS 解析结果是局域网地址；OpenConnector 仍会阻止 `127.0.0.1` 和解析到回环的域名。企业微信内置 `wecom_mcp` 的校验器不接受私有/回环地址，内网测试请改用自定义 MCP 服务。
- 内置 Provider 不可安装：默认构建只保留 GitHub、Hacker News、企业微信机器人、企业微信 MCP 四个内置 Provider；其他 Provider 需要先扩展裁剪列表与可选包，不在当前范围。
- 日志：`GET /api/logs`、`DELETE /api/logs` 或设置页；不提供 runs/审计/回放。
