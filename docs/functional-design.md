# 功能设计

> 目标导向的产品行为基线。核心目标 → 功能清单 → 核心链路 → 验收标准；架构与实现见 [technical-design.md](technical-design.md)，实施路线见 [implementation-plan.md](implementation-plan.md)。

## 1. 核心目标

Any Connectors 是本机单用户连接器网关：**用户以最小配置把外部系统接入本机，Agent 通过本地 MCP 发现并调用这些系统的工具。**

- 接入过程沿用 Provider 与官方客户端真实提供的引导、字段与帮助链接，凭据只留在本地。
- 核心链路对标 OpenConnector 已验证的实现：从连接器接入流程，到 Agent 通过 MCP 找到某个连接器的工具并完成调用。
- 连接器包复用 OpenConnector Provider 包，允许最小接入适配；运行时保持最小，只包含核心链路与接入体验所需能力。

目标形态：

1. 用户在控制台选择或导入连接器，按官方方式完成配置/授权，并确认连接可用；
2. 用户把 Agent 指向本地 MCP 地址与 Token，Agent 即可找到连接器与工具、获取调用说明并执行；
3. 本地单用户、回环访问、单 Token、同一连接器多命名连接（默认连接可在已接入连接中指定）；凭据本地加密、不回显、不写日志。

## 2. 功能清单

### 2.1 连接器接入

- **目录与详情**：展示 Provider 实际提供的名称、描述、官网、分类、鉴权方式、动作数与动作列表；Provider 元数据以运行时目录为准。
- **接入引导**：展示 setup 返回的全部鉴权方式与字段（标签、必填、占位、说明、secret 提示）、注册与帮助说明、官网/官方文档链接、OAuth 回调地址与缺失客户端配置提示；字段说明中的官方链接可点击；引导信息只来自 Provider 或官方来源。
- **凭据接入**：支持 API Key、自定义凭据、OAuth、no-auth；保存前执行 Provider 凭据校验器；校验失败不覆盖已有连接并给出脱敏错误；“已校验/未验证”以 `connector.json` 的 `credentialValidation` 显式声明为准（未声明视为未验证；实际校验由 Provider 的 `credentialValidators` 执行）。
- **OAuth 接入**：在控制台保存 OAuth 客户端配置，发起授权并打开 Provider 授权页，`/oauth/callback` 完成授权，连接状态回显。已保存配置的 `clientId` 与 Provider 声明的非 secret 扩展字段（如 workspace）回显并预填；secret 不回显；只改 `clientId`/其他字段且不重填 secret 时保留已存配置（extra 不丢失）。
- **扫码接入**：企业微信机器人支持本地扫码创建智能机器人；二维码本地生成、5 分钟有效；服务端轮询并一次性读取结果，直接保存为连接；Secret 不出服务端；失败/过期提供手动填写回退。
- **自定义远端 MCP**：添加 Streamable HTTP / SSE 远端服务与鉴权（no-auth/headers/OAuth），支持粘贴 `mcpServers` JSON（或单个服务器对象），解析后提取名称、URL、传输、请求头与认证信息并填充手动表单，由用户确认后添加（含多个服务器时选择其中一个；不支持本地 stdio）；自动发现并同步工具为动作；支持测试、同步、更新显示名/启停、删除（端点、传输与鉴权创建后固定，不提供修改）；同步失败保留上次工具集合并显示错误。系统按固定间隔自动检查已启用且有凭据的自定义 MCP 与其他已保存凭据（Provider 提供校验器时），MCP 成功时刷新工具列表，失败时标记为「连接异常」，恢复后自动清除异常并刷新可用工具；同步结果同时写入所用连接的最近检查时间与失败码，后台连接视图可看到对应状态；默认 1 分钟，可通过环境变量关闭或调整。自定义 MCP 可按服务手动授予「允许访问本机回环网络」权限（默认关闭，仅 no-auth/headers，OAuth2 不支持回环）；未授权时回环端点被拒绝，授权后仍阻止 link-local、云元数据、multicast 与其他保留地址；JSON 解析不自动授予权限，需在手动表单显式勾选，详情可撤销。
- **连接管理**：同一连接器支持多个命名连接；连接名称自动生成并可独立编辑，不需要重新输入凭据；可在已接入连接中指定任意一个作为默认连接，第一个接入的连接自动成为默认；每个连接有独立配置/凭据、状态和最近检查结果；支持新增、更新凭据、单独停用/启用、删除与手动检查；编辑凭据复用正常接入表单，仅预填连接名称和非敏感字段，Secret 不预填并禁用浏览器自动填充，实际凭据仍由扫码、OAuth 或手动填写后覆盖；停用保留凭据，不参与后台健康检查，且连接不出现在 MCP 接口、动作可用性、指南与执行中；未指定 `connectionName` 的调用使用当前默认连接；默认连接停用或删除后调用失败，不自动改用其他连接；状态为已连接 / 连接异常 / 待配置 / 已禁用；已保存凭据（API Key、自定义凭据、OAuth）按固定间隔通过 Provider 校验器检查，失败时显示「连接异常」，恢复后自动清除；自定义远端 MCP 通过工具同步检查，最近一次检查失败时显示「连接异常」，并把同步结果写入所用连接的最近检查时间与失败码；无校验器或自定义 MCP 凭据按现有「未验证」语义展示；启用包加载失败时显示为「加载失败」（启用状态下的加载状态，不等同于已禁用，也不显示为可用）。
- **动作**：目录、搜索、详情、指南（上游形态 markdown，含示例与参数说明；动作详情提供完整输入/输出 schema）、调试执行；执行走真实执行路径，返回结果或脱敏错误。

### 2.2 Provider 包与人工分发

- **包复用**：Provider 实现遵循 OpenConnector Provider 格式与 provider-facing API；内置 Provider 直接复用上游包，执行逻辑不改写；自定义 Provider（禅道）使用同一格式。
- **包形态**：`connector.json` 清单 + OpenConnector 兼容入口（`builtinService` 或 `entry`）；支持官网/`help`/字段链接、`credentialValidation` 等接入元数据；Provider 行为以 Provider 定义为准。`credentialValidation` 显式声明 Provider 是否提供凭据校验器，未声明即“未验证”；setup 不暴露 `testAction`，不据此推断校验能力。
- **内置可选包**：`github`、`gitlab`、`hackernews`、`wecom_bot`、`wecom_mcp`；禅道为 `zentao` 自定义 Provider 包。GitLab 复用上游 Provider，支持自建实例 URL 与 Personal access token，另保留 OAuth 接入方式；不支持账号密码。
- **人工分发导入**：从仓库内置可选包、本机目录或 zip 安装；启用、禁用、卸载；重复安装即更新；已安装且存在随包来源的包可从弹窗或详情页「重新安装」，用当前随包版本覆盖本机包文件，连接与凭据保留；包可以自带 `node_modules`；安装/启停/卸载后加载到运行时；安装第三方 Provider 即表示信任其代码。
- **包版本与重新加载**：每个包在 `connector.json` 中维护独立于应用版本的 `version`，包文件变化时升级该版本；控制台显示已安装版本与当前随包版本，版本或校验和不一致时提示可更新。自定义入口按每次 runtime 重建使用独立的加载副本，重新安装、更新或重新启用后立即使用新代码，不保留旧本地模块缓存、不依赖重启进程。
- **导出资源包**：已安装的 custom entry Provider 包可从连接器详情页导出当前安装版本（含已禁用、加载失败状态）；未安装且随包附带的 custom entry Provider 包可从「安装 Provider 包」弹窗对应行导出随包版本；已安装的包不在弹窗重复提供导出；`builtinService` 包（GitHub、GitLab、Hacker News、企业微信机器人、企业微信 MCP）不提供导出。导出 zip 可通过控制台或 API 再次安装到另一 any-connectors。
- **导出内容与结果**：导出只含包自身文件（`connector.json`、入口/Provider 代码、资源文件、包自带真实 `node_modules`），排除 `.installed.json`、安装临时目录、宿主 `node_modules` 链接/junction、凭据与数据；zip 唯一顶层目录为 `<service>/`，文件名 `<service>-<version>.zip`；不生成 `.sha256` 文件，界面显示 zip 的完整 SHA-256 供复制核对；导出不依赖 Provider 是否启用或成功加载；导出失败按错误码提示：已安装目录或清单不存在、或随包目录不存在返回 `package_not_found`，清单损坏/非法（含 `service` 不一致）或随包目录存在但清单缺失返回 `invalid_package`。
- **构建与分发**：构建期不强制生成 Provider zip 或 `.sha256`，界面导出是必需的产出通道；分发仍为 zip/本机目录人工安装，不建 registry 或自动更新。
- **加载失败降级**：启用包加载失败不再阻断应用启动；失败按包记录，失败 Provider 不注册动作、不进入目录/MCP/`/v1`，其他 Provider 正常工作；失败包在连接器列表显示「加载失败」，详情可查看脱敏错误并导出、禁用、卸载；修复入口后重新启用或重装可恢复；禁用包仍保留连接与导出能力。
- **来源与偏差记录**：每个包记录参考的 OpenConnector 版本/来源与任何偏差（`connector.json` 的 `providerReference`）。

### 2.3 Agent 访问链路

- **MCP**：`POST /mcp` 无状态 JSON-RPC（Streamable HTTP 兼容）；单一本地 Token；恰 5 个工具：`list_apps`、`list_connections`、`search_actions`、`get_action_guide`、`execute_action`；`list_connections` 只返回已启用连接；`/mcp/tools` 提供工具摘要；支持 `initialize`、`ping`、`tools/list`、`tools/call`，不提供 `resources`/`prompts`；`initialize` 的 `serverInfo.version` 使用应用版本。工具名称、描述、输入 schema、结果与错误语义沿用 OpenConnector 已验证的 MCP 实现；`get_action_guide` 按 OpenConnector 上游形态返回指南、参数说明与选中连接信息，不把原始 JSON Schema 拼入 agent 提示；动作详情接口仍提供完整输入/输出 schema。`execute_action` 不返回执行审计或连接元数据。
- **发现顺序**：`list_apps` 找到连接器 → `search_actions` 找到工具 → `get_action_guide` 获取说明与参数要求 → `execute_action` 调用；搜索只返回摘要，完整 schema 通过动作详情按需获取。
- **HTTP 等价链路**：`/v1/health`、`/v1/providers`、`/v1/providers/:service/setup`、`/v1/actions`、`/v1/actions/search`、`/v1/actions/:actionId` 等；动作指南可通过 `/api/actions/:actionId/agent.md` 获取，与 MCP guide 同源；Provider OAuth 回调 `/oauth/callback`；成功响应 `meta:{}`、无审计元数据；请求可用 `connectionName` 选择命名连接，未提供时使用默认连接。动作 ID 为 `<service>.<tool>`（service `[a-z0-9_-]{1,100}`，tool `[A-Za-z0-9_.-]{1,128}`），含 `-`/`.` 的合法工具名（如自定义 MCP 的 `get-item`、`sum.v1`）在详情、指南、`/v1` 与调试中可用。
- **OpenAPI**：`/openapi.json` 是公开发现文档（浏览器可直接打开；边缘注入本地 Token 后转发 runtime，Token 不进入 URL 或响应），内容恰为实际暴露的 23 条路径；`/v1/health` 需 Token，其余 `/v1`、`/mcp`、`/api/*` 均需 Token。
- **认证与访问**：单一本地 Token，管理面与 Agent 共用；轮换/重置后旧 Token 立即失效；只监听本机回环；同一连接器可有多份命名连接，请求中的 `connectionName` 选择对应连接，未提供时使用当前默认连接；未知连接返回连接不存在；目标外与未知路径返回 404（未授权统一 401）。

### 2.4 控制台

- **页面**：连接器、Agent 接入、设置（极简）。
- **连接器页**：搜索、状态筛选（全部/已连接/待配置/已禁用）、卡片与详情、接入表单（凭据/OAuth/扫码/自定义 MCP）、连接状态与启停/删除、动作浏览与调试、Provider 包管理（内置可选包、本机目录、zip、包版本/可更新提示、重新安装、导出、启停、卸载）。
- **导出入口与结果**：已安装 custom entry 包在详情页（正常、已禁用、加载失败）提供「导出资源包」；「安装 Provider 包」弹窗中未安装的随包 custom entry 行提供「导出」；已安装的包不在弹窗重复提供导出，`builtinService` 不提供导出。已安装且自带随包来源的包在弹窗和详情页提供「重新安装」及版本/可更新提示；导出完成后显示结果对话框：文件名、完整 SHA-256（可复制）与关闭；不提供 `.sha256` 下载。
- **加载失败展示**：连接器列表显示「加载失败」徽章，出现在「全部」筛选中、不计入已禁用；失败详情显示脱敏错误以及导出、禁用、卸载入口，不展示动作与接入表单；其他连接器正常展示与操作。
- **Agent 接入页**：MCP/HTTP/OpenAPI 地址、Token 查看/复制/轮换、客户端配置片段、5 个工具说明；配置片段与实际 `tools/list` 一致。
- **设置页**：版本（与健康检查、MCP serverInfo、发布元数据共用 `package.json` 单一来源）、数据目录、公开地址、遮蔽的运行时 Token（渲染不请求完整 Token；复制时按需读取并写入剪贴板、不展开；轮换、跳转 Agent 页）、备份/恢复/重置与最小脱敏日志。
- **可用性**：沿用 OpenConnector 已验证的控制台语言与接入流程——浅色界面、字段引导、官网/帮助链接、状态徽章、失败与空态提示、动作调试、代码块与复制。

### 2.5 本地运行与安全

- 本地单用户、回环监听、单 Token、多命名连接、本地数据目录。
- 凭据由运行时加密保存；凭据值不回显、不写日志；错误与验收证据脱敏。
- 网络策略沿用 OpenConnector：默认允许内网；`OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK` 可关闭；回环默认阻止，仅被手动授予权限的自定义 MCP 服务（no-auth/headers）可访问；链路本地与云元数据始终阻止。
- 本地数据位于数据目录（SQLite 当前最小 schema、`packages/`、`settings.json`、`master.key`、最小脱敏运行日志）；重置时停止服务并删除数据目录；仅使用本地 SQLite，不含 PostgreSQL 可选后端、迁移框架或旧 schema 表。
- 依赖与体积：运行时只包含目标组成；Provider 按需裁剪与打包；新增依赖需记录用途与体积代价。
- 能力边界：不含连接请求流/多租户、策略/令牌/scope、执行审计（runs）、transit files、触发器、marketplace、代理、入站 OAuth AS、MCP resources 与 `/docs` 文档页；依赖 transit files 的 Provider 动作（文件转存类）不可用。

## 3. 核心链路

`选择连接器 → 获取接入信息 → 完成接入 → 确认连接与动作 → Agent 接入 → 找到连接器与工具 → 取说明并调用`

| # | 环节 | 目标行为 | 验收证据 |
| --- | --- | --- | --- |
| 1 | 选择连接器 | 目录与详情展示 Provider 真实元数据：名称、描述、官网、分类、鉴权方式、动作数 | 页面信息与运行时目录一致（清单环节 1） |
| 2 | 获取接入信息 | setup 展示全部鉴权方式与字段（标签/必填/占位/说明/secret）、帮助、官网、回调地址、缺失 OAuth 配置 | 每个 Provider 的 setup 字段无遗漏；官网/帮助可点（清单环节 2） |
| 3 | 完成接入 | 凭据保存前校验、失败保留旧连接；OAuth 配置→授权→回调；自定义 MCP 同步与定期连接检查；扫码一次性保存；no-auth | 各接入路径成功/失败用例通过；真实外部环境列为人工验证项（清单环节 3） |
| 4 | 确认连接与动作 | 连接状态、已校验/未验证、动作列表与调试 | 状态与运行时一致；动作可浏览；调试走真实执行（清单环节 4） |
| 5 | Agent 接入 | 只配置 MCP 地址 + Token；initialize、tools/list 成功；恰为 5 工具 | 真实 MCP 客户端接入通过（清单环节 5） |
| 6 | 找到连接器与工具 | `list_apps` → `search_actions` 返回摘要与可用性 | 客户端找到目标连接器与工具；结果与 OpenConnector 对照（清单环节 6） |
| 7 | 取说明并调用 | `get_action_guide` 返回上游形态指南与参数说明；`execute_action` 返回结果或脱敏错误 | guide → execute 成功/失败通过；无凭据泄露、无审计元数据（清单环节 7） |

逐项证据与真实环境人工验证项见 [core-chain-checklist.md](core-chain-checklist.md)；最终验收环境、命令与结果见 [acceptance-record.md](acceptance-record.md)。

## 4. 概念

- **Provider / 连接器包**：外部系统的动作定义、鉴权与执行器实现；以 OpenConnector 兼容格式交付。
- **连接器**：一个 Provider 在本机的接入对象，包含单份连接配置/凭据与连接状态。
- **Action**：Provider 暴露的动作，按 `service.action` 命名，带输入/输出 schema 与读写提示。
- **Provider 包**：人工分发的目录或 zip，包含 Provider 模块与 `connector.json` 清单。
- **运行时 Token**：Agent 访问 `/mcp` 与 `/v1`、控制台访问 `/api/*` 的单一本地 Bearer Token。

## 5. 验收标准

1. **核心链路端到端**：真实 MCP 客户端完成 `initialize → tools/list → list_apps → search_actions → get_action_guide → execute_action`；同一组能力在 `/v1` 上等价可用；与 OpenConnector 原生实现对照一致。
2. **接入闭环**：第 3 节 7 个环节全部走通；每个目标 Provider 的引导信息完整、可点击、可回退。
3. **MCP 契约**：`tools/list` 恰为 5 个工具，工具名、描述、schema、结果与错误语义与 OpenConnector 对照一致；UI、文档、配置片段与实际工具清单一致。
4. **Provider 包与人工分发**：内置包、本机目录、zip 导入，启用/禁用/卸载，包自带依赖，安装后重建 runtime 全部通过；已安装包可重新安装并展示独立版本号与可更新状态，重新安装后本地模块与动作即时切换；内置 Provider 行为与上游一致；禅道/扫码/引导偏差有记录。
5. **资源包导出与加载失败降级**：已安装 custom entry 包与未安装随包 custom entry 包均可导出，导出 zip 可再次安装并加载动作；导出内容只含包自身文件，排除 `.installed.json`、安装临时目录、宿主 `node_modules` 链接/junction、凭据与数据；文件名为 `<service>-<version>.zip`，界面显示正确 SHA-256，不生成也不下载 `.sha256` 文件；禁用包、加载失败包可导出，`builtinService` 不提供导出；单个启用包加载失败不阻断启动与其他 Provider，失败 Provider 不进入目录/MCP/`/v1`，失败详情可查看错误并导出/禁用/卸载，修复或重装/重新启用后恢复；构建期不强制生成 Provider zip 或 `.sha256`。
6. **控制台**：页面与入口与功能清单一致；关键路径无头 UI 检查通过；无死链。
7. **本地运行与安全**：回环监听、单 Token、多命名连接、凭据不回显、日志脱敏、数据目录可重置；最小披露。
8. **人工验证项**：真实 GitLab 本地实例、真实 GitHub OAuth、真实企业微信 MCP、真实外部 MCP 在具备环境时验证并记录；企业微信机器人扫码与真实禅道 21.7.9 主流程已验证；自动化使用假服务，不冒充真实环境验证。

验收执行与证据记录在 [acceptance-record.md](acceptance-record.md)；逐项实现证据见 [core-chain-checklist.md](core-chain-checklist.md)。
