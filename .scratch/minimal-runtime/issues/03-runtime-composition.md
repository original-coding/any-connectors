# T03 运行时组成收敛

> Status: resolved
> Slice: 运行时核心
> Blocked by: T02
> Write scope: `vendor/open-connector/**`（**不得改** `src/providers/{github,hackernews,wecom_bot,wecom_mcp}/**` 与 `assets/.../apps/*.json`；改 `UPSTREAM.md` 记录修改）、新增 `test/runtime-composition.test.js`。不修改 `src/`、`public/`、`packages/`、`scripts/`（应用访问层切换由 T04 做；T03 完成时现有 `npm test` 仍须通过）。

## 目标

把 vendored runtime 裁剪到 [技术设计](../../../docs/technical-design.md) 第 3 节的目标组成：MCP 恰为 4 工具、单连接默认连接、单 Token、无审计执行面；多连接/策略治理/runs/触发器/市场/代理/文件/MCP resources/入站 OAuth AS 等能力及其路由、工具、OpenAPI 文档不出现。

## 输入与上下文

- [T01 对照清单](../baseline-comparison.md)、`test/fixtures/native-baseline-1.12.1.json`；[功能设计](../../../docs/functional-design.md) 2.1–2.3、4.1–4.2；[技术设计](../../../docs/technical-design.md) 3、4；[实施计划](../../../docs/implementation-plan.md) T3。
- 目标 Provider 集：`github`、`hackernews`、`wecom_bot`、`wecom_mcp`（内置）+ `customProviders`（禅道/测试假 Provider）+ 自定义远端 MCP。
- 现有应用（T04 前）仍走 `src/app.js` 自写 MCP/AgentService，但调用 runtime 的 `/api/providers`、`/api/actions/:id`、`/api/actions/:id/agent.md`、`/v1/actions*`、`/api/connections`、`/api/oauth/*`、`/api/custom-mcp*`；这些路径与响应必须保持兼容，直到 T04 切换。

## 目标契约（必须实现）

### 1. MCP 4 工具（`vendor/open-connector/src/mcp.js`）

- `tools/list` 恰为 4 个，顺序与名称：`list_apps`、`search_actions`、`get_action_guide`、`execute_action`；删除 `list_connections`。
- 工具名称、title、描述、schema 以原生 5 工具为基线，按单连接/无审计/无策略收敛；不得再出现 `list_connections`、`connectionName`、`redactInputPaths`、多账号、`executionId`/`auditPersisted`/policy 相关说明。
- `list_apps`：参数 `query`、`cursor`、`limit`（沿用原生）；结果 `{ok:true,data:[{service,displayName}],nextCursor}`。
- `search_actions`：参数 `query`（必填）、`service`、`limit`（沿用原生）；结果 `{ok:true,data:[{id,description,available}]}`，不含 schema。
- `get_action_guide`：参数仅 `{actionId}`；结果 `{ok:true,data:{capability,markdown}}`。
  - `capability` 沿用原生 `operationType`/`execution`/`authTypes`/`requiredScopes`/`providerPermissions`/`connection`，**移除 `policy`**，并补充 `inputSchema`、`outputSchema`（满足功能设计的“完整输入/输出 schema”；在 T01 对照中记录为目标适配）。
  - `markdown` 沿用原生指南结构，移除多连接/策略内容：去掉 `connectionName` 提示、`Execution Policy` 段；保留输入参数表、Required Scopes、Provider Permissions、Current Connection（默认单连接）、Notes For Agents；**新增完整输入/输出 schema 段**（例如 `## Input Schema` / `## Output Schema`，JSON 代码块，输出 schema 与 `GET /api/actions/:actionId` 一致），满足功能设计“指南（markdown + 完整输入/输出 schema）”。MCP 传输示例只出现 `execute_action` + `actionId`/`input`。
  - HTTP 指南 `GET /api/actions/:actionId/agent.md` 使用同一 `renderActionMarkdown`：同样含完整输入/输出 schema、无 `connectionName` 提示、无 `Execution Policy` 段；与 MCP `get_action_guide` 的 `markdown` 除 Execute 传输示例（MCP 工具调用 vs curl/TS）外保持同源一致；两者均不得出现多连接/策略/审计措辞。
  - 未知动作/连接错误沿用原生错误码与结构（`{ok:false,error:{code,message}}`）。
- `execute_action`：参数仅 `{actionId, input}`；成功 `{ok:true,data}`，失败 `{ok:false,error:{code,message}}`；**不返回** `executionId`、`remoteExecutionId`、`auditPersisted`、`connection` 等审计/多连接元数据。`content`/`structuredContent`/`isError` 沿用原生语义（失败 `isError:true`）。
- `initialize`：`serverInfo` 沿用；`instructions` 改写为 4 工具、默认单连接、无策略/审计；capabilities 只含 `tools`；不注册 MCP `resources`/`prompts`（删除自定义 MCP resource handlers 与 capability）。
- `GET /mcp/tools`：与 `tools/list` 同 4 工具、同 name/title/description。

### 2. 路由与运行时组成

允许保留的 runtime 路由（以目标能力为准）：
- 健康：`GET /health`（公开）、`GET /v1/health`（需 Token）。
- 目录/动作：`GET /api/providers`、`GET /api/providers/:service`、`GET /api/actions`、`GET /api/actions/search`、`GET /api/actions/:actionId`、`GET /api/actions/:actionId/agent.md`；`GET /v1/providers`、`GET /v1/providers/:service/setup`、`GET /v1/actions`、`GET /v1/actions/search`、`GET /v1/actions/:actionId`、`POST /v1/actions/:actionId`。
- 连接：`GET /api/connections`、`PUT /api/connections/:service`、`DELETE /api/connections/:service`（单连接默认连接）。
- OAuth：`GET/PUT/DELETE /api/oauth/configs`、`GET/PUT/DELETE /api/oauth/configs/:service`、`POST /api/oauth/authorizations`、`GET /oauth/callback`。
- 自定义 MCP：`GET/POST /api/custom-mcp`、`GET/PATCH/DELETE /api/custom-mcp/:service`、`POST /api/custom-mcp/:service/sync`。
- MCP：`POST /mcp`、`GET/DELETE /mcp`（405）、`GET /mcp/tools`。
- 文档：`GET /openapi.json`。

必须移除（认证后返回 404；未认证走统一 401）：
- 多连接/应用：`/v1/apps*`、`/v1/connections*`、`/v1/connection-requests*`、`/api/oauth/connection-requests*`；命名连接参数与 `x-oo-connector-app-id`/`x-oo-connector-alias` 不再被接受（见下）。
- 策略/令牌/范围：`/api/runtime-tokens*`、`/api/runtime-policy*`、`/api/scopes*`、`/api/auth/session`、`/api/auth/logout`。
- 审计/文件/触发器/市场/代理：`/api/runs*`、`/api/files*`、`/api/trigger-subscriptions*`、`/api/marketplace*`、`/api/oauth-clients*`、`/v1/proxy/*`、`/v1/providers/:service/trigger-permissions`、`/v1/providers/:service/triggers/*`、事件验证路由。
- 入站 OAuth AS 与 SaaS：`/oauth/mcp*`、`/oauth/jwks`、`/.well-known/oauth-*`、`/oauth/saas/complete`、`/docs`（Scalar 文档页；只保留 `/openapi.json`）。
- MCP resources/prompts。

组成收敛要求：
- `connector-runtime.js` / `connect-app.js`：不再初始化或启动 marketplace、SaaS、triggers、transit files、runtime tokens、入站 OAuth AS、runs 审计、idempotency、scopes/policy 存储、客户端 OAuth 管理；只构造目标能力所需对象（catalog、connections、oauthClientConfigs、oauthFlow、customMcp、actions、providerLoader、runtime database 的 connection/custom-mcp/oauth 存储、network、secret codec、本地 Token 鉴权）。允许保留默认放行的 `ActionPolicyService` 作为内部执行检查，但不暴露策略管理/策略字段。
- **单 Token 鉴权**：`adminToken` 与 `runtimeToken` 使用同一本地 Token；简化 `server/api/auth.js` 为纯 Bearer 常量时间比较（去掉 cookie session、tenant/scoped token、OAuth AS、transit file、event verify 分支）；公开路径仅 `/health` 与 `/oauth/callback`；`/v1/*`、`/mcp*`、`/openapi.json`、`/api/*` 均需 Token。
- **单连接**：`api/connections` 与 `v1` 执行路径只接受默认连接。`readConnectionName` 读到非 `default` 的名称（body `connectionName`/`alias`、query、`x-oo-connector-alias`）时返回 400（如 `unsupported_connection_name`）；`x-oo-connector-app-id` 与非默认连接 ID 被拒绝/忽略（不得选出第二个连接）；MCP 不暴露命名连接参数。保存连接只写默认连接；`GET /api/connections` 只暴露默认连接。
- **无审计执行面**：`ActionRunner` 不再写 runs 审计（执行后 SQLite `runs` 表计数为 0）；`/v1/actions/:actionId` 返回 `{success,message,data,meta:{}}`（错误 `{success:false,message,data,errorCode,meta:{actionId}}`），不出现 `executionId`/`auditPersisted`/`remoteExecutionId`；去掉 `Idempotency-Key` 语义；错误状态映射与脱敏沿用原生。
- `/v1/actions/search` 保持原生 HTTP 返回（含 action 元数据/schema），MCP `search_actions` 保持紧凑摘要（与原生一致）；`/v1/providers/:service/setup` 与 `/api/providers*` 结构保持不变。
- **Provider 元数据**：`/api/providers*` 与 `/v1/providers*` 保持结构兼容（Provider catalog 文件不改），但不暴露目标组成外的触发器元数据：序列化时移除 `triggers`、`triggerPermissions` 等触发器字段（`/api/providers/:service` 与 `/v1/providers` 均不出现）；动作/鉴权/setup/官网/分类等字段保留。
- **OpenAPI 裁剪**：`/openapi.json` 只列出实际暴露的路径与目标 tag/安全方案；`/mcp` 描述与 `/mcp/tools` 呈 4 工具；不出现 `list_connections`、`connectionName`、`redactInputPaths`、runs/files/triggers/proxy/scopes/tokens/OAuth AS/多连接；`/v1/actions/{actionId}` 响应 schema 与无审计 meta 一致；`/v1/health` 标注需要 Bearer。保持 schema 引用有效。

### 3. 记录与测试

- `vendor/open-connector/UPSTREAM.md` 追加 T03 修改记录：修改文件、原因、对应基线对照条目；Provider 文件与 catalog 校验和必须保持不变（重算确认）。
- 新增 `test/runtime-composition.test.js`（直接启动 vendored runtime，不经过 `src/app.js`）：用假自定义 Provider（no-auth echo，带输入/输出 schema）+ 一个需凭据 Provider（可用 github 或假 Provider）+ 假远端 MCP 服务（LAN 地址，同现有 mcp 测试方式）+ zentao 假 REST（可选）覆盖：
  - 4 工具名称/顺序、参数 schema（`get_action_guide` 仅 `actionId`；`execute_action` 仅 `actionId`/`input`）、`/mcp/tools` 与 instructions；`initialize` capabilities 无 resources。
  - `list_apps → search_actions → get_action_guide → execute_action` 成功链路；`guide` 含 markdown + inputSchema/outputSchema 且无 `connectionName`/`Execution Policy`；`execute` 成功/未知动作/无效输入/未连接错误，结果无审计/多连接字段；`runs` 表 0 行。
  - 所有“必须移除”路径在带 Token 请求下 404；关键允许路径可用。
  - 单连接：PUT 非默认 `connectionName` 400；`/v1/actions/:id` 带 `connectionName`/`x-oo-connector-alias` 400；默认连接成功且只有一份。
  - `/openapi.json` 路径集合与允许集合一致；全文无禁用词；`/mcp` 描述为 4 工具；`/v1/actions/{actionId}` 无执行审计 meta。
  - 鉴权：无/错 Token 401（`/health`、`/oauth/callback` 例外）；错误形状与原生一致。
  - 自定义 MCP 增/同步/执行（失败保留上次工具）；OAuth 配置保存与授权 URL（github，假 client）；Provider catalog 4 个内置 + 自定义注册；可直接验证 `github` setup 字段与动作数量。
  - 断言 Provider 文件校验和未变。
- 现有 `npm test` 全绿（T03 不改 `src/app.js` 自写访问层）；`node scripts/check-docs.mjs` 通过。
- Node 用 `.tools/node24/bin/node`。

## 验收

- `tools/list` 恰 4 工具、`/mcp/tools` 一致、无 resources；单连接、无审计、无策略/多连接等能力在运行时可观察范围内缺失（路由 404、OpenAPI 不列、结果不含字段、无 runs 写入）。
- 目标 HTTP/MCP 能力（目录、setup、连接、OAuth、自定义 MCP、动作搜索/指南/执行、包加载/重建）仍可用；Provider 执行路径未改写。
- 现有测试通过 + 新增组成测试通过；UPSTREAM.md 修改记录与 Provider 校验和完整。

## Resolution

- 状态：已实现并验证（2026-12-18，Asia/Shanghai；Node v24.22.1、npm 11.19.1）。
- 提交：实现 `d54f68b`（`T03：收敛运行时组成：4 工具 MCP、单连接、单 Token 与路由/OpenAPI 裁剪`）；合入集成分支最新提交 `2e91364`（合并 `feature/minimal-runtime-v2` 的 T06 `708409b`，无冲突）；补充 `da439cf`（单 Token 等价接受、OpenAPI 路径参数、UPSTREAM 数值）。本 ticket 关闭记录单独提交；未 push。
- 分支/worktree：`ticket/T03-runtime-composition` / `.worktrees/T03`。

### 门禁命令与结果

- `npm install --no-audit --no-fund`：依赖经 `file:vendor/open-connector` 链接；裁剪依赖后重装显示移除 228 个包，最终 `node_modules` 106 个包。`postinstall` 裁剪保持幂等。
- `npm test`：**47/47 通过**（合并 T06 后；含新增 `test/runtime-composition.test.js` 6 项、`provider-list.test.js` 6 项、`package.test.js` 9 项、`wecom-scan.test.js` 7 项、`zentao.test.js` 3 项及既有 agent/mcp/lifecycle 用例）。T03 完成、T06 合并前为 35/35 通过。
- `node --test --test-concurrency=1 test/runtime-composition.test.js`：**6/6 通过**（直接启动 `vendor/open-connector/src/server/connector-runtime.js`，不经过 `src/app.js`）。
- `node scripts/check-docs.mjs`：通过（24 个 Markdown）。
- `node scripts/measure-runtime.mjs`：vendor 3,100,936 bytes / 2.96 MiB / 568 文件（Provider 源码 40、catalog 4）；直接依赖 12 个；`node_modules` 106 包 / 30,114,168 bytes（28.7 MiB）；冷启动 `startMs` 15、RSS 77.9 → 82.8 → 88.5 MB、4 Provider / 217 动作。
- `node scripts/acceptance.mjs`：通过（旧自写访问层仍由 `src/app.js` 提供，MCP 工具名仍为 T04 前的旧值）；`node scripts/ui-check.mjs`：通过（T04 前 UI 兼容性回归）。
- `node scripts/baseline.mjs`：可运行，fixture 与 T01 记录逐字节一致（未改 `test/fixtures/native-baseline-1.12.1.json`）。
- `test/provider-list.test.js`：KEEP Provider 40 个源码 + 4 个 catalog 校验和与 `UPSTREAM.md` 一致；`prune-runtime` 幂等；Provider 文件/catalog 未改写。

### 相对 T01 基线的逐项差异

| 项 | 原生基线 1.12.1 | T03 结果 |
| --- | --- | --- |
| MCP 工具 | 5 工具（含 `list_connections`），`get_action_guide` 有 `connectionName`，`execute_action` 有 `redactInputPaths`/`connectionName` | 恰 4 工具：`list_apps`、`search_actions`、`get_action_guide`（仅 `actionId`）、`execute_action`（仅 `actionId`/`input`）；`/mcp/tools` 同源同序 |
| `get_action_guide` | `capability` 含 `policy`、无 schema；markdown 含 `connectionName` 提示与 `Execution Policy`、无输出 schema | `capability` 去 `policy`、补 `inputSchema`/`outputSchema`；markdown 去掉 `connectionName`/`Execution Policy`，新增完整 `## Input Schema`/`## Output Schema`；MCP 与 `/api/actions/:id/agent.md` 除 Execute 示例外同源 |
| `execute_action` | 成功含 `executionId`/`auditPersisted`/`connection`；失败含 execution/audit 元数据 | 成功 `{ok:true,data}`、失败 `{ok:false,error}`；无 execution/audit/connection 元数据；`content`/`structuredContent`/`isError` 沿用原生；`/v1/actions/:id` 成功 `meta:{}`、失败 `meta:{actionId}`，`runs` 表 0 行 |
| `initialize`/resources | `capabilities` 含 `tools` + `resources`；自定义 MCP resource handlers | `capabilities` 仅 `tools`；不注册 resources/prompts；instructions 改写为 4 工具、默认单连接、无策略/审计；`/mcp` 与 `/mcp/tools` 一致 |
| 路由/OpenAPI | 58 条 OpenAPI 路径；含 apps/connections v1、runtime tokens/policy/scopes、runs/files/triggers/proxy/OAuth clients/marketplace/事件验证；`/docs`、入站 OAuth AS、SaaS | 23 条目标路径（基线 §4.1 集合）；所有“必须移除”路径带 Token 404、未认证 401；`/docs`、`/oauth/mcp*`、`/oauth/jwks`、`/.well-known/*`、`/oauth/saas/*` 等不可达；`/openapi.json` 无禁用词/多连接/审计描述，`/v1/health` 显式 Bearer，schema 引用有效；`/oauth/callback` 保留为公开路由但不在 OpenAPI 列出（沿用原生） |
| 单连接 | 多连接/命名连接/别名/`x-oo-connector-app-id`/虚拟与命名账号 | 仅默认连接：非默认 `connectionName`/`alias`/query/`x-oo-connector-alias`/`x-oo-connector-app-id` 在连接与执行路径返回 400 `unsupported_connection_name`；`GET /api/connections` 仅默认连接；MCP 不暴露账号参数；OAuth 授权同样拒绝命名连接 |
| 鉴权 | admin/runtime 双 Token 矩阵；cookie 会话；scoped/JWT/OAuth AS/事件验证分支 | 单一本地 Bearer Token（`adminToken`/`runtimeToken` 作为同一 Token 等价常量时间比较）；公开路径仅 `/health` 与 `/oauth/callback*`；其余（`/api/*`、`/v1/*`、`/mcp*`、`/openapi.json`）均需 Token；401 形状与基线一致 |
| 无审计/幂等 | runs 审计与 `Idempotency-Key` 重放 | `ActionRunner` 不写 runs；SQLite `runs` 0 行；`Idempotency-Key` 无语义（同 key 重复执行）；无 idempotency store 构造 |
| Provider 元数据 | `/api/providers*` 暴露 `triggers`/`triggerPermissions` | 序列化时移除两个触发器字段；Provider catalog 文件与校验和不变；setup/动作/鉴权/官网/分类等结构保留 |
| 运行时组成 | 构造/启动 marketplace、SaaS、triggers、transit files、runtime tokens、OAuth AS、runs、idempotency、policy 等 | `connector-runtime`/`connect-app`/`connect-server` 只构造 catalog、默认连接、OAuth 配置/流程、自定义 MCP、动作执行、Provider loader、网络、secret codec 与本地鉴权；仅保留默认放行的内部策略检查；SQLite 只实例化 connection/custom-mcp/oauth config+state/connection-request 存储（迁移保留完整 schema，目标外 store 类保留导出） |
| 依赖/体积 | vendor 33 个直接依赖、`node_modules` 366 包 / 78.0 MiB | 裁剪为目标实际使用的 12 个直接依赖（含可选 PostgreSQL 的 `pg`）；`node_modules` 106 包 / 28.7 MiB；根 `package-lock.json` 同步更新 |
| 目标能力保留 | — | 目录/setup、默认连接保存/删除、OAuth 配置与授权 URL、自定义 MCP 增/同步失败保留/执行/删除、动作搜索/详情/指南/执行、Provider 包加载与重建、错误脱敏与 404/500 映射均通过现有与新增测试 |

### UPSTREAM 修改记录

- `vendor/open-connector/UPSTREAM.md` 已追加 T03 修改记录（逐文件原因与基线对照，覆盖 MCP/指南/鉴权/单连接/执行/路由/OpenAPI/Provider 序列化/组成/依赖/类型声明）并更新体积、依赖、启动与裁剪说明。
- KEEP Provider 文件与 catalog 校验和保持逐字节一致（重算通过）；`registry.generated.js`、`apps-index.json` 生成文件不变。
- 未删除但已不再挂载/加载的目标外模块列入 UPSTREAM 的 T08 清理清单（注意 KEEP `github` executors 仍依赖 `src/triggers/common/*` 等模块，清理时不可误删）。

### 偏差与未验证项

- **T04 前兼容**：`src/app.js` 自写访问层、`scripts/acceptance.mjs` 旧 4 工具断言与 T06 文档中的依赖/体积数字（33 依赖、366 包、78 MiB）尚未切换；按 ticket 由 T04（访问层/验收脚本）与 T08（文档同步）更新。T03 完成时现有 `npm test`、`acceptance`、`ui-check` 均通过。
- **transit files 移除**：依赖 `context.transitFiles` 的 Provider 动作（如 GitHub workflow artifact 下载、企业微信消息媒体下载）不在目标组成内，执行时会由 Provider 返回明确错误（`Transit file storage is not enabled` / `Local transit file storage is not enabled`）；未在 T03 覆盖这些动作，属目标裁剪。
- **PostgreSQL 可选后端**：保留上游 `postgres` 选项与 `pg` 依赖（默认 SQLite）；目标运行时不使用，未在 T03 验证。若 T08 决定进一步移除，可删 `src/server/storage/postgres/**` 与 `pg`。
- **真实外部环境**：真实 GitHub OAuth 授权/回调/token 交换、真实企业微信（扫码/真实 MCP URL/权限）、真实禅道 21.7.9、真实远端 MCP 服务仍未验证（自动化使用假 client/假 REST/假 MCP）；与 T01 基线一致，列为人工验证项。
- **基线脚本复现环境**：`scripts/baseline.mjs` 在本 worktree 可运行且 fixture 未变，但原生包解析到的部分上游依赖来自父级主工作区仍存在的旧 `node_modules`；若在仅安装裁剪后依赖的干净环境重放原生基线，可能缺少已移除的上游依赖，T08 复现基线时需单独准备原生依赖或使用已捕获 fixture。
- **未验证断言**：真实 OAuth 回调换取 token、`DELETE /api/connections/:service` 的完整 UI 流程、非回环 IPv4 缺失环境下的自定义 MCP 用例（测试中按条件 skip）。
