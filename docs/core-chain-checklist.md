# 核心链路实施与验收清单

> 目标文档：[功能设计](functional-design.md)（2.1–2.4、3、5）、[技术设计](technical-design.md)（4.3–4.5）、[连接器接入实施标准](connector-onboarding-standard.md)、[实施计划](implementation-plan.md)（T5）。
> 本清单按 **7 个核心链路环节** 与 **连接器接入实施标准** 逐项记录目标行为、实现位置、验证证据与状态；自动化使用假服务与隔离数据目录（`data/acceptance*`），真实外部环境列为人工验证项，不冒充真实验证。
> 实现证据来自 T05 分支 `ticket/T05-onboarding` 与 T07 分支 `ticket/T07-console`；T07 完成控制台收尾、最终 UI 证据与脱敏截图存档（第 5 节）；T08 完成验收收口、文档同步、vendor 清理与验收记录（[acceptance-record.md](acceptance-record.md)）；T09 完成独立复核修复、第二轮 vendor 清理与复跑；T10/T11 完成单连接化、最小 schema 清理，T12 完成深度复核清理（第 6 节）；T01–T07 完成 Provider 资源包界面导出、加载失败降级、独立复核修复与验收收口（第 5.2、5.3、6、7 节与 [验收记录](acceptance-record.md) §15–§16）。

## 0. 验证环境与命令

| 项 | 值 |
| --- | --- |
| 仓库 / 集成分支 | `feature/minimal-runtime-v2`（T08 起始 `c5f30e2`；T09 起始 `00b2580`；T10 `04e3838`；T11 `3bc4a1e`；T12 见验收记录；最终提交以 git 历史与本清单为准） |
| T05/T07 证据 | `ticket/T05-onboarding`、`ticket/T07-console`（已合并进集成分支；实现 worktree 已清理） |
| T08 收口 | `ticket/T08-acceptance`（已合并；结果见 [验收记录](acceptance-record.md) 与本清单第 6 节） |
| T09 复核修复 | `ticket/T09-review-fixes`（缺陷修复/测试 `5c91b34`、vendor 清理/README/文档与截图 `a959d46`，合并提交 `2bd2fca`）；结果见 [验收记录](acceptance-record.md) §8 与 [T09 ticket](../.scratch/minimal-runtime/issues/09-code-review-fixes.md) |
| T10 单连接化收尾 | 直接在集成分支完成（移除选择器/命名连接/OAuth 连接请求/自定义 MCP `syncConnectionId`）；结果见 [验收记录](acceptance-record.md) §9 与 [T10 ticket](../.scratch/minimal-runtime/issues/10-single-connection-cleanup.md) |
| T11 存储与 schema 清理 | 直接在集成分支完成（移除上游迁移/旧 schema/多连接存储列，改为最小 `schema.sql` 5 表）；结果见 [验收记录](acceptance-record.md) §10 与 [T11 ticket](../.scratch/minimal-runtime/issues/11-schema-cleanup.md) |
| T12 深度复核清理 | 直接在集成分支完成（OAuth 回调集成覆盖、策略残留裁剪、文档/注释核对）；结果见 [验收记录](acceptance-record.md) §11 与 [T12 ticket](../.scratch/minimal-runtime/issues/12-deep-check-cleanup.md) |
| T01–T07 资源包导出与加载失败降级 | 集成分支 `feature/provider-package-export`（T06 基线 `b9abee5`，T07 基线 `689ae08`）；T06 worktree `.worktrees/ppe-t06`（`ticket/ppe-t06-acceptance`）；T07 worktree `.worktrees/ppe-t07`（`ticket/ppe-t07-review-fixes`，提交 `fb594cc`、`9e71686`）；结果见 [验收记录](acceptance-record.md) §15–§16 与 [spec](../.scratch/provider-package-export/spec.md) |
| Node | v24.22.1（仓库 `.tools/node24/bin`，或 nvm/系统 Node 24） |
| 自动化数据目录 / 端口 | `data/acceptance`（4515）、`data/acceptance-ui`（4516）；不触碰 `tmp/acceptance` 人工验收环境 |
| 假服务 | 假禅道 REST（LAN，假 Token）、假远端 MCP（Streamable HTTP，LAN，可切换 `tools/list` 失败）、浏览器层模拟企业微信扫码响应 |
| 测试 | `test/onboarding.test.js`（新增 6 项）、`test/oauth-callback.test.js`（OAuth 回调集成）、`test/mcp-client.test.js`、`test/agent.test.js`、`test/mcp.test.js`、`test/wecom-scan.test.js`、`test/zentao.test.js`、`test/package.test.js`（22 项）、`test/package-export-api.test.js`（导出 API，12 项）、`test/package-load-failure.test.js`（加载失败降级，9 项）、`test/provider-list.test.js`、`test/lifecycle.test.js`、`test/runtime-composition.test.js` |
| UI 检查 | [scripts/ui-check.mjs](../scripts/ui-check.mjs)：**20 组**无头检查（T05 17 组 + T07 导航/hash/错误重试组与重置组 + T04 Provider 资源包导出组，并在原组内补充断言）；T09 在原组内补充含 `&` 链接、OAuth 预填/合并、自定义 MCP `get-item`/`sum.v1` 调试、设置页 Token 按需复制断言；T04 新增导出入口可见性、下载与 SHA-256 对话框、禁用/加载失败导出与清理断言；T06 在截图模式将设置页数据目录脱敏为 `data/acceptance-ui` 并复跑；T07 参数化导出断言（组数与行为不变）；Chrome/Playwright 缺失时明确跳过；失败请求的浏览器资源日志单独计数，页面脚本错误与控制台 JS 错误必须为 0 |
| 脱敏截图存档 | [docs/acceptance/ui/](acceptance/ui/README.md)：**10 张** PNG + 说明；由 `UI_SCREENSHOT_DIR=docs/acceptance/ui node scripts/ui-check.mjs` 显式生成，普通 `verify` 不覆盖；T06 在 `.worktrees/ppe-t06`（基线 `b9abee5`）重拍并逐张检查（68–214KB）；T07 未重拍（沿用） |
| 真实环境 | 真实 GitHub OAuth、真实企业微信（扫码、MCP URL）见第 4 节；真实禅道 21.7.9 选定只读接口已验证，剩余边界见第 4 节与 [验收记录](acceptance-record.md) §13 |

门禁结果（T05 收尾时执行，详见 [ticket Resolution](../.scratch/minimal-runtime/issues/05-onboarding-usability.md)）：

- `npm test`：**57/57 通过**（Node 24，`--test-concurrency=1`）。
- `node scripts/ui-check.mjs`：**17 组通过**；无 pageerror / JS console 错误；仅 11 条预期失败请求的浏览器资源日志被过滤。
- `npm run verify`：通过（测试 + 文档检查 + 独立验收环境 `data/acceptance` + UI 无头检查）。
- 截图：`data/acceptance-ui-result.png`（被忽略的自动化产物）；脱敏截图存档由 T07 完成（见第 5 节）。

门禁结果（T07 收尾时执行，详见 [T07 ticket Resolution](../.scratch/minimal-runtime/issues/07-console-finish.md)）：

- `npm test`：**57/57 通过**（Node 24，`--test-concurrency=1`；T07 未新增后端测试，仅改控制台与 UI 检查）。
- `node scripts/ui-check.mjs`：**19 组通过**；无 pageerror / JS console 错误；14 条预期失败请求的浏览器资源日志被过滤；`data/acceptance-ui` 隔离并在结束后清理。
- `UI_SCREENSHOT_DIR=docs/acceptance/ui node scripts/ui-check.mjs`：19 组通过并生成 8 张脱敏 PNG（约 91–221KB，单张均 < 500KB）。
- `npm run verify`：通过（测试 + 文档与 ticket 检查 + 独立验收环境 `data/acceptance` + UI 无头检查）。

门禁结果（T08 收口时执行，详见 [验收记录](acceptance-record.md) 与 [T08 ticket Resolution](../.scratch/minimal-runtime/issues/08-acceptance-docs.md)）：

- `npm test`：**57/57 通过**；`ANY_CONNECTORS_NETWORK_TESTS=1 npm test`：**57/57 通过**（真实 Hacker News 外网动作执行，无跳过）。
- `node scripts/check-docs.mjs`：通过；`node scripts/acceptance.mjs`：通过；`node scripts/ui-check.mjs`：**19 组通过**（普通模式不写截图目录，无未提交差异）；`npm run verify`：通过。
- `node scripts/baseline.mjs`：exit 0，原生基线 fixture 未变（SHA-256 `ac20e99e…`）；`node scripts/measure-runtime.mjs`：vendor 1,826,284 bytes / 361 文件、`node_modules` 92 包 / 28.3 MiB、启动 16ms / RSS 79.5→85.6→92.0MB。
- vendor 清理后 KEEP Provider 校验和不变；`npm test` 与基线复现均通过（见 [验收记录](acceptance-record.md) 与 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)）。

门禁结果（T09 复核修复后执行，详见 [验收记录](acceptance-record.md) §2 与 [T09 ticket Resolution](../.scratch/minimal-runtime/issues/09-code-review-fixes.md)）：

- `npm test`（T05 时点）：**58/58 通过**；`ANY_CONNECTORS_NETWORK_TESTS=1 npm test`：**58/58 通过**（真实 Hacker News 外网动作执行，无跳过）；T12 最终为 59/59。
- `node scripts/check-docs.mjs`：通过（27 个 Markdown）；`node scripts/acceptance.mjs`：通过；`node scripts/ui-check.mjs`：**19 组通过**；`npm run verify`：通过。
- `node scripts/baseline.mjs`：exit 0，fixture 未变（SHA-256 `ac20e99e…`）；`node scripts/measure-runtime.mjs`：vendor 1,769,505 bytes / 351 文件 / 11 直接依赖、`node_modules` 92 包 / 28.3 MiB、启动 17ms / RSS 78.3→84.4→91.0MB、4 Provider / 217 动作。
- `scripts/prune-runtime.mjs` 幂等；KEEP Provider 校验和不变；`/api/oauth/configs*` 边缘方法白名单与 OpenAPI 一致；自定义 MCP 同步始终使用默认连接，`connectionId` 被忽略（T10）。

门禁结果（T06 收口时执行，详见 [验收记录](acceptance-record.md) §15）：

- `npm test`：**89/89 通过**（fail 0、cancelled 0、skipped 0）；`node scripts/check-docs.mjs`：通过（扫描 38 个 Markdown）；`node scripts/acceptance.mjs`：通过；`node scripts/ui-check.mjs`：**20 组通过**；`npm run verify`：通过。
- `UI_SCREENSHOT_DIR=docs/acceptance/ui node scripts/ui-check.mjs`：20 组通过并重新生成 **10 张**脱敏 PNG（68–214KB，单张 < 500KB），逐张检查；隔离往返验证（禅道 zip 导出 → 另一隔离实例安装并加载 10 个只读动作、4 个 MCP 工具）通过。
- `node scripts/measure-runtime.mjs`：vendor 1,665,698 bytes / 321 文件、`packages/` 21,520 bytes / 7 文件、`node_modules` 92 包 / 28.3 MiB、启动 `startMs` 13 / RSS 79.4→84.4→90.1MB、4 Provider / 217 动作；无依赖变化，与 §5/T12 历史值的差异来自主干既有提交（禅道登录移植与 UPSTREAM 记录），本特性未改 `vendor/`、`packages/`。

门禁结果（T07 独立复核修复后执行，详见 [验收记录](acceptance-record.md) §16）：

- `npm test`：**93/93 通过**（fail 0、cancelled 0、skipped 0；新增 4 项：安装期定义契约与内置冲突拒绝、启动/冷启动定义降级与恢复、重复 service 冲突降级、含空格外部路径脱敏）；`node scripts/check-docs.mjs`：通过（扫描 39 个 Markdown）；`node scripts/acceptance.mjs`：通过；`node scripts/ui-check.mjs`：**20 组通过**；`npm run verify`：通过。
- 硬性修复：`prepareImport()` 对齐 runtime 注册校验（保留名/action 归属与唯一性/triggers/triggerPermissions/内置 service 冲突），拒绝时不替换现有包；`loadEnabled()` 对坏定义与 service 冲突按包降级为 `invalid_package`；`loadFailureMessage()` 整段脱敏含空格路径。
- `scripts/release.*`、`vendor/**`、`packages/**`、依赖未改；未重跑 `measure-runtime`/`baseline`/网络测试与截图（沿用 T06/历史结果）。

## 1. 七环节逐项清单

### 环节 1：选择连接器（Provider 列表与详情）

| 项 | 内容 |
| --- | --- |
| 目标行为 | 目录与详情展示运行时目录中的真实元数据：名称、描述（URL 可点）、官网、分类、鉴权方式、动作数与动作列表；禁用包与无 catalog 状态正确。 |
| 实现位置 | `src/connector-service.js`：`listConnectors()`（补充 `description`/`homepageUrl`/`categories`，状态 `connected`/`not_configured`/`disabled`）、`detail()`（zh-CN setup、raw auth 描述合并、`disabledPackage` 分支）；`public/app.js`：`renderConnectors()`/`renderConnectorList()`（描述链接化、分类、状态徽章）、`renderDetail()`（官网 ↗、分类 tag、描述/帮助、动作数）。 |
| 验证证据 | 测试：`test/onboarding.test.js`「接入引导：目标 Provider 的 setup 字段、官网/帮助、回调地址与 OAuth 状态一致」（github/homepage、wecom_bot/wecom_mcp 官网与帮助、zentao、hackernews no-auth）；`test/agent.test.js`「控制面适配：Provider 列表/详情、动作搜索与包启停经边缘可用」「控制面适配：GitHub 复杂 Provider…」「控制面适配：企业微信机器人…」；`test/package.test.js`「内置可选包：安装、元数据可见…」。UI 检查：「Hacker News 安装、官网…」「禅道字段引导…」「企业微信机器人详情」「企业微信 MCP 帮助…」；未知详情 404 回退与未知路由；链接检查。T07 截图：[01-connectors-list.png](acceptance/ui/01-connectors-list.png)、[02-packages-modal.png](acceptance/ui/02-packages-modal.png)、[03-connector-detail-zentao.png](acceptance/ui/03-connector-detail-zentao.png)（T07 补充包版本/来源断言与列表入口白名单）。 |
| 状态 | **通过**。GitHub / Hacker News 的 catalog 本身未定义 `description`，界面如实不补造；官网、分类、鉴权方式、动作数与列表均来自运行时目录。 |

### 环节 2：获取接入信息（setup 字段与引导）

| 项 | 内容 |
| --- | --- |
| 目标行为 | setup 展示全部鉴权方式与字段：标签、必填/可选、占位、说明、secret 提示、inputType；`help`/`clientSetup`/`registration` 帮助文案与链接；OAuth 回调地址、`missingFields` 缺失配置提示；`auth.description` 与字段说明中的 URL 自动链接化（新窗口）；`connector.json` 的 `help.description`/`help.docsUrl` 作为补充引导；OAuth 表单同样展示 Provider 描述/帮助/字段说明/注册步骤/授权选项。 |
| 实现位置 | `src/connector-service.js`：`detail()` 使用 `/v1/providers/:service/setup?locale=zh-CN`，合并 raw `auth.description`，并对 OAuth Provider 合并 runtime `GET /api/oauth/configs` 的安全摘要（`clientId`、非 secret `extra`、`requestedScopes`、`redirectUri`、`customClientAvailable`、`missingFields`）；`public/app.js`：`renderDetail()`（Provider 描述/帮助/官网）、`credentialFormHtml()`、`oauthFormHtml()`（预填 `clientId` 与非 secret extra，secret 不回显）、`bindOAuthForm()`（合并已有 extra、只提交非空 secret）、`linkify()`/`safeHttpUrl()`/`externalLink()`（先匹配原文 URL 再分别转义文本与 href，含 `&` 链接不双重转义）。 |
| 验证证据 | 测试：`test/onboarding.test.js` 首项逐字段断言 github 3 种鉴权（oauth2 clientFields/scopes/requiredScopes/authorizationOptions、api_key 标签/必填/secret/placeholder/description、custom_credential 字段与 textarea/secret）、wecom_bot 字段中文标签与官方链接、wecom_mcp 单 URL、zentao URL+账号/密码、`oauthClient` 缺失字段/回调、OAuth 配置回显（`clientId`、workspace、`missingFields`、`customClientAvailable`）与 secret 不回显；`test/runtime-composition.test.js`「Provider 目录与 setup…」；`test/mcp-client.test.js`（guide schema）。UI 检查：禅道字段标签/必填/secret/说明；GitHub 三种鉴权切换与字段；OAuth Probe fixture 的 Provider 描述/帮助/`auth.description`/`clientSetup` 步骤/注册页链接/客户端字段说明链接（`clientConfigFields.workspace`，含 `&` 查询参数）/回调/缺失配置/授权选项；含 `&` 的字段说明与帮助链接 `href` 精确、无 `&amp;amp;`、可点；企业微信字段说明链接。T07/T09 截图：[03-connector-detail-zentao.png](acceptance/ui/03-connector-detail-zentao.png)、[04-github-oauth-onboarding.png](acceptance/ui/04-github-oauth-onboarding.png)。 |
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
| 目标行为 | 保存客户端配置（含错误提示、secret 不回显、回调地址可登记）；已保存配置回显 `clientId` 与非 secret extra 并预填，secret 不回显；仅改 `clientId`/其他字段保存时保留已有 extra（不丢 workspace）；缺失配置时明确提示；发起授权并打开 Provider 授权页；授权选项进入授权 URL；回调完成态与连接刷新/轮询（或明确刷新指引）。 |
| 实现位置 | `src/connector-service.js`：`detail()`（OAuth 安全摘要合并）、`saveOAuthConfig()`、`startOAuth()`（透传 `authorizationOptionIds`）；`public/app.js`：`oauthFormHtml()`（预填 `clientId`/非 secret extra、secret 占位提示）、`bindOAuthForm()`（合并已有 extra、只提交非空 secret、缺失配置拦截与内联错误、授权选项 checkbox、配置状态回显）、`openOAuthModal()`（授权链接新窗口、复制地址、`我已完成授权，刷新连接状态` + 3 秒轮询、未完成/成功/失败态提示）。 |
| 验证证据 | 测试：`test/onboarding.test.js` 首项（未配置 `oauth_client_config_required` → 保存配置 → `configured/missingFields/expectedRedirectUri`、`clientId`/`extra` 回显与 secret/secretExtra 不回显 → 更新 clientId 后 workspace 保留、新 clientId 生效 → 授权 URL 形状 → 授权选项 scope；非 OAuth Provider 拒绝；自定义 OAuth Provider fixture 的授权 URL）；`test/runtime-composition.test.js`「Provider 目录与 setup…」；`test/agent.test.js`「控制面适配：GitHub 复杂 Provider…」。UI 检查：「OAuth 表单展示描述/帮助/注册步骤/回调/缺失配置/授权选项，保存与授权入口可达」（保存 workspace+secretExtra → 重载回显 workspace/clientId、secret 空；仅改 workspace 保存不回显 secret；改 clientId+secret 保存后 workspace 仍保留）、「GitHub 鉴权方式切换、字段引导、OAuth 缺失配置/配置保存/授权入口与选项」。 |
| 状态 | **通过（自动化）**；真实 GitHub 授权与 `/oauth/callback` 完成态为**人工验证项**（第 4 节）。自动化仅验证配置保存、授权 URL 与模态刷新指引，不伪造真实回调。 |

#### 3.3 自定义远端 MCP（添加/测试同步/更新/启停/删除）

| 项 | 内容 |
| --- | --- |
| 目标行为 | 添加 Streamable HTTP / SSE 服务与 no-auth/headers/oauth2（含手动 OAuth 端点、transport、service）；测试并同步；同步失败保留上次工具集合与连接并显示 `syncError`；启用/禁用；更新仅显示名/启停（端点、传输、鉴权创建后固定，与 OpenConnector 上游一致）；删除；同步始终使用默认连接（`connectionId` 等选择器被忽略）；错误脱敏；空态/失败态。 |
| 实现位置 | `src/connector-service.js`：`addMcpService()`/`updateMcpService()`/`syncMcpService()`/`deleteMcpService()`/`enableConnector()`/`disableConnector()`、`upstreamError()`；`public/app.js`：`openAddMcpModal()`（none/headers/oauth2、手动端点、请求头行、内联错误）、`overviewHtml()`（Endpoint/传输/鉴权/状态/同步时间/工具数、`#mcp-sync-error` 保留工具提示、`测试并同步工具`/`重命名`/启停/删除）、`openRenameMcpModal()`（PATCH `/api/custom-mcp/:service`）、`renderActionsTab()`（未同步/已禁用空态）。 |
| 验证证据 | 测试：`test/onboarding.test.js`「自定义远端 MCP：headers 连接、同步失败保留工具、改名、禁用保留连接、删除与错误脱敏」（headers setup 字段、保存连接、带 Header 同步、失败保留工具与 `syncError`、PATCH 改名与重名 409、禁用保留连接/工具、删除清理连接、日志脱敏）、「Action ID 边缘校验与 runtime 对齐…」（含 `get-item`/`sum.v1`）与「自定义远端 MCP：OAuth2 自动发现失败提示可操作、手动 OAuth 端点可创建」；`test/mcp.test.js` 2 项（含 `ghost-id`/`hackernews:default` 同步返回 404 `connection_not_found`、不泄露内部信息、保留工具快照）；`test/agent.test.js`「OpenAPI 列出的控制面路径…」。UI 检查：「自定义 MCP（no-auth）添加、改名、同步失败保留工具、启停与删除入口」（含 `get-item`/`sum.v1` 指南与真实调试执行）「自定义 MCP（headers）…」「自定义 MCP（OAuth2）自动发现失败提示、手动端点创建、配置回显与授权入口」。 |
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
| 实现位置 | `src/connector-service.js`：`publicConnection()`（只暴露 authType/profile 摘要，不含凭据）、`listConnectors()` 状态计算、启停/卸载/删除流程；`src/app.js`：Action ID/路径段边缘校验（与 runtime 语法一致）；`public/app.js`：`overviewHtml()`/`connectionValidationLabel()`、`renderActionsTab()`、`openActionDebug()`（`/api/actions/:id` 加载输入/输出 schema 与示例；`POST /v1/actions/:id` 真实执行；`#action-feedback` 成功/失败提示；错误 details 展示；不展示审计字段）、`renderLogsTab()`。 |
| 验证证据 | 测试：`test/onboarding.test.js`「凭据校验…」、「动作：指南与 MCP 同源且含输入/输出 schema，调试执行与错误形状对齐真实链路」、「Action ID 边缘校验与 runtime 对齐…」（`get-item`/`sum.v1` 的详情/指南/`/v1` 执行、非法与编码穿越 404）；`test/mcp-client.test.js`（真实 MCP guide/execute 成功/错误、无审计）；`test/zentao.test.js`（10 动作、假 REST、错误脱敏）；`test/agent.test.js`（列表/搜索/包启停）；`test/package.test.js`（启停/卸载）。UI 检查：禅道待配置/已连接/已校验/未验证与启停/卸载；动作搜索空态、输入示例与输入/输出 schema、真实执行成功、无效输入 details、上游失败脱敏、未知动作加载错误内联提示、无 `executionId`/`auditPersisted`；自定义 MCP `get-item`/`sum.v1` 指南与执行；动作指南模态含 `## Input Schema`/`## Output Schema`。T07/T09 截图：[05-action-debug.png](acceptance/ui/05-action-debug.png)、[06-action-guide.png](acceptance/ui/06-action-guide.png)。 |
| 状态 | **通过（自动化）**。真实 Provider 动作（GitHub 147、Hacker News 14、禅道其余 9 个只读动作）上游执行见第 4 节。 |

### 环节 5：Agent 接入

| 项 | 内容 |
| --- | --- |
| 目标行为 | 仅配置 MCP 地址 + Bearer Token；`initialize`、`tools/list` 成功；恰 4 工具 `list_apps`、`search_actions`、`get_action_guide`、`execute_action`；MCP/HTTP/OpenAPI 地址正确；Token 查看/复制/轮换；配置片段（服务器名 `any_connectors`）与实际参数一致；工具说明与 `/mcp/tools` 一致；发现顺序与单连接默认行为；空态/失败态；OpenAPI 链接可达。 |
| 实现位置 | `public/app.js`：`renderAgent()`（`publicOrigin` 端点、OpenAPI 使用 `publicOrigin` 绝对地址并在新窗口打开、Token password 展示/复制/轮换、MCP 配置片段仅 URL + Bearer Token、4 工具直接读取 `/mcp/tools` 并展示发现顺序/默认连接、工具清单失败/空态与重试且保留端点与 Token）；T07 补充：登录成功后清空登录 Token 输入框、`renderAgent` 校验 `/api/status` 与 `/api/agent/token` 形状、轮换逻辑与设置页共用；运行时侧沿用 T03/T04（`/mcp`、`/mcp/tools`、`/v1`、`/openapi.json`）。 |
| 验证证据 | 测试：`test/onboarding.test.js`「Agent 接入：4 工具与 /mcp/tools 一致，端点/Token/OpenAPI 可达且轮换后旧 Token 失效」；`test/mcp-client.test.js`「真实 MCP 客户端端到端…」与「/v1 与 MCP 等价…」；`test/agent.test.js`（OpenAPI 23 条路径、鉴权、转发）；`test/lifecycle.test.js`「运行时 Token 轮换…」。UI 检查：Agent 页端点/配置片段/4 工具与 `/mcp/tools` 逐项一致、发现顺序与默认连接文案、失败/空态与重试、Token 查看/复制（剪贴板断言）/轮换、旧 Token 401、OpenAPI 链接可达且新窗口。T07 最终核对：真实 `initialize`/`tools/list` 与 `/mcp/tools`、页面逐项比对 title/description/顺序；配置片段解析后仅含 `url` + `headers.Authorization`；点击 OpenAPI 链接在新标签页实际打开公开文档（含 `/mcp`、`/v1/health`，无 `list_connections`）；`/v1/health` 与 `/openapi.json` 可达；Token 不出现在地址栏；截图：[07-agent-access.png](acceptance/ui/07-agent-access.png)（Token 遮蔽、配置片段使用 `<RUNTIME_TOKEN>`）。 |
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
| 验证证据 | 测试：`test/mcp-client.test.js`（guide 含完整 Input/Output Schema、与 `/api/actions/:id/agent.md` 同源、execute 成功/未知动作/无效输入/未连接错误、无审计、无凭据）；`test/onboarding.test.js`「动作：指南与 MCP 同源…」（`agent.md` 与 MCP guide 除 Execute 示例外逐字一致；成功/无效输入/上游失败/未知动作；`/api/runs` 404）；`test/zentao.test.js`。UI 检查：指南模态含完整输入/输出 schema；真实执行成功；无效输入/上游失败/未知动作提示；无审计 ID。T07 补充：动作调试截图于执行前，避免响应正文入档；页签加载失败内联错误 + 重试（见第 5 节）。 |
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
| 界面 URL 可点击 | 描述、鉴权说明、字段说明、帮助与官网均渲染为链接；含 `&` 的链接不双重转义 | `linkify()`（先匹配原文 URL 再分别转义文本与 href）/`externalLink()`/`safeHttpUrl()`（仅 http/https）；UI 检查含 `&` 字段说明与帮助链接的精确 `href`、无 `&amp;amp;`、可点，及 `checkLinks` 死链扫描 | 通过 |
| 扫码 Secret 只留服务端 | 一次性读取、不返回浏览器、不写日志 | `src/wecom-scan-service.js` 既有实现；`test/wecom-scan.test.js` 与 UI 检查断言响应/页面/日志不含 Secret | 通过（自动化） |
| Provider 清单一致性 | 包清单、裁剪 `KEEP`、runtime catalog 与测试同步 | `test/provider-list.test.js`（清单/校验和/KEEP/凭据校验器一致）；`test/package.test.js` | 通过 |
| 实施要求：接入体验完整、引导来源真实 | 不补造 Provider 未提供的信息；引导来自 Provider/官方 | `detail()` 直接映射 setup/help/catalog；fixture 仅用于验证模板；见第 3 节偏差 | 通过 |

## 3. 偏差与说明

1. **`credentialValidation` 的声明规则**：实现以 `connector.json` 的 `credentialValidation === true` 作为“已校验”的唯一依据；未声明时控制台标记“未验证”，不按 `auth.testAction` 推断。原因：runtime 实际凭据校验由 Provider 的 `credentialValidators` 执行（`test/provider-list.test.js` 校验内置包与禅道清单与实际校验器一致），而 setup 序列化不暴露 `testAction`；按 `testAction` 推断会伪造校验能力。`docs/connector-packages.md`、`docs/functional-design.md`、`docs/runbook.md`、`docs/reference/openconnector.md` 已同步该规则。
2. **OAuth `auth.description` 合并**：runtime 的 setup 序列化对 `oauth2` 不返回 `description`。`ConnectorService.detail()` 从 `/api/providers/:service` 的原始 `auth` 定义合并 `description`，供 OAuth 表单展示；未修改 `vendor/**`。
3. **错误透传边界**：`ConnectorService.upstreamError()` 仅透出 runtime 结构化错误信封中的 `message`（长度 ≤ 300、无换行），网络/非结构化错误仍使用本地中文兜底；测试断言错误、日志与页面均不出现凭据、Token 或上游正文。这样凭据校验失败、OAuth 缺失配置、自定义 MCP 创建/同步失败、MCP 重名等都有可操作诊断，而不是泛化占位。
4. **手动 OAuth MCP 与自动发现**：目标 Provider 与自定义 MCP 添加均支持 oauth2。手动 OAuth 端点（authorizationUrl/tokenUrl/issuer + client）在自动化中可创建并生成授权 URL；自动发现（DCR/元数据）在 LAN 假 MCP 上会先被 runtime 的 Provider 出站策略拒绝（`request URL must not target private or reserved IP addresses`），本次验证的是该失败被透出且脱敏（映射 502），真实公网 MCP 的自动发现/令牌交换列为人工项。
5. **自定义 MCP 传输**：界面提供 `Streamable HTTP` 与 `SSE` 选项；自动化假 MCP 为 Streamable HTTP（与 `test/mcp.test.js` 一致），SSE 真实端点未验证。
6. **扫码 UI 自动化方式**：服务层用注入的 `fetchImpl` 模拟官方 `work.weixin.qq.com` 端点（`test/wecom-scan.test.js`）；UI 层在浏览器 `page.route` 模拟扫码 API 响应，覆盖启动失败、等待、过期、失败回退、重新生成与成功提示。没有向真实企业微信发起请求；Secret 本身在自动化中从未产生。
7. **OAuth 回调完成态**：自动化验证配置保存、授权 URL、授权选项与“刷新连接状态/轮询”指引（未授权时显示“尚未检测到授权完成”）；真实授权跳转、`/oauth/callback` token 交换与成功态为人工项；“OAuth 已授权”徽章在连接 `authType=oauth2` 且已配置时显示。
8. **改动范围**：T05/T07 当时未改 `vendor/**`、`packages/**`、`src/app.js`；T09 复核修复按 ticket 修改了 `src/app.js`、`src/connector-service.js`、`src/package-manager.js`、`public/app.js` 与 vendor 运行时模块（详见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md) 修改记录）；`packages/**` 与 KEEP Provider 文件始终未改。自定义 MCP 改名复用 T04 已放行的 `PATCH /api/custom-mcp/:service`。`src/wecom-scan-service.js` 经审计无需修改。未触碰 `tmp/acceptance`。
9. **测试 fixture**：`test/fixtures/oauth_probe`（验证 OAuth 描述/帮助/注册步骤/选项/手动 OAuth 端点；T09 增加含 `&` 的 workspace/help 链接与 `signingSecret` secretExtra 字段）与 `test/fixtures/unverified_probe`（验证未声明校验能力时的“未验证”行为）；均为测试数据，不进入 `packages/` 生产清单。
10. **自定义 MCP “更新”范围**：仅显示名/启停可更新；端点、传输与鉴权创建后固定，与 OpenConnector 上游一致；文档与 UI 均按此表述。
11. **OAuth 配置安全更新**：`detail()` 合并的安全摘要不含 secret；控制台按“预填 + 合并已有 extra + 只提交非空 secret”保存；API 保持 runtime 原生“提交的 extra 整体替换”语义，不重填 secret 时同 clientId 保留已存 secret。
12. **Action ID 与单连接**：边缘/控制面与 runtime 使用同一 service/action 语法（service `[a-z0-9_-]{1,100}`，tool `[A-Za-z0-9_.-]{1,128}`）；T10 起连接名/别名/连接 ID 等上游选择器被忽略，仅读写默认连接，不再返回 `unsupported_connection_name`。
13. **设置页 Token 最小披露**：渲染不请求完整 Token；复制时按需读取并写入剪贴板、不展开；完整 Token 仅在 Agent 页与配置片段按需展示。

## 4. 人工验证项（真实环境）

以下项需真实外部环境与凭据，本次未执行，状态均为**未验证（人工）**：

| 项 | 验证步骤 | 通过标准 | 状态 |
| --- | --- | --- | --- |
| 真实 GitHub OAuth | 在 GitHub 创建 OAuth App，登记 `${publicOrigin}/oauth/callback`；控制台保存 clientId/clientSecret（可勾选授权选项）→ 开始 OAuth → 在 GitHub 完成授权 → 回到控制台刷新状态 → 执行 `github.get_current_user` | 授权页可打开、回调完成、连接状态显示“OAuth 已授权”，动作执行成功；clientSecret 不回显 | 未验证（需外网与真实 GitHub OAuth App） |
| 真实企业微信机器人扫码 | 在 `wecom_bot` 详情点击“生成二维码”，用企业微信扫码并创建/绑定 API 模式智能机器人；再验证过期/失败时手动填写 Bot ID+Secret | 二维码为本地生成、5 分钟内有效；扫码成功后自动保存连接；浏览器/日志不出现 Secret；过期/失败可切手动填写 | 未验证（需真实企业微信与企业） |
| 真实企业微信 MCP URL | 在 `wecom_mcp` 详情粘贴真实 `qyapi.weixin.qq.com` 私密 MCP URL 并保存；调试 `list_tools` / `call_tool` | 校验器通过、工具发现与调用成功；URL 不回显；与 `wecom_bot` 扫码不混用 | 未验证（需真实企业微信权限与 MCP URL） |
| 真实禅道 21.7.9 | 在 `zentao` 详情填写真实 URL、账号与密码，保存并逐个调试 10 个只读动作；验证错误账号密码/401 自动重登与旧连接保留 | 校验通过、只读动作返回真实数据、密码/Token 不泄露、校验失败不覆盖旧连接 | 已验证（选定只读接口与 v1 `/tokens` 登录；Token TTL、字段完整类型/分页边界、独立只读账号 ACL 等待补充；证据见 [验收记录](acceptance-record.md) §13） |
| 真实远端 MCP（Streamable HTTP/SSE/Headers/OAuth 自动发现） | 添加真实外部 MCP 服务，验证 headers 连接、SSE 传输与 OAuth 自动发现/授权 | 工具同步、调用与错误提示符合预期 | 未验证（自动化仅 LAN 假服务 + 手动 OAuth 端点） |

## 5. T07 控制台收尾与最终 UI 证据

### 5.1 页面与入口收敛

| 项 | 目标行为 | T07 结果与证据 |
| --- | --- | --- |
| 三页白名单 | 仅连接器、Agent 接入、设置；无超范围或空入口 | 导航固定 3 项（UI 组 1 断言）；连接器列表入口（搜索/筛选/添加远端 MCP/安装 Provider 包）、详情（概览/动作/最小日志、官网、接入表单、启停/卸载/删除、MCP 同步/重命名）、Agent 页（端点/Token/配置/4 工具）、设置页（版本/数据目录/公开地址/Token/备份恢复/重置/日志）均可达；`checkLinks` 校验站内与 hash 链接、外链仅允许 http(s)。 |
| Provider 包管理 | 内置可选包/目录/zip、启停、卸载、状态/版本/来源 | 安装弹窗展示 5 个内置可选包、版本、已安装/安装按钮、目录与 zip 入口；详情展示版本/来源/Provider 参考/校验和/安装时间；启停/卸载回归（UI 组 3、4、7、11）；截图 01/02/03。 |
| 错误/空态/加载态 | 404/401/500/坏数据不白屏；加载与重试清晰 | 未知详情回退列表、未知路由默认连接器页、畸形 hash 回退；整页坏数据/500 显示 `#page-error` + 重试；详情页签失败内联 `#detail-error` + 重试；列表空态、动作空态、无工具空态、Agent 核心/工具清单失败与重试、登录 401 回退；路由切换显示“加载中…”。 |
| hash 路由与刷新/返回 | 导航、刷新、深链、返回不丢状态 | `#/connectors`、`#/connectors/:service?tab=actions|logs`、`#/connectors?q=&status=`、`#/agent`、`#/settings`；详情页签高亮与 hash 同步；列表搜索/筛选写回 hash；刷新保留页面/页签/筛选；详情页“返回连接器”与浏览器前进/后退恢复搜索与筛选；未知详情 404 回退（UI 组 2、18）。 |
| 设置页 Token | 与功能设计 2.4 / 技术设计 4.5 的“设置页：数据目录、Token 等极简本地设置”一致 | 设置页“运行时 Token”面板仅显示遮蔽值 `ac_••••…`；渲染不请求 `/api/agent/token`，DOM/HTML 无完整 Token；复制时按需请求一次并写入剪贴板、不展开；轮换（旧 Token 立即失效、当前会话更新）与“Agent 接入页”入口；轮换/恢复重渲染不再次请求完整 Token；完整 Token 仍在 Agent 页查看/复制/配置（默认 password）。 |
| 详情页签交互 | 当前页签状态清晰，失败不产生未处理异常 | 修复页签点击后 active 样式不更新；页签加载失败在内容区显示错误与重试，不产生 pageerror/未处理 rejection；`?tab=` 刷新保持。 |
| 重置流程 | 确认文本 `RESET`、旧 Token 失效、新 Token 生效、页面状态恢复 | 设置页重置弹窗：未输入/错误文本时按钮禁用、输入 `RESET` 启用、取消不清空；确认后清空包/连接/日志并生成新 Token；旧 Token 对 `/api/status`、`/mcp/tools`、`/v1/health` 均 401，新 Token 200；页面显示空连接器列表与 0 计数；Agent 页展示新 Token/新配置；刷新后保持新 Token 登录；重置后日志不含旧 Token/凭据/旧事件（UI 组 19）。 |
| Agent 接入页 | 端点/配置片段/4 工具与运行时一致；Token 安全 | OpenAPI 链接改为 `publicOrigin` 绝对地址并实点新标签页打开公开文档；`initialize`/`tools/list` 与 `/mcp/tools`、页面 title/description/顺序逐项一致；配置片段仅 `url` + `Authorization: Bearer <token>`；发现顺序与默认连接文案核对；Token 默认 password、复制/轮换/旧 Token 401；地址栏不含 Token；截图 07 脱敏。 |
| 备份/恢复 | 已有流程保留并验证状态还原 | 备份下载后删除 `oauth_probe` 测试包，恢复后包与 Hacker News 连接状态恢复；恢复返回 Token 与当前会话一致；UI 组 16。 |

### 5.2 无头 UI 检查（20 组）

`node scripts/ui-check.mjs`（隔离 `data/acceptance-ui`、端口 4516、假禅道/假 MCP/浏览器层模拟扫码；Chrome/Playwright 缺失时明确跳过）：

| # | 检查组 | T07 变化 |
| --- | --- | --- |
| 1 | 登录、错误 Token 提示、三页导航白名单与连接器空态/入口 | 补导航白名单、登录 password、列表入口断言 |
| 2 | 未知详情/未知路由的 404 回退 | 保留 |
| 3 | Hacker News 安装、官网、no-auth 免凭据、动作搜索空态、包启停保留连接、链接可点 | 补包版本/来源显示断言 |
| 4 | 禅道字段引导、凭据校验成功与已校验标记、包版本与来源可见 | 补包来源断言与详情截图 |
| 5 | 凭据校验失败提示脱敏且保留旧连接 | 保留 |
| 6 | 动作真实执行成功/无效输入/上游失败/未知动作提示脱敏、输入示例与 schema、指南、无审计 ID、搜索空态 | 补执行前调试弹窗截图与指南截图 |
| 7 | 连接删除/重建、禁用包保留连接、卸载包删除连接 | 保留 |
| 8 | OAuth 表单展示描述/帮助/注册步骤/回调/缺失配置/授权选项，保存与授权入口可达 | T09：补含 `&` 字段说明/帮助链接、`clientId`/workspace 预填、secret/secretExtra 不回显、改 workspace 与改 clientId 保存后 workspace 保留 |
| 9 | GitHub 鉴权方式切换、字段引导、OAuth 缺失配置/配置保存/授权入口与选项 | 补 OAuth 引导截图 |
| 10 | 企业微信扫码入口、本地二维码、有效期/过期/失败回退与成功提示、Secret 不出现、字段链接可点 | 保留 |
| 11 | 企业微信 MCP 帮助与单 MCP URL 字段，且不混用扫码入口 | 保留 |
| 12 | 自定义 MCP（no-auth）添加、改名、同步失败保留工具、启停与删除入口 | T09：补 `get-item`/`sum.v1` 指南与真实执行、含 `-`/`.` 的 Action ID 调试 |
| 13 | 自定义 MCP（headers）保存/未验证标记/同步带 Header/禁用保留连接/删除清理 | 保留 |
| 14 | 自定义 MCP（OAuth2）自动发现失败提示、手动端点创建、配置回显与授权入口 | 保留 |
| 15 | Agent 页端点/OpenAPI 新窗口、配置片段仅 URL+Token、4 工具与 `/mcp/tools` 及 `tools/list` 一致、发现顺序/默认连接、失败/空态/重试、Token 查看/复制/轮换与旧 Token 失效 | 补 `initialize`/`tools/list` 对照、配置结构、OpenAPI 实点、核心信息失败/重试、截图 |
| 16 | 设置页版本/数据目录/公开地址、运行时 Token 遮蔽/复制/轮换与旧 Token 失效、备份恢复状态还原、重置入口、日志脱敏与无死链 | T09：补渲染不请求完整 Token、复制按需请求一次、DOM 无完整 Token、轮换/恢复不重复请求 |
| 17 | 401 后回到登录页并可用当前 Token 继续使用 | 保留 |
| 18 | 三页导航/刷新、hash 深链（详情/页签/筛选）、返回与前进后退状态、畸形 hash/坏数据/500/日志页签错误重试与加载态 | **T07 新增** |
| 19 | Provider 资源包导出：内置包无导出（详情/弹窗/禁用）、随包禅道弹窗导出、已安装/禁用/加载失败详情导出、文件名与响应头/下载文件/对话框 SHA-256 三方一致、完整 64 位可复制与关闭、无 `.sha256` 请求/文件/链接与额外下载、加载失败详情脱敏与清理 | **T04 新增；T06 复跑** |
| 20 | 重置全部本地状态：确认文本 RESET（禁用/启用/取消）、旧 Token 失效、新 Token 生效、页面状态清空与刷新后恢复 | **T07 新增** |

补充说明：截图模式（`UI_SCREENSHOT_DIR`）下会在截图前做脱敏扫描与断言；默认模式只写 `data/acceptance-ui-result.png`（忽略），不修改本目录。测试运行结束时清理 `data/acceptance-ui` 与备份临时文件；全程不触碰 `tmp/acceptance`。

### 5.3 脱敏截图存档

位置：[docs/acceptance/ui/](acceptance/ui/README.md)（每张说明、脱敏与重新生成命令见其 README）。

| 文件 | 内容 | 脱敏要点 |
| --- | --- | --- |
| [01-connectors-list.png](acceptance/ui/01-connectors-list.png) | 连接器列表（4 个内置 Provider、状态/筛选、添加 MCP/安装包） | 无凭据；截图前清理 OAuth fixture |
| [02-packages-modal.png](acceptance/ui/02-packages-modal.png) | 安装 Provider 包弹窗（内置可选包/版本/状态、未安装禅道行「导出」、目录/zip） | 无凭据；目录/上传输入为空；T06 重拍（已安装行仅「已安装」、禅道行新增「导出」） |
| [03-connector-detail-zentao.png](acceptance/ui/03-connector-detail-zentao.png) | 禅道详情（已连接/已校验、字段引导、包版本/来源、鉴权、右上「导出资源包」） | 假禅道 LAN 地址替换为 `http://zentao.example.test`；账号为假值、密码字段为空；T06 重拍 |
| [04-github-oauth-onboarding.png](acceptance/ui/04-github-oauth-onboarding.png) | GitHub OAuth 引导（缺失配置、回调、字段、scopes、授权选项；`builtinService` 无导出入口） | 填写/保存配置前截图，无 clientId/clientSecret；T06 重拍 |
| [05-action-debug.png](acceptance/ui/05-action-debug.png) | 动作调试弹窗（输入示例、schema 入口；背景详情含导出按钮） | 执行前截图，不含响应正文；T06 重拍 |
| [06-action-guide.png](acceptance/ui/06-action-guide.png) | 动作指南（`agent.md`，与 MCP 同源；背景详情含导出按钮） | 不含响应正文/凭据；T06 重拍 |
| [07-agent-access.png](acceptance/ui/07-agent-access.png) | Agent 接入页（端点、Token、配置片段、4 工具） | Token 输入密码+占位点；配置片段 Token → `<RUNTIME_TOKEN>` |
| [08-settings.png](acceptance/ui/08-settings.png) | 设置页（版本/数据目录/公开地址、遮蔽 Token、按需复制提示、备份恢复、重置、日志） | 仅遮蔽 Token；日志为脱敏元数据，无凭据/正文；数据目录在存档中替换为 `data/acceptance-ui`（不显示本机绝对路径）；T06 重拍 |
| [09-package-export.png](acceptance/ui/09-package-export.png) | 资源包导出结果对话框（已安装禅道导出：文件名、完整 SHA-256、复制/关闭、无 `.sha256` 下载） | 仅文件名与整份 zip 的 SHA-256（公开校验值，非凭据）；清空 toast；T06 新增 |
| [10-package-load-failed.png](acceptance/ui/10-package-load-failed.png) | 加载失败详情（禅道入口被写坏：加载失败徽章、脱敏错误、导出/禁用/卸载入口） | 脱敏错误消息，不含数据目录/本机绝对路径/堆栈/凭据；T06 新增 |

脱敏机制与人工复核见 [docs/acceptance/ui/README.md](acceptance/ui/README.md)：截图前清空 toast、替换假服务地址、将设置页数据目录替换为 `data/acceptance-ui`、扫描全部已生成 Token/假凭据（命中即中止）、单张 > 500KB 中止；最终 10 张为 68–214KB，已逐张人工查看；截图由 T06 在 `.worktrees/ppe-t06` 隔离环境重拍，不替代人工验收环境。

### 5.4 T07 偏差与边界

1. T07 当时未修改 `src/app.js`、`src/connector-service.js`、`vendor/**`、`packages/**`；T09 复核修复按 ticket 修改了 `src/app.js`、`src/connector-service.js`、`src/package-manager.js`、`public/app.js` 与 vendor 运行时模块（`packages/**` 与 KEEP Provider 未改）。设置页 Token 采用“渲染不取完整 Token + 遮蔽展示 + 复制时按需读取/轮换/跳转 Agent 页”的收敛方式，完整 Token 只在 Agent 页与配置片段中按需展示（默认 password），避免扩大 Token 暴露面。
2. Agent 页 OpenAPI 链接由相对 `/openapi.json` 改为 `publicOrigin` 绝对地址；`/openapi.json` 仍为公开文档（边缘注入本地 Token），新标签页可直接打开；T05 的相对链接断言已相应更新。
3. 截图来自自动化隔离环境：包含 `http://127.0.0.1:4516`、`data/acceptance-ui` 与假服务地址（已遮蔽）；设置页最小日志可能含 OAuth fixture Provider 名；不包含真实外部环境数据，不替代第 4 节人工验证项。
4. 动作调试/指南截图在真实执行前截取；动作执行结果、请求/响应正文未入档。
5. T05 第 3 节偏差（`credentialValidation` 文档表述待同步等）仍由 T08 处理；`npm test` 未新增后端测试（T07 为控制台/UI 收尾）。

## 6. T08 收口、T09 复核修复、T10–T12 收尾与 T06 资源包导出验收

- **入口与文档同步**：本清单已加入 [docs/README.md](README.md) 入口；`credentialValidation` 规则（第 3 节偏差 1）、单 Token/无审计/23 条 OpenAPI 路径、guide 完整 schema、单连接、文件类动作限制、SQLite-only 与 vendored 清理结论已同步到 `README.md`、`AGENTS.md`、`docs/README.md`、`docs/functional-design.md`、`docs/technical-design.md`、`docs/runbook.md`、`docs/connector-packages.md`、`docs/acceptance-env.md`、`docs/reference/openconnector.md`、`docs/reference/README.md` 与 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)。
- **验收记录**：新增 [acceptance-record.md](acceptance-record.md)，汇总环境（Linux x86_64、Node v24.22.1、集成分支/提交）、全部命令与真实结果、原生基线 5→4 工具/23 路径/无审计/guide schema 对照、7 环节/Provider 包/控制台/安全范围核对、体积与依赖、证据链接、人工验证项（未验证及步骤/通过标准）与独立复核状态（lead 已执行 code-review，结果见 T09）。
- **基线脚本**：`scripts/baseline.mjs` 在 `tmp/baseline/native/package/` 内按上游 `package.json` 安装/复用隔离依赖（首次需网络，可写 cache 默认 `tmp/npm-cache`，失败清晰报错）；Node 24 下复跑 exit 0、fixture 未变（SHA-256 `ac20e99e…`），说明已写入 [baseline-comparison.md](../.scratch/minimal-runtime/baseline-comparison.md)。
- **vendor 清理**：T03 清理清单已执行——删除 96 个未引用目标外模块（192 个 `.js`/`.d.ts`）与 15 个 PostgreSQL 迁移，移除 `action-contracts.generated`（552KB）与 PostgreSQL 后端/`pg`；保留 KEEP Provider、`triggers/common` 依赖、SQLite 迁移/store 类与 17 个类型声明模块（T09 再清理后为 13 个，见下）；KEEP Provider 校验和不变，结论见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)。
- **未验证项**：真实 GitHub OAuth、真实企业微信扫码/MCP URL、真实外部 MCP 仍为人工验证项（第 4 节）；真实禅道 21.7.9 选定只读接口已验证（[验收记录](acceptance-record.md) §13）；自动化使用假服务，不冒充真实环境。
- **独立复核**：由 lead 在集成分支执行 `code-review`（Standards/Spec 两轴，固定点 `main`=`2adb56e`，审查 HEAD `e9e99a7`）；发现的问题由 T09 fresh implementer 修复，结果见 [验收记录](acceptance-record.md) §8 与 [T09 ticket](../.scratch/minimal-runtime/issues/09-code-review-fixes.md)。
- **T07 已完成**：三页最终收口、入口白名单、hash/刷新/重置回归、Agent 页核对、设置页 Token 补齐与脱敏截图存档（`docs/acceptance/ui/`，8 张 + README）；本清单第 5 节记录证据。

### T09 独立复核修复（补充）

- **复核发现与修复**：按 [T09 ticket](../.scratch/minimal-runtime/issues/09-code-review-fixes.md) 修复 1–15 项——Action ID 边缘语法对齐（`get-item`/`sum.v1` 等）、OAuth 配置安全回显与表单合并、自定义 MCP 同步非法 `connectionId` 错误映射（404；T10 已改为忽略选择器）、`linkify` 不双重转义、设置页 Token 最小披露、使用说明与基线脚本可移植性、`auth.js`/`cache-policy`/`connect-server` 清理、SQLite 无调用方 store 与类型模块清理、vendor README 收敛、OAuth 控制面方法白名单、连接 ID 拒绝断言与文档（T10 已改为忽略选择器）、自定义 MCP 更新范围澄清、共享常量与低风险去重；逐项原因、提交号与保留判断项见 [验收记录](acceptance-record.md) §8 与 ticket Resolution。
- **vendor 清理与数字**：删除 5 个无调用方 store/类型模块（10 个 `.js`/`.d.ts`）并替换目标 README；vendor 1,769,505 bytes / 351 文件（158 `.js` + 158 `.d.ts` + 29 资产 + 6 JSON）、`du -sh` 约 2.8M；保留且不加载的兼容/类型模块 13 个；KEEP Provider 校验和不变。
- **复跑结果**：`npm test` 58/58、`ANY_CONNECTORS_NETWORK_TESTS=1 npm test` 58/58、check-docs 27、acceptance、UI 19 组、verify、baseline（fixture 未变）、measure（vendor 1,769,505 bytes / 351 文件、启动 17ms / RSS 78.3→84.4→91.0MB）、prune 幂等均通过；截图 8 张重新生成并逐张检查。
- **未验证项**：真实 GitHub OAuth、真实企业微信扫码/MCP URL、真实外部 MCP 仍为人工验证项（第 4 节）；真实禅道 21.7.9 选定只读接口已验证（[验收记录](acceptance-record.md) §13）。

### T10 单连接化收尾

- **背景与决策**：每个连接器只有一份可用连接、不考虑多连接；移除上游多连接选择器（`connectionName`/`alias`/`connectionId`/`x-oo-connector-alias`/`x-oo-connector-app-id`）的读取与 400 拒绝，改为忽略并始终使用默认连接。
- **实现**：删除 `readConnectionName` 与 `unsupported_connection_name` 错误；`ConnectionService` 公共方法不再接受连接名/连接 ID，只读写每服务唯一连接（T11 进一步改为 service 主键 schema，无 `default` 键）；连接摘要与 MCP `capability.connection` 移除 `connectionName`/`default`；OAuth 流删除连接请求与命名连接分支（state-only，`connection-request-store` 移除）；自定义 MCP 删除 `syncConnectionId`/`connectionId` 分支；OpenAPI 移除相关字段与说明；边缘控制面移除选择器校验。
- **验证**：`test/runtime-composition.test.js` 与 `test/mcp-client.test.js` 改为断言“携带选择器被忽略、只写入/读取默认连接、无第二份连接、无 `unsupported_connection_name`、响应无命名连接字段”；`test/mcp.test.js` 断言 MCP 同步忽略 `connectionId`；`npm test` 58/58、`node scripts/check-docs.mjs`、`node scripts/acceptance.mjs`、`node scripts/ui-check.mjs`（19 组）、`npm run verify`、`node scripts/baseline.mjs`（fixture 未变）通过；KEEP Provider 校验和不变。

### T11 存储与 schema 清理

- **变更**：删除上游 24 个 SQLite 迁移与迁移框架，改为 `assets/open-connector/schema.sql` 当前 5 表 schema（`connections` 按 service 主键、`connection_retirements`、`oauth_client_configs`、`oauth_states`、`custom_mcp`）；移除 `connection_name`/scope/saas/trigger 存储列与 `runs`/`runtime_tokens`/`connection_requests` 等历史表；`connection-store`/`CredentialResolver`/OAuth state/retirement 改为 service-keyed；删除 `saas-project-store`、`core/scope`；`runtime-manager`/`connector-build`/`measure-runtime` 使用 `schemaFile`。
- **验证**：`sqlite_master` 表集合恰为上述 5 表、无 `runs` 表；凭据保存/刷新/断开、OAuth、备份恢复、重置、自定义 MCP 同步在最小 schema 下通过；`npm test` 58/58（T11 时点）、网络测试 58/58、check-docs 29、acceptance、UI 19 组、verify、baseline（fixture 未变）、measure（T11 时点：vendor 1,674,173 bytes / 322 文件、`node_modules` 92 包 / 28.3 MiB、启动 10ms / RSS 78.8→83.4→89.3MB）；T12 后最终数字见下。
- **边界**：旧版本数据目录/备份不兼容当前 schema，需重置数据目录并重新接入；基线脚本仍用完整上游 1.12.1（含其迁移）作对照。
- **部署**：人工验收环境按新提交重新部署（`tmp/acceptance`，端口 4320），见 [验收记录](acceptance-record.md) §9 与 [T10 ticket](../.scratch/minimal-runtime/issues/10-single-connection-cleanup.md)。

### T12 深度复核清理

- **OAuth 回调集成覆盖**：新增 `test/oauth-callback.test.js`（假 provider `oauth.exchangeCode`），覆盖配置→授权→回调保存连接→真实执行→state 重放/缺失/未知/换取失败/拒绝回调→删除连接；断言数据库加密（SQLite 原文无 token/secret）、日志与响应无凭据、`oauth_states` 消费后清空、连接仍为唯一默认连接且无命名连接字段。
- **策略残留裁剪**：`core/action-policy.js` 从 252 行上游策略/触发器/代理/scope/token 规则收敛为默认放行的内部执行边界（`evaluate`/`evaluateConnection` 始终允许）；删除 `core/scope.d.ts`、`policy-snapshot` 的规则构造；MCP/执行/鉴权行为不变，策略仍不暴露任何路由/字段。
- **文档/注释核对**：修正文件分类重复计数、测试计数（59 项）、`connect-app.d.ts` connection-request 注释、`mcp-client.test.js` runs 表注释、本清单第 6 节标题，并补录 T12 与验收记录 §11。
- **验证**：`npm test` 59/59、`ANY_CONNECTORS_NETWORK_TESTS=1 npm test` 59/59、`node scripts/check-docs.mjs` 30、`node scripts/acceptance.mjs`、`node scripts/ui-check.mjs`（19 组）、`npm run verify`、`node scripts/baseline.mjs`（fixture 未变）、`node scripts/measure-runtime.mjs`（vendor 1,664,148 bytes / 321 文件、`node_modules` 92 包 / 28.3 MiB、启动 10ms / RSS 77.9→83.0→88.7MB）均通过；KEEP 校验和不变；人工验收环境按最终提交重新部署并验证 5 表 schema 与 4 工具。

### T06 Provider 资源包界面导出与加载失败降级验收

- **交付范围**：T01 契约文档（`functional-design`、`technical-design`、`connector-packages`、`runbook`）；T02 导出核心（共享包遍历、确定性 zip 与 SHA-256）；T03 导出 API（`GET /api/packages/:service/export`、`GET /api/packages/bundled/:service/export`）；T04 控制台导出入口、下载与 SHA-256 结果对话框、第 19 组 UI 检查；T05 加载失败降级（按包记录、失败状态暴露与恢复）；T06 全量门禁、10 张脱敏截图重拍、隔离往返验证与文档/验收记录同步。
- **约束核对**：T06 仅改 `scripts/ui-check.mjs` 的截图数据目录脱敏与 `docs/**`、`README.md`、`AGENTS.md`；未改 `src/**`、`public/**`、`test/**`、`vendor/**`、`packages/**`；未新增依赖（复用 `fflate` 与 Node `crypto`）；`scripts/release.*` 未改，构建期不强制 Provider zip/`.sha256`；Provider 文件与 KEEP 校验和不变；未触碰 `tmp/acceptance`、`data/default`。

| 核对项 | 目标 / 结果 | 证据 | 状态 |
| --- | --- | --- | --- |
| 已安装导出 | 正常、已禁用、加载失败详情均可导出当前安装版本；zip 可解压且不改包/启用状态 | `test/package.test.js`、`test/package-export-api.test.js`、`test/package-load-failure.test.js`、UI 组 19、隔离往返 | 通过 |
| 随包未安装导出 | 「安装 Provider 包」弹窗未安装 custom entry 行导出随包版本；已安装行不重复提供 | `test/package.test.js`、`test/package-export-api.test.js`、UI 组 19、截图 02/09 | 通过 |
| `builtinService` 无导出 | GitHub、Hacker News、企业微信机器人、企业微信 MCP 无导出入口；API 400 `package_not_exportable` | `test/package-export-api.test.js`、UI 组 19 | 通过 |
| zip 内容与 exclusions | 唯一顶层 `<service>/`；含 `connector.json`、入口/Provider 代码、资源与包自带真实 `node_modules`；排除 `.installed.json`、安装临时目录、宿主 `node_modules` 链接/junction、凭据与数据；不跟随符号链接 | `test/package.test.js`（真实 `node_modules` 往返、宿主/孤立链接与嵌套 `.installed.json` 排除）、隔离往返条目 `zentao/{connector.json,index.js,provider.js}` | 通过 |
| 文件名与 SHA-256 | `<service>-<version>.zip`（`version` 安全净化）；`X-Package-SHA256`、下载文件、结果对话框三方一致；固定排序/时间戳/压缩参数，同内容重复导出逐字节一致 | `test/package.test.js`、`test/package-export-api.test.js`、UI 组 19、隔离往返（随包/已安装 SHA-256 相同） | 通过 |
| 无 `.sha256` | 无下载路由（访问 404）、不生成文件、界面不下载 `.sha256` | `test/package.test.js`、`test/package-export-api.test.js`、UI 组 19、隔离往返 | 通过 |
| 禁用/失败包可导出 | 导出不加载入口、不访问 runtime；入口损坏或缺失仍可导出；失败详情可导出 | `test/package.test.js`、`test/package-load-failure.test.js`、UI 组 19、截图 10 | 通过 |
| 导出 zip 安装往返 | 导出 zip 可作为上传 zip 安装到另一实例并加载动作 | `test/package.test.js`（echo 往返）、`test/package-export-api.test.js`、隔离往返（禅道 10 个只读动作、4 个 MCP 工具） | 通过 |
| 加载失败不阻断启动/暴露/恢复 | 坏入口不阻断启动，其他 Provider 正常；列表 `load_failed` + `loadError`、详情 `loadFailedPackage`；不进入目录/`/v1`/MCP；修复、重装、禁用后重新启用恢复 | `test/package-load-failure.test.js`、UI 组 19、截图 10 | 通过 |
| 构建不强制 Provider zip | `scripts/release.*` 不强制生成 Provider zip/`.sha256`；`packages/` 仍为源目录；无新增依赖 | `git diff`（本特性未改 `scripts/release.*`、`vendor/**`、`packages/**`、`package.json`） | 通过 |
| 错误措辞与实现一致 | 已安装目录或清单不存在、或随包目录不存在 → 404 `package_not_found`；清单存在但损坏/非法/`service` 不一致、或随包目录存在但清单缺失 → 400 `invalid_package`；四份目标文档与 runbook 已按实现精确化 | `test/package.test.js`、`test/package-export-api.test.js`、本清单与 [验收记录](acceptance-record.md) §15 | 通过 |

- **隔离往返验证**：在 `mktemp` 临时目录与临时端口（4525/4526）启动两个隔离实例，不触碰 `data/default`、`tmp/acceptance`，不写真实凭据、不访问外部服务；从实例 A 导出随包禅道 zip（`zentao-1.0.0.zip`，5020B，SHA-256 `0033978e…`，条目 `zentao/connector.json`、`zentao/index.js`、`zentao/provider.js`），安装到 A 后再导出已安装版本（SHA-256 相同），再上传安装到实例 B；实例 B `/api/connectors` 与 `/v1/providers` 出现 `zentao`，加载 10 个只读动作，`/mcp/tools` 与 `tools/list` 恰 4 工具，`list_apps`/`search_actions` 命中 `zentao`；结束后清理临时目录与进程。详见 [验收记录](acceptance-record.md) §15。
- **UI 与截图**：第 19 组 UI 检查覆盖导出入口可见性（详情/禁用/失败/弹窗）、下载、SHA-256 对话框、无 `.sha256` 与清理；截图 09（导出结果对话框）、10（加载失败详情）新增；T06 将设置页数据目录在截图模式遮罩为 `data/acceptance-ui`（避免存档暴露本机绝对路径），并重拍 10 张、逐张检查。
- **未验证项**：真实 GitHub OAuth、真实企业微信（扫码/MCP URL）、真实禅道凭据、真实外部 MCP 仍为人工验证项；Windows 真机上的导出与加载失败行为未在真机复测（Linux 自动化验证）；真实浏览器人工交互与非 Chromium 未验证；本次未重跑 `ANY_CONNECTORS_NETWORK_TESTS=1` 外网动作。

### T07 独立复核修复（补充）

- **复核发现**：lead 在集成分支执行 `code-review`（Standards 7 项：硬性 1 / 判断 6；Spec 3 项：硬性 1 / 观察 2），完整清单见 [T07 ticket](../.scratch/provider-package-export/issues/07-code-review-fixes.md) 与 [验收记录](acceptance-record.md) §16.2。
- **硬性修复**：
  - **定义校验与启动/安装一致性**：`prepareImport()` 对齐 runtime 注册校验（保留 service 名 `__proto__`/`constructor`/`prototype`；action 对象、归属、`<service>.` 前缀与唯一性；triggers、triggerPermissions 归属；自定义入口不得占用内置 Provider service），违反 400 `invalid_package` 且不替换现有包、不重启 runtime；`loadEnabled()` 对既有坏定义与 service 冲突按包降级为 `invalid_package` 并跳过，不阻断启动。
  - **含空格路径脱敏**：`loadFailureMessage()` 整段替换含空格的 POSIX/Windows/file URL 绝对路径，保留负向条件、堆栈剥离、截断与空消息回退。
- **判断项清理**：`RuntimeManager.loadFailure(service)` 暴露失败查询；导出适配器去除重复校验；`listConnectors()` 包摘要 helper；控制台导出按钮/绑定 helper 与结果对话框死属性/参数清理；`assertExportResult` 参数化；测试 helper（requester、递归列举、zip 上传）上移 `test/helpers.js` 复用（无保留项）。
- **观察项文档化**：损坏 `connector.json` 边界（不参与加载/已安装列表、不属于 `load_failed`、导出 404/400、重新安装或删除目录恢复）；`scripts/release.*` 未实跑与 Windows junction 仅 Linux 验证如实记录；自定义 MCP 与 custom provider 同 service 冲突保留为上游既有语义的已知边界。
- **验证**：`npm test` 93/93、`check-docs` 39、`acceptance`、UI 20 组、`verify` 通过；截图 10 张未重拍；未改 `vendor/**`、`packages/**`、`scripts/release.*`，未新增依赖，未触碰 `tmp/acceptance`、`data/default`。

## 7. 状态汇总

| 范围 | 状态 |
| --- | --- |
| 7 个核心链路环节（自动化可覆盖部分） | 全部通过 |
| 连接器接入实施标准（自动化可覆盖部分） | 全部通过 |
| 目标 Provider：GitHub / Hacker News / 企业微信机器人 / 企业微信 MCP / 禅道（假服务） | 通过 |
| 自定义远端 MCP（LAN 假服务；no-auth / headers / 手动 OAuth） | 通过 |
| 真实 GitHub OAuth、真实企业微信（扫码、MCP URL）、真实外部 MCP | 人工验证项（未验证，第 4 节） |
| 真实禅道 21.7.9 选定只读接口与账号密码登录 | 已验证（剩余边界见第 4 节与 [验收记录](acceptance-record.md) §13） |
| Windows 10/11 x64 部署验收（安装/卸载入口、托盘、默认端口 4331、开机自启、退出与卸载） | 已完成（2026-12-22，用户确认） |
| Linux 企业微信机器人消息通知与文档接口 | 已通过（2026-12-22，用户确认） |
| 真实禅道连接器包 | 已完成（选定只读接口与账号密码自动登录；剩余边界见上） |
| 无头 UI 检查（20 组） | 通过（T06 复跑 20 组；T07 参数化导出断言后复跑 20 组通过，含 Provider 资源包导出组） |
| T07 控制台收尾（导航/hash、设置 Token、Agent 页、备份恢复、重置） | 通过（自动化） |
| T07 脱敏截图存档（8 张 + README） | 已入库，人工查看通过（T06 时点已重拍为 10 张） |
| T08 验收与文档收口 | 已完成（验收记录、文档同步、vendor 清理、基线脚本修复） |
| T09 独立复核修复（1–15 项、vendor 清理、文档/截图、复跑） | 已完成（`npm test` 58/58、UI 19 组、verify、baseline、measure、prune 均通过；单连接守卫已由 T10 取代） |
| T10 单连接化收尾（移除选择器/命名连接/连接请求/syncConnectionId） | 已完成（`npm test` 58/58、UI 19 组、verify、baseline、measure 通过） |
| T11 存储与 schema 清理（移除迁移/旧表/多连接列，最小 `schema.sql` 5 表） | 已完成（`npm test` 58/58、网络测试 58/58、UI 19 组、verify、baseline、measure 通过） |
| T12 深度复核清理（OAuth 回调测试、策略残留裁剪、文档/注释核对） | 已完成（`npm test` 59/59、网络测试 59/59、UI 19 组、verify、baseline、measure 通过） |
| T01–T06 Provider 资源包界面导出与加载失败降级（导出核心/API/UI、失败降级、验收收口） | 已完成（`npm test` 89/89、check-docs 38、acceptance、UI 20 组、verify、10 张截图、隔离往返均通过；T06 时点） |
| T07 独立复核修复（定义注册契约、冲突降级、含空格脱敏、判断项清理与文档） | 已完成（`npm test` 93/93、check-docs 39、acceptance、UI 20 组、verify 通过；截图 10 张沿用；未改 vendor/packages/release/依赖） |
| 资源包导出与加载失败降级（自动化 + 隔离往返） | 通过：已安装/随包导出、`builtinService` 拒绝、zip exclusions、文件名/SHA-256、无 `.sha256`、禁用/失败包可导出、导出 zip 安装往返（禅道 10 个只读动作、4 个 MCP 工具）、加载失败不阻断启动与恢复；T07 增加定义注册契约安装期拒绝与启动期冲突按包降级 |
| T06 脱敏截图存档（10 张 + README） | 已入库，逐张检查通过（68–214KB；设置页数据目录已遮罩；新增导出与加载失败截图；T07 未重拍） |
| `npm test` / `npm run verify` | 93/93 通过 / 通过（T07 当前基线；T06 时点为 89/89；`ANY_CONNECTORS_NETWORK_TESTS=1` 本次未重跑，历史时点为 59/59） |
| `node scripts/baseline.mjs` / `measure-runtime.mjs` | baseline 历史时点 exit 0、fixture 未变（T06 未重跑）/ measure-runtime 当前：vendor 1,665,698 bytes·321 文件、`packages/` 21,520 bytes·7 文件、`node_modules` 92 包·28.3 MiB |
