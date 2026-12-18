# 技术设计

> 当前已实现架构。行为基线见 [functional-design.md](functional-design.md)，决策见 [decisions.md](decisions.md)，实测数据见 [Phase 0 报告](reports/phase0-provider-runtime.md) 与 [验收记录](acceptance-record.md)。

## 0. 实施基础原则

**OpenConnector 的 Provider 实现是当前架构与实现的基础参考。** 所有 Provider/鉴权/MCP/动作/执行器相关工作先检查 OpenConnector 现有实现；有则直接复用，无则以其现有 REST/MCP Provider 包为模板。Provider 包使用 OpenConnector 兼容格式，不建立第二套 Provider 框架。当前参考固定为 `@oomol-lab/open-connector@1.12.1`（npm），每个包的参考文件与偏差记录在该包 `connector.json` 的 `providerReference`。

## 1. 总体架构

- 单一 Node.js 进程；只监听回环。
- Provider 定义、动作、执行器、凭据/OAuth 存储、自定义 MCP 服务由 OpenConnector headless runtime 提供；本项目在其上提供最小控制面、4 元 Agent 接口、包管理和三页原生 UI。
- 默认不注册全部 Provider：`scripts/prune-runtime.mjs` 把 OpenConnector 包裁剪到本项目可选 Provider（GitHub、Hacker News、企业微信机器人 `wecom_bot`、企业微信 `wecom_mcp`）；运行时通过 `getConnectorBuildOptions({ providers })` 只为已启用的内置 Provider 生成目录资产，并注册已启用的自定义 Provider 包。
- 不实现 Go 网关、本地 stdio MCP、策略/Token scope/多用户/命名连接/审计/触发器/CLI/SDK/完整 OpenConnector 控制台。

```text
浏览器 UI ── 管理 /api/* ─┐
Agent MCP /mcp ──────────┤
Agent HTTP /v1 ──────────┼── 最小控制面（Node.js）
OpenAPI /openapi.json ───┘        │
                                   ├── 本地运行时 Token（管理面与 Agent 相同）
                                   ├── Provider 包管理（connector.json）
                                   ├── 单连接 / 设置 / Token 轮换 / 备份恢复 / 日志
                                   └── OpenConnector 1.12.1 headless runtime
                                            ├── 内置 Provider 目录（按启用包选择）
                                            ├── 自定义 Provider（禅道包）
                                            ├── 凭据与 OAuth 存储（SQLite + 主密钥）
                                            └── 自定义远端 MCP 服务
```

## 2. 运行时与打包

- 运行时：Node.js，已验证 24.22.1；满足 OpenConnector 要求的 `^22.23.4 || ^24.22.1 || >=26.12.1`。不使用 Bun/Go。
- 进程入口：`src/server.js`；应用逻辑在 `src/app.js`；Node `http` 将真实 HTTP 请求转换为 Web `Request` 后交给应用，不依赖 Web 框架。
- OpenConnector 依赖：`@oomol-lab/open-connector@1.12.1`。`postinstall` 运行裁剪脚本，只保留 `github`、`hackernews`、`wecom_bot`、`wecom_mcp` 四个可选 Provider 的代码与目录；`registry.generated.js` 同步收窄。默认运行时不注册、不列出其余 Provider。
- 实测：裁剪后的 OpenConnector 包约 4.7MB（原始解包约 148MB）；默认空载 Provider 数 0、启动 RSS 约 84MB；加载 Hacker News 后 14 个动作、RSS 约 87MB；加载 GitHub 后 147 个动作、RSS 约 88MB。npm 依赖树仍有 701 个节点（约 128MB `node_modules`），这是当前保留的容量限制，未抽取 Provider 核心。
- 发行形态为“运行时 + 依赖”，不打包单文件。启动命令见 [runbook.md](runbook.md)。

## 3. 组件

### 3.1 HTTP/应用层（`src/app.js`）

- 管理 API：`/api/connectors`、`/api/packages`、`/api/mcp-services`、`/api/actions/:id/execute`、`/api/agent/token`、`/api/backup`、`/api/restore`、`/api/reset`、`/api/logs` 等。
- Agent 接口：`/mcp`（固定 4 个元工具）、`/v1/*`、`/openapi.json`、`/v1/health`。
- 静态 UI 从 `public/` 提供，CSP 允许同源脚本与样式。
- 只接受 `Authorization: Bearer <本地运行时 Token>`；`/health`、`/openapi.json`、静态 UI 与 OAuth 回调不要求认证。Token 管理面与 Agent 端共用同一个值。
- 读取 `ANY_CONNECTORS_DATA_DIR`、`ANY_CONNECTORS_PORT`、`ANY_CONNECTORS_HOST`、`ANY_CONNECTORS_PUBLIC_ORIGIN`、`ANY_CONNECTORS_TOKEN`；宿主默认只允许 `127.0.0.1`/`::1`。

### 3.2 运行时管理（`src/runtime-manager.js`）

- 构造 `createConnectorRuntime` 时传入：数据目录下 `runtime/`、主密钥、管理 Token、运行时 Token、按启用包生成的目录资产、已加载自定义 Provider、`runLimit: 0`、`network: { allowPrivateNetwork, trustedHosts }`（来自 OpenConnector 的 `OOMOL_CONNECT_*` 环境变量）。
- `runLimit: 0` 使动作执行后不保留 runs 记录；应用也不暴露 `/api/runs`。
- Provider 包或内置选择变化时关闭并重建 runtime；SQLite 中的连接与 OAuth 状态保留。包安装保留包自带 `node_modules`；没有自带依赖时才创建指向宿主依赖的符号链接。
- 内置 Provider 复用未修改的 `executors.js` 与目录定义；自定义包通过 `customProviders` 注册 `load()` 返回的 `executors`（禅道另含 `credentialValidators`）。
- Provider 网络默认允许 RFC1918/内网访问（本项目决定）；沿用 OpenConnector 的 `OOMOL_CONNECT_*` 环境变量语义，显式设置 `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK` 为非真值（如 `false`）可关闭内网访问。`OOMOL_CONNECT_EGRESS_TRUSTED_HOSTS` 可配置可信主机。OpenConnector 的 SSRF 保护始终阻止回环、链路本地和云元数据地址；`127.0.0.1`、`localhost`、`*.localhost` 以及解析到回环的域名均不可用。本机服务需使用局域网 IP，或解析到局域网 IP 的自定义域名。

### 3.3 Provider 包管理（`src/package-manager.js`）

- 包目录：`dataDir/packages/<service>/`，包含 `connector.json`、入口或内置 Provider 选择、`.installed.json`（启用状态、SHA-256 校验和、安装时间）。
- 目录/zip 人工安装，安装后重启 runtime；禁用不删包和连接；卸载删除包并尝试删除对应本地连接；失败保留上次成功配置/工具。
- 自定义 Provider 包安装时不复制 `node_modules`，安装器在包目录创建指向宿主 `node_modules` 的符号链接；包应只依赖 OpenConnector provider-facing API 或自带依赖。当前禅道包使用宿主依赖。
- 企业微信内置 `wecom_mcp` 的凭据校验器由 OpenConnector 提供，它自身不传递内网许可，因此只接受公网 MCP URL；本地/内网测试使用自定义 MCP 服务。
- 包装清单字段与入口规则见 [connector-packages.md](connector-packages.md)。

### 3.4 连接与凭据

- 每个 Provider 仅开放一个默认连接；所有写入走 OpenConnector `/api/connections/:service`，界面/API 不接受 `connectionName`。
- 保存前由 OpenConnector 的 Provider credential validator 或自定义 Provider 校验器验证；禅道包的校验器执行 `projects_list`，失败不覆盖旧连接。
- Provider 凭据保存在 OpenConnector SQLite 中，以 `master.key` 加密；凭据值不回显。自定义 MCP 的 header 鉴权也使用 OpenConnector 连接存储。
- 支持 `no_auth`、`api_key`、`custom_credential`、`oauth2`。OAuth 需要用户在 Provider 侧注册本地应用并配置回调地址；控制台提供客户端配置保存与授权启动入口，回调由 OpenConnector 处理。GitHub OAuth 是当前人工验收门。
- Provider 包可在 `connector.json` 用 `credentialValidation` 声明是否提供凭据校验；声明为真时保存前会测试，缺失或为假时连接保存后在 UI 标记“未验证”。

### 3.5 自定义 MCP 服务

- 通用远端 MCP 通过 OpenConnector `/api/custom-mcp` 管理，支持 Streamable HTTP/SSE 与 no-auth/headers/OAuth；不使用 stdio、不拉起本地进程。
- 首次保存连接自动发现工具；之后可手动同步；同步失败保留上次工具集合并记录 `syncError`。
- 企业微信可使用 OpenConnector 内置 `wecom_bot`（企业微信群机器人 / API 模式智能机器人动作）与 `wecom_mcp`（单 MCP URL + `list_tools`/`call_tool`），也可作为自定义 MCP 服务接入。
- `wecom_bot` 扫码连接是控制面薄包装：`WecomScanService` 调用企业微信扫码服务（与官方 `wecom-cli` 同源端点）生成二维码；本地用 `qrcode-svg` 渲染；浏览器只拿到二维码图片，服务端轮询扫码结果并一次性读取 Bot ID/Secret，随即通过 OpenConnector 连接流程保存。Secret 不返回浏览器、不写日志；二维码 5 分钟过期；扫码失败/过期/保存失败时保留手动填写 Bot ID/Secret 的回退。扫码服务不是 OAuth 回调，不依赖公网回调地址。

### 3.6 禅道 Provider 包

- `packages/zentao/`：`index.js` 导出 `provider`；`provider.js` 用 `defineProviderAction` 声明 10 个只读动作，用 `defineProviderExecutors` 声明执行器，并复用 OpenConnector 的 `ProviderRequestError`、`createProviderFetch`、`isPrivateNetworkAccessAllowed` 与错误语义。
- 认证为 `custom_credential`，字段 `baseUrl`（非 secret）与 `token`（secret）；直接以 `Token` 头调用禅道 REST，不依赖登录动作、MCP、`zentao-mcp` 或本地进程。
- 动作按 [禅道接口参考](reference/zentao/api/zentao-21.7.9-read-only.md) 使用 v2 + v1 接口；返回原始字段/对象，不做汇总。错误只返回脱敏状态信息，不回显 Token。
- 真实禅道 21.7.9 字段、权限、Token TTL 尚未验证，列为人工门。

### 3.7 Agent 接口

- MCP 只暴露 `list_connectors`、`search_actions`、`get_action_guide`、`execute_action` 四个工具；无状态 POST JSON-RPC，支持 initialize/ping/tools list/tools call。
- `/v1` 等价接口：`GET /v1/connectors`、`GET /v1/actions/search`、`GET /v1/actions/:id/guide`、`POST /v1/actions/:id`。成功与错误沿用 OpenConnector 风格信封。
- 搜索只返回摘要（id/service/name/description/operationType/available），不返回 schema；`get_action_guide` 返回 markdown guide 加完整 `inputSchema`/`outputSchema`，schema 只在按需获取时返回；执行走统一运行时路径，不暴露管理 API、连接名、凭据或 run 元数据。
- OpenAPI 文档描述当前 Agent 接口与 4 元工具，入口 `/openapi.json` 与 `/v1/openapi.json`。

### 3.8 设置、备份、日志

- `settings.json` 保存版本、单一运行时 Token、时间戳；`master.key` 为本地主密钥；文件权限 0600。Token 轮换会关闭重建 runtime，旧 Token 立即失效。
- 备份 zip 包含 `runtime/`、`packages/`、`settings.json`、`master.key`，不包含日志；含 `manifest.json` 与逐文件 SHA-256。恢复前校验格式/完整性及 setting/master key 可加载性；替换前保留回滚副本，runtime 打开失败时回滚。恢复确认只在 UI；API 由运行时 Token 保护，不追加二次确认。
- 重置会清空运行数据、包、日志、设置与主密钥，生成新 Token/主密钥；只删除 `ANY_CONNECTORS_DATA_DIR` 内已知条目。
- 日志只记录事件、服务/动作、错误码和脱敏字段，不记录请求/响应正文、凭据或 runs；可通过 UI/`/api/logs` 查看、清空。日志不会因单个请求日志写失败而阻塞。

### 3.9 三页原生控制台（`public/`）

- 无 React/Vite/前端构建链；`index.html` + `styles.css` + `app.js`。
- 连接器页：卡片/搜索/状态计数筛选、Provider 详情、单连接表单、启用/禁用、OAuth 入口、动作列表与真实执行调试、最小日志、包安装/卸载/更新。
- Agent 接入页：MCP/HTTP/OpenAPI 地址、Token 显示/复制/轮换、MCP 配置片段。
- 设置页：数据目录、备份/恢复、重置、日志、关于。
- Provider 接入引导：详情页显示官网、Provider 描述、认证方式、字段说明中的可点击官方链接、`connector.json` 的 `help` 入口、可用时的扫码/OAuth 入口；连接成功后显示校验/未验证状态。
- 不展示策略、市场、审计/runs、多连接、触发器、CLI/SDK 或完整 OpenConnector 页面。

## 4. 安全边界

- 默认只监听 `127.0.0.1`/`::1`；服务拒绝非回环监听配置。
- 单一运行时 Token 同时保护管理面与 Agent 入口；Token 只保存在本地设置/内存中，不写日志、不进入验收证据。
- Provider 凭据只保存在本地加密存储；UI 不回显已保存秘密，日志/错误/验收记录不出现凭据与请求/响应正文。
- 安装 Provider 包可执行第三方代码；人工安装即视为信任。当前不承诺沙箱隔离，包来源/版本/校验和可见。
- Provider 网络默认允许内网，可通过 OpenConnector 环境变量显式关闭；回环、链路本地与云元数据地址始终阻止。不提供远程访问/托管服务。
- 复用 OpenConnector 代码保留其 `LICENSE.txt`、`LICENSE-APACHE-2.0.txt`、`NOTICE.md`（位于依赖包内）。

## 5. 依赖与体积

- 直接依赖：`@oomol-lab/open-connector@1.12.1`（Provider 运行时、SQLite、OAuth/MCP 客户端等）、`fflate`（zip 备份与 Provider 包安装）、`qrcode-svg`（本地生成企业微信扫码二维码）。`qrcode-svg` 无运行时依赖，约 248KB，替代外部二维码图片服务，避免把扫码 URL 发送给第三方。
- `fflate` 目的：无外部命令的目录/zip 包与备份/恢复；体积小，已是 OpenConnector 的间接依赖，提升为直接依赖以便显式使用。
- 已裁剪 Provider 代码/目录；未删除 OpenConnector 的 npm 依赖树，当前 `node_modules` 约 128MB、701 个节点。后续如需进一步缩小，可抽取 Provider 核心或做 bundler 裁剪，但必须保持 provider-facing API 与包加载能力；当前不引入该复杂度。
- 体积/内存数据与命令见 [Phase 0 报告](reports/phase0-provider-runtime.md)。

## 6. 测试策略

- `test/agent.test.js`：空运行时、Token/鉴权、MCP 4 工具与 `/v1` 等价、包安装/禁用/卸载、Hacker News（可选外网执行）、GitHub 目录/鉴权/OAuth 配置与授权启动、企业微信机器人动作与官网/帮助、guide schema、不暴露管理接口。
- `test/zentao.test.js`：假禅道 REST（v2+v1、分页/字段/错误）、10 个只读动作、凭据校验失败保留旧连接、错误脱敏、日志不含 Token。
- `test/mcp.test.js`：假远端 HTTP MCP（no-auth 与 headers）发现/调用/失败保留、企业微信包动作面、无 runs；不使用 stdio。
- `test/lifecycle.test.js`：Token 轮换、备份/恢复/校验、损坏 settings 拒绝、重置、日志/文件名脱敏。
- `test/package.test.js`：Provider 包自带 `node_modules` 在安装、备份、恢复后仍可用。
- `test/wecom-scan.test.js`：企业微信机器人扫码二维码生成、服务端轮询、一次性读取、Secret 不出服务端、失败回退、过期会话与 API 路由。
- `test/provider-list.test.js`：内置 Provider 包与默认裁剪列表一致，且对应目录/代码存在。
- `scripts/ui-check.mjs`：无头 Chrome 登录、安装/禁用/启用包、凭据连接保存/删除、“已校验”标记、GitHub OAuth 配置/授权入口、企业微信官网/帮助链接、企业微信机器人扫码入口、动作调试真实执行、Token 轮换、备份恢复（可选，需本机 Chrome/playwright-core）。
- 真实禅道、真实企业微信（含机器人扫码）、真实 GitHub OAuth 授权属于人工/外部环境验证，不以假服务结果替代。

## 7. 开发、自动化验收与人工验收环境

- 开发：当前工作区，`data/default`，端口 `4310`。
- 自动化验收：当前工作区，`data/acceptance`（`npm run verify`，端口 `4515`）与 `data/acceptance-ui`（`npm run test:ui`，端口 `4516`），运行结束后清理。
- 人工验收：独立部署，默认 `tmp/acceptance`，端口 `4320`，数据 `tmp/acceptance/data`；代码来自提交快照，默认 `main`，不随开发提交自动更新。部署/管理脚本为 `scripts/acceptance-env.sh`，规则见 [acceptance-env.md](acceptance-env.md)。
- 只允许在用户明确要求时创建、启动、更新或重置人工验收环境；开发提交、自动测试和浏览器检查不得触碰它。
