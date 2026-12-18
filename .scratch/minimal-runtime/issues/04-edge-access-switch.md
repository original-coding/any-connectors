# T04 访问链路切换

> Status: ready-for-agent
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

（完成后填写：提交号、命令、测试结果、相对 T03 的接口变化、偏差/未验证项。）
