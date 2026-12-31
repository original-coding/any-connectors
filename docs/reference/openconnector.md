# OpenConnector 参考事实

> 本文记录本项目依赖的 OpenConnector 事实，供 Provider、MCP 与运行时实现参考；产品行为以 [functional-design.md](../functional-design.md) 为准，目标架构以 [technical-design.md](../technical-design.md) 为准；验收结果见 [acceptance-record.md](../acceptance-record.md)。

## 1. 参考基准

**当前参考固定为 `@oomol-lab/open-connector@1.12.1`（npm 包）。** 本项目以该版本为来源维护 vendored runtime（`vendor/open-connector/`）；来源 tarball（SHA-256 `265c43d2e97914cbc717bbbbd41dce9af1f28a2ec691eb9d32b1f045d6232e44`）、裁剪范围、Provider 文件校验和、清理结论与修改记录见 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)。每个 Provider 包的参考来源与偏差记录在 `connector.json` 的 `providerReference` 中；版本升级须记录并重新对照 Provider 行为。

## 2. 已观察到的实现

- OpenConnector 提供大量 Provider 的目录与动作；Provider 以 TypeScript 源码组织，典型目录包含 `definition.ts`、`actions.ts`、`executors.ts` 与 provider-specific helper。
- 内置 Provider 的目录资产为 `assets/open-connector/catalog/apps/<service>.json`，包含 `service`、`displayName`、`homepageUrl`、`authTypes`/`auth` 与动作摘要；执行器模块 `src/providers/<service>/executors.js` 导出 `executors` 与可选的 `credentialValidators`（按 auth 类型提供 `apiKey`、`customCredential`、`oauth2` 校验器）。
- Provider 执行器直接依赖 OpenConnector 的 provider-facing API（`ProviderDefinition`、`ActionDefinition`、execution context、fetcher、凭据/OAuth、`ProviderRequestError` 等）。
- 目录中包含多个 `*_mcp` Provider（含 `wecom_mcp`）。
- 支持管理员添加自定义远端 MCP 服务，并把工具同步为动作。
- 1.12.1 已包含 `gitlab` Provider（OAuth / Personal access token；通过 `baseUrl`/`instanceUrl` 支持自建实例），但不提供账号密码认证；本项目复用该 Provider。
- 不存在名为 `zentao` 的现成 Provider；禅道由本项目以 OpenConnector REST Provider 包实现。
- 自定义 MCP 使用远端 HTTP，不提供本地 stdio MCP。

## 3. Headless Runtime

OpenConnector 提供可嵌入的 headless runtime（npm 包 `@oomol-lab/open-connector`）：

- 版本 1.12.1；要求 Node.js `^22.23.4 || ^24.22.1 || >=26.12.1` 或 Bun 1.4.4+；本项目选择 Node.js（实测 v24.22.1）。
- 本项目的运行时副本位于 `vendor/open-connector/`；根 `package.json` 以 `file:vendor/open-connector` 引用，安装后 `node_modules/@oomol-lab/open-connector` 链接到 vendor，`@oomol-lab/open-connector` 及其 `./provider`、`./build` 导出均由该副本提供。Provider 子集裁剪、运行时修改与清理结论见 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)。
- 职责：Provider、授权、凭据与存储、Provider 目录、`/v1` 与 `/mcp` HTTP 边界。
- 宿主负责 HTTP server、配置与进程生命周期；`connector.fetch(request)` 是运行时 HTTP 边界。
- API 包括 `createConnectorRuntime`、`customProviders`、`getConnectorAssetDirectory`、`@oomol-lab/open-connector/provider` authoring helpers；构建 helper `getConnectorBuildOptions({ providers })` 按选定 Provider 生成目录资产与 `schema.sql` 当前 schema 文件。
- `getConnectorAssetDirectory()` 在 Node 下返回 `vendor/open-connector/assets/open-connector/`；`getConnectorBuildOptions({ providers })` 从该目录复制所选 Provider 的 catalog 并重建 `apps-index.json`。
- 上游 1.12.1 提供 5 个 MCP 工具（`list_apps`、`list_connections`、`search_actions`、`get_action_guide`、`execute_action`）、MCP resources、`/v1`、58 条路径的 `/openapi.json`、`/oauth/callback`、管理 API、runs 审计、文件/transit files、触发器、市场、代理、入站 OAuth AS 与可选 PostgreSQL 后端。
- 运行时支持 Provider 的 OAuth / 自定义凭据、连接管理、自定义远端 MCP、凭据校验器与网络策略。

### 目标组成与原生基线的适配

本项目按 [技术设计](../technical-design.md) 第 3 节收敛组成；与原生 1.12.1 的差异是目标适配，不是 Provider 行为改写：

| 维度 | 原生 1.12.1 | 目标运行时 |
| --- | --- | --- |
| MCP 工具 | 5 工具（含 `list_connections`） | 恰 5 工具（保留 `list_connections`）；无 `resources`/`prompts`；instructions 描述 5 工具、`connectionName` 选择与默认连接、无策略/审计 |
| Guide | `capability` 含 `policy`/`connection`，无 schema；markdown 只有参数表、无输出 schema | `capability` 去 `policy`，保持无 schema；markdown 保持上游形态（示例 + 参数表 + MCP `connectionName` 提示），不含原始 schema；MCP 与 HTTP `agent.md` 除 Execute 传输示例外同源 |
| 执行与审计 | `executionId`/`auditPersisted`/`remoteExecutionId`/`connection`；写入 runs | 无审计/运行历史；成功 `{ok:true,data}` / `meta:{}`，失败 `{ok:false,error}` / `meta:{actionId}`；schema 不含 `runs` 表；`/api/runs` 404 |
| 鉴权 | admin/runtime 双 Token、cookie 会话、scoped token、OAuth AS | 单一本地 Token；`/health`、`/oauth/callback*`、`/openapi.json`（边缘公开发现并注入 Token）公开；`/v1/health`、`/mcp*`、`/api/*` 需 Token；401 形状对齐原生 |
| 连接 | 多连接/命名连接/别名/虚拟连接 | 同一 Provider 支持多个命名连接，不提供连接别名，连接名称可独立修改；服务级默认连接指针（第一个连接自动成为默认，可指定任意已接入连接），未指定连接名时使用它；连接可单独停用/启用，停用保留凭据但不出现在 MCP 列表与执行中；`connectionName` 选择连接；连接摘要含 `connectionName`/`enabled`/`default`；控制台额外含供预填的非敏感 `publicValues`，MCP 面剥离；OAuth 授权 state 绑定连接名；连接请求流/多租户与 appId 选择器未恢复 |
| 路由与 OpenAPI | 58 条路径 + `/docs` + proxy/trigger/file/marketplace/SaaS/OAuth AS | 23 条路径（见 [技术设计](../technical-design.md) 4.2）；`/docs`、`/api/runs*`、`/api/files*`、`/api/trigger-*`、`/api/marketplace*`、`/api/oauth-clients*`、`/v1/proxy/*`、`/oauth/mcp*` 等 404 |
| 存储与可选后端 | SQLite 或 PostgreSQL（`OOMOL_CONNECT_DATABASE_URL`）；24 个 SQLite 迁移创建完整 schema | 仅 SQLite；移除 `pg`、PostgreSQL 与上游迁移框架；当前最小 `schema.sql`（5 张表，`connections` 以 `(service, connection_name)` 唯一并含 `enabled`/`is_default`），无 `runs`/`runtime_tokens`/`connection_requests` 等表；旧单连接数据目录不支持（重置数据目录） |
| 文件/触发器/市场/代理 | transit files、trigger 执行与事件验证、marketplace、proxy | 全部移除；依赖 transit files 的 Provider 动作不可用（Provider 代码不改）；KEEP Provider 引用的 `triggers/common/*` 与签名模块保留 |
| 策略治理 | runtime policy、deployment/token 规则、scopes、trigger/proxy 规则 | 全部移除；内部仅保留默认放行的 `ActionPolicySnapshot` 执行边界（无策略路由/字段/规则），不暴露策略概念 |
| 网络策略 | 默认阻止回环、link-local、云元数据；私网由 `allowPrivateNetwork` 放开 | 保持相同基线；自定义 MCP（仅 no-auth/headers）可按服务显式授予 `allowLoopback`，OAuth2 拒绝回环；link-local/元数据等仍阻止 |
| 控制面 | `/api/*` 为 runtime admin 全量 | 控制台适配器（`/api/status`、`/api/connectors*`、`/api/packages*`、`/api/mcp-services*`、`/api/agent/token*`、`/api/settings`、`/api/backup`、`/api/restore`、`/api/reset`、`/api/logs*`）+ OpenAPI 列出的 runtime 控制面路径原样转发 |

## 4. 基线捕获与对照

- **脚本**：`scripts/baseline.mjs` 从完整 1.12.1 tarball 解出原生包到 `tmp/baseline/native/package/`，按上游 `package.json` 安装/复用隔离依赖（首次联网；`npm install --omit=dev --ignore-scripts --no-audit --no-fund`，缓存默认 `tmp/npm-cache`），启动原生 runtime、假禅道 REST 与假远端 MCP，用真实 `@modelcontextprotocol/client` 与 HTTP 调用捕获脱敏基线。
- **产物**：稳定 fixture `test/fixtures/native-baseline-1.12.1.json`（测试锚点，捕获 58 条 OpenAPI 路径、5 个 MCP 工具与 94 次调用样例）；完整脱敏样例 `tmp/baseline/samples.json`（被忽略）。
- **复现**：`node scripts/baseline.mjs`（首次需网络；`--tarball`/`--package`/`BASELINE_NATIVE_*` 可指定输入）；复跑后 fixture 字节一致（SHA-256 `c1adcbf79ccbaadb7d0f953478c79ef729708899aff809be2b78b719dc80749e`）。说明与基线事实见 [baseline-comparison.md](baseline-comparison.md)。
- **5 工具保留**：保留 `list_connections`，并保留 `list_apps`、`search_actions`、`get_action_guide`、`execute_action`；guide 保持上游形态，不增加原始 schema；execute 移除审计/连接元数据；`list_connections` 返回 `connectionName/accountLabel/default/available` 安全摘要；`get_action_guide`/`execute_action` 支持 `connectionName`。
- **基线约束**：假服务（禅道、远端 MCP）绑定非回环 LAN 地址并启用 `allowPrivateNetwork`（OpenConnector 网络策略始终阻止回环/链路本地）；基线脚本注册的 `baseline_echo` 仅用于捕获语义，不属于目标 Provider 集。

### 体积观察与 vendored 事实

- 完整 npm 包：tarball 14,663,299 bytes；解包约 175M（`du -sh`）、9,949 个文件。
- 本项目 vendored（KEEP：`github`、`gitlab`、`hackernews`、`wecom_bot`、`wecom_mcp`）：`vendor/open-connector/` 1,853,004 bytes（1.77 MiB，含 `UPSTREAM.md`）、328 个文件（157 个 `.js`、158 个 `.d.ts`、7 个 JSON（5 个 catalog + `apps-index.json` + `package.json`）、`schema.sql`、5 个许可证/README/`UPSTREAM.md`；KEEP Provider 源码 46 个）；`du -sh` 约 2.8M。KEEP Provider 源码与 catalog 与上游逐字节一致，SHA-256 清单见 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)。原生基线脚本使用完整上游 1.12.1（含其迁移）；本项目运行时使用最小 `schema.sql`。
- 内置可选包（`packages/`）合计 44,387 bytes（0.04 MiB）、8 个文件：6 个 `connector.json` 与禅道入口/Provider 文件；Provider 行为代码全部来自 vendor 或自定义包自身。
- 依赖：根 `package.json` 直接依赖 3 个（`@oomol-lab/open-connector` 的 `file:vendor/open-connector`、`fflate`、`qrcode-svg`）；vendor `package.json` 声明 11 个直接依赖；安装后 `node_modules` 92 个包（含传递依赖）、29,639,067 bytes（28.3 MiB）、`du -sh` 40M。
- 启动（Node v24.22.1，默认 5 个内置 Provider，`node scripts/measure-runtime.mjs`）：冷启动约 10ms、RSS 约 79 → 84.3 → 89.9MB、237 个动作（GitHub 147、GitLab 20、Hacker News 14、企业微信机器人 54、企业微信 MCP 2）；单次实测，随机器负载波动。
- 复测：`node scripts/measure-runtime.mjs` 输出 vendor 体积/文件数/Provider 文件数/catalog 数、`packages/` 体积与包清单、依赖数量/体积与启动数据；`--providers=a,b` 可测子集，`--providers=` 测空 Provider 集。
- 完整 Docker 镜像约 445MB；因此运行时按选定 Provider 裁剪/打包，不带入全量 Provider 生态。
- 详细数据、校验和、清理结论与复现步骤见 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)。

## 5. Provider 包与自定义 Provider

- `customProviders` 可由宿主注册非内置 Provider：每个条目包含 catalog definition 与 `load` 函数，返回 executors 以及可选的 credential validators / proxy / OAuth 等；自定义 Provider 复用内置 Provider 使用的执行器定义与错误处理。
- 自定义 Provider 的 `definition.service` 必须与注册/包 `service` 一致，action id 以 `<service>.` 开头；`registerCustomProviders` 拒绝与内置 Provider 重复的 service。
- 自定义凭据保存在保存前调用 `credentialValidators.customCredential`（`api_key` / `oauth2` 对应 `apiKey` / `oauth2`）；没有校验器时 runtime 仍保存连接，控制面显示“未验证”。控制台“已校验/未验证”以 `connector.json` 的 `credentialValidation` 显式声明为准；setup 不暴露 `testAction`。
- 包入口加载契约、清单校验、目录/zip 安装、启停/卸载与依赖解析见 [Provider 包规范](../connector-packages.md)。安装后的自定义包在未自带 `node_modules` 时获得指向宿主 `node_modules` 的链接（Windows 目录 junction，其他平台符号链接），因此 `@oomol-lab/open-connector/provider` 解析到 vendored runtime（`vendor/open-connector/src/provider.js`）；包自带的 `node_modules` 保留。不能复制运行库，否则会破坏与宿主的模块实例一致性。
- 安装器使用 `getConnectorAssetDirectory()` 检查内置 Provider 是否存在于当前裁剪后的 catalog；不在 KEEP 中的内置 Provider 与不一致的 `builtinService` 会被拒绝。
- 内置可选 Provider（GitHub、GitLab、Hacker News、企业微信 `wecom_bot`、`wecom_mcp`）由 `vendor/open-connector/` 的裁剪与 `scripts/prune-runtime.mjs` 限定，随 runtime 提供；Provider 文件与上游逐字节一致，包装偏差记录在 `connector.json` 的 `providerReference`。
- 选择 Provider 的构建可减少随包带入的 Provider 与依赖；Provider 代码使用 Node/Bun API 与 npm 依赖，按需选择和审计。

## 6. 复用范围与限制

- OpenConnector 内置 Provider（GitHub、GitLab、Hacker News、企业微信 `wecom_bot`、`wecom_mcp`）直接复用；通用远端 MCP 复用其自定义 MCP 服务；禅道按同一 Provider 包格式实现。
- 核心链路（目录/setup、连接与凭据、OAuth、自定义 MCP、动作搜索/指南/执行、MCP、`/v1`、OpenAPI）沿用其已验证的实现与契约；按目标组成做最小适配（5 工具、多命名连接、单 Token、无策略/审计、guide 上游形态、23 条路径、OAuth 配置安全回显与保留、自定义 MCP 更新仅显示名/启停）。
- 目标外能力与模块已移除，当前 vendor 差异记录在 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)；清理不改变上述 Provider 与核心链路契约；路径语法、OpenAPI 方法集与连接选择语义在边缘与 runtime 保持一致。
- 移除能力：多租户/连接请求流与 `v1/apps`/`v1/connections*`、策略/令牌/scope、runs 审计、transit files、触发器、marketplace、代理、入站 OAuth AS/SaaS、MCP resources、`/docs`、PostgreSQL。依赖 transit files 的 Provider 动作不可用；KEEP Provider 引用的 trigger 公共模块与签名模块保留但不暴露触发器能力。
- 依赖保持最小：Provider 包不新增运行时依赖，仅使用根 `package.json` 中已记录的 3 个直接依赖。

## 7. 许可

OpenConnector 使用 Modified Apache-2.0（见其 LICENSE/NOTICE）；本地复用保留其许可证与 NOTICE。对外提供托管连接器服务需要商业许可，本项目为本地自用，不提供托管服务。
