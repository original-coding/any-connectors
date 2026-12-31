# 技术设计

> 目标架构与实现方式。产品行为见 [functional-design.md](functional-design.md)，实施路线见 [implementation-plan.md](implementation-plan.md)，上游事实见 [reference/openconnector.md](reference/openconnector.md)，验收结果见 [acceptance-record.md](acceptance-record.md)。

## 1. 核心思路

**核心链路采用 OpenConnector 已验证的实现；最小运行时只负责本地壳、接入体验、控制台与产品边界。**

- 运行时核心（Provider 目录与执行器、连接与凭据、OAuth、自定义 MCP、动作、MCP、`/v1`、OpenAPI）以 vendored 形式维护在 `vendor/open-connector/`，基于 `@oomol-lab/open-connector@1.12.1`，只包含目标组成；来源、裁剪范围、Provider 校验和、清理结论与修改记录见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)。
- 连接器包复用 OpenConnector Provider 实现，保持 Provider 格式、执行语义与 provider-facing API 兼容；允许最小的入口、元数据、引导与裁剪适配。
- 接入体验与控制台可用性对标 OpenConnector 已验证的流程与信息架构。

## 2. 架构总览

```text
浏览器控制台 ── 管理 /api/* ──┐
Agent MCP /mcp ───────────────┤
Agent HTTP /v1 ───────────────┼── 最小运行时（Node.js）
OpenAPI /openapi.json ────────┘        ├── 边缘：回环监听、单 Token 鉴权、白名单/越界、原样转发、控制面适配器
                                       ├── Provider 包管理：人工分发、安装/启停/卸载、加载与重建
                                       ├── 接入引导叠加：官网/帮助/字段链接、企业微信扫码
                                       ├── 最小控制台：连接器、Agent 接入、设置
                                       └── OpenConnector runtime 核心（vendored，目标组成）
                                             ├── Provider 目录与 setup、执行器
                                             ├── 多命名连接与凭据、OAuth、自定义远端 MCP
                                             ├── 动作目录/搜索/指南/执行
                                             ├── MCP 5 工具、/v1、23 条路径的 OpenAPI
                                             └── SQLite 与加密存储、网络策略
```

边缘（`src/app.js`）只做鉴权、路由白名单、越界拒绝、原样转发与控制台适配；MCP、`/v1`、OpenAPI 与 runtime 控制面由 runtime 原生实现，仓库只有这一套访问链路。

## 3. 运行时组成

交付的运行时由以下能力组成（vendored runtime 以本清单为准组装）：

| 能力 | 内容 |
| --- | --- |
| Provider 与包 | 目录与 setup、执行器加载、`customProviders` 注册、内置可选 Provider 打包、目录资产生成（`getConnectorBuildOptions`）、包安装后重建 runtime、自定义入口独立加载副本避免 ESM 旧缓存 |
| 连接 | 同一 Provider 多个命名连接、连接名称独立编辑、服务级默认连接指针（第一个连接自动成为默认，可指定任意已接入连接）、独立凭据/校验/保存/删除/检查、单独停用/启用、连接状态；停用保留凭据，但不出现在 MCP 列表/动作可用性/指南/执行中；默认连接停用后，未指定 `connectionName` 的调用失败；`connectionName` 选择命名连接，未提供时使用服务默认连接；连接摘要含 `connectionName`/`enabled`/`default`/`publicValues`（仅非敏感字段供控制台预填，Agent 面剥离）；旧单连接数据目录不迁移，需重置 |
| 授权 | Provider OAuth 客户端配置（详情回显 `clientId` 与非 secret `extra`，secret 不回显；表单保存合并已有 extra 并只提交非空 secret）、授权发起、`/oauth/callback`；自定义远端 MCP 的 no-auth/headers/OAuth |
| 自定义 MCP | `/api/custom-mcp` 新增、更新显示名/启停/回环访问许可、同步/测试、删除；控制台「粘贴 JSON」在浏览器解析 `mcpServers`/`servers`/单服务器配置并填充手动表单（不支持 stdio），沿用 `POST /api/mcp-services` 创建；端点、传输与鉴权创建后固定；回环访问许可按服务、默认关闭，仅 no-auth/headers；定期检查并同步工具，失败标记连接异常；工具同步为动作 |
| 动作 | 目录、搜索、详情、指南（`/api/actions/:actionId/agent.md`，与 MCP `get_action_guide` 同源，上游形态：示例与参数说明，不含原始 schema）、执行（`POST /v1/actions/:actionId`，无审计元数据） |
| MCP | `POST /mcp` 恰 5 工具：`list_apps`、`list_connections`、`search_actions`、`get_action_guide`、`execute_action`；`list_connections` 只返回已启用连接；`GET /mcp/tools` 同源摘要；`GET/DELETE /mcp` 由 runtime 返回 405；无 `resources`/`prompts` |
| Agent 访问 | `/mcp`、`/mcp/tools`、`/v1/health`、`/v1/providers`、`/v1/providers/:service/setup`、`/v1/actions*`、`/openapi.json`（边缘公开发现文档） |
| 控制面 | 控制台适配器 `/api/status`、`/api/connectors*`、`/api/packages*`、`/api/mcp-services*`、`/api/agent/token*`、`/api/settings`、`/api/backup`、`/api/restore`、`/api/reset`、`/api/logs*`；以及 OpenAPI 列出的 runtime 控制面路径（providers/actions/connections/oauth configs+authorizations/custom-mcp，鉴权后原样转发） |
| 基础能力 | 单一本地 Bearer Token、回环监听、SQLite 当前 schema（5 张表）与存储、加密存储、网络策略、最小脱敏日志 |

**不进入组成**（对应路由/工具/文档不出现，带 Token 请求未知路径返回 404、未授权统一 401）：

- 多租户/连接请求流（`connection_requests`、`v1/apps`/`v1/connections*`、`connectionId`/appId 选择器）、策略/令牌/范围/会话（`runtime-policy`、`runtime-tokens`、`scopes`、`auth/session`、`oauth-clients`）；`runs` 审计与 `executionId`/`auditPersisted` 元数据；transit files（`/api/files*`、`/v1/proxy/*`）；触发器（`trigger-subscriptions`、`triggers/*`、`events/verify`、GitHub trigger 元数据）；marketplace 与 provider preferences；入站 OAuth AS 与 SaaS（`/oauth/mcp*`、`/oauth/jwks`、`/.well-known/oauth-*`、`/oauth/saas*`、`/oauth/managed-project*`）；`/docs` Scalar 文档页；MCP resources；PostgreSQL 可选后端。
- 依赖 transit files 的 Provider 动作（如 GitHub workflow artifact 下载、企业微信智能机器人媒体上传）随 transit files 移除而不可用：Provider 代码保持上游原样，调用时由 Provider/runtime 返回明确的“transit file storage is not enabled”类错误，不产生静默降级。

运行时来源、结构与维护方式：

- **位置与引用**：运行时核心位于 `vendor/open-connector/`，保留包名 `@oomol-lab/open-connector` 与 `.`、`./build`、`./provider` 导出；根 `package.json` 以 `file:vendor/open-connector` 引用，安装后 `node_modules/@oomol-lab/open-connector` 链接到 vendor 目录，应用与 Provider 包继续按原包名解析。
- **Provider 子集**：内置可选 Provider 固定为 `github`、`gitlab`、`hackernews`、`wecom_bot`、`wecom_mcp`；`scripts/prune-runtime.mjs` 只保留该集合的 Provider 代码与 catalog，并重建 executor registry 与 catalog index；脚本幂等，可由 `npm install` 的 `postinstall` 重复执行，且只允许裁剪链接到 `vendor/open-connector/` 的目标。
- **Provider 文件**：与上游 1.12.1 逐字节一致，SHA-256 清单与裁剪方式记录在 `vendor/open-connector/UPSTREAM.md`；`test/provider-list.test.js` 校验清单、KEEP 一致性、链接与幂等。
- **目标外清理**：未挂载路由、OAuth AS、代理、文件、事件验证、Cloudflare、marketplace、SaaS、邮件、触发器实现、OAuth 连接请求、命名连接分支、策略/触发器/代理规则代码与上游 SQLite 迁移已移除；无调用方的 store/类型模块已删除，当前使用最小 schema 与默认放行的内部执行边界。当前 SQLite 仅保留 5 张目标表（`connections`、`connection_retirements`、`oauth_client_configs`、`oauth_states`、`custom_mcp`），无迁移框架、`runs` 或其它历史表；旧数据目录不支持，直接重置数据目录。KEEP Provider 与导入图核对后仅剩的 12 个类型/兼容模块保留；KEEP Provider 引用的 `triggers/common/*` 与签名模块保留。删除与保留清单见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md) 的清理结论。
- **修改记录**：运行时核心的每次修改在 `vendor/open-connector/UPSTREAM.md` 的修改记录中登记（文件、原因、基线对照）；Provider 文件不改写，差异仅限包入口/元数据/裁剪等最小适配。

## 4. 核心链路实现

### 4.1 MCP

- 端点：`POST /mcp`（无状态 JSON-RPC、Streamable HTTP 兼容、默认 `compatible` 输出）、`GET /mcp/tools`（工具摘要）；真实客户端 `initialize` 协商与工具面沿用 OpenConnector。
- 工具（名称、描述、schema、结果与错误语义沿用 OpenConnector 的 MCP 实现，按命名连接、无策略与无审计收敛）：

| 工具 | 用途 | 参数 |
| --- | --- | --- |
| `list_apps` | 浏览可用连接器（Provider） | `query`、`cursor`、`limit` |
| `list_connections` | 列出一个 service 的命名连接摘要 | `service`、`cursor`、`limit` |
| `search_actions` | 按关键词搜索动作摘要 | `query`、`service`、`limit` |
| `get_action_guide` | 获取动作指南、参数说明与选中连接信息 | `actionId`、`connectionName`（可选） |
| `execute_action` | 执行动作 | `actionId`、`input`、`connectionName`（可选） |

- 命名连接：guide/execute 的 `connectionName` 选择连接，省略时使用服务默认连接；工具说明、instructions 与 `/mcp/tools` 同 5 工具一致；保留 `list_connections`，移除 `redactInputPaths` 与策略/审计说明；`capability.connection` 含 `connectionName`/`enabled`/`default`，Agent 面剥离控制台 `publicValues`；`list_connections` 不返回凭据。
- 结果：`list_apps` 返回 `{ok,data:[{service,displayName}],nextCursor}`；`list_connections` 返回安全连接摘要 `{connectionName,accountLabel,default,available}`；`search_actions` 返回紧凑摘要 `{id,description,available}`；guide 的 `capability` 去 `policy`、无 `inputSchema`/`outputSchema`，markdown 为上游形态（示例、参数表、scopes/permissions/connection/notes，不含原始 schema）；`execute_action` 成功仅 `{ok:true,data}`、失败 `{ok:false,error}`，无 `executionId`/`auditPersisted`/`connection` 等元数据；错误码沿用 `unknown_action`、`invalid_input`、`authorization_failed` 等，提示脱敏可诊断。
- MCP 协议约束：工具结果只使用规范字段；`structuredContent` 如提供必须是 JSON 对象（数组放在 `data` 等对象字段中），`content` 文本与之一致；严格客户端（如 WorkBuddy Private Executor）按规范校验；不添加非标准顶层字段或客户端专用绕过。
- 实现：直接使用裁剪后的 runtime MCP 实现（`vendor/open-connector/src/mcp.js`）；边缘只做鉴权与转发，不缓冲、不改写响应。`initialize` 的 `serverInfo.name` 沿用 `oomol-connect`，`serverInfo.version` 由宿主传入应用版本（`package.json` → `src/config.js` → runtime），与 `/health`、设置页、`release.json` 使用同一版本来源。

### 4.2 HTTP 与 OpenAPI

- `/v1` 由 runtime 原生提供并受本地 Token 保护：`GET /v1/health`、`GET /v1/providers`、`GET /v1/providers/{service}/setup`、`GET /v1/actions`、`GET /v1/actions/search`、`GET /v1/actions/{actionId}`、`POST /v1/actions/{actionId}`；`/v1` 信封 `{success,message,data,meta,errorCode?}`，成功 `meta:{}`、失败 `meta:{actionId}`（无审计字段）。
- 动作指南：`/api/actions/{actionId}/agent.md`（需 Token）与 MCP `get_action_guide` 同源，除 Execute 传输示例外一致；HTTP 传输示例为 curl/TS。
- **OpenAPI**：runtime 生成裁剪后的 23 条路径文档：`/health`、`/v1/health`、`/v1/providers`、`/v1/providers/{service}/setup`、`/v1/actions`、`/v1/actions/search`、`/v1/actions/{actionId}`、`/api/providers`、`/api/providers/{service}`、`/api/actions`、`/api/actions/search`、`/api/actions/{actionId}`、`/api/actions/{actionId}/agent.md`、`/api/connections`、`/api/connections/{service}`、`/api/oauth/configs`、`/api/oauth/configs/{service}`、`/api/oauth/authorizations`、`/api/custom-mcp`、`/api/custom-mcp/{service}`、`/api/custom-mcp/{service}/sync`、`/mcp`、`/mcp/tools`。`/openapi.json` 是边缘公开的发现文档：浏览器可直接打开，边缘注入当前本地 Token 后转发 runtime（文档本身不写入 Token，也不进入 URL/响应）；runtime 直连 `/openapi.json` 仍需 Token。`GET /v1/health` 需 Token（与基线管理员/runtime 矩阵不同，目标为单一本地 Token）。
- **鉴权与边界**：单一本地 Token 同时保护管理面与 Agent 入口，边缘读取最新设置（轮换/重置后旧 Token 立即 401）；公开路径仅 `/health`、控制台静态资源、`/oauth/callback*`、`/openapi.json`。`/v1/*` 401 使用原生信封 `{success:false,message:"A valid local bearer token is required.",data:null,errorCode:"unauthorized",meta:{}}`；`/mcp*`、`/api/*` 与其他需鉴权路径返回 `{error:{code:"unauthorized",message:...}}`，均附 `www-authenticate: Bearer`。`/v1` 白名单与 OpenAPI 列出的控制面路径之外一律 404（未授权 401）；`/docs`、`/.well-known/oauth-*`、`/oauth/mcp*`、`/oauth/jwks`、`/v1/proxy/*`、`/v1/apps*`、`/v1/connections*`、`/v1/providers/*/trigger-*`、`/api/runs*`、`/api/runtime-tokens*`、`/api/runtime-policy*`、`/api/scopes*`、`/api/files*`、`/api/trigger-subscriptions*`、`/api/oauth-clients*`、`/api/marketplace*` 等均不可达。
- **转发语义**：边缘通过 `runtime.fetch` 原样转发方法、查询、多值请求头、请求体、状态码、响应头与响应体，并统一附加 `x-content-type-options: nosniff` 与 `referrer-policy: no-referrer` 两个安全头；MCP 响应不缓冲/不改写；`OPTIONS`/未知方法按 404/405 处理；编码路径穿越与非法静态资源名拒绝。
- **标识符与控制面方法校验**：边缘与 runtime 使用同一语法——service `[a-z0-9_-]{1,100}`、action `<service>.<tool>`（tool `[A-Za-z0-9_.-]{1,128}`）；路径段先解码再校验，编码斜杠/点段穿越拒绝。边缘控制面方法白名单与 OpenAPI 一致：`/api/oauth/configs` 仅 `GET`，`/api/oauth/configs/:service` 仅 `PUT`/`DELETE`，`/api/connections/:service` 为 `PUT`/`PATCH`/`DELETE`。
- **控制面适配器**：`/api/status`、`/api/connectors*`（列表/详情/连接/OAuth/扫码/启停/同步适配）、`/api/packages*`（含 `GET /api/packages/:service/export` 与 `GET /api/packages/bundled/:service/export` 两个导出路由，由边缘本地处理、不转发 runtime）、`/api/mcp-services*`、`/api/agent/token*`、`/api/settings`、`/api/backup`、`/api/restore`、`/api/reset`、`/api/logs*`；动作详情与 `agent.md` 直接转发 runtime；OpenAPI 列出的 runtime 控制面路径（providers/actions/connections/oauth configs+authorizations/custom-mcp）鉴权后原样转发，使 `/openapi.json` 与实际暴露一致。导出路由直接读取包目录并返回 zip，不依赖 runtime 加载状态，不触发 runtime 重启或连接变更。

### 4.3 连接与授权

- 凭据：`GET /api/connections` 返回所有命名连接；`PUT /api/connections/:service` 按 `connectionName` 新增/更新（控制台为新连接预生成名称；API 缺省为本地名称 `default`）；`PATCH /api/connections/:service` 按 `connectionName` 执行停用/启用、改名或设为默认中的一项（省略连接名时使用默认连接），停用保留凭据、从 MCP 列表与动作可用性/选择中移除；`DELETE /api/connections/:service` 按 `connectionName`（缺省默认连接）删除；`POST /api/connections/:service/check` 按 `connectionName` 校验；保存前由 Provider 凭据校验器（`credentialValidators`）验证，失败不覆盖旧连接；控制台“已校验/未验证”仅按 `connector.json` 的 `credentialValidation` 显式声明为 `true` 显示（未声明视为未验证，不按 `testAction` 推断；runtime setup 不暴露 `testAction`）。旧单连接数据目录不迁移，需重置。
- OAuth：`PUT /api/oauth/configs/:service` 保存客户端配置（不回显 secret）；`GET /api/connectors/:service` 对 OAuth Provider 合并 runtime OAuth 配置摘要的安全字段（`configured`、`clientId`、`customClientAvailable`、`expectedRedirectUri`、`redirectUri`、`missingFields`、`requestedScopes` 与仅非 secret 的 `extra`），供表单回显与保留；`POST /api/oauth/authorizations` 支持 `connectionName`，授权 state 绑定该名称，`/oauth/callback` 转发到 runtime 后将凭据写入对应连接；状态通过连接查询回显。表单预填 `clientId` 与非 secret extra，secret 不回显；保存时合并已有 extra，缺失的 secret 不提交（同 clientId 保留已存 secret）。内联自定义客户端默认被 runtime 拒绝（`oauth_custom_app_not_allowed`）。
- 自定义 MCP：`/api/custom-mcp` 新增、更新显示名/启停/回环访问许可、同步/测试、删除；端点、传输与鉴权创建后固定（与 OpenConnector 上游一致）；首次保存自动发现工具；同步始终使用默认连接（`connectionId` 被忽略），失败保留上次工具集合并返回 `syncError`；`/api/mcp-services*` 为控制台适配。控制台「粘贴 JSON」从 `mcpServers`/`servers` 批量配置或单个服务器对象提取字段并填充手动表单：`url`/`serverUrl`/`endpoint` 作为端点，`transport`/`type` 识别 sse，`headers` 转换为请求头行（`Authorization: Bearer <token>` 等按前缀与值拆分），stdio 条目跳过并提示；用户确认后通过既有 `POST /api/mcp-services` 创建，若请求头值已填写则保存为本地连接凭据并触发工具同步；解析只发生在浏览器，不新增直接导入接口，不改动现有导入/导出契约。自定义 MCP 记录增加 `allowLoopback`（默认 false）：创建/更新可显式设置，仅 no-auth/headers 支持，OAuth2 + 回环明确拒绝；端点校验、DNS 解析与重定向跳转都在该服务自己的 fetcher 上允许回环（127.0.0.0/8、::1、localhost 与 `.localhost`），其他 link-local、云元数据、multicast、保留地址仍拒绝；该权限不影响内置 Provider、其他 MCP 服务或全局私网策略。后台按 `healthCheckIntervalMs`（默认 `60000`，`0` 关闭）统一检查：对每个已启用且已保存的命名连接调用运行时内部 `POST /api/connections/:service/check?connectionName=...`，经 Provider `credentialValidators` 校验并记录该连接的 `healthCheckedAt`/`healthErrorCode`，停用连接跳过后台检查；对已启用且已配置的自定义 MCP 自动同步，成功清空 `syncError` 并刷新工具目录，失败保留上次工具快照并写入 `syncError`；同步成功/失败同时写入所用连接的 `healthCheckedAt`/`healthErrorCode`，失败码为 `mcp_sync_failed`。控制台列表将 MCP `syncError` 或连接 `healthErrorCode` 映射为 `error` 状态（连接异常），并按间隔刷新列表状态。
- 扫码：控制面 `WecomScanService` 本地生成二维码、5 分钟有效、轮询扫码结果、一次性读取并按 `connectionName` 调用 runtime 连接保存；Secret 不返回浏览器、不写日志；失败/过期回退手动填写；`wecom_bot` 扫码与 `wecom_mcp` 不混用。
- setup：`/v1/providers/:service/setup?locale=zh-CN` 提供鉴权方式、字段元数据、帮助与回调信息，不返回已存秘密；`/api/providers/:service` 保留原始 `auth` 定义供控制台展示 `auth.description`。

### 4.4 Provider 包与人工分发

- 包格式与加载见 [connector-packages.md](connector-packages.md)。
- 内置可选 Provider 集：`github`、`gitlab`、`hackernews`、`wecom_bot`、`wecom_mcp`；由 `vendor/open-connector/` 的裁剪与 `scripts/prune-runtime.mjs` 限定，随 runtime 提供。
- 人工分发：仓库内置可选包、本机目录、zip；安装到 `dataDir/packages/<service>/`，写入 `.installed.json`（启用状态、校验和、时间）；启用/禁用/卸载后重建 runtime 并加载。包版本来自各包 `connector.json` 的 `version`，独立于应用版本；`/api/packages` 对已安装包与随包源提供版本、校验和与 `updateAvailable`，支持按 `{service}` 重新安装随包版本。
- 自定义入口加载：`prepareImport()` 每次生成 `dataDir/runtime/provider-imports/` 下的独立加载副本（常规文件用硬链接/复制，`node_modules` 指向包自身或宿主依赖），从副本 URL 导入；上一代副本在下次 `loadEnabled()` 前清理，避免 Node ESM 缓存保留重新安装前的本地子模块。
- 自定义 Provider（禅道）：`packages/zentao` 以 OpenConnector 兼容入口导出 `CustomProvider`，通过 `customProviders` 注册；只读 54 个动作（v2 全量读接口 + v1 成员/工时补充），URL + 账号密码，Provider 用 v1 `/api.php/v1/tokens` 自动换 session Token 并在 401 重登；凭据校验器先登录再调用 `projects_list`；不采用页面 Cookie/UID、HTTP Basic 或第三方应用凭据。
- 包自带依赖保留；未自带时使用宿主运行时解析 `@oomol-lab/open-connector/provider`。
- **资源包导出**：已安装包与随包包共用同一导出核心，由边缘直接读取包目录生成 zip，不经过 runtime。
  - 路由：`GET /api/packages/:service/export`（已安装）与 `GET /api/packages/bundled/:service/export`（随包）；`service` 先解码再经 `isServiceId` 校验（`[a-z0-9_-]{1,100}`），非法或编码穿越路径返回 404；不提供 `.sha256` 下载路由（`/api/packages/:service/export.sha256` 等返回 404），导出不生成 `.sha256` 或临时文件。
  - 成功响应：200 二进制 zip，不套 JSON：`Content-Type: application/zip`、`Content-Disposition: attachment; filename="<service>-<version>.zip"`、`Content-Length`、`X-Package-SHA256: <64 位小写 hex>`（整份 zip 的 SHA-256）；`version` 经安全字符处理，文件名不含路径分隔符或控制字符。
  - 错误：已安装目录或清单不存在、或随包目录不存在 404 `package_not_found`；随包目录存在但清单缺失，或清单存在但损坏/非法、`service` 与参数不一致 400 `invalid_package`；非法 `service` 路径 404；`builtinService` 400 `package_not_exportable`；错误沿用管理面 JSON 信封 `{error:{code,message}}`，不含包内容、包外绝对路径或凭据；未授权 401。
  - 导出核心：与 `treeChecksum()` 共用包目录遍历与排除规则（checksum 行为不变）；以 `lstat`/dirent 判断，不跟随符号链接或 junction，跳过链接项，只收常规文件；排除 `.installed.json`（任意层级），保留包自带真实 `node_modules`；不读取包目录之外路径；稳定排序、固定时间戳与固定压缩参数，保证同内容重复导出逐字节一致、SHA-256 稳定；zip 唯一顶层目录 `<service>/`，路径分隔符 `/`；zip 在内存生成。
  - 独立于 runtime：不加载或 import Provider 入口，不要求入口存在或可加载，不读取 `.installed.json` 内容、凭据或数据，不访问 runtime，不改写包文件，不触发 runtime 重启或连接变更；禁用包、加载失败包、清单合法但入口不可加载或缺失的包都可导出（已安装目录或清单不存在返回 404 `package_not_found`；清单存在但损坏/非法返回 400 `invalid_package`；随包目录存在但清单缺失/损坏/非法返回 400 `invalid_package`）。
  - 构建与发布：不强制生成 Provider zip 或 `.sha256`；`scripts/release.*` 继续只打包应用与随包 `packages/` 源目录，不产出 Provider 资源包；不新增运行时依赖，复用 `fflate` 与 Node `crypto`。
- **安装期定义校验与损坏清单边界**：`prepareImport()` 在替换现有包之前校验与 runtime 注册一致的 Provider 定义契约：保留 service 名（`__proto__`、`constructor`、`prototype`）拒绝；`definition` 为对象、`actions` 为数组且每项为对象，`action.service === service`、`action.id` 以 `<service>.` 开头且唯一；`triggers`/`triggerPermissions` 若存在必须为数组且每项归属当前 service；自定义入口不得占用运行时内置 Provider 的 service。违反返回 400 `invalid_package`（具体中文原因，不泄露绝对路径/凭据/堆栈），现有包文件、校验和与动作保持可用，不触发 runtime 重启；不追加 runtime 未要求的额外约束。`connector.json` 缺失或损坏的目录不参与加载与已安装列表，不属于 `load_failed` 记录；导出按契约返回 404 `package_not_found`（目录/清单不存在）或 400 `invalid_package`（清单存在但损坏/非法）；恢复方式为重新安装有效包或删除该目录。
- **加载失败降级**：启用包加载失败按包记录并继续运行，不再使应用启动失败。
  - 启动与重建：`loadEnabled()` 按包捕获加载失败（记录 `service`、错误码与脱敏可操作消息，不含堆栈、凭据或包外绝对路径），继续加载其他启用包；不删除包、不修改 `.installed.json` 的 `enabled` 与包文件；runtime 仅注册成功加载的 custom providers。失败判定包括入口不可加载、导出形状不符、`definition.service` 不一致、Provider 定义注册契约违反（`code` 保留 `invalid_package`）以及 service 冲突（启用 custom 包与已启用内置 Provider、运行时内置 Provider 或先前已加载 custom 包重复时按包记录 `invalid_package` 并跳过）；冲突包不进入 `registerCustomProviders`，不打断启动。失败 Provider 的动作不进入目录、`/api/actions*`、`/v1` 与 MCP `list_apps`/`search_actions`/`execute_action`；`builtinService`、远端 MCP 与其他成功包正常，全局 runtime 启动错误（如创建 runtime 失败）仍按原逻辑报错。每包失败记录日志事件 `package_load_failed`（含 `service` 与错误码，不含凭据或正文）。
  - 控制面暴露：`GET /api/connectors` 中失败包条目 `status: "load_failed"` 并带 `loadError: {code, message}`，`kind: "custom"`、动作数为 0，不显示为已连接/待配置/已禁用；禁用包仍为 `status: "disabled"` 且无 `loadError`。`GET /api/connectors/:service` 对已启用但加载失败的 custom entry 包返回仅包信息详情 `{service, displayName, loadFailedPackage: true, loadError: {code, message}, package: <publicPackage>}`，其中 `package.enabled` 保持 `true`；失败状态来自本次 runtime 加载记录，`restart()` 后刷新。
  - 恢复：修复入口或定义后重新启用/重启、消除 service 冲突、重装有效包，或禁用后重新启用，成功后清除失败状态并恢复正常；禁用失败包后按 `disabledPackage` 分支返回、列表状态为 `disabled`；安装期入口校验保持非破坏性，安装失败不替换现有包。

### 4.5 控制台

- 原生 HTML/CSS/JS 最小实现，页面：连接器、Agent 接入、设置；沿用 OpenConnector 已验证的视觉语言、字段引导、状态徽章、错误/空态与动作调试交互。
- 连接器页覆盖：列表/搜索/状态筛选、详情、多命名连接列表/新增/编辑凭据/检查/停用/启用/删除、编辑凭据复用正常接入表单和扫码/手动/OAuth 流程（预填名称与非敏感字段，Secret 不预填，输入禁用浏览器自动填充）、凭据/OAuth/扫码/自定义 MCP 接入、连接状态与启停/删除、动作浏览与调试（指南走 `agent.md`、调试走 `POST /v1/actions/:id`）、Provider 包管理（内置/目录/zip、导出、启停、卸载）。
- 导出入口与结果：正常、已禁用、加载失败的 custom entry 包详情页提供「导出资源包」（导出已安装版本）；「安装 Provider 包」弹窗仅对未安装且为 custom entry 的随包行提供「导出」（导出随包版本）；已安装行显示已安装版本与随包版本的差异/可更新提示并提供「重新安装」，不重复提供导出，`builtinService` 不提供导出；详情页在有随包来源时同样提供「重新安装」。导出复用原始响应解析 `Content-Disposition` 文件名与 `X-Package-SHA256`，触发 zip 下载后显示结果对话框：文件名、完整 SHA-256（可复制）与关闭；不提供 `.sha256` 下载或额外文件。
- 加载失败：列表卡片显示「加载失败」徽章与「查看详情」，该状态只出现在「全部」筛选中（不新增筛选项、不计入已禁用）；失败详情显示包加载失败说明、脱敏 `loadError.message` 与导出、重新安装、禁用、卸载入口，不显示动作与接入表单；其他连接器正常展示与操作。
- Agent 接入页覆盖：MCP/HTTP/OpenAPI 地址（OpenAPI 为 `publicOrigin` 绝对地址并在新窗口打开）、Token 查看/复制/轮换、仅含 URL 与 Bearer Token 的 MCP 配置片段（服务器名 `any_connectors`）、5 工具说明（直接读取 `/mcp/tools` 与真实 `tools/list` 对齐）、`connectionName` 选择说明。
- 设置页：版本、数据目录、公开地址、遮蔽的运行时 Token（渲染不请求完整 Token，复制时按需读取写入剪贴板、轮换、跳转 Agent 页）、备份/恢复/重置与最小脱敏日志。

## 5. 数据、安全与运行

- 数据目录：`settings.json`（Token、设置）、`master.key`（本地主密钥）、`runtime/connect.sqlite`（SQLite 与运行时数据）、`packages/`（已安装 Provider 包）、`logs/`（最小脱敏日志）；Token 轮换后旧值立即失效，重启后以设置文件为准。
- 存储：仅 SQLite（本地单用户）；使用当前最小 schema（`assets/open-connector/schema.sql`，5 张表：`connections` 以 `(service, connection_name)` 唯一并含 `enabled`/`is_default`（部分唯一索引保证每服务最多一个默认）、`connection_retirements` 以 `(service, connection_name)` 为主键、`oauth_client_configs`、`oauth_states`（含 `connection_name`）、`custom_mcp`）；`custom_mcp` 含 `allow_loopback` 列，`connections` 含 `health_checked_at`/`health_error` 列；旧单连接 schema 数据目录不支持，检测到旧 schema 时拒绝启动，重置数据目录即重建；旧多连接数据升级时按名为 `default` 的连接优先、否则最早连接回填服务默认指针。
- 凭据由 runtime 加密存储；凭据值不回显、不写日志；错误与验收记录不含凭据或请求/响应正文。
- 网络策略：沿用 OpenConnector 环境变量语义，默认允许 RFC1918/内网；`OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK=false` 可关闭；回环默认阻止，只有被手动授予 `allowLoopback` 的自定义 MCP 服务（no-auth/headers）可访问回环；链路本地、云元数据、multicast 与其他保留地址始终阻止；企业微信内置校验器只接受公网 URL（内网测试走自定义 MCP）。
- 本地运行：Node.js 单进程，只监听回环；`ANY_CONNECTORS_*` 环境变量配置端口、数据目录、公开地址与初始 Token；请求体/错误/日志脱敏。
- 重置：停止服务并删除数据目录后重新启动即生成新的 Token 与主密钥；控制台重置流程会清理本地包/连接/日志并生成新 Token。
- 人工安装的 Provider 包可执行代码，安装即信任；包来源、版本与校验和可见。
- 复用 OpenConnector 代码在 `vendor/open-connector/` 保留其 `LICENSE.txt`、`LICENSE-APACHE-2.0.txt`、`NOTICE.md`；本地自用、不提供托管服务。
- **已知限制**：transit files 已移除，依赖文件转存的 Provider 动作不可用；Provider 中被触发器专用的元数据/定义不暴露（目录中 trigger 元数据被裁剪，Provider 代码不改）；无执行审计与 runs 历史（schema 不含 runs 表）；上游连接请求流/多租户未恢复；无入站 OAuth AS、连接请求流/多租户/策略/scope 与 marketplace；SQLite 使用当前单一 schema，不兼容旧版本数据目录。

## 6. 依赖与体积

- 直接依赖：`@oomol-lab/open-connector`（`file:vendor/open-connector`，runtime 核心）、`fflate`（zip 包导入与资源包导出）、`qrcode-svg`（本地生成扫码二维码）；根 `devDependencies` 含 `@modelcontextprotocol/client`（测试与基线脚本）。
- 资源包导出复用 `fflate`（zip）与 Node `crypto`（SHA-256），不新增运行时依赖；构建与发布不强制生成 Provider zip 或 `.sha256`，`scripts/release.*` 继续只打包应用与随包 `packages/` 源目录。
- 内置 Provider 只保留选定集合；运行时不加载全量 Provider 目录；vendor `package.json` 声明 11 个直接依赖。
- 实测记录（Node v24.22.1；`node scripts/measure-runtime.mjs` 可复测，完整数据与复现步骤见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md) 与 [acceptance-record.md](acceptance-record.md)）：
  - vendored runtime：`du -sh` 约 2.8M，文件内容合计 1,853,004 bytes（1.77 MiB）、328 个文件（KEEP Provider 源码 46 个、catalog 5 个、`schema.sql` 1 个、`UPSTREAM.md` 等）；完整上游 1.12.1 解包 175M、9,949 个文件。
  - 安装后 `node_modules`：92 个包、`du -sh` 40M、内容合计 29,639,067 bytes（28.3 MiB，含传递依赖）；相对完整上游依赖树 366 包 / 78.0 MiB 大幅收敛。
  - 启动（默认 5 个内置 Provider）：冷启动约 10ms、RSS 约 79 → 84.3 → 89.9MB、237 个动作（GitHub 147、GitLab 20、Hacker News 14、企业微信机器人 54、企业微信 MCP 2）。
- 原生基线脚本（`scripts/baseline.mjs`）在 `tmp/baseline/native/package/` 内单独安装完整上游依赖（首次需网络），不属于交付运行时依赖。
- 体积与启动内存随依赖树和机器负载变化，以实测记录为准；新增依赖须说明用途、替代方案与体积代价。

## 7. 测试与验收

- **基线对照**：以 OpenConnector 1.12.1 原生实现为基准，`scripts/baseline.mjs` 重新捕获 fixture（原生 5 工具 → 目标 5 工具、58 → 23 条 OpenAPI 路径、无策略/审计、guide 恢复上游形态且不暴露原始 schema）；复现说明见 [baseline-comparison.md](reference/baseline-comparison.md)。
- **自动化**：`npm test`（含真实 MCP 客户端端到端、`/v1` 等价、鉴权/越界/多命名连接/无审计、OpenAPI、Provider 包安装/更新/导出（已安装与随包、内容排除、稳定 SHA-256、错误映射、往返安装、禁用/失败包可导出）、包版本与随包可更新状态、重新安装后嵌套本地模块缓存刷新、自定义 MCP 回环权限（默认拒绝、显式许可、OAuth2 拒绝、保留地址仍阻止）、已保存凭据与自定义 MCP 后台定期连接检查、连接异常状态、安装期定义注册契约校验（action 归属与唯一性、trigger/triggerPermission 归属、保留 service 名、内置 service 冲突拒绝且不替换现有包）、加载失败降级（坏包不阻断启动、定义契约违反与 service 冲突按包降级、含空格外部路径脱敏、失败状态与详情、不进入工具面、修复/重装/禁用恢复）、禅道假 REST、企业微信扫码、生命周期/备份恢复与运行时队列失败恢复、安装元数据损坏恢复、组成契约、Action ID 边缘对齐、OAuth 配置回显/合并、OAuth 回调换取/重放/拒绝/脱敏与命名连接选择）；`ANY_CONNECTORS_NETWORK_TESTS=1 npm test` 额外执行真实 Hacker News 外网动作。
- **脚本**：`node scripts/check-docs.mjs`（文档链接）、`node scripts/acceptance.mjs`（独立端口 4515 / `data/acceptance`）、`node scripts/ui-check.mjs`（无头检查 / `data/acceptance-ui`，含导出入口可见性与结果对话框、禁用/加载失败包导出；Chrome/Playwright 缺失时明确跳过；显式设置 `UI_SCREENSHOT_DIR` 时重新生成脱敏截图）、`npm run verify`（上述串联）、`node scripts/measure-runtime.mjs`、`node scripts/baseline.mjs`。
- **接入链路**：7 环节与接入标准逐项证据见 [core-chain-checklist.md](core-chain-checklist.md)；自动化使用假禅道 REST、假 GitLab REST、LAN 假 MCP、浏览器层模拟扫码与假 GitHub OAuth 配置。
- **人工验证项**：真实 GitHub OAuth、真实 GitLab 本地实例与 OAuth、真实企业微信 MCP、真实外部 MCP；企业微信机器人扫码与真实禅道 21.7.9 主流程已验证。自动化不冒充真实环境，步骤与通过标准见 [core-chain-checklist.md](core-chain-checklist.md) 第 4 节。
- **验收记录**：环境、命令与结果、基线对照、范围核对、体积与依赖、人工项状态见 [acceptance-record.md](acceptance-record.md)。

## 8. 实现路线

当前基线与后续连接器生态目标见 [implementation-plan.md](implementation-plan.md)；当前验收结果见 [acceptance-record.md](acceptance-record.md)。
