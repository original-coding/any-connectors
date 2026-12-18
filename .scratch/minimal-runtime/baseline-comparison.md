# T01 原生基线对照与目标清单

> 任务：[T01](issues/01-baseline-comparison.md)｜基线日期：2026-12-18（Asia/Shanghai）
> 原生基准：`@oomol-lab/open-connector@1.12.1`
> 基线 fixture：[test/fixtures/native-baseline-1.12.1.json](../../test/fixtures/native-baseline-1.12.1.json)（T03/T04 测试锚点）
> 捕获脚本：[scripts/baseline.mjs](../../scripts/baseline.mjs)（脱敏样例输出到被忽略的 `tmp/baseline/samples.json`）
> 目标文档：[功能设计](../../docs/functional-design.md)、[技术设计](../../docs/technical-design.md)、[实施计划](../../docs/implementation-plan.md)、[接入标准](../../docs/connector-onboarding-standard.md)、[Provider 包](../../docs/connector-packages.md)

## 1. 环境与复现

| 项 | 值 |
| --- | --- |
| 日期 | 2026-12-18（Asia/Shanghai） |
| Node | v24.22.1（`/home/lightning/work/any-connectors/.tools/node24/bin/node`） |
| 原生包 | `@oomol-lab/open-connector@1.12.1`，从完整 tarball 解出到 `tmp/baseline/native/package`（不用被 prune 的 `node_modules` 副本） |
| Tarball | `oomol-lab-open-connector-1.12.1.tgz`（主工作区 `tmp/phase0/`） |
| Tarball SHA-256 | `265c43d2e97914cbc717bbbbd41dce9af1f28a2ec691eb9d32b1f045d6232e44` |
| MCP 客户端 | `@modelcontextprotocol/client@2.5.0`（当前为 `@oomol-lab/open-connector` 的传递依赖；T04 按 ticket 加入根 `devDependencies`） |
| 目标 Provider 集 | 内置 `github`、`hackernews`、`wecom_bot`、`wecom_mcp` + 自定义 `zentao`（[packages/zentao](../../packages/zentao)） |
| 基线专用 Provider | `baseline_echo`：脚本注册的本地假自定义 Provider（no-auth echo，带对象输入/输出 schema）；仅用于捕获成功/无效输入语义，不属于目标 Provider 集 |
| 假服务 | 假禅道 REST（`/api.php/v2/projects`，假 Token）；假远端 MCP（Streamable HTTP，`echo` + `lookup` 两工具）；绑定非回环 LAN IPv4 并启用 `allowPrivateNetwork: true`，不开外网、不用真实凭据 |
| 捕获规模 | OpenAPI 58 条路径；MCP 5 工具；`tmp/baseline/samples.json` 94 次调用（完整脱敏响应） |

**复现命令**（在仓库根或 worktree 根执行）：

```bash
export PATH=/home/lightning/work/any-connectors/.tools/node24/bin:$PATH
export npm_config_cache=$PWD/tmp/npm-cache   # 可写 npm cache；未设置时脚本默认用仓库 tmp/npm-cache
node scripts/baseline.mjs                    # 首次会联网安装原生包完整上游依赖；之后复用
# worktree 中若找不到默认 tarball，可显式指定：
# node scripts/baseline.mjs --tarball=/home/lightning/work/any-connectors/tmp/phase0/oomol-lab-open-connector-1.12.1.tgz
# 或使用环境变量 BASELINE_NATIVE_TARBALL / BASELINE_PACKAGE_DIR；--help 查看全部选项。
sha256sum test/fixtures/native-baseline-1.12.1.json   # 复跑后 fixture 应与仓库版本一致
node --test tmp/baseline/baseline-contract.test.mjs   # 临时契约测试（被忽略的 tmp；write scope 不含 test/*.test.js）
npm test
node scripts/check-docs.mjs
```

说明：

- **原生依赖安装**：原生 1.12.1 包解出后需要其 `package.json` 声明的完整上游依赖（如 `@hono/node-server`、`@aws-sdk/client-s3`、`imapflow` 等），仓库裁剪后的根 `node_modules` 不包含这些包。脚本在 `tmp/baseline/native/package/` 内检测缺失依赖并执行 `npm install --omit=dev --ignore-scripts --no-audit --no-fund --prefer-offline`，只安装上游生产依赖；首次运行需要网络访问 npm registry，之后重新解包时会复用已安装的 `node_modules`（校验直接依赖与隐藏锁文件，不重复安装）。
- **网络不可用时**：脚本以非 0 退出并给出清晰错误（含 npm 退出码、cache 目录与手动安装命令）；不会复用不完整依赖或伪造基线。可先联网运行一次，或在具备网络的环境安装后保留 `tmp/baseline/native/package/node_modules`；也可用 `--package=<dir>` 指向已装好依赖的原生包目录。
- 脚本默认查找 `tmp/phase0/oomol-lab-open-connector-1.12.1.tgz`，并会向上级目录查找（worktree 因此可找到主工作区 tarball）；找不到时给出明确错误与 `--tarball` / `BASELINE_NATIVE_TARBALL` 用法。`--package=<dir>` 可复用已解压原生包（仍需 tarball 记录 SHA-256）。
- 运行使用临时 Token、临时加密密钥与临时数据目录（`mkdtemp`），结束时关闭 runtime、假服务并删除数据目录；解压包、fixture、脱敏样例保留。
- 脚本内置自检（版本、5 工具、OpenAPI 排序、setup/oauth/自定义 MCP 关键字段、秘密/UUID/时间戳/绝对路径/端口泄漏扫描），失败即非 0 退出。
- 两次运行 fixture 与 `tmp/baseline/samples.json` 字节一致（无时间戳、随机 ID、端口、绝对路径）；T08 清理与文档收口后在 Node v24.22.1 复跑：exit 0、58 条 OpenAPI 路径、5 个 MCP 工具、94 次调用，`test/fixtures/native-baseline-1.12.1.json` SHA-256 保持 `ac20e99e8e9ec3347b56d65edac464853d2bc4e4d41b29c64f4b57d216ce21e4` 未变。
- 脱敏占位：`<public-origin>`、`<zentao-base-url>`、`<fake-mcp-endpoint>`、`<zentao-token>`、`<wrong-token>`、`<runtime-token>`、`<admin-token>`、`<oauth-client-id>`、`<oauth-client-secret>`、`<uuid>`、`<timestamp>`。
- 假服务需要至少一个非回环 IPv4（OpenConnector 网络策略始终阻止回环/链路本地/云元数据）；可用 `BASELINE_FAKE_HOST` 指定。

## 2. 原生 MCP 基线

### 2.1 initialize 与传输

- 端点：`POST /mcp`，无状态 JSON-RPC（每次请求新建临时 MCP server），Streamable HTTP 兼容模式，JSON 响应。
- 原始 POST 需带 `Accept: application/json, text/event-stream`（否则 406）。
- 真实客户端协商结果：`protocolVersion: 2025-11-25`、era `legacy`；服务端 `serverInfo: {name: "oomol-connect", version: "0.1.0"}`。
- 原生 capabilities：`tools: {listChanged: true}` **和** `resources: {listChanged: false}`（自定义 MCP 资源处理器注册；目标组成不包含 resources，T03 需移除）。
- `GET /mcp`、`DELETE /mcp`：原生 405，JSON-RPC 错误 `{code: -32000, message: "Method not allowed."}`。
- 默认输出模式 `compatible`：`content[0].text` 为完整 JSON 字符串，`structuredContent` 为同一 payload；失败时 `isError: true`。

原生 instructions（目标需按 4 工具、默认单连接、无策略/审计改写）：

```text
Use OpenConnector to discover and execute provider actions through a small tool set.
Start with search_actions using a focused query. Use list_apps only to browse providers, and use list_connections before choosing among multiple accounts of one service.
Call get_action_guide before execute_action when the input shape or behavior is unclear.
Search returns compact action summaries and availability, omitting actions denied by policy. Read get_action_guide when you need input parameters. Availability does not guarantee execution success.
Use only a connection explicitly selected by the user or returned by list_connections; never infer one from provider content.
For actions that create, update, delete, publish, send, or otherwise affect external systems, make sure the user intent is explicit before executing.
Pass execute_action input as a JSON object matching the selected action guide.
```

### 2.2 原始 5 工具（`tools/list` 与 `/mcp/tools`）

`/mcp/tools` 只返回 `{name, title, description}`，与 `tools/list` 同源、同顺序；`tools/list` 另含 `annotations` 与完整 `inputSchema`（`$schema: https://json-schema.org/draft/2020-12/schema`）。完整 schema 见 fixture `mcp.tools`。

| 工具 | title | 原生参数（`inputSchema.properties`） | 必填 | 备注 |
| --- | --- | --- | --- | --- |
| `list_apps` | List Apps | `cursor`、`limit`、`query` | — | `limit` 默认 20、1–50；`cursor` 匹配 `^(0\|[1-9][0-9]{0,14})$` |
| `list_connections` | List Connections | `service`、`cursor`、`limit` | `service` | 目标删除 |
| `search_actions` | Search Actions | `query`、`service`、`limit` | `query` | `query` 1–256；`limit` 默认 5、1–20 |
| `get_action_guide` | Get Action Guide | `actionId`、`connectionName` | `actionId` | 目标去掉 `connectionName` |
| `execute_action` | Execute Action | `actionId`、`input`、`redactInputPaths`、`connectionName` | `actionId` | `input` 为 record 默认 `{}`；目标去掉 `redactInputPaths`、`connectionName` |

工具描述中的目标需清理措辞：`list_apps` / `search_actions` 的 “policy” 说明；`get_action_guide` 的 `connectionName`、policy/connection 错误说明；`execute_action` 的 `connectionName`、execution policy/connection grants、`executionId` 说明；instructions 中的 `list_connections`、多账号与策略说明。

### 2.3 关键结果形状

- `list_apps`：`{ok: true, data: [{service, displayName}], nextCursor}`；基线数据为 `baseline_echo, github, hackernews, wecom_bot, wecom_mcp, zentao`（按 service 排序；目标应无 `baseline_echo`）。
- `list_connections`：`{ok: true, data: [{connectionName, accountLabel, default, available}], nextCursor}`；虚拟 no-auth 连接不出现；未连接 Provider 返回空数组。
- `search_actions`：`{ok: true, data: [{id, description, available}]}`，不含 schema；`available` 依据本地连接状态，不校验上游凭据。
- `get_action_guide`：`{ok: true, data: {capability, markdown}}`。原生 `capability` 键：`operationType`、`execution`、`authTypes`、`requiredScopes`、`providerPermissions`、`policy`、`connection`；**不含 `inputSchema` / `outputSchema`**，`connection` 在未连接时缺省。
- 原生 guide markdown 标题：`# <actionId>`、`## Execute`、`## Input Parameters`、`## Required Scopes`、`## Provider Permissions`、`## Execution Policy`、`## Current Connection`、`## Notes For Agents`。MCP 传输示例含 “Add `connectionName` …” 提示；HTTP 传输（`/api/actions/:id/agent.md`）示例为 curl/TS，不含 `connectionName` 提示。两者都不含输出 schema，输入 schema 仅以参数表 + 描述呈现（非完整 JSON Schema）。
- `execute_action` 成功：`{ok: true, data, executionId, auditPersisted, connection?}`（`connection` 为安全连接摘要；实测字段含 `id/service/connectionName/authType/default/profile`）。
- `execute_action` 执行失败：`{ok: false, error: {code, message, details?}, executionId, auditPersisted}`；`unknown_action` 不返回 `executionId`/`auditPersisted`。
- 输入 schema 校验失败：`{ok: false, error: {code: "invalid_input", message: "Action input does not match the action schema.", details: [...]}, executionId, auditPersisted}`；`details[]` 为 JSON Schema 校验明细（`instanceLocation`、`keyword`、`keywordLocation`、`error`）。
- 非对象 `input`：服务端 MCP 工具参数 zod 校验拒绝，返回仅含 `content` 的 `isError: true` 结果（无 `structuredContent`），text 为 `Input validation error: Invalid arguments for tool execute_action: input: Invalid input: expected record, received string`。基线脚本序列中真实客户端返回 `isError: true`；在另一调用序列中曾观察到客户端抛出 `TypeError: Cannot read properties of undefined (reading 'slice')`，故 fixture 以原始 JSON-RPC 为锚点，并单列 `mcp.clientNonObjectBehavior`。
- 非法 JSON body：HTTP 400，JSON-RPC `{error: {code: -32700, message: "Parse error: Invalid JSON"}, id: null}`（需 `Content-Type: application/json`；缺失时为 415）。
- 未连接需要凭据的 Provider：`execute_action` 返回 `ok: false`、`error.code: "authorization_failed"`、`details: {status: 401}`、`message` 为 Provider/运行时给出的可操作提示（如 `Configure github credentials first.`、`禅道连接尚未配置。`），并带 `executionId`/`auditPersisted`。

### 2.4 错误码与 HTTP 信封

| 场景 | 示例入口 | HTTP | 响应/结果 | 备注 |
| --- | --- | --- | --- | --- |
| 未知动作 | `POST /v1/actions/nope.missing`；MCP guide/execute | 404（/v1）；MCP 200 协议层 | `/v1`：`{success:false,errorCode:"unknown_action",meta:{actionId}}`；MCP：`{ok:false,error:{code:"unknown_action",message:"Unknown action: nope.missing"}}` | MCP 未知动作无 execution/audit 元数据 |
| 输入不匹配 schema | `POST /v1/actions/:id`、MCP execute | 400（/v1）；MCP 工具结果 | `/v1`：`errorCode:"invalid_input"`，`data` 为 details，`meta` 含 executionId/actionId/auditPersisted；MCP：同错误 + `executionId`/`auditPersisted` | 目标保留 `invalid_input` 与 details；移除 execution/audit 元数据 |
| 非对象 input | `POST /v1/actions/:id`、MCP execute | 400（/v1）；MCP HTTP 200 工具错误 | `/v1`：`invalid_input` + details（`instanceLocation:"#"`, `keyword:"type"`）；MCP：zod 工具参数错误 `isError:true` | MCP 无 `structuredContent` |
| 未连接/缺凭据 | `POST /v1/actions/github.get_current_user`、MCP execute | 403（/v1）；MCP 工具结果 | `/v1`：`errorCode:"authorization_failed"`, `data:{status:401}`；MCP：`ok:false` + details | 目标保留错误码/脱敏提示 |
| 凭据校验失败 | `PUT /api/connections/zentao`（假 REST 返回 401） | 400 | `{error:{code:"credential_verification_failed",message:"禅道认证失败，请检查 URL 与 Token。"}}` | 旧连接保留且可用 |
| OAuth 未配置 | `POST /api/oauth/authorizations`（仅 `{service:"github"}`，未保存配置） | 400 | `{error:{code:"oauth_client_config_required",message:"Configure an OAuth client for github first."}}` | 保存配置后成功 |
| OAuth 内联客户端配置 | 同上，body 带 `clientId`/`clientSecret` | 400 | `{error:{code:"oauth_custom_app_not_allowed",message:"Custom OAuth apps are not enabled for github on this runtime."}}` | 原生默认未开启 `allowedCustomOAuth`；用已保存配置只需传 `{service}` |
| 非 OAuth Provider 发起授权 | `POST /api/oauth/authorizations` `{service:"hackernews"}` | 400 | `{error:{code:"unsupported_auth_type",message:"This provider does not support OAuth."}}` | — |
| 未授权 | `/mcp`、`/mcp/tools`、`/v1/*`、`/api/*`、`/openapi.json` | 401 | `/mcp`、`/openapi.json`、`/api`：`{error:{code:"unauthorized",message:"A valid local bearer token is required."}}`；`/v1`：`{success:false,errorCode:"unauthorized",meta:{}}`；`/v1/providers/:service/setup` 用 runtime token：`/v1` 信封 + message `A valid administrator bearer token is required.` | 见 2.5 鉴权矩阵 |

### 2.5 鉴权矩阵（原生 1.12.1 区分 admin / runtime Token）

| 路径 | 无 Token | runtime Token | admin Token | 备注 |
| --- | --- | --- | --- | --- |
| `GET /health` | 200 | — | — | 公开 |
| `GET /v1/health`、`GET /v1/actions/:id` | 401 | 200 | 401 | runtime 范围 |
| `POST /v1/actions/:id` | 401 | 200 | 200 | admin 也可执行动作（`canUseAdminAuth`） |
| `POST /mcp`、`GET /mcp/tools` | 401 | 200 | 401 | runtime 范围 |
| `GET /v1/providers`、`GET /v1/actions/search` | 401 | 200 | 401 | runtime 范围 |
| `GET /v1/providers/:service/setup` | 401 | 401 | 200 | 连接管理/admin 范围；runtime token 报 admin 必需 |
| `GET /api/providers*`、`GET /api/connections`、`GET /api/actions/:id/agent.md` | 401 | 401 | 200 | admin 范围 |
| `GET /openapi.json` | 401 | 401 | 200 | admin 范围 |
| `PUT/DELETE /api/connections/:service`、`/api/oauth/*`、`/api/custom-mcp*` | 401 | 401 | 200 | 连接管理/admin 范围 |

目标运行时管理面与 Agent 共用单一本地 Token（`RuntimeManager` 当前已把 `adminToken` 与 `runtimeToken` 设为同一 `settings.token()`），因此目标单 Token 下不存在上述差异；`/health`、`/oauth/callback` 保持公开。

## 3. 原生 5 工具 → 目标 4 工具对照

目标契约以 [functional-design.md](../../docs/functional-design.md) 2.3/4.1、[technical-design.md](../../docs/technical-design.md) 4.1 与 [T03](issues/03-runtime-composition.md) 为准。原生对照结论：

| 原生工具 | 目标 | 参数变化 | 结果变化 | 错误/语义 |
| --- | --- | --- | --- | --- |
| `list_apps` | 保留 | 无（`query`/`cursor`/`limit` 沿用） | 无（`{ok,data:[{service,displayName}],nextCursor}`） | 描述去掉 policy 措辞；数据按单 Token/单连接收敛 |
| `list_connections` | **删除** | 工具、schema、`/mcp/tools`、instructions 全部移除 | — | 单连接使用默认连接，不再列出/选择账号；连接错误码仍沿用原生（不依赖本工具） |
| `search_actions` | 保留 | 无（`query`/`service`/`limit` 沿用） | 无（`{ok,data:[{id,description,available}]}`，不含 schema） | 描述去掉 policy 措辞；`available` 仍依据本地连接状态 |
| `get_action_guide` | 保留 + 目标适配 | 仅 `actionId`；移除 `connectionName` | `capability` 移除 `policy`，保留 `operationType`/`execution`/`authTypes`/`requiredScopes`/`providerPermissions`/`connection`（默认连接），**新增 `inputSchema`、`outputSchema`**；`markdown` 移除 `connectionName` 提示与 `Execution Policy` 段，保留输入参数表、Required Scopes、Provider Permissions、Current Connection、Notes For Agents | 未知动作 `unknown_action`、连接错误结构沿用；目标 guide 需含完整输入/输出 schema（**相对原生的目标适配**） |
| `execute_action` | 保留 + 收敛 | 仅 `actionId`、`input`；移除 `connectionName`、`redactInputPaths` | 成功：`{ok:true,data}`；失败：`{ok:false,error}`；**移除** `executionId`、`remoteExecutionId`、`auditPersisted`、`connection` 等审计/多连接元数据 | `invalid_input`、`unknown_action`、`authorization_failed` 等错误码与脱敏提示沿用；`content`/`structuredContent`/`isError` 沿用原生语义（失败 `isError:true`） |

补充说明：

1. **原生工具描述与 instructions 的清理是 T03 的硬性差异**：原生 `get_action_guide` 描述含 “Pass connectionName… / denied by policy”；`execute_action` 描述含 “default connection or named connectionName / execution policy and connection grants / executionId”；instructions 含 `list_connections` 与多账号选择。目标不得再出现 `list_connections`、`connectionName`、`redactInputPaths`、策略/审计/多账号说明（以 T03 验收为准）。
2. **Guide schema 是明确的目标适配**：原生 `capability` 不含 `inputSchema`/`outputSchema`，markdown 只有输入参数表且无输出 schema；功能设计 2.1/4.1 要求指南返回“markdown + 完整输入/输出 schema”，因此 T03 在 `capability` 增加 `inputSchema`/`outputSchema`，并在 markdown 中呈现完整输入/输出 schema；其余指南结构沿用原生。基线 fixture 的 `get_action_guide_success.data.capability`（含 `policy`、无 schema）与 `markdown.includesOutputSchema: false` 即为该适配的对照锚点。
3. **`initialize` 目标**：`serverInfo` 沿用 `oomol-connect@0.1.0`；`protocolVersion` 沿用客户端协商（基线 2025-11-25）；`capabilities` 只保留 `tools`，移除 `resources` 及自定义 MCP 资源 handlers；`instructions` 改写为 4 工具、默认单连接、无策略/审计。
4. **`/mcp/tools`**：目标恰为 4 项且 name/title/description 与 `tools/list` 一致；字段形状沿用原生 `{tools:[{name,title,description}]}`。
5. **MCP resources**：原生 `initialize` 声明 `resources: {listChanged: false}`，并在带自定义 MCP 时注册 `resources/list`、`resources/templates/list`、`resources/read`；目标必须不声明、不注册（T03）。
6. **非对象 input 与畸形 JSON**：见 2.3/2.4；T04 测试以原始 JSON-RPC 断言，避免依赖客户端对无 `structuredContent` 工具错误的 SDK 行为。
7. **审计执行面**：原生 `execute_action`/`/v1/actions/:id` 返回 `executionId`/`auditPersisted`（`/v1` 在 `meta` 中），MCP `execute_action` 还返回 `connection`；目标为无审计执行面，T03 移除这些字段且不再写 runs（`runs` 表 0 行）。

## 4. 原生路由 / OpenAPI 与目标组成对照

原生 `/openapi.json` 路径集共 **58** 条（见 fixture `http.openapi.paths`；三条 `events/verify` 路径为静态 schema，即使 Provider 未包含也会出现）。目标允许路由以 [T03](issues/03-runtime-composition.md) 的允许/移除清单为准：58 条中 **23 条保留**、**35 条移除**；另需处理不在 OpenAPI 路径集中的原生挂载路由。

### 4.1 保留（23 条 OpenAPI 路径 + 路由层）

```text
/health
/v1/health
/v1/providers
/v1/providers/{service}/setup
/v1/actions
/v1/actions/search
/v1/actions/{actionId}
/api/providers
/api/providers/{service}
/api/actions
/api/actions/search
/api/actions/{actionId}
/api/actions/{actionId}/agent.md
/api/connections
/api/connections/{service}
/api/oauth/configs
/api/oauth/configs/{service}
/api/oauth/authorizations
/api/custom-mcp
/api/custom-mcp/{service}
/api/custom-mcp/{service}/sync
/mcp
/mcp/tools
```

- `/openapi.json` 是文档端点本身（原生 OpenAPI 不把自己列入 `paths`）。
- `GET /oauth/callback` 是原生路由但**未出现在原生 OpenAPI 路径集**；目标保留该路由（T03 允许清单），OpenAPI 是否列出由 T03 按“只列实际暴露路径”决定。
- `/api/oauth/configs` 目标支持 `GET/PUT/DELETE`（`/api/oauth/configs/:service` 同理）；`/api/connections/:service` 目标为 `PUT/DELETE`，`/api/connections` 为 `GET`；`/api/custom-mcp` 支持 `GET/POST`，`/:service` 支持 `GET/PATCH/DELETE`。

### 4.2 移除（35 条 OpenAPI 路径，按目标组成分类）

| 类别 | 应从 OpenAPI/路由移除的路径 |
| --- | --- |
| 多连接 / apps / 连接管理 v1 | `/v1/apps`、`/v1/apps/authenticated`、`/v1/apps/services/{service}`、`/v1/connections`、`/v1/connections/by-id/{appId}`、`/v1/connections/by-id/{appId}/connect`、`/v1/connections/by-id/{appId}/connect/api-key`、`/v1/connections/by-id/{appId}/connect/custom-credential`、`/v1/connections/{service}/connect`、`/v1/connections/{service}/connect/api-key`、`/v1/connections/{service}/connect/custom-credential`、`/v1/connection-requests/{connectionRequestId}`、`/api/oauth/connection-requests` |
| 策略 / 令牌 / 范围 / 会话 | `/api/runtime-policy`、`/api/runtime-tokens`、`/api/runtime-tokens/{id}`、`/api/scopes/{scope}`、`/api/auth/session`、`/api/auth/logout`、`/api/oauth-clients`、`/api/oauth-clients/{clientId}`、`/api/oauth-clients/{clientId}/rotate-secret` |
| 审计 / 文件 / 触发器 / 代理 | `/api/runs`、`/api/runs/{id}`、`/api/files`、`/api/files/{fileId}`、`/api/trigger-subscriptions`、`/api/trigger-subscriptions/{id}/abandon`、`/api/trigger-subscriptions/{id}/cancel`、`/v1/providers/{service}/trigger-permissions`、`/v1/providers/{service}/triggers/{triggerId}/execute`、`/v1/providers/feishu_app_bot/events/verify`、`/v1/providers/microsoft_teams_bot/events/verify`、`/v1/providers/slackbot/events/verify`、`/v1/proxy/{service}` |

### 4.3 不在 OpenAPI 路径集中的原生挂载路由（T03/T04 一并移除）

从原生 `src/server` 路由注册核对，以下能力也不属于目标组成：

- 文档/控制台壳：`/docs`（Scalar 文档页；目标只保留 `/openapi.json`）；原生 console static shell（目标由最小运行时控制台提供）。
- 入站 OAuth AS 与 SaaS：`/oauth/mcp*`、`/oauth/jwks`、`/.well-known/oauth-*`、`/oauth/saas/complete`、`/oauth/managed-project*`、`/oauth/sources/:service`、`/api/oauth/connection-requests/:id/sync`（SaaS 相关）。
- 市场与偏好：`/api/marketplace`、`/api/marketplace/discovery`、`/api/provider-preferences`、`/api/provider-preferences/:service`（原生 runtime 默认未配置 marketplace 时不一定挂载；目标不保留该能力与路由）。
- 其他：`/api/connection-requests/:connectionRequestId`（租户连接请求轮询；目标单连接不需要）、`/v1/connections/:service/connect*` 等已在 4.2。

### 4.4 可观察能力与元数据

- **MCP resources/prompts**：原生声明 `resources` capability 并注册资源处理器；目标移除。
- **Provider 元数据**：原生 `/api/providers` 摘要包含 `setup`；`/api/providers/:service` 不含 `setup`，但暴露 catalog 的 `triggers`（github 基线 2 项）、`triggerPermissions`（2 项）、`scenario`、`execution`。T03 要求 `/api/providers*` 结构保持兼容且 Provider catalog 文件不改；目标组成不含触发器，T03 需确认这些字段仅作为元数据保留还是裁剪，并保证无对应触发器路由/工具（本清单标记为 T03 验收项）。
- **执行审计**：原生 `/v1/actions/:id` 响应 `meta` 含 `executionId`/`actionId`/`auditPersisted`；MCP execute 结果含 `executionId`/`auditPersisted`/`connection`；目标无审计执行面。
- **目标 Provider 集**：原生基线共 6 个 Provider（内置 4 + `baseline_echo` + `zentao`）；目标为内置 4 + 自定义 `zentao`（`baseline_echo` 仅基线夹具），自定义远端 MCP 按需经 `/api/custom-mcp` 添加。

## 5. 接入流程基线（供 T05 审计）

### 5.1 Provider 列表与详情

`GET /api/providers?locale=zh-CN`（admin）返回数组，每项包含 `setup` 摘要；基线 6 个 Provider：

| service | 显示名（zh-CN） | authTypes | setup 类型 | 动作数 | 官网 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| `baseline_echo` | Baseline Echo | `no_auth` | `no_auth` | 1 | `https://example.invalid/echo` | 基线专用，目标不含 |
| `github` | GitHub | `oauth2`, `api_key`, `custom_credential` | 同左 | 147 | `https://github.com` | catalog 带 2 triggers / 2 triggerPermissions |
| `hackernews` | Hacker News | `no_auth` | `no_auth` | 14 | `https://news.ycombinator.com` | — |
| `wecom_bot` | 企业微信机器人 | `api_key`, `custom_credential` | 同左 | 54 | `https://work.weixin.qq.com` | — |
| `wecom_mcp` | 企业微信 MCP | `custom_credential` | 同左 | 2 | `https://work.weixin.qq.com` | 动作 `list_tools`/`call_tool` |
| `zentao` | 禅道 | `custom_credential` | 同左 | 10 | `https://www.zentao.net` | 本项目自定义包，只读 10 动作 |

- `/api/providers` 项键：`service, displayName, categories, authTypes, auth, homepageUrl, actions, triggers?, triggerPermissions?, scenario, execution, categoryDisplayNames, setup`（无 triggers 的 Provider 不带这两个键）。
- `/v1/providers`（runtime token）只返回摘要：`service, displayName, iconUrl, homepageUrl, categories[{id,displayName}], scenario, authTypes`；不含 setup、动作列表、triggers。
- `/api/providers/:service?locale=zh-CN` 返回完整 Provider + 动作（含输入/输出 schema）+ 原始 `auth` 定义；**不含 `setup` 键**。`github` 的 `auth[].keys`：oauth2 `[type, requiredScopes, authorizationUrl, tokenUrl, scopes, authorizationOptions, tokenEndpointAuthMethod]`；api_key `[type, label, placeholder, description]`；custom_credential `[type, label, description, fields]`。
- `/api/actions/:actionId` 返回动作定义：`id, service, name, description, operationType, authTypes, requiredScopes, providerPermissions, inputSchema, outputSchema, execution`。
- `/api/actions/:actionId/agent.md` 返回 `text/markdown; charset=utf-8`；标题与 MCP guide 相同（`Execute`、`Input Parameters`、`Required Scopes`、`Provider Permissions`、`Execution Policy`、`Current Connection`、`Notes For Agents`），但 `Execute` 为 curl/TS 示例、不含 `connectionName` 提示；同样不含输出 schema。目标要求指南带完整输入/输出 schema，T03/T04 需让 MCP 与 HTTP 指南同源/一致。

### 5.2 setup 结构（`GET /v1/providers/:service/setup?locale=zh-CN`）

原生需 admin Token；`data` 键为 `service`、`auth`，含 OAuth 的 Provider 另有 `oauthClient`。字段属性观测：`key,label,inputType,required,secret,placeholder,description`（OAuth `clientFields` 仅 `key,label,inputType,required,secret`；`oauthClient` 键为 `configured, customClientAvailable, expectedRedirectUri, missingFields`）。

| Provider | auth 结构（字段 keys / 属性） | oauthClient |
| --- | --- | --- |
| `github` | `oauth2`：`clientFields` `[clientId, clientSecret]`（clientSecret password/required）；`scopes` `[read:user, user:email, repo]`；`requiredScopes` `[read:user]`；`supportsScopeSelection: true`；`authorizationOptions` `[workflow(sensitive), delete_repo(destructive)]`，均非必选/非默认。`api_key`：`fields` `[apiKey]`（password/secret/required，带 placeholder/description）。`custom_credential`：`fields` `[appId, installationId, privateKey]`（privateKey textarea/secret/required，带 placeholder/description） | 初始 `{configured:false, customClientAvailable:false, expectedRedirectUri:"<public-origin>/oauth/callback", missingFields:["clientId","clientSecret"]}`；保存配置后 `configured:true, missingFields:[]` |
| `hackernews` | 仅 `no_auth`（无字段） | 无 |
| `wecom_bot` | `api_key`：`[apiKey]`（password/secret，带 help 链接的 description）；`custom_credential`：`[botId, secret]`（secret password/secret） | 无 |
| `wecom_mcp` | `custom_credential`：`[mcpUrl]`（password/secret/required，placeholder 与 description） | 无 |

- 完整 setup 响应（含中文标签/description/placeholder/帮助链接）见 `tmp/baseline/samples.json` 的 `http.v1.setup.*`；fixture `http.v1ProviderSetup.providers` 保存字段 keys 与属性摘要。
- 目标单 Token 下 setup 与管理面使用同一 Token；T05 审计字段完整性、官网/帮助可点、缺失 OAuth 配置提示。

### 5.3 连接保存与凭据校验（`PUT /api/connections/:service`）

- 成功（zentao 假 REST）：200，响应键 `id, service, connectionName, authType, configured, status, virtual, default, profile`；`connectionName: "default"`、`default: true`、`status: "active"`；`profile.accountId` 含 baseUrl（**不含 Token**）、`displayName: "禅道 Credential"`、`grantedScopes: []`。
- 校验失败（错误 Token）：400，`{error: {code:"credential_verification_failed", message:"禅道认证失败，请检查 URL 与 Token。"}}`；旧连接保留：连接 ID 不变、`GET /api/connections` 仍含 zentao、随后执行 `zentao.projects_list` 成功。
- 未连接 Provider：`POST /v1/actions/github.get_current_user` → 403 `authorization_failed`（`data:{status:401}`、message `Configure github credentials first.`）；MCP execute 同码，带 `executionId`/`auditPersisted`。
- 错误脱敏：校验失败只返回可操作中文提示；连接响应与 `list_connections` 不含凭据。
- `GET /api/connections` 为 admin Token；返回已保存连接 + 虚拟 no-auth 连接（`baseline_echo:default`、`hackernews:default`，`virtual:true`）。

### 5.4 OAuth 配置保存与授权 URL 形状

1. 未保存配置：`POST /api/oauth/authorizations` `{service:"github"}` → 400 `oauth_client_config_required`。
2. `PUT /api/oauth/configs/github` `{clientId, clientSecret}` → 200，响应键 `service, configured, customClientAvailable, clientId, expectedRedirectUri, redirectUri, missingFields, auth, requestedScopes, effectiveScopes, extra, configSource`；**不回显 `clientSecret`**；`expectedRedirectUri` 为 `<public-origin>/oauth/callback`。
3. `POST /api/oauth/authorizations` `{service:"github"}`（只用已保存配置）→ 200 `{authorizationUrl, state}`；基线 URL 形状：
   - `origin: https://github.com`，`pathname: /login/oauth/authorize`
   - query 顺序与键：`client_id`、`redirect_uri`（`<public-origin>/oauth/callback`）、`response_type=code`、`state=<uuid>`、`scope=read:user user:email repo`
4. 在授权请求内联 `clientId`/`clientSecret`：原生默认拒绝 `oauth_custom_app_not_allowed`（需 `allowedCustomOAuth` 开启；当前应用 `RuntimeManager` 未传该选项，保存后仅传 `{service}` 的流程可用）。
5. 非 OAuth Provider：400 `unsupported_auth_type`。
6. `/oauth/callback` 回调与 token 交换未在基线中执行（需要真实授权码/外网；列为未验证项）。

### 5.5 自定义远端 MCP（`/api/custom-mcp`）

- 新增 `POST /api/custom-mcp`（no-auth、Streamable HTTP 端点）：201，响应键 `service, displayName, endpoint, transport, auth, enabled, actions, syncedAt, revision`；no-auth 服务创建时即发现工具。
- 工具映射：`echo`（无 annotations）→ `operationType: "destructive"`；`lookup`（`annotations.readOnlyHint: true`）→ `read`；缺省 `outputSchema: {}`；动作 ID 为 `<service>.<tool>`。
- 同步 `POST /api/custom-mcp/:service/sync`：200，动作不变、`revision` 变化。
- 同步失败（假 MCP `tools/list` 返回错误）：200，保留上次动作集、`syncError: "Tool discovery failed. Check the connection and MCP endpoint, then retry."`、`revision` 变化；随后删除。
- 执行：`POST /v1/actions/baseline_mcp.lookup` `{input:{id:"x"}}` → 200，`data` 为远端 MCP 工具结果 `{content:[{type:"text",text:"lookup:x"}],isError:false}`，`meta` 含 executionId/actionId/auditPersisted。
- 删除 `DELETE /api/custom-mcp/:service` → 200 `{deleted:true}`；列表为空。

## 6. 目标 7 环节与组成清单（T03–T08 验收项）

目标行为以 [functional-design.md](../../docs/functional-design.md) 第 3 节与 [connector-onboarding-standard.md](../../docs/connector-onboarding-standard.md) 为准；下表把基线事实映射到验收任务。

### 6.1 核心链路 7 环节

| # | 环节 | 目标行为 | 原生基线事实 | 验收任务 |
| --- | --- | --- | --- | --- |
| 1 | 选择连接器 | 目录/详情展示 Provider 真实元数据、官网、分类、鉴权方式、动作数 | `/api/providers` 含 setup/动作数/trigger 元数据；`/api/providers/:service` 含完整动作；`/v1/providers` 为摘要 | T03（保留结构与 Provider 集）→ T05（字段/官网/动作数一致）→ T07（页面展示） |
| 2 | 获取接入信息 | setup 展示全部鉴权方式与字段（标签/必填/占位/说明/secret）、帮助、官网、回调地址、缺失 OAuth 配置 | 4 内置 Provider 的 setup 字段/属性与 oauthClient 已捕获；github 有 3 种鉴权与 2 个授权选项 | T05（逐字段审计、官网/帮助可点、缺失提示） |
| 3 | 完成接入 | 凭据保存前校验、失败保留旧连接；OAuth 配置→授权→回调；自定义 MCP 增删改/同步；扫码；no-auth | 假 zentao 校验成功/失败+旧连接保留；OAuth 授权 URL 形状；自定义 MCP 增/同步/失败保留/删除；no-auth 执行 | T04（访问链路）→ T05（各路径与失败提示）→ T06（扫码、禅道包、真实后端人工项） |
| 4 | 确认连接与动作 | 连接状态、已校验/未验证、动作列表与调试 | 连接响应 status/configured；动作详情/指南/执行成功与错误已捕获 | T05/T07（状态徽章、动作浏览/调试走真实执行） |
| 5 | Agent 接入 | 只配置 MCP 地址 + Token；initialize、tools/list 成功；恰 4 工具 | 原生 5 工具、`/mcp/tools` 5 项、instructions 含 list_connections/多账号；目标 4 工具 | T03（4 工具/instructions/resources）→ T04（真实客户端端到端、单 Token）→ T07（配置片段/工具说明） |
| 6 | 找到连接器与工具 | `list_apps` → `search_actions` 摘要与可用性 | 基线结果形状与 `available` 语义已捕获；目标 Provider 集 5 个（+ 自定义 MCP） | T03（结果形状）→ T04（真实客户端链路）→ T05/T07 |
| 7 | 取说明并调用 | `get_action_guide` 返回指南与完整输入/输出 schema；`execute_action` 返回结果或错误 | 原生 guide 无输出 schema/完整输入 schema；execute 带审计/连接元数据；错误码与脱敏已捕获 | T03（guide schema 适配、去审计/多连接）→ T04（guide/execute 成功/失败、无凭据泄露）→ T05 |

### 6.2 运行时组成与 Provider 包 / 控制台

| 组成 | 目标（技术设计第 3 节） | 基线暴露/证据 | 验收任务 |
| --- | --- | --- | --- |
| Provider 与包 | 目录/setup、执行器、`customProviders`、内置 4 包、目录资产、安装后重建 | 4 内置 + zentao 通过 `customProviders` 加载；自定义远端 MCP 可增/同步/执行；内置包安装/重建不在基线 | T02（vendored）、T03（4 包 + 自定义）、T06（人工分发/安装后重建） |
| 连接 | 单连接默认连接、校验、保存/删除、状态 | 原生支持多连接/命名连接/虚拟连接；`/api/connections` + zentao 校验成功/失败保留 | T03（单连接默认连接/拒绝非默认）、T04/T05（控制面） |
| 授权 | Provider OAuth 配置/发起/回调；自定义 MCP no-auth/headers/OAuth | 已捕获 OAuth 配置保存与授权 URL 形状、自定义 MCP no-auth；真实回调/headers/OAuth 未验证 | T03（保留 OAuth/自定义 MCP 能力）、T05（真实 OAuth 人工项）、T06（扫码） |
| 自定义 MCP | `/api/custom-mcp` 增删改、测试/同步、工具转动作 | 已捕获增/同步/失败保留/执行/删除；同步失败行为符合目标 | T03/T04 |
| 动作 | 目录、搜索、详情、指南（agent.md）、执行（`/v1/actions/:id`） | 原生种子全部捕获；目标需 guide schema 适配、无审计 meta | T03/T04/T05 |
| Agent 访问 | `/mcp`（4 工具）、`/mcp/tools`、`/v1/*`、`/openapi.json` | 原生 5 工具 + resources；目标 4 工具、无 resources；`/v1` 与 `/openapi.json` 结构已捕获 | T03（契约/裁剪）、T04（边缘转发/真实客户端/越界拒绝） |
| 控制面 | `/api/*`：providers/connections/oauth/custom-mcp/actions/packages 等 | 原生 `/api/*` 为 admin Token；当前应用用同一本地 Token；目标控制台页面与入口收敛 | T03（保留结构）、T04（`/api/*` 适配）、T05/T07（页面/入口/可用性） |
| 基础能力 | 单 Token、回环、SQLite、加密、网络策略、脱敏日志 | 原生单进程 SQLite + 加密；网络策略默认阻止回环；假服务需 LAN；Token 矩阵已捕获 | T03（单 Token 鉴权）、T04（回环/边缘）、T08（范围核对） |
| 移除能力 | 多连接/apps、策略/令牌/范围、runs 审计、文件、触发器、市场、代理、MCP resources、入站 OAuth AS、SaaS | 35 条 OpenAPI 路径 + §4.3 非 OpenAPI 路由 + resources capability + 审计/多连接字段 | T03（路由 404/OpenAPI 不列/运行时不写 runs/能力移除）、T04（边缘越界 404） |

**Provider 包与人工分发清单**（T06）：内置可选包 `github/hackernews/wecom_bot/wecom_mcp`、`zentao` 包（只读 10 动作、URL+手动 Token、凭据校验器）、自定义远端 MCP、内置/目录/zip 安装、启停/卸载、包自带 `node_modules`、安装后重建 runtime、`providerReference` 偏差记录。基线已覆盖 zentao 加载/校验/执行与远端 MCP 增删同步；安装/启停/卸载/重建与扫码属于 T06 验收。

**控制台清单**（T05/T07）：连接器页（列表/搜索/筛选、详情、接入表单、连接状态与启停/删除、动作浏览/调试、Provider 包管理）、Agent 接入页（MCP/HTTP/OpenAPI 地址、Token、4 工具配置片段与说明）、设置页（数据目录、Token）；无头 UI 检查与截图；无死链/空入口。

**契约与文档**（T08）：`docs/`、README/AGENTS 与实现一致；验收记录覆盖环境/命令/结果/人工项；仓库收敛到当前目标实现；独立复核。

## 7. 未验证项

- **真实 GitHub OAuth**：仅用假 client 验证配置保存与授权 URL 形状；真实授权页跳转、`/oauth/callback`、token 交换、刷新、撤销与真实 GitHub API 动作未执行（需外网与真实凭据；人工验证项）。
- **真实企业微信**：扫码创建智能机器人、真实 `wecom_mcp` MCP URL、`wecom_bot` webhook/API 动作、真实凭据校验器（上游 SSRF 校验拒绝本地假服务）未验证；基线只确认 `wecom_bot`/`wecom_mcp` setup 字段与动作目录。
- **真实禅道 21.7.9**：仅用假 REST 验证 `projects_list` 与校验器；其余 9 个只读动作、真实 Token/权限、v1/v2 响应差异、真实版本兼容性未验证。
- **真实远端 MCP 服务**：仅本地假服务 Streamable HTTP + no-auth；真实外部端点、Headers/OAuth 鉴权、SSE 传输、超时/限流错误未验证。
- **真实内置 Provider 动作执行**：GitHub 147 动作、Hacker News 14 动作未调用真实上游（避免外网/凭据）；仅验证动作目录、schema、搜索与未连接错误。
- **包管理**：内置/目录/zip 安装、启停/卸载、重建 runtime、包自带依赖、备份恢复（T06 与既有测试覆盖范围，不在本基线）。
- **控制台与 UI**：无头 UI 检查、截图、页面/入口一致性属 T05/T07；本基线只抓取 HTTP API。
- **网络策略变体**：只验证 `allowPrivateNetwork: true` + LAN 假服务；`allowPrivateNetwork: false`、`trustedHosts`、回环/元数据拒绝未在本脚本覆盖（现有测试有部分覆盖）。
- **Token 轮换/重置/加密存储**：由现有 lifecycle 测试与 T04 覆盖，本基线未捕获。
- **`GET/DELETE /mcp`**：已捕获原生 405 JSON-RPC 错误；目标边缘/运行时 405 行为由 T03/T04 验收。
- **真实 MCP OAuth / 入站 OAuth AS**：属于目标移除能力，未验证；目标不应暴露。

## 8. 偏差与备注

- `baseline_echo` 仅为基线成功/无效输入样例；T03/T04 目标 Provider 集不应包含它（fixture `list_apps`/`search_actions` 中的 `baseline_echo` 是基线夹具，目标测试需按目标集断言或忽略它）。
- 基线使用固定 `publicOrigin`（`http://127.0.0.1:4599`，runtime 不监听端口）与回环 MCP 代理；fixture 中均替换为占位符。假上游（zentao、远端 MCP）必须绑定非回环 LAN 地址，这是 OpenConnector SSRF 策略限制，不是目标运行时要求。
- 原生 guide 与 HTTP `agent.md` 的差异（MCP 传输示例/connectionName 提示）以及缺少输出 schema，已记录为目标适配依据；T03/T04 完成后需按 fixture 对照更新本清单/T03 测试。
- 原生 OpenAPI 静态包含三条 `events/verify`（即使 Provider 不在目标集）及 `/v1/providers/{service}/triggers/*` 等；T03 裁剪时不能只按 Provider 集合过滤，需显式移除目标外路径。
- 原生 `/api/providers*` 暴露 `triggers`/`triggerPermissions` 元数据；T03 要求在保持 `/api/providers*` 结构兼容与 Provider catalog 文件不改的前提下，确认是否保留字段（不得暴露触发器路由/工具）。T03 验收时明确。
- 基线捕获在 worktree 内执行：默认向上查找主工作区 `tmp/phase0` tarball；主工作区直接 `node scripts/baseline.mjs` 同样可用。
- TDD 契约测试 `tmp/baseline/baseline-contract.test.mjs` 位于被忽略的 `tmp/`（本 ticket write scope 不含 `test/*.test.js`）；脚本自身也做 fixture 自检与泄漏扫描，两者均在本次验证中通过。
- `@modelcontextprotocol/client` 目前为传递依赖（2.5.0）；T04 按 ticket 加入根 `devDependencies` 后，本脚本的客户端版本读取会自动跟随。
