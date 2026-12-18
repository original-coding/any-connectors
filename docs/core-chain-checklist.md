# 核心链路实施与验收清单

> 目标文档：[功能设计](functional-design.md)（2.1–2.4、3、5）、[技术设计](technical-design.md)（4.3–4.5）、[连接器接入实施标准](connector-onboarding-standard.md)、[实施计划](implementation-plan.md)（T5）。
> 本清单按 **7 个核心链路环节** 与 **连接器接入实施标准** 逐项记录目标行为、实现位置、验证证据与状态；自动化使用假服务与隔离数据目录（`data/acceptance*`），真实外部环境列为人工验证项，不冒充真实验证。
> 实现证据来自 T05 分支 `ticket/T05-onboarding`；UI 截图存档与入口同步分别由 T07、T08 收尾。

## 0. 验证环境与命令

| 项 | 值 |
| --- | --- |
| 仓库 / 分支 | `/home/lightning/work/any-connectors/.worktrees/T05` / `ticket/T05-onboarding`（基于 `feature/minimal-runtime-v2`） |
| Node | v24.22.1（`/home/lightning/work/any-connectors/.tools/node24/bin/node`） |
| 自动化数据目录 / 端口 | `data/acceptance`（4515）、`data/acceptance-ui`（4516）；不触碰 `tmp/acceptance` 人工验收环境 |
| 假服务 | 假禅道 REST（LAN，假 Token）、假远端 MCP（Streamable HTTP，LAN，可切换 `tools/list` 失败）、浏览器层模拟企业微信扫码响应 |
| 测试 | `test/onboarding.test.js`（新增 6 项）、`test/mcp-client.test.js`、`test/agent.test.js`、`test/mcp.test.js`、`test/wecom-scan.test.js`、`test/zentao.test.js`、`test/package.test.js`、`test/provider-list.test.js`、`test/lifecycle.test.js`、`test/runtime-composition.test.js` |
| UI 检查 | [scripts/ui-check.mjs](../scripts/ui-check.mjs)：17 组无头检查；Chrome/Playwright 缺失时明确跳过；失败请求的浏览器资源日志单独计数，页面脚本错误与控制台 JS 错误必须为 0 |
| 真实环境 | 真实 GitHub OAuth、真实企业微信（扫码、MCP URL）、真实禅道 21.7.9 见第 4 节；本次自动化未执行 |

门禁结果（T05 收尾时执行，详见 [ticket Resolution](../.scratch/minimal-runtime/issues/05-onboarding-usability.md)）：

- `npm test`：**57/57 通过**（Node 24，`--test-concurrency=1`）。
- `node scripts/ui-check.mjs`：**17 组通过**；无 pageerror / JS console 错误；仅 11 条预期失败请求的浏览器资源日志被过滤。
- `npm run verify`：通过（测试 + 文档检查 + 独立验收环境 `data/acceptance` + UI 无头检查）。
- 截图：`data/acceptance-ui-result.png`（被忽略的自动化产物）；脱敏截图存档由 T07 完成。

## 1. 七环节逐项清单

### 环节 1：选择连接器（Provider 列表与详情）

| 项 | 内容 |
| --- | --- |
| 目标行为 | 目录与详情展示运行时目录中的真实元数据：名称、描述（URL 可点）、官网、分类、鉴权方式、动作数与动作列表；禁用包与无 catalog 状态正确。 |
| 实现位置 | `src/connector-service.js`：`listConnectors()`（补充 `description`/`homepageUrl`/`categories`，状态 `connected`/`not_configured`/`disabled`）、`detail()`（zh-CN setup、raw auth 描述合并、`disabledPackage` 分支）；`public/app.js`：`renderConnectors()`/`renderConnectorList()`（描述链接化、分类、状态徽章）、`renderDetail()`（官网 ↗、分类 tag、描述/帮助、动作数）。 |
| 验证证据 | 测试：`test/onboarding.test.js`「接入引导：目标 Provider 的 setup 字段、官网/帮助、回调地址与 OAuth 状态一致」（github/homepage、wecom_bot/wecom_mcp 官网与帮助、zentao、hackernews no-auth）；`test/agent.test.js`「控制面适配：Provider 列表/详情、动作搜索与包启停经边缘可用」「控制面适配：GitHub 复杂 Provider…」「控制面适配：企业微信机器人…」；`test/package.test.js`「内置可选包：安装、元数据可见…」。UI 检查：「Hacker News 安装、官网…」「禅道字段引导…」「企业微信机器人详情」「企业微信 MCP 帮助…」；未知详情 404 回退与未知路由；链接检查。 |
| 状态 | **通过**。GitHub / Hacker News 的 catalog 本身未定义 `description`，界面如实不补造；官网、分类、鉴权方式、动作数与列表均来自运行时目录。 |

### 环节 2：获取接入信息（setup 字段与引导）

| 项 | 内容 |
| --- | --- |
| 目标行为 | setup 展示全部鉴权方式与字段：标签、必填/可选、占位、说明、secret 提示、inputType；`help`/`clientSetup`/`registration` 帮助文案与链接；OAuth 回调地址、`missingFields` 缺失配置提示；`auth.description` 与字段说明中的 URL 自动链接化（新窗口）；`connector.json` 的 `help.description`/`help.docsUrl` 作为补充引导；OAuth 表单同样展示 Provider 描述/帮助/字段说明/注册步骤/授权选项。 |
| 实现位置 | `src/connector-service.js`：`detail()` 使用 `/v1/providers/:service/setup?locale=zh-CN`，并把 runtime setup 省略的 raw `auth.description` 合并进 `authMethods`；`public/app.js`：`renderDetail()`（Provider 描述/帮助/官网）、`credentialFormHtml()`（必填/可选、inputType、secret 提示、URL linkify、help）、`oauthFormHtml()`（描述、help、`auth.description`、`clientSetup` 步骤与注册页链接、回调地址、缺失配置、scopes/requiredScopes、授权选项、已配置状态）、`linkify()`/`safeHttpUrl()`/`externalLink()`。 |
| 验证证据 | 测试：`test/onboarding.test.js` 首项逐字段断言 github 3 种鉴权（oauth2 clientFields/scopes/requiredScopes/authorizationOptions、api_key 标签/必填/secret/placeholder/description、custom_credential 字段与 textarea/secret）、wecom_bot 字段中文标签与官方链接、wecom_mcp 单 URL、zentao URL+Token、`oauthClient` 缺失字段/回调；`test/runtime-composition.test.js`「Provider 目录与 setup…」；`test/mcp-client.test.js`（guide schema）。UI 检查：禅道字段标签/必填/secret/说明；GitHub 三种鉴权切换与字段；OAuth Probe fixture 的 Provider 描述/帮助/`auth.description`/`clientSetup` 步骤/注册页链接/客户端字段说明链接（`clientConfigFields.workspace`）/回调/缺失配置/授权选项；企业微信字段说明链接；字段说明链接均可点。 |
| 状态 | **通过**（自动化）。OAuth 表单的 `clientSetup` 在目标 Provider 中未提供，使用测试 fixture `test/fixtures/oauth_probe` 验证模板渲染；真实 Provider 的注册步骤以 Provider 元数据为准。 |

### 环节 3：完成接入

#### 3.1 凭据校验、no-auth 与连接保存/删除

| 项 | 内容 |
| --- | --- |
| 目标行为 | 保存前执行 Provider 校验器；失败不覆盖旧连接、提示脱敏且可操作；无校验器时允许保存并标记“未验证”；no-auth 使用虚拟连接；保存/删除失败提示明确、脱敏、可操作；凭据不回显。 |
| 实现位置 | `src/connector-service.js`：`saveConnection()`/`deleteConnection()`、`connectionValidationLabel` 数据来源 `credentialValidation`（仅 manifest 显式声明为 `true` 才视为“已校验”，见第 3 节偏差）、`upstreamError()` 透出 runtime 结构化错误消息（不含网络错误/上游正文）；`public/app.js`：`credentialFormHtml()`/`bindCredentialForm()`（校验中按钮禁用、`#connection-error` 内联错误、失败保留旧连接）、`overviewHtml()`（已校验/未验证/无需凭据/OAuth 已授权状态回显）、删除确认与失败提示。 |
| 验证证据 | 测试：`test/onboarding.test.js`「凭据校验：失败保留旧连接并返回脱敏可操作提示；禁用保留连接、卸载删除连接」（失败返回 Provider 脱敏诊断、旧连接 ID 不变、旧连接仍可执行、缺失字段提示非泛化、日志无凭据、未声明校验器的 `unverified_probe` 保存后 `credentialValidation=false` 且不回显、no-auth 虚拟连接）；`test/zentao.test.js`「禅道 Provider 包…」；`test/package.test.js`「启停与卸载…」；`test/lifecycle.test.js`「凭据不进入日志、错误或备份文件名」。UI 检查：「禅道字段引导、凭据校验成功与已校验标记」「凭据校验失败提示脱敏且保留旧连接」「连接删除/重建、禁用包保留连接、卸载包删除连接」「自定义 MCP（headers）保存/未验证标记…」；校验中按钮状态、删除失败保留连接均已断言。 |
| 状态 | **通过**（自动化，假禅道 REST + 假 Providers）。真实禅道 21.7.9 见第 4 节。 |

#### 3.2 OAuth（配置 → 授权 → 回调）

| 项 | 内容 |
| --- | --- |
| 目标行为 | 保存客户端配置（含错误提示、secret 不回显、回调地址可登记）；缺失配置时明确提示；发起授权并打开 Provider 授权页；授权选项进入授权 URL；回调完成态与连接刷新/轮询（或明确刷新指引）。 |
| 实现位置 | `src/connector-service.js`：`saveOAuthConfig()`、`startOAuth()`（透传 `authorizationOptionIds`）；`public/app.js`：`oauthFormHtml()`、`bindOAuthForm()`（缺失配置拦截与内联错误、保存配置错误、授权选项 checkbox、配置状态回显）、`openOAuthModal()`（授权链接新窗口、复制地址、`我已完成授权，刷新连接状态` + 3 秒轮询、未完成/成功/失败态提示）。 |
| 验证证据 | 测试：`test/onboarding.test.js` 首项（未配置 `oauth_client_config_required` → 保存配置 → `configured/missingFields/expectedRedirectUri` → 授权 URL 形状 → 授权选项 scope；非 OAuth Provider 拒绝；自定义 OAuth Provider fixture 的授权 URL）；`test/runtime-composition.test.js`「Provider 目录与 setup…」；`test/agent.test.js`「控制面适配：GitHub 复杂 Provider…」。UI 检查：「OAuth 表单展示描述/帮助/注册步骤/回调/缺失配置/授权选项，保存与授权入口可达」「GitHub 鉴权方式切换、字段引导、OAuth 缺失配置/配置保存/授权入口与选项」（空 clientId 提示、保存后状态回显、secret 不回显、`client_id`/`redirect_uri`/`scope` 断言、刷新提示）。 |
| 状态 | **通过（自动化）**；真实 GitHub 授权与 `/oauth/callback` 完成态为**人工验证项**（第 4 节）。自动化仅验证配置保存、授权 URL 与模态刷新指引，不伪造真实回调。 |

#### 3.3 自定义远端 MCP（添加/测试同步/更新/启停/删除）

| 项 | 内容 |
| --- | --- |
| 目标行为 | 添加 Streamable HTTP / SSE 服务与 no-auth/headers/oauth2（含手动 OAuth 端点、transport、service）；测试并同步；同步失败保留上次工具集合与连接并显示 `syncError`；启用/禁用；更新显示名；删除；错误脱敏；空态/失败态。 |
| 实现位置 | `src/connector-service.js`：`addMcpService()`/`updateMcpService()`/`syncMcpService()`/`deleteMcpService()`/`enableConnector()`/`disableConnector()`、`upstreamError()`；`public/app.js`：`openAddMcpModal()`（none/headers/oauth2、手动端点、请求头行、内联错误）、`overviewHtml()`（Endpoint/传输/鉴权/状态/同步时间/工具数、`#mcp-sync-error` 保留工具提示、`测试并同步工具`/`重命名`/启停/删除）、`openRenameMcpModal()`（PATCH `/api/custom-mcp/:service`）、`renderActionsTab()`（未同步/已禁用空态）。 |
| 验证证据 | 测试：`test/onboarding.test.js`「自定义远端 MCP：headers 连接、同步失败保留工具、改名、禁用保留连接、删除与错误脱敏」（headers setup 字段、保存连接、带 Header 同步、失败保留工具与 `syncError`、PATCH 改名与重名 409、禁用保留连接/工具、删除清理连接、日志脱敏）与「自定义远端 MCP：OAuth2 自动发现失败提示可操作、手动 OAuth 端点可创建」（自动发现失败映射 502 且不泄露上游正文、非法 URL 可诊断、手动 OAuth 创建与授权入口）；`test/mcp.test.js` 2 项；`test/agent.test.js`「OpenAPI 列出的控制面路径…」。UI 检查：「自定义 MCP（no-auth）添加、改名、同步失败保留工具、启停与删除入口」「自定义 MCP（headers）…」「自定义 MCP（OAuth2）自动发现失败提示、手动端点创建、配置回显与授权入口」。 |
| 状态 | **通过（自动化，LAN 假 MCP）**。SSE 传输选项已呈现但自动化仅用 Streamable HTTP 假服务；真实外部 MCP 的 OAuth 自动发现/SSE 见第 3、4 节偏差与人工项。 |

#### 3.4 企业微信机器人扫码

| 项 | 内容 |
| --- | --- |
| 目标行为 | 入口可见；二维码本地生成；5 分钟有效；等待/成功/失败/过期状态；Secret 不出服务端/浏览器；失败或过期后给出明确手动回退并可切换手动填写；`wecom_mcp` 与 `wecom_bot` 不混用。 |
| 实现位置 | `src/wecom-scan-service.js`（既有实现经审计满足：官方 `work.weixin.qq.com` 端点、本地 `qrcode-svg`、5 分钟 TTL、一次性读取、服务端保存、Secret 不返回；未改代码）；`public/app.js`：`wecomScanHtml()`（入口、回退说明、启动失败内联错误 `#wecom-scan-error`）、`openWecomScanModal()`/`openWecomScanDialog()`（本地二维码、有效期、等待/失败/过期/成功、`重新生成二维码`、`改为手动填写` 并切到自定义凭据）。 |
| 验证证据 | 测试：`test/wecom-scan.test.js` 7 项（等待/成功/一次性读取/保存失败回退/拒绝不可信二维码/过期/API 完整流程与 `wecom_bot` 连接、与 `wecom_mcp` 不混用/无子进程与本地二维码）；`test/onboarding.test.js`（`wecom_mcp` 字段与 `wecom_bot` 帮助）；`test/mcp.test.js`「企业微信复用 OpenConnector wecom_mcp…」。UI 检查：「企业微信扫码入口、本地二维码、有效期/过期/失败回退与成功提示、Secret 不出现、字段链接可点」（浏览器层模拟官方扫码响应：启动失败内联提示、等待、过期、手动回退切换、失败、重新生成、成功 toast；QR 为 `data:image/svg+xml`；无 Secret）与「企业微信 MCP…不混用扫码入口」。 |
| 状态 | **通过（自动化，假官方端点/浏览器层模拟）**；真实扫码创建机器人与真实 MCP URL 为**人工验证项**（第 4 节）。 |

### 环节 4：确认连接与动作

| 项 | 内容 |
| --- | --- |
| 目标行为 | 连接状态（已连接/待配置/已禁用）、已校验/未验证/无需凭据/OAuth 已授权与运行时一致；启停/删除覆盖 Provider 包与 MCP 服务；禁用保留连接、卸载删除连接；连接信息不回显凭据；动作列表/搜索、指南、真实调试、成功/失败/未知动作/无效输入提示（含 details 脱敏）、不展示审计 ID、空态。 |
| 实现位置 | `src/connector-service.js`：`publicConnection()`（只暴露 authType/profile 摘要，不含凭据）、`listConnectors()` 状态计算、启停/卸载/删除流程；`public/app.js`：`overviewHtml()`/`connectionValidationLabel()`、`renderActionsTab()`、`openActionDebug()`（`/api/actions/:id` 加载输入/输出 schema 与示例；`POST /v1/actions/:id` 真实执行；`#action-feedback` 成功/失败提示；错误 details 展示；不展示审计字段）、`renderLogsTab()`。 |
| 验证证据 | 测试：`test/onboarding.test.js`「凭据校验…」（禁用保留连接/卸载删除连接）、「动作：指南与 MCP 同源且含输入/输出 schema，调试执行与错误形状对齐真实链路」（manifest 双 schema、agent.md 与 MCP guide 同源、`/v1` 成功 `meta:{}`、无效输入 400 + details、上游 500 脱敏、未知动作/指南 404、无审计、`/api/runs` 404）；`test/mcp-client.test.js`（真实 MCP guide/execute 成功/错误、无审计）；`test/zentao.test.js`（10 动作、假 REST、错误脱敏）；`test/agent.test.js`（列表/搜索/包启停）；`test/package.test.js`（启停/卸载）。UI 检查：禅道待配置/已连接/已校验/未验证与启停/卸载；动作搜索空态、输入示例与输入/输出 schema、真实执行成功、无效输入 details、上游失败脱敏、未知动作加载错误内联提示、无 `executionId`/`auditPersisted`；动作指南模态含 `## Input Schema`/`## Output Schema`。 |
| 状态 | **通过（自动化）**。真实 Provider 动作（GitHub 147、Hacker News 14、禅道其余 9 个只读动作）上游执行见第 4 节。 |

### 环节 5：Agent 接入

| 项 | 内容 |
| --- | --- |
| 目标行为 | 仅配置 MCP 地址 + Bearer Token；`initialize`、`tools/list` 成功；恰 4 工具 `list_apps`、`search_actions`、`get_action_guide`、`execute_action`；MCP/HTTP/OpenAPI 地址正确；Token 查看/复制/轮换；配置片段与实际参数一致；工具说明与 `/mcp/tools` 一致；发现顺序与单连接默认行为；空态/失败态；OpenAPI 链接可达。 |
| 实现位置 | `public/app.js`：`renderAgent()`（`publicOrigin` 端点、OpenAPI 新窗口链接、Token password 展示/复制/轮换、MCP 配置片段仅 URL + Bearer Token、4 工具直接读取 `/mcp/tools` 并展示发现顺序/默认连接、工具清单失败/空态与重试且保留端点与 Token）；运行时侧沿用 T03/T04（`/mcp`、`/mcp/tools`、`/v1`、`/openapi.json`）。 |
| 验证证据 | 测试：`test/onboarding.test.js`「Agent 接入：4 工具与 /mcp/tools 一致，端点/Token/OpenAPI 可达且轮换后旧 Token 失效」；`test/mcp-client.test.js`「真实 MCP 客户端端到端…」与「/v1 与 MCP 等价…」；`test/agent.test.js`（OpenAPI 23 条路径、鉴权、转发）；`test/lifecycle.test.js`「运行时 Token 轮换…」。UI 检查：Agent 页端点/配置片段/4 工具与 `/mcp/tools` 逐项一致、发现顺序与默认连接文案、失败/空态与重试、Token 查看/复制（剪贴板断言）/轮换、旧 Token 401、OpenAPI 链接可达且新窗口。 |
| 状态 | **通过（自动化）**；真实外部 MCP 客户端接入由 T04 真实客户端测试与本节覆盖，真实环境验证见第 4 节。 |

### 环节 6：找到连接器与工具

| 项 | 内容 |
| --- | --- |
| 目标行为 | `list_apps` → `search_actions` 返回摘要与可用性；真实 MCP 客户端找到目标连接器与工具；结果与 OpenConnector 基线对照；单连接默认行为。 |
| 实现位置 | 运行时原生实现（`vendor/open-connector/` 经 T03 裁剪：4 工具、去 `list_connections`/策略/审计；T04 边缘转发）；控制台侧 `public/app.js` 动作搜索与 Agent 页发现顺序说明。 |
| 验证证据 | 测试：`test/mcp-client.test.js`（真实 `Client` + Streamable HTTP：`list_apps`、`search_actions` 摘要/可用性、`get_action_guide`、`execute_action`）；`test/runtime-composition.test.js`「MCP：恰 4 工具…」；`test/agent.test.js` OpenAPI 与 `/mcp/tools`；`test/onboarding.test.js` 动作与 Agent 项。UI 检查：Agent 页发现顺序与 `/mcp/tools` 一致；动作列表/搜索；向导说明。 |
| 状态 | **通过**（真实 MCP 客户端端到端；上游真实数据调用见人工项）。 |

### 环节 7：取说明并调用

| 项 | 内容 |
| --- | --- |
| 目标行为 | `get_action_guide` 返回指南与完整输入/输出 schema；HTTP 指南 `/api/actions/:id/agent.md` 与 MCP 同源；`execute_action` / `/v1/actions/:id` 返回结果或脱敏错误；无凭据泄露；无审计元数据；调试 UI 走真实执行。 |
| 实现位置 | 运行时 guide/execute（T03/T04）；`public/app.js`：`openActionDebug()`（指南按钮请求 `/api/actions/:id/agent.md` 并展示 markdown；调试请求 `POST /v1/actions/:id`；错误 details 展示；不展示执行审计 ID）。 |
| 验证证据 | 测试：`test/mcp-client.test.js`（guide 含完整 Input/Output Schema、与 `/api/actions/:id/agent.md` 同源、execute 成功/未知动作/无效输入/未连接错误、无审计、无凭据）；`test/onboarding.test.js`「动作：指南与 MCP 同源…」（`agent.md` 与 MCP guide 除 Execute 示例外逐字一致；成功/无效输入/上游失败/未知动作；`/api/runs` 404）；`test/zentao.test.js`。UI 检查：指南模态含完整输入/输出 schema；真实执行成功；无效输入/上游失败/未知动作提示；无审计 ID。 |
| 状态 | **通过（自动化）**；真实 Provider 上游调用见第 4 节。 |

## 2. 连接器接入实施标准逐项对照

| 标准条目 | 目标行为 | 实现 / 证据 | 状态 |
| --- | --- | --- | --- |
| 当前语言名称与描述 | 使用 OpenConnector `locale` 本地化；Provider 未提供描述时不补造 | `detail()` 以 `?locale=zh-CN` 获取 provider 与 setup；`test/onboarding.test.js` 断言中文标签（“个人访问令牌”“Webhook 密钥”“GitHub App 安装实例”）；GitHub/Hacker News catalog 无 description，界面如实省略 | 通过 |
| 官网链接 `homepageUrl` | 详情右上角显示“官网 ↗”，新窗口打开 | `renderDetail()` 的 `homepage` 链接；UI 检查断言 Hacker News/禅道/企业微信/GitHub 官网 `target="_blank"` 与 `checkLinks` | 通过 |
| 所有鉴权方式及选择入口 | github 3 种、wecom_bot 2 种、zentao/wecom_mcp 1 种、hackernews no-auth、自定义 MCP none/headers/oauth2 | `renderConnectionForm()`/`#auth-type`；`test/onboarding.test.js` 首项；UI 检查 GitHub 三种切换、企业微信两种切换、MCP 三种添加 | 通过 |
| 字段属性与 secret 提示 | 标签、必填/可选、占位、说明、secret、inputType、secret 不回显 | `credentialFormHtml()`/`oauthFormHtml()`；`test/onboarding.test.js` 字段断言；UI 检查 password/textarea、必填 `*`、可选提示、说明与 secret 提示 | 通过 |
| 官方文档/帮助链接 | `auth.description`、字段说明、`connector.json` 的 `help`、`clientSetup` 链接可点、新窗口 | `linkify()`/`externalLink()`；`detail()` 合并 raw `auth.description`；`help.description`/`help.docsUrl`；`clientSetup.steps`/`docsUrl`；UI 检查 OAuth Probe 注册链接 + 帮助链接 + auth 说明链接 + 客户端字段说明链接、企业微信字段/帮助链接；`checkLinks` | 通过 |
| 官方扫码 / OAuth / 授权引导 | 控制面直接调用官方远端；二维码本地生成；OAuth 配置/授权/回调；授权选项 | `src/wecom-scan-service.js`；`startOAuth()`/`openOAuthModal()`；`test/wecom-scan.test.js`；`test/onboarding.test.js`（授权 URL 与选项）；UI 检查扫码与 OAuth 流程 | 通过（自动化）/ 人工项 |
| 手动填写 / 粘贴回退 | 扫码失败/过期可切到手动填写；OAuth 手动登记回调与客户端配置；自定义 MCP 手动 OAuth 端点 | `openWecomScanDialog()` 的“改为手动填写”；OAuth 表单回调地址展示与手动配置；MCP 手动 OAuth 字段；UI 检查过期/失败回退切换、手动 OAuth 创建 | 通过 |
| 连接测试、保存、启停、删除、动作发现与执行 | 覆盖 Provider 包与 MCP 服务；失败保留旧连接/工具 | `saveConnection`/`enableConnector`/`disableConnector`/`uninstallPackage`/`deleteMcpService`/`syncMcpService`；`test/onboarding.test.js`、`test/package.test.js`、`test/mcp.test.js`；UI 检查全部路径 | 通过 |
| 失败/过期/保存失败提示明确且脱敏 | 不泄露凭据、Token、上游正文；校验失败保留旧连接；同步失败保留工具；扫码 Secret 不出现 | `upstreamError()` 仅透出 runtime 结构化错误；`test/onboarding.test.js` 断言无 Token/上游正文；UI 检查断言失败提示、旧连接保留、日志脱敏 | 通过 |
| 界面 URL 可点击 | 描述、鉴权说明、字段说明、帮助与官网均渲染为链接 | `linkify()`/`externalLink()`/`safeHttpUrl()`（仅 http/https）；UI 检查链接选择器与 `checkLinks` 死链扫描 | 通过 |
| 扫码 Secret 只留服务端 | 一次性读取、不返回浏览器、不写日志 | `src/wecom-scan-service.js` 既有实现；`test/wecom-scan.test.js` 与 UI 检查断言响应/页面/日志不含 Secret | 通过（自动化） |
| Provider 清单一致性 | 包清单、裁剪 `KEEP`、runtime catalog 与测试同步 | `test/provider-list.test.js`（清单/校验和/KEEP/凭据校验器一致）；`test/package.test.js` | 通过 |
| 实施要求：接入体验完整、引导来源真实 | 不补造 Provider 未提供的信息；引导来自 Provider/官方 | `detail()` 直接映射 setup/help/catalog；fixture 仅用于验证模板；见第 3 节偏差 | 通过 |

## 3. 偏差与说明

1. **`credentialValidation` 的声明规则（文档待 T08 同步）**：当前实现以 `connector.json` 的 `credentialValidation === true` 作为“已校验”的唯一依据；未声明时控制台标记“未验证”，不再按 `auth.testAction` 推断。原因：runtime 实际凭据校验由 Provider 的 `credentialValidators` 执行（`test/provider-list.test.js` 校验内置包与禅道清单与实际校验器一致），而 setup 序列化不暴露 `testAction`；按 `testAction` 推断会伪造校验能力。`docs/connector-packages.md` 中“未声明时按 auth 定义的 `testAction` 推断”的表述已与实际行为不符，需由 T08 更新为“未声明视为未验证；实际校验由 `credentialValidators` 执行”。
2. **OAuth `auth.description` 合并**：runtime 的 setup 序列化对 `oauth2` 不返回 `description`。`ConnectorService.detail()` 从 `/api/providers/:service` 的原始 `auth` 定义合并 `description`，供 OAuth 表单展示；未修改 `vendor/**`。
3. **错误透传边界**：`ConnectorService.upstreamError()` 仅透出 runtime 结构化错误信封中的 `message`（长度 ≤ 300、无换行），网络/非结构化错误仍使用本地中文兜底；测试断言错误、日志与页面均不出现凭据、Token 或上游正文。这样凭据校验失败、OAuth 缺失配置、自定义 MCP 创建/同步失败、MCP 重名等都有可操作诊断，而不是泛化占位。
4. **手动 OAuth MCP 与自动发现**：目标 Provider 与自定义 MCP 添加均支持 oauth2。手动 OAuth 端点（authorizationUrl/tokenUrl/issuer + client）在自动化中可创建并生成授权 URL；自动发现（DCR/元数据）在 LAN 假 MCP 上会先被 runtime 的 Provider 出站策略拒绝（`request URL must not target private or reserved IP addresses`），本次验证的是该失败被透出且脱敏（映射 502），真实公网 MCP 的自动发现/令牌交换列为人工项。
5. **自定义 MCP 传输**：界面提供 `Streamable HTTP` 与 `SSE` 选项；自动化假 MCP 为 Streamable HTTP（与 `test/mcp.test.js` 一致），SSE 真实端点未验证。
6. **扫码 UI 自动化方式**：服务层用注入的 `fetchImpl` 模拟官方 `work.weixin.qq.com` 端点（`test/wecom-scan.test.js`）；UI 层在浏览器 `page.route` 模拟扫码 API 响应，覆盖启动失败、等待、过期、失败回退、重新生成与成功提示。没有向真实企业微信发起请求；Secret 本身在自动化中从未产生。
7. **OAuth 回调完成态**：自动化验证配置保存、授权 URL、授权选项与“刷新连接状态/轮询”指引（未授权时显示“尚未检测到授权完成”）；真实授权跳转、`/oauth/callback` token 交换与成功态为人工项；“OAuth 已授权”徽章在连接 `authType=oauth2` 且已配置时显示。
8. **未改动范围**：`vendor/**`、`packages/**`、`src/app.js`（访问路由/边缘转发契约）未改；自定义 MCP 改名复用 T04 已放行的 `PATCH /api/custom-mcp/:service`。`src/wecom-scan-service.js` 经审计无需修改。未触碰 `tmp/acceptance`。
9. **测试 fixture**：新增 `test/fixtures/oauth_probe`（验证 OAuth 描述/帮助/注册步骤/选项/手动 OAuth 端点）与 `test/fixtures/unverified_probe`（验证未声明校验能力时的“未验证”行为）；均为测试数据，不进入 `packages/` 生产清单。

## 4. 人工验证项（真实环境）

以下项需真实外部环境与凭据，本次未执行，状态均为**未验证（人工）**：

| 项 | 验证步骤 | 通过标准 | 状态 |
| --- | --- | --- | --- |
| 真实 GitHub OAuth | 在 GitHub 创建 OAuth App，登记 `${publicOrigin}/oauth/callback`；控制台保存 clientId/clientSecret（可勾选授权选项）→ 开始 OAuth → 在 GitHub 完成授权 → 回到控制台刷新状态 → 执行 `github.get_current_user` | 授权页可打开、回调完成、连接状态显示“OAuth 已授权”，动作执行成功；clientSecret 不回显 | 未验证（需外网与真实 GitHub OAuth App） |
| 真实企业微信机器人扫码 | 在 `wecom_bot` 详情点击“生成二维码”，用企业微信扫码并创建/绑定 API 模式智能机器人；再验证过期/失败时手动填写 Bot ID+Secret | 二维码为本地生成、5 分钟内有效；扫码成功后自动保存连接；浏览器/日志不出现 Secret；过期/失败可切手动填写 | 未验证（需真实企业微信与企业） |
| 真实企业微信 MCP URL | 在 `wecom_mcp` 详情粘贴真实 `qyapi.weixin.qq.com` 私密 MCP URL 并保存；调试 `list_tools` / `call_tool` | 校验器通过、工具发现与调用成功；URL 不回显；与 `wecom_bot` 扫码不混用 | 未验证（需真实企业微信权限与 MCP URL） |
| 真实禅道 21.7.9 | 在 `zentao` 详情填写真实 URL 与手动 Token，保存并逐个调试 10 个只读动作；验证错误 Token/过期 Token 的提示与旧连接保留 | 校验通过、只读动作返回真实数据、错误脱敏且不覆盖旧连接 | 未验证（仅假 REST 验证 `projects_list`/`project_get` 与校验器） |
| 真实远端 MCP（Streamable HTTP/SSE/Headers/OAuth 自动发现） | 添加真实外部 MCP 服务，验证 headers 连接、SSE 传输与 OAuth 自动发现/授权 | 工具同步、调用与错误提示符合预期 | 未验证（自动化仅 LAN 假服务 + 手动 OAuth 端点） |

## 5. 后续收尾（T07 / T08）

- **T07**：三页最终收口、入口白名单与脱敏截图存档（`docs/acceptance/ui/`）；本清单的 UI 证据由 T07 补充截图引用；重置流程与页面刷新状态由 T07 做最终回归。
- **T08**：把本清单加入 `docs/README.md` 入口；同步 `docs/connector-packages.md` 的 `credentialValidation` 说明（见第 3 节偏差 1）；在验收记录中汇总自动化结果与第 4 节人工验证项；核对 `docs/functional-design.md`/`docs/technical-design.md` 与实现一致。

## 6. 状态汇总

| 范围 | 状态 |
| --- | --- |
| 7 个核心链路环节（自动化可覆盖部分） | 全部通过 |
| 连接器接入实施标准（自动化可覆盖部分） | 全部通过 |
| 目标 Provider：GitHub / Hacker News / 企业微信机器人 / 企业微信 MCP / 禅道（假服务） | 通过 |
| 自定义远端 MCP（LAN 假服务；no-auth / headers / 手动 OAuth） | 通过 |
| 真实 GitHub OAuth、真实企业微信（扫码、MCP URL）、真实禅道 21.7.9、真实外部 MCP | 人工验证项（未验证，第 4 节） |
| 无头 UI 检查（17 组） | 通过 |
| `npm test` / `npm run verify` | 57/57 通过 / 通过 |
