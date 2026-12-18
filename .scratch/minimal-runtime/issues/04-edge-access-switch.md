# T04 访问链路切换

> Status: resolved
> Slice: 访问链路
> Blocked by: T03
> Write scope: `src/app.js`、`src/connector-service.js`、`src/runtime-manager.js`（如需）、删除 `src/mcp.js` 与 `src/agent-service.js`、`test/**`（agent/mcp/helpers 及受影响用例）、`scripts/acceptance.mjs`、`scripts/verify.mjs`（如需）、`public/app.js`（仅接口/工具名切换）、`package.json`/`package-lock.json`（devDependency）。不修改 `vendor/**`（除非发现 T03 缺陷，须记录并最小修复）、`packages/**`。

## 目标

访问链路只保留 runtime 原生一套实现：最小运行时（`src/app.js`）只做鉴权、回环、越界路径拒绝与转发；`/mcp`、`/mcp/tools`、`/v1/*`、`/openapi.json`、`/oauth/callback` 由 vendored runtime 原生提供；自写 `src/mcp.js`、`AGENT_TOOLS`、`src/agent-service.js` 退出实现。

## 输入与上下文

- [T01 基线对照](../baseline-comparison.md)、`test/fixtures/native-baseline-1.12.1.json`；[T03 ticket](03-runtime-composition.md)；[功能设计](../../../docs/functional-design.md) 2.3、4；[技术设计](../../../docs/technical-design.md) 3、4.1–4.2；[实施计划](../../../docs/implementation-plan.md) T4。
- T03 已提供：4 工具 MCP、单连接、无审计执行、裁剪路由/OpenAPI、单 Token 鉴权（runtime 侧）。
- 当前 `src/app.js` 自写 `/mcp`、`/v1/*`、`/openapi.json`、`/oauth/callback` 转发；`src/connector-service.js` 调 runtime 的 `/api/*` 与 `/v1/actions/:id`；`public/app.js` 调 `/api/actions/:id/execute`、`/v1/actions/:id/guide`、`/api/connectors/:service` 等。
- 真实 MCP 客户端：`@modelcontextprotocol/client`（`Client` + `StreamableHTTPClientTransport`）；已安装于 `node_modules`，请加入根 `devDependencies`（版本与已装一致，如 `^2.5.0`）并更新 lock；在 `docs` 依赖记录由 T08 同步。
- Node 用 `.tools/node24/bin/node`。

## 必须交付

### 1. 边缘路由（`src/app.js`）

- 移除 `McpHandler`、`AgentService`、`openApiDocument` 依赖；删除 `src/mcp.js`、`src/agent-service.js`。
- 公开路径（无需 Token）：
  - `GET /health`：边缘健康检查 `{ok:true, version}`（保留现有验收脚本与启动探测）；
  - 静态控制台：`/`、`/index.html`、`/favicon.svg`、`/assets/*`（拒绝路径穿越/非法文件名）；
  - `GET /oauth/callback*`：转发 runtime（OAuth 回调）；
  - `GET /openapi.json`：转发 runtime 的裁剪文档（边缘注入本地 Token 后转发；保持浏览器可直接访问的发现文档；记录此决定）。
- 需本地单 Token 的 Agent 路径（边缘用常量时间比较校验 Bearer；通过后原样转发到 runtime，保留方法/查询/请求头/请求体/状态码/响应头/响应体）：
  - `/mcp`（各方法原样转发，由 runtime 处理 405/解析错误）、`/mcp/tools`；
  - `/v1/*`（含 `/v1/health`；未暴露路径由 runtime 404）。
  - 401 形状与 native 对齐：`/v1/*` 返回 `{success:false,message:"A valid local bearer token is required.",data:null,errorCode:"unauthorized",meta:{}}`；`/mcp*` 返回 `{error:{code:"unauthorized",message:...}}`；`www-authenticate: Bearer`。无 Token、错误 Token、格式错误均 401。
- 需 Token 的控制台适配 `/api/*`（边缘鉴权，未知路径 404）：
  - 保留控制台所需：`/api/status`、`/api/connectors*`、`GET /api/actions/:actionId`（详情）、`GET /api/actions/:actionId/agent.md`（转发 runtime，MCP 同源指南）、`/api/packages*`、`/api/mcp-services*`、`/api/agent/token*`、`/api/settings`、`/api/backup`、`/api/restore`、`/api/reset`、`/api/logs*`。
  - 移除自写的 `POST /api/actions/:actionId/execute`、自写 `/v1/*`、自写 `/mcp`、自写 `/openapi.json`、`/v1/actions/:id/guide`。
  - `/api/runs*`、`/api/runtime-tokens*`、`/api/runtime-policy*`、`/api/scopes*`、`/api/files*`、`/api/trigger-subscriptions*`、`/api/oauth-clients*`、`/api/marketplace*` 等未在适配清单中的 `/api/*` 一律 404（带 Token 时；无 Token 401）。
- 越界/未知路径：`/docs`、`/.well-known/oauth-*`、`/oauth/mcp*`、`/oauth/jwks`、`/v1/proxy/*`、`/v1/apps*`、`/v1/connections*`、`/v1/providers/*/trigger-*` 等返回 404（不得透传到 runtime 后意外可用）；`OPTIONS`/其它方法按 404/405 明确处理；编码路径穿越拒绝。
- 转发实现建议：`runtime.runtime.fetch(new Request(targetUrl, {...}))`，使用已校验 token 的原始头；对 `/openapi.json` 注入 `authorization`；注意保留 query 与多值头、处理无 body 的 GET/HEAD；不缓冲/改写 MCP 响应。
- 本地 Token 轮换/恢复/重置后：runtime 会以新设置重开；边缘 `authorized()` 读最新 `settings.token()`；旧 Token 立即 401（保留并验证现有轮换测试）。

### 2. 控制面适配（`src/connector-service.js` / UI 接口）

- 让控制面与 runtime 原生契约一致：
  - `executeAction` 仍可调 `/v1/actions/:actionId` 并保持 `{success,message,data,meta:{}}`（无审计字段）；若 UI 直接调 `/v1/actions/:id` 也可，二者只留一套。
  - 动作指南：`actionGuide` 调 `/api/actions/:actionId/agent.md`；`public/app.js` 的“查看动作指南”改为请求 `/api/actions/:actionId/agent.md`（文本/markdown 展示），不再用 `/v1/actions/:id/guide`。
  - 动作调试：`public/app.js` 改为 `POST /v1/actions/:actionId`（`{input}`），显示返回 envelope / 错误；移除 `/api/actions/:id/execute` 调用。
  - `public/app.js` Agent 页工具清单改为 `list_apps`、`search_actions`、`get_action_guide`、`execute_action`；后续 UI 收尾由 T05/T07 继续。
  - 核对 `listConnectors`/`detail`/`connection`/`oauth`/`custom-mcp`/`packages` 在 T03 后仍正常；修正因路由裁剪或响应字段导致的错误（例如 setup/actions 字段、错误码映射、脱敏错误信息）。
- 错误脱敏：控制台错误仍使用安全中文提示/上游脱敏信息；不泄露凭据、请求/响应正文。

### 3. 测试与验收脚本

- 重写/调整 `test/agent.test.js`、`test/mcp.test.js`、`test/helpers.js`（新增真实 MCP 客户端与本地 HTTP 挂载辅助），以 T01 原生基线为锚点：
  - **真实 MCP 客户端端到端**：通过本地回环 HTTP 服务（`node:http` + `app.fetch`，或等价）连接 `/mcp`，完成 `initialize → tools/list → list_apps → search_actions → get_action_guide → execute_action`；断言恰 4 工具、名称/schema 与基线对照、结果/错误码；未知动作、无效输入、未连接错误；无凭据泄露。
  - **`/v1` 等价**：`/v1/providers` ≈ `list_apps`（provider 集一致）；`/v1/actions/search` 与 MCP 搜索域一致（注意 HTTP 原生含 schema，MCP 紧凑摘要；按基线断言）；`/v1/actions/:id` 执行结果与 MCP `execute_action` 的 data/错误一致；`/api/actions/:id/agent.md` 与 MCP guide markdown 同源。
  - **鉴权**：`/mcp`、`/mcp/tools`、`/v1/*`、`/api/*` 无/错 Token → 401 及形状；`/health`、`/openapi.json`、`/oauth/callback` 公开行为；Token 轮换后旧值失效。
  - **越界**：上述禁用路径与未知路径在带 Token 下 404；未授权时 401；路径穿越/静态资源非法名拒绝。
  - **单连接**：`PUT /api/connectors/:service/connection` 带非默认 `connectionName` 400；`/v1/actions/:id` 带别名 400；默认连接成功。
  - **无审计**：`/v1/actions/:id` 的 `meta` 无 `executionId`/`auditPersisted`；SQLite `runs` 计数 0；`/api/runs` 404。
  - **OpenAPI**：`/openapi.json` 200；路径集合与目标一致；无 `list_connections` 等禁用词；`/mcp` 描述 4 工具。
  - 现有 lifecycle（Token 轮换、备份恢复、重置、凭据不落日志）、zentao、wecom-scan、package、provider-list 测试保持通过（必要时适配新接口，不降低断言强度）。
- `scripts/acceptance.mjs`：更新 4 工具断言（`list_apps`...）；通过独立端口/数据目录验证健康、管理鉴权、包安装、`/v1` 搜索、MCP `tools/list` 与 `list_apps`/`search_actions`；保持脱敏输出。
- `scripts/verify.mjs` 如需调整保持全链路可运行。
- `npm test`、`node scripts/check-docs.mjs`、`node scripts/acceptance.mjs` 在 Node 24 下通过；`npm run test:ui` 若当前 UI 仍能跑通则记录（T05/T07 完善）。

## 验收

- 仓库只有 runtime 原生访问链路：`src/mcp.js`、`src/agent-service.js`、`AGENT_TOOLS`、自写 `/v1`、`/openapi.json` 生成与 `/v1/actions/:id/guide` 全部移除。
- 真实 MCP 客户端与 `/v1` 端到端通过；鉴权、越界、单连接、无审计断言通过；UI/文档引用的接口全部真实存在。
- 现有回归测试不降级通过；验收脚本通过；无凭据泄露。

## Resolution

- 状态：已实现并验证（2026-12-18，Asia/Shanghai；Node v24.22.1、npm 11.19.1）。
- 提交：实现 `d557694`（`T04：访问链路切换为 runtime 原生实现`）；收尾 `0f29215`（`T04：补齐 OpenAPI 控制面路径的边缘转发`，按 lead 复核意见补齐 `/api/providers*`、`/api/actions`、`/api/actions/search`、`/api/connections*`、`/api/oauth/configs*`、`/api/oauth/authorizations`、`/api/custom-mcp*` 边缘转发与测试）；集成分支 `feature/minimal-runtime-v2` 无新提交（仍为 `ad03d1e`，已包含 T03/T06），`git merge feature/minimal-runtime-v2 --no-edit` 为 `Already up to date`，无冲突；本 ticket 关闭记录单独提交；未 push。
- 分支/worktree：`ticket/T04-edge-access` / `.worktrees/T04`。
- 未修改 `vendor/**`、`packages/**`、`docs/**`；未触碰 `tmp/acceptance`；未发现需要修复的 T03 runtime 契约缺陷。

### 门禁命令与结果

- `npm install --no-audit --no-fund`：依赖经 `file:vendor/open-connector` 链接；`@modelcontextprotocol/client@^2.5.0`（2.5.0，原为 vendor 传递依赖）加入根 `devDependencies` 并更新 lockfile 根条目，未新增其它包；`postinstall` 裁剪幂等。
- `npm test`：**51/51 通过**（Node 24；`--test-concurrency=1`；收尾提交后复跑）。含新增 `test/mcp-client.test.js` 3 项（真实 MCP 客户端端到端、`/v1` 与 MCP 等价、单连接）、重写 `test/agent.test.js` 9 项（健康/静态与穿越、鉴权与 401 形状、越界与旧接口移除、MCP 原始传输、OpenAPI、控制面适配 3 项、OpenAPI 列出的 23 条控制面路径可达与禁用路径/适配器边界）；保留并通过 `runtime-composition` 6 项、`package` 9 项、`provider-list` 6 项、`wecom-scan` 7 项、`zentao` 3 项、`lifecycle` 5 项、`mcp` 3 项（`mcp` 自定义远端 MCP 用例补充无审计/无连接字段断言；`lifecycle` 补充轮换/重置后旧 Token 对 `/v1/health`、`/mcp/tools` 立即 401）。
- `node scripts/check-docs.mjs`：通过（24 个 Markdown；收尾提交后复跑）。
- `node scripts/acceptance.mjs`：通过（独立端口 4515 / `data/acceptance`；健康、公开 `/openapi.json` 23 条路径、`/api`/`/v1`/`/mcp` 未授权 401、包安装、`/v1/providers`、`/v1/actions/search`、OpenAPI 控制面 GET 路径探测、`/mcp/tools`、MCP `tools/list` 4 工具、`list_apps`/`search_actions`、`/api/runs` 404；输出脱敏；收尾提交后复跑）。
- `node scripts/ui-check.mjs`：通过（登录、包安装/启停/卸载、凭据连接保存/删除/已校验、GitHub OAuth 配置/授权入口、企业微信官网/帮助/扫码入口、动作真实调试与指南展示、Agent 页 4 工具、Token 轮换、备份恢复；隔离 `data/acceptance-ui`；收尾提交后复跑）。
- `npm run verify`：通过（上述 `npm test` + 文档检查 + 独立验收 + UI 无头检查全链路）。
- TDD：先写真实 MCP 客户端、鉴权/越界、`/v1` 等价与单连接测试并确认红灯（旧 MCP `serverInfo: any-connectors`/旧工具名、`/api/actions/:id/execute` 404、`alias` 保存被静默接受等），再实现至全绿。

### 相对 T03 的接口变化

- **边缘只保留本地壳**：`src/app.js` 移除 `McpHandler`、`AgentService`、`openApiDocument` 依赖及 `src/mcp.js`、`src/agent-service.js`、`AGENT_TOOLS`；只保留 `/health`、静态控制台、`/oauth/callback*`、`/openapi.json`、带 Token 的 `/mcp`、`/mcp/tools`、`/v1/*` 白名单、控制台适配器与 OpenAPI 列出的 runtime 控制面转发。
- **公开路径**：`GET /health` 为边缘本地 `{ok:true,version}`；`GET /oauth/callback*` 原样转发 runtime；`GET /openapi.json` 由边缘注入当前本地 Token 后转发 runtime（决定：浏览器可直接打开发现文档，文档本身仍由 runtime 裁剪/鉴权，Token 不进入 URL/响应；runtime 直连仍需 Bearer）。
- **Agent 路径**：`/mcp`（各方法原样转发，GET/DELETE 405、畸形 JSON 400、缺 Content-Type 415、缺 SSE Accept 406 均由 runtime 处理）与 `/mcp/tools`、`/v1/health`、`/v1/providers`、`/v1/providers/:service/setup`、`/v1/actions`、`/v1/actions/search`、`/v1/actions/:actionId` 原样转发 runtime（方法/查询/多值头/体/状态/响应头/响应体；`RuntimeManager.forward` 新增，`request/json/text` 行为未变）。`/v1` 允许清单之外的路径在边缘即 404（带 Token）或 401（未授权），不再透传。
- **401 形状**：`/v1/*` 返回 native 信封 `{success:false,message:"A valid local bearer token is required.",data:null,errorCode:"unauthorized",meta:{}}`；`/mcp*`、`/api/*` 与其它需鉴权路径返回 `{error:{code:"unauthorized",message:...}}`；均附 `www-authenticate: Bearer`。Bearer 解析与 runtime 一致（大小写不敏感 scheme、单空格、凭据逐字比较；非法格式/空凭据 401）。
- **控制面 `/api/*`**：适配器保留 `/api/status`、`/api/connectors*`（含连接/OAuth/扫码/启停/同步适配）、`/api/packages*`、`/api/mcp-services*`、`/api/agent/token*`、`/api/settings`、`/api/backup`、`/api/restore`、`/api/reset`、`/api/logs*`；动作详情与 `agent.md` 直接转发 runtime（保留 query/状态/错误与 MCP 同源 markdown）。按 lead 复核意见，鉴权后原样转发 OpenAPI 列出的目标 runtime 控制面路径，使 `/openapi.json` 与实际暴露一致：`GET /api/providers`、`GET /api/providers/:service`、`GET /api/actions`、`GET /api/actions/search`、`GET /api/actions/:actionId`、`GET /api/actions/:actionId/agent.md`、`GET /api/connections`、`PUT/DELETE /api/connections/:service`、`GET/PUT/DELETE /api/oauth/configs`、`GET/PUT/DELETE /api/oauth/configs/:service`、`POST /api/oauth/authorizations`、`GET/POST /api/custom-mcp`、`GET/PATCH/DELETE /api/custom-mcp/:service`、`POST /api/custom-mcp/:service/sync`。其余 `/api/*`（`/api/runs*`、`/api/runtime-tokens*`、`/api/runtime-policy*`、`/api/scopes*`、`/api/files*`、`/api/trigger-subscriptions*`、`/api/oauth-clients*`、`/api/marketplace*`、`/api/auth/*`、`/api/provider-preferences*`、`/api/actions/:id/execute` 等）带 Token 404、未授权 401；方法不符（如 `POST /api/providers`、`POST /api/connections`、`GET /api/oauth/authorizations`）同样 404。测试逐条探测 23 条 OpenAPI 路径（参数化路径使用实际 id）确认均不为 404，并验证禁用路径仍 404、未授权仍 401、适配器不受影响。
- **移除旧自写接口**：`/v1/connectors`、`/v1/actions/:id/guide`、`/v1/openapi.json`、`POST /api/actions/:id/execute` 及自写 `/openapi.json` 生成均不可达；`/docs`、`/.well-known/oauth-*`、`/oauth/mcp*`、`/oauth/jwks`、`/v1/proxy/*`、`/v1/apps*`、`/v1/connections*`、`/v1/providers/*/trigger-*`、`/api/runtime-tokens*`、`/api/runtime-policy*`、`/api/scopes*`、`/api/files*`、`/api/trigger-subscriptions*`、`/api/oauth-clients*`、`/api/marketplace*` 等带 Token 404、未授权 401。静态资源拒绝编码/明文穿越与非法文件名（`/assets/..%2f...`、`.hidden`、子路径等 404）。
- **控制面服务**：`ConnectorService` 移除不再使用的 `actionDetail`/`actionGuide`/`executeAction`（动作详情与指南由边缘直接转发 runtime，保证与 MCP guide 同源且保留 runtime 错误/query）；单连接适配新增 `assertDefaultConnection`，对 `PUT/DELETE /api/connectors/:service/connection` 与 `POST /api/connectors/:service/oauth/start` 拒绝非默认 `connectionName`/`alias`/query/`x-oo-connector-alias`/`x-oo-connector-app-id`（400 `unsupported_connection_name`，且不回显凭据）。
- **控制台**：`public/app.js` 动作调试改走 `POST /v1/actions/:actionId`（`{input}`，展示 runtime envelope/错误与 details）；“查看动作指南”改请求 `/api/actions/:actionId/agent.md` 并展示 markdown 文本；Agent 页工具清单改为 `list_apps`、`search_actions`、`get_action_guide`、`execute_action`；错误提示附带状态/details，仍不展示审计 ID 或凭据。
- **测试与脚本**：`test/helpers.js` 新增 `mountApp`（临时回环端口挂载 `app.fetch`，请求 URL origin 与 `config.publicOrigin` 不同，验证边缘不依赖请求 origin）、`connectMcpClient`（根 `node_modules` 的 `Client` + `StreamableHTTPClientTransport`）、离线测试 Provider 包（`echo_probe` no-auth、`probe_cred` api_key）与 `mcpRaw`（兼容 runtime 的 JSON/SSE 响应）。`scripts/ui-check.mjs` 增加“动作指南（agent.md）”和“Agent 页 4 工具且无 `list_connectors`”断言。`test/agent.test.js` 新增“OpenAPI 列出的控制面路径经边缘可达”用例：安装 `echo_probe`/`probe_cred`/`github` 与（LAN 可用时）假远端 MCP，逐条探测 23 条 OpenAPI 路径（含保存/删除连接、OAuth 配置保存/删/授权、custom-mcp 增/查/改/同步/删），断言均非 404、禁用路径仍 404、未授权仍 401、`/api/connectors*` 等适配器正常；无 LAN 时按条件跳过 custom-mcp 参数化路径并验证非法创建由 runtime 返回 400。`scripts/acceptance.mjs` 增加控制面 GET 路径探测与未授权 401 覆盖。

### 相对 T01 原生基线的差异（T04 相关）

| 项 | 原生基线 1.12.1 | T04 结果 |
| --- | --- | --- |
| 访问链路实现 | 自写最小运行时 MCP/AgentService 叠加在 runtime 之上 | 只保留 runtime 原生 `/mcp`、`/mcp/tools`、`/v1/*`、`/openapi.json`、`/oauth/callback`；边缘仅鉴权/越界/转发与控制面适配 |
| 鉴权 | admin/runtime 双 Token + 权限矩阵 | 单一本地 Token；Edge 401 形状与 native 对齐；`/v1/health`、`/mcp*`、`/api/*` 均需 Token；`/health`、`/openapi.json`（边缘注入 Token）、`/oauth/callback*` 公开 |
| MCP 工具 | 5 工具（含 `list_connections`） | 恰 4 工具；真实客户端 `initialize → tools/list → list_apps → search_actions → get_action_guide → execute_action` 通过；`/mcp/tools` 同源 |
| 控制面 API | `/api/*` 为 runtime admin 全量（providers/connections/oauth/custom-mcp/runs/...） | 边缘暴露控制台适配器（`/api/connectors*`、`/api/packages*`、`/api/mcp-services*` 等）以及 OpenAPI 列出的目标 runtime 控制面路径（providers/actions/connections/oauth configs+authorizations/custom-mcp，鉴权后原样转发，与 `/openapi.json` 23 条路径一致）；禁用能力（runs/files/triggers/oauth-clients/marketplace/runtime tokens/policy/scopes 等）仍 404 |
| 动作执行与指南 | `/v1/actions/:id` 带审计 meta；`agent.md` 与 MCP guide 存在传输示例差异且无输出 schema | 经边缘与 MCP 一致：成功 `meta:{}`、失败 `meta:{actionId}`、无审计/连接元数据；`agent.md` 与 MCP guide 除 Execute 示例外同源且含完整输入/输出 schema |
| 单连接 | 命名连接/别名/多账号 | 控制面适配与 `/v1`、`/api/actions/:id/agent.md` 均拒绝非默认连接名/别名/查询/头；仅默认连接可保存、执行与删除 |
| 搜索 | `/v1/actions/search` 含 schema；MCP 紧凑摘要 | 保持：`/v1` 含 `authenticated` 与 schema，MCP 仅 `{id,description,available}`；两者搜索域一致 |

### 偏差与未验证项

- **`ConnectorService.actionGuide` 移除**：ticket 提到“`actionGuide` 走 `/api/actions/:actionId/agent.md`”；实现改为边缘直接把 `GET /api/actions/:actionId/agent.md` 与 `GET /api/actions/:actionId` 转发 runtime，从而保留 query（如 `connectionName` 400）、状态码、响应头与 runtime 错误形状，并让 MCP/HTTP 指南真正同源；`ConnectorService` 只保留控制面适配方法。行为满足验收，字面方法名不再存在。
- **控制面路径补齐（lead 复核后收尾）**：初版按 ticket 白名单将 `/api/providers*`、`/api/actions`、`/api/actions/search`、`/api/connections*`、`/api/oauth/configs*`、`/api/oauth/authorizations`、`/api/custom-mcp*` 边缘 404，导致与 `/openapi.json` 的 23 条路径不一致；`0f29215` 已按 lead 要求改为鉴权后原样转发这些目标控制面路径，并补齐测试与验收探测。现在 OpenAPI 列出的 23 条路径均可达且不是 404；禁用路径仍 404。
- **`/api/oauth/configs*` 的方法集合**：按 lead 要求边缘对 `GET/PUT/DELETE /api/oauth/configs` 与 `GET/PUT/DELETE /api/oauth/configs/:service` 均放行转发；runtime 原生只实现 `GET /api/oauth/configs` 与 `PUT/DELETE /api/oauth/configs/:service`（T03 OpenAPI 亦只列这些），因此边缘放行但 runtime 未实现的方法由 runtime 返回其原生 404（例如 `GET /api/oauth/configs/:service`、`DELETE /api/oauth/configs`），未在边缘伪造响应。
- **`/api/custom-mcp*` 参数化路径测试条件**：`/api/custom-mcp/{service}` 与 `/api/custom-mcp/{service}/sync` 的“非 404”探测需要 LAN 非回环假 MCP 服务（OpenConnector 网络策略阻止回环）；无 LAN 环境按条件跳过这两项并验证 `POST /api/custom-mcp` 非法输入由 runtime 返回 400（不是边缘 404）。当前环境 LAN 可用，23 条路径全部实际探测通过。
- **`scripts/ui-check.mjs` 小幅扩展**：T04 ticket 写作用域未列 `scripts/ui-check.mjs`；按任务要求“如当前 UI 用例因接口切换需同步更新，保持验证”增加了动作指南与 Agent 4 工具断言，未重写 UI 检查；T05/T07 继续完善。
- **MCP 传输形态**：runtime 原生对 `POST /mcp` 可返回 JSON 或 SSE（`text/event-stream`，取决于 Accept/协商）；边缘不缓冲、不改写、不重编码，原样透传响应头/体；真实客户端与测试均兼容两种形态。`src/server.js`（不在 T04 写作用域）在写回 socket 前会收集响应体，真实流式增量输出未验证。
- **真实外部环境**：真实 GitHub OAuth 回调/token 交换、真实企业微信（扫码/MCP URL）、真实禅道 21.7.9、真实远端 MCP 服务仍未验证（与 T01/T03 一致，列为人工验证项）；`/oauth/callback` 仅验证公开可达与缺参 400，真实回调重定向/完成页未执行。
- **备份恢复后的 Agent 旧 Token 失效**：恢复流程复用 `settings.reload()` + `runtime.open()`，轮换/重置已验证旧 Token 对 Agent 路径立即 401；恢复路径未单独新增 Agent 旧 Token 断言（现有恢复往返测试通过）。
- **文档同步**：`docs/**`、README/AGENTS 与依赖/体积记录由 T08 统一更新（本 ticket 未改文档）；T05/T07 负责 UI 审计与收尾。

