# T05 接入流程与可用性对齐

> Status: resolved
> Slice: 接入体验
> Blocked by: T04
> Write scope: `docs/core-chain-checklist.md`、`public/**`、`src/connector-service.js`、`src/wecom-scan-service.js`、`scripts/ui-check.mjs`、新增/调整测试（如 `test/onboarding.test.js`）、`.scratch` 记录。不修改 `vendor/**`；如发现 runtime 契约缺陷，记录并交由 T08/后续修复。

## 目标

按 [连接器接入实施标准](../../../docs/connector-onboarding-standard.md) 与功能设计第 3 节 7 环节，审计并修复控制台与控制面的接入体验，产出 `docs/core-chain-checklist.md`；让每个目标 Provider 的引导、字段、错误、状态、动作调试与 Agent 接入都对齐 OpenConnector 已验证流程与官方来源。

## 输入与上下文

- [功能设计](../../../docs/functional-design.md) 2.1–2.4、3、5；[技术设计](../../../docs/technical-design.md) 4.3–4.5；[实施计划](../../../docs/implementation-plan.md) T5；[T01 基线对照](../baseline-comparison.md)（setup/字段/接入响应结构）；[T04 ticket](04-edge-access-switch.md)。
- 目标 Provider：`github`、`hackernews`、`wecom_bot`、`wecom_mcp`、`zentao` + 自定义远端 MCP。
- 运行 UI 检查：`node scripts/ui-check.mjs`（需 Chrome/Playwright，本机已有：`/opt/google/chrome/chrome`、`/opt/dsh-e2e` 的 playwright-core）；Node 用 `.tools/node24/bin/node`；只使用自动化隔离数据目录（`data/acceptance*`）与假服务，不触碰 `tmp/acceptance` 人工验收环境。
- 现有 UI 功能较全，重点是审计缺口并修复，不重写。

## 7 环节审计清单（逐项检查并修复）

1. **Provider 列表/详情**：名称、描述（URL 可点）、官网入口、分类、鉴权方式、动作数与动作列表；数据来自 runtime 目录；禁用包/无 catalog 时状态正确。
2. **setup 字段**：所有鉴权方式与选择入口；每个字段标签/必填/可选/占位/说明/secret 提示/inputType；`registration`/`help` 帮助文案与链接；`oauthClient.expectedRedirectUri` 回调地址；`missingFields` 缺失 OAuth 配置提示；`auth.description` 与字段说明中的 URL 自动链接化（可点击、新窗口）；`connector.json` 的 `help.description`/`help.docsUrl` 作为补充引导；OAuth 表单也应展示 Provider 描述/帮助/字段说明/注册步骤，而不是仅在非 OAuth 分支展示。
3. **接入执行**：
   - 凭据校验成功/失败：失败提示脱敏、不覆盖旧连接；校验中按钮状态；“已校验/未验证”标识与 `credentialValidation` 一致；no-auth 连接。
   - OAuth：保存客户端配置（含错误提示）、发起授权、授权链接打开、回调完成态与连接刷新/轮询（或明确刷新指引）；缺失配置时提示。
   - 自定义远端 MCP：添加（no-auth/headers/oauth2、transport、service）、测试并同步、同步失败保留上次工具集合并显示 `syncError`、启用/禁用、更新（至少显示名/启停；`PATCH /api/custom-mcp/:service` 的“改”在 UI 可达）、删除；错误脱敏。
   - 企业微信机器人扫码：入口、二维码本地生成、5 分钟有效、轮询等待/成功/失败/过期、Secret 不出现、手动回退指引；失败/过期后仍可手动填写。
   - 连接保存/删除失败提示明确、脱敏、可操作。
4. **连接确认**：已连接/待配置/已禁用；已校验/未验证；启停/删除（Provider 包与 MCP 服务均覆盖）；连接信息不回显凭据；禁用保留连接、卸载删除连接。
5. **动作**：列表/搜索；指南（`/api/actions/:actionId/agent.md`，markdown 展示）；调试执行走 `POST /v1/actions/:actionId` 真实执行；输入示例/schema 加载（`GET /api/actions/:actionId`）；成功/失败/未知动作/无效输入提示脱敏可诊断；执行结果不展示执行审计 ID。
6. **Agent 接入**：MCP/HTTP/OpenAPI 地址正确；Token 查看/复制/轮换；客户端配置片段与实际参数一致（4 工具 `list_apps`、`search_actions`、`get_action_guide`、`execute_action`）；工具说明与 `/mcp/tools` 一致；空态/失败态清晰；链接在新标签页可达（OpenAPI）。
7. **状态与错误**：全站错误/空态/加载态明确；错误不含凭据、token、原始上游正文；404/400/401/502 映射合理；可操作提示（重试/回退/刷新）；无死链。

## 必须交付

1. **`docs/core-chain-checklist.md`**：按 7 环节 + 接入标准条目逐项列出：目标行为、实现位置（文件/接口）、验证方式/证据（测试名/UI 检查/人工步骤）、状态（通过 / 人工验证项 / 未验证及原因）。引用目标文档；不写变更历史；从 `docs/README.md` 或相关文档加入口由 T08 完成（可先在 T05 添加并告知 T08）。人工验证项如实标注：真实 GitHub OAuth、真实企业微信扫码/MCP URL、真实禅道 21.7.9。
2. **修复审计发现的所有自动化可覆盖缺口**（上述 7 项）；保持最小运行时与既有视觉语言；不引入新依赖（若确需新增，先说明用途/替代/体积并记录）。
3. **自动化覆盖**：
   - 更新 `scripts/ui-check.mjs` 覆盖：首页/详情官网与帮助链接、字段说明链接可点、鉴权方式切换、凭据校验成功/失败（假禅道 REST）、OAuth 表单与授权入口（GitHub 假配置）、自定义 MCP 添加/同步/失败保留/删除（假 MCP 服务）、企业微信扫码入口（模拟官方端点或至少入口/回退提示）、动作指南与真实调试、连接启停/删除、Agent 页 4 工具与配置片段与 `/mcp/tools` 一致、设置/备份/重置入口、无死链/无控制台错误。保持 `data/acceptance-ui` 隔离与清理。
   - 新增/扩展 API 测试覆盖 7 环节中可由假服务验证的部分（如 setup 字段完整性、OAuth 配置/授权入口、校验失败保留旧连接、MCP 失败保留工具、扫码失败回退、动作指南同源、Agent 工具清单一致性）。
   - 运行 `npm test`、`node scripts/ui-check.mjs`、`npm run verify`（Node 24）；记录结果。
4. 如发现 T03/T04 契约缺口（例如 runtime 返回字段缺失/错误形状），在 ticket 中记录证据并最小修复；跨写作用域改动交回 lead/T08 处理。

## 验收

- `docs/core-chain-checklist.md` 覆盖 7 环节与接入标准，每项有实现/证据/状态；人工项如实标注。
- 审计发现的问题已修复或有明确阻塞记录；官网页/帮助链接/字段链接可点；失败/过期/保存失败提示明确且脱敏；扫码 Secret 不出服务端；动作调试走真实执行。
- `npm test`、`node scripts/ui-check.mjs` 通过；`npm run verify` 通过或明确记录未运行原因。

## Resolution

- 状态：已实现并验证（2026-12-18，Asia/Shanghai；Node v24.22.1、npm 11.19.1）。
- 提交：实现 `aaca5c0`（`T05：对齐接入引导与可用性并补齐核心链路验收清单`）与 `be4393a`（`T05：补充 OAuth 客户端字段说明链接覆盖`）；本 ticket 关闭记录单独提交；未 push。
- 分支/worktree：`ticket/T05-onboarding` / `.worktrees/T05`（基于 `feature/minimal-runtime-v2` 的 `a81e7f4`）。
- 集成分支：`git merge feature/minimal-runtime-v2 --no-edit` 为 `Already up to date`（集成分支仍为 `a81e7f4`，无新提交/冲突），无新代码变更；`feature/minimal-runtime-v2` 是 HEAD 祖先，`ticket/T05-onboarding` 已包含集成分支最新提交，待 lead 合并。
- 写作用域：`docs/core-chain-checklist.md`、`public/**`、`src/connector-service.js`、`scripts/ui-check.mjs`、新增 `test/onboarding.test.js` 与 `test/fixtures/{oauth_probe,unverified_probe}/`、本 ticket。未修改 `vendor/**`、`packages/**`、`src/app.js`、`src/wecom-scan-service.js`（审计后无需改动）；未触碰 `tmp/acceptance`。

### 门禁命令与结果

- `npm install --no-audit --no-fund`：通过（依赖未新增）。
- `npm test`：**57/57 通过**（Node 24，`--test-concurrency=1`）。含新增 `test/onboarding.test.js` 6 项与既有 51 项；实现后复跑通过。
- `node scripts/ui-check.mjs`：**17 组通过**；`data/acceptance-ui` 隔离并清理；`data/acceptance-ui-result.png` 截图已生成；无 pageerror / JS console 错误；仅 11 条预期失败请求的浏览器资源日志被过滤；`checkLinks` 校验站内链接与 OpenAPI 可达。
- `node scripts/check-docs.mjs`：通过（24 个 Markdown）。
- `node scripts/acceptance.mjs`：通过（独立端口 4515 / `data/acceptance`）。
- `npm run verify`：通过（上述测试 + 文档检查 + 独立验收 + UI 无头检查）；`be4393a` 后在最终工作树复跑通过；合并 `feature/minimal-runtime-v2` 后（无新提交/冲突）关键验证保持通过。

### checklist 摘要（[docs/core-chain-checklist.md](../../../docs/core-chain-checklist.md)）

- 已替换占位：按 7 环节 + 接入标准逐项列出目标行为、实现位置、验证证据（测试名/UI 检查组/人工步骤）与状态；附验证环境、偏差说明、人工验证项、T07/T08 后续收尾。
- 7 环节（自动化可覆盖部分）：全部通过；接入标准逐项：全部通过（自动化）/ 真实环境为人工项。
- 人工验证项如实标注为**未验证**：真实 GitHub OAuth（授权/回调/token 交换/真实 API）、真实企业微信（扫码创建机器人、真实 MCP URL/权限）、真实禅道 21.7.9（真实 URL/Token/其余 9 个只读动作/Token 过期）、真实外部 MCP（SSE、Headers、OAuth 自动发现）。自动化使用假禅道 REST、假远端 MCP（LAN）、假 fetch/浏览器层模拟官方扫码响应，不冒充真实环境。

### 修复项概览

- **控制面（`src/connector-service.js`）**：
  - `detail()` 改用 `/v1/providers/:service/setup?locale=zh-CN`，中文标签/字段说明与 setup 一致；合并 runtime setup 省略的 raw `auth.description`（OAuth 表单引导用）；`listConnectors()` 补充 `description`/`homepageUrl`（卡片展示）。
  - `credentialValidation` 改为仅以 `connector.json` 显式声明 `true` 为准（未声明即“未验证”，不按 testAction 伪造校验能力；详见偏差）。
  - `upstreamError()` 仅透出 runtime 结构化错误信封的 `message`（长度/换行受限），网络错误保持中文兜底：凭据校验失败、OAuth 缺失配置、MCP 创建/同步/重名等提示可操作且脱敏；`updateMcpService()` 增加空 body 校验。
- **控制台（`public/app.js`、`public/styles.css`）**：
  - 详情：描述/官网/分类/帮助/字段链接近展示；OAuth 表单补齐 Provider 描述/帮助/`auth.description`/`clientSetup` 步骤与注册页/回调地址/`missingFields`/scopes/requiredScopes/授权选项/已配置状态；缺失配置与保存错误内联；授权后模态提供授权链接、复制、3 秒轮询与“刷新连接状态”；凭据校验中按钮禁用、失败内联提示并保留旧连接；连接删除失败提示；禁用包/MCP 保留连接、卸载/删除清理；MCP 支持重命名（`PATCH /api/custom-mcp/:service`）、同步失败 `syncError` 保留工具、手动 OAuth 端点、无效输入/启动失败内联提示；企业微信扫码支持启动失败提示、过期/失败后重新生成与“改为手动填写”切换；动作调试展示输入示例与输入/输出 schema、真实 `/v1` 执行、成功/失败提示与 details、未知动作加载错误；Agent 页端点取 `publicOrigin`、OpenAPI 新窗口、4 工具直接读 `/mcp/tools` 并展示发现顺序/默认连接、工具清单失败/空态保留端点与 Token 并可重试、Token/配置复制与轮换；列表卡片描述链接化、分类与禁用状态。
  - 错误/空态/加载态：页面路由加载占位、按钮忙碌文案、表单/同步/扫码内联错误、Agent 失败/空态重试、登录 401 回退、未知详情 404 回退；URL 仅允许 http(s)。
- **测试与 UI 检查**：
  - 新增 `test/onboarding.test.js`（6 项）：setup 字段/本地化/帮助/官网/OAuth 缺失配置与保存后状态/授权 URL 与授权选项、校验失败保留旧连接与脱敏、自定义 MCP 增/改/同步失败保留/禁用保留/删/手动 OAuth/错误透传、动作指南与 MCP 同源及输入/输出 schema/真实执行/无效输入/上游失败/未知动作/无审计、Agent 4 工具与 `/mcp/tools` 一致/端点/OpenAPI/Token 轮换。
  - 扩展 `scripts/ui-check.mjs` 至 17 组：保留既有覆盖并新增 OAuth 缺失配置/保存/授权入口与选项、校验失败保留旧连接与按钮状态、连接删除失败、动作示例/schema/未知动作/无效输入/上游失败、MCP 添加（none/headers/手动 OAuth）/改名/同步失败保留/启停保留/删除、企业微信扫码启动失败/等待/过期/失败回退/重新生成/成功、Agent 工具清单失败/空态/重试与复制/轮换、列表/详情/设置链接检查、401 重新登录、日志与页面脱敏。

### 偏差与未验证项

- **`credentialValidation` 文档待 T08 同步**：实际实现以清单显式声明为准；`docs/connector-packages.md` 仍写“未声明时按 `testAction` 推断”。实际 runtime 校验由 `credentialValidators` 执行、setup 不暴露 `testAction`，故采用保守“未声明=未验证”，避免伪造校验能力；需 T08 更新该文档表述（已在 checklist 第 3 节记录）。
- **自定义 MCP OAuth 自动发现**：LAN 假 MCP 会被 runtime Provider 出站策略先拒绝（`request URL must not target private or reserved IP addresses`），本次验证该失败透出（502、脱敏）；手动 OAuth 端点创建与授权 URL 已覆盖；真实公网自动发现/令牌交换为人工项。
- **自定义 MCP SSE**：界面提供选项；自动化假服务为 Streamable HTTP；SSE 真实端点未验证。
- **扫码 UI 自动化**：服务层 mock 官方 fetch（`test/wecom-scan.test.js`）、UI 层用浏览器层模拟扫码 API 响应；未访问真实企业微信。
- **OAuth 回调完成态**：自动化验证配置保存、授权 URL、授权选项与“刷新/轮询”指引（未授权时显示“尚未检测到授权完成”）；真实回调成功态与“OAuth 已授权”徽章的真实链路为人工项。
- **未改动范围**：`src/app.js` 访问路由/边缘转发契约、`vendor/**`、`packages/**` 未改；MCP 改名复用 T04 已放行的 `PATCH /api/custom-mcp/:service`。
- **后续**：T07 补充脱敏截图存档与页面/入口最终收口；T08 同步 `docs/README.md` 入口、`docs/connector-packages.md` 校验说明与验收记录。
