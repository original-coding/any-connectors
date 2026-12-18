# 技术设计

> 目标架构与实现方式。产品行为见 [functional-design.md](functional-design.md)，实施路线见 [implementation-plan.md](implementation-plan.md)，上游事实见 [reference/openconnector.md](reference/openconnector.md)。

## 1. 核心思路

**核心链路采用 OpenConnector 已验证的实现；最小运行时只负责本地壳、接入体验、控制台与产品边界。**

- 运行时核心（Provider 目录与执行器、连接与凭据、OAuth、自定义 MCP、动作、MCP、`/v1`、OpenAPI）以 vendored 形式维护在 `vendor/open-connector/`，基于 `@oomol-lab/open-connector@1.12.1`，只包含目标组成；来源、裁剪范围、Provider 校验和与修改记录见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)。
- 连接器包复用 OpenConnector Provider 实现，保持 Provider 格式、执行语义与 provider-facing API 兼容；允许最小的入口、元数据、引导与裁剪适配。
- 接入体验与控制台可用性对标 OpenConnector 已验证的流程与信息架构。

## 2. 架构总览

```text
浏览器控制台 ── 管理 /api/* ──┐
Agent MCP /mcp ───────────────┤
Agent HTTP /v1 ───────────────┼── 最小运行时（Node.js）
OpenAPI /openapi.json ────────┘        ├── 本地壳：回环监听、单 Token、数据目录、启动
                                       ├── Provider 包管理：人工分发、安装/启停/卸载、加载与重建
                                       ├── 接入引导叠加：官网/帮助/字段链接、企业微信扫码
                                       ├── 最小控制台：连接器、Agent 接入、设置
                                       └── OpenConnector runtime 核心（vendored，目标组成）
                                             ├── Provider 目录与 setup、执行器
                                             ├── 单连接与凭据、OAuth、自定义远端 MCP
                                             ├── 动作目录/搜索/指南/执行
                                             ├── MCP 4 工具、/v1、裁剪后的 OpenAPI
                                             └── SQLite 与加密存储、网络策略
```

## 3. 运行时组成

交付的运行时由以下能力组成（vendored runtime 以本清单为准组装）：

| 能力 | 内容 |
| --- | --- |
| Provider 与包 | 目录与 setup、执行器加载、`customProviders` 注册、内置可选 Provider 打包、目录资产生成（`getConnectorBuildOptions`）、包安装后重建 runtime |
| 连接 | 单连接默认连接、凭据校验、保存/删除、连接状态 |
| 授权 | Provider OAuth 客户端配置、授权发起、`/oauth/callback`；自定义远端 MCP 的 no-auth/headers/OAuth |
| 自定义 MCP | `/api/custom-mcp` 增删改、测试/同步；工具同步为动作 |
| 动作 | 目录、搜索、详情、指南（`/api/actions/:actionId/agent.md`）、执行（`/v1/actions/:actionId`） |
| Agent 访问 | `/mcp`（4 工具）、`/mcp/tools`、`/v1/health`、`/v1/providers`、`/v1/actions*`、`/openapi.json` |
| 控制面 | 控制台所需 `/api/*`：providers、connections、oauth、custom-mcp、actions、packages 等 |
| 基础能力 | 单 Token Bearer 鉴权、回环、SQLite 迁移、加密存储、网络策略、最小脱敏日志 |

运行时来源、结构与维护方式：

- **位置与引用**：运行时核心位于 `vendor/open-connector/`，保留包名 `@oomol-lab/open-connector` 与 `.`、`./build`、`./provider` 导出；根 `package.json` 以 `file:vendor/open-connector` 引用，安装后 `node_modules/@oomol-lab/open-connector` 链接到 vendor 目录，应用与 Provider 包继续按原包名解析。
- **Provider 子集**：内置可选 Provider 固定为 `github`、`hackernews`、`wecom_bot`、`wecom_mcp`；`scripts/prune-runtime.mjs` 只保留该集合的 Provider 代码与 catalog，并重建 executor registry 与 catalog index；脚本幂等，可由 `npm install` 的 `postinstall` 重复执行，且只允许裁剪链接到 `vendor/open-connector/` 的目标。
- **Provider 文件**：与上游 1.12.1 逐字节一致，SHA-256 清单与裁剪方式记录在 `vendor/open-connector/UPSTREAM.md`；`test/provider-list.test.js` 校验清单、KEEP 一致性、链接与幂等。
- **修改记录**：运行时核心的每次修改在 `vendor/open-connector/UPSTREAM.md` 的修改记录中登记（文件、原因、基线对照）；Provider 文件不改写，差异仅限包入口/元数据/裁剪等最小适配。

## 4. 核心链路实现

### 4.1 MCP

- 端点：`POST /mcp`（无状态 JSON-RPC、JSON 响应）、`GET /mcp/tools`（工具摘要）。
- 工具（名称、描述、schema、结果与错误语义沿用 OpenConnector 的 MCP 实现）：

| 工具 | 用途 | 参数 |
| --- | --- | --- |
| `list_apps` | 浏览可用连接器（Provider） | `query`、`cursor`、`limit` |
| `search_actions` | 按关键词搜索动作摘要 | `query`、`service`、`limit` |
| `get_action_guide` | 获取动作指南、输入/输出 schema 与连接信息 | `actionId` |
| `execute_action` | 执行动作 | `actionId`、`input` |

- 单连接：guide/execute 不需要账号参数，使用默认连接；工具说明、instructions 与 `/mcp/tools` 同 4 工具一致。
- 结果：沿用 OpenConnector 的 `ok` / `data` / `nextCursor` 与错误结构；错误可诊断且不含凭据。
- 实现：直接使用裁剪后的 runtime MCP 实现；最小运行时只做鉴权与转发。

### 4.2 HTTP 访问链路

- `/v1` 由 runtime 原生提供：`GET /v1/health`、`GET /v1/providers`、`GET /v1/actions`、`GET /v1/actions/search`、`GET /v1/actions/{actionId}`、`POST /v1/actions/{actionId}` 等；返回结构与 MCP 同源。
- `/openapi.json` 由 runtime 生成并按实际暴露裁剪；控制台与文档引用一致。
- 动作指南：`/api/actions/{actionId}/agent.md`（MCP `get_action_guide` 同源）。
- 认证：单一 Bearer Token；边缘校验后转发到 runtime。

### 4.3 连接与授权

- 凭据：`GET /api/connections`、`PUT /api/connections/:service`（`authType` + `values`）、`DELETE /api/connections/:service`；单连接默认连接；保存前由 Provider 凭据校验器验证，失败不覆盖旧连接；无校验器时显示“未验证”。
- OAuth：`PUT /api/oauth/configs/:service` 保存客户端配置；发起授权并展示授权链接；`/oauth/callback` 转发到 runtime 完成授权；状态通过连接查询回显。
- 自定义 MCP：`/api/custom-mcp` 新增、更新、同步/测试、删除；首次保存自动发现工具。
- 扫码：控制面 `WecomScanService` 本地生成二维码、轮询扫码结果、一次性读取并调用 runtime 连接保存；Secret 不返回浏览器、不写日志；失败/过期回退手动填写。
- setup：`/v1/providers/:service/setup?locale=zh-CN` 提供鉴权方式、字段元数据、帮助与回调信息，不返回已存秘密。

### 4.4 Provider 包与人工分发

- 包格式与加载见 [connector-packages.md](connector-packages.md)。
- 内置可选 Provider 集：`github`、`hackernews`、`wecom_bot`、`wecom_mcp`；由 `vendor/open-connector/` 的裁剪与 `scripts/prune-runtime.mjs` 限定，随 runtime 提供。
- 人工分发：仓库内置可选包、本机目录、zip；安装到 `dataDir/packages/<service>/`，写入 `.installed.json`（启用状态、校验和、时间）；启用/禁用/卸载后重建 runtime 并加载。
- 自定义 Provider（禅道）：`packages/zentao` 以 OpenConnector 兼容入口导出 `CustomProvider`，通过 `customProviders` 注册；只读 10 个动作，URL + 手动 Token，带凭据校验器。
- 包自带依赖保留；未自带时使用宿主运行时解析 `@oomol-lab/open-connector/provider`。

### 4.5 控制台

- 原生 HTML/CSS/JS 最小实现，页面：连接器、Agent 接入、设置；沿用 OpenConnector 已验证的视觉语言、字段引导、状态徽章、错误/空态与动作调试交互。
- 连接器页覆盖：列表/搜索/状态筛选、详情、凭据/OAuth/扫码/自定义 MCP 接入、连接状态与启停/删除、动作浏览与调试、Provider 包管理（内置/目录/zip、启停、卸载）。
- Agent 接入页覆盖：MCP/HTTP/OpenAPI 地址、Token 查看/复制/轮换、客户端配置片段、4 工具说明。
- 设置页：数据目录、Token 等极简本地设置。

## 5. 数据、安全与运行

- 数据目录：`settings.json`（Token、设置）、`master.key`（本地主密钥）、`runtime/`（SQLite 与运行时数据）、`packages/`（已安装 Provider 包）、`logs/`（最小脱敏日志）；Token 轮换后旧值立即失效，重启后以设置文件为准。
- 凭据由 runtime 加密存储；凭据值不回显、不写日志；错误与验收记录不含凭据或请求/响应正文。
- 网络策略：沿用 OpenConnector 环境变量语义，默认允许 RFC1918/内网；`OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK=false` 可关闭；回环、链路本地、云元数据始终阻止；企业微信内置校验器只接受公网 URL（内网测试走自定义 MCP）。
- 本地运行：Node.js 单进程，只监听回环；`ANY_CONNECTORS_*` 环境变量配置端口、数据目录、公开地址与初始 Token。
- 重置：停止服务并删除数据目录后重新启动即生成新的 Token 与主密钥。
- 人工安装的 Provider 包可执行代码，安装即信任；包来源、版本与校验和可见。
- 复用 OpenConnector 代码在 `vendor/open-connector/` 保留其 `LICENSE.txt`、`LICENSE-APACHE-2.0.txt`、`NOTICE.md`；本地自用、不提供托管服务。

## 6. 依赖与体积

- 直接依赖：`@oomol-lab/open-connector`（`file:vendor/open-connector`，runtime 核心）、`fflate`（zip 包与导入）、`qrcode-svg`（本地生成扫码二维码）。
- 内置 Provider 只保留选定集合；运行时不加载全量 Provider 目录。
- 实测基线（Node v24.22.1，2026-12-18；`node scripts/measure-runtime.mjs` 可复测，完整数据见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)）：
  - vendored runtime：约 4.9M（文件内容合计 3.07 MiB）、568 个文件（上游保留 567 个：KEEP Provider 源码 40 个、catalog 4 个；另含 `UPSTREAM.md`）；完整上游 1.12.1 解包 175M、9,949 个文件。
  - 依赖：vendor `package.json` 声明 33 个直接依赖，随运行时组成收敛同步裁剪；安装后 `node_modules` 约 128M、366 个包（含传递依赖）。
  - 启动（默认 4 个内置 Provider）：冷启动约 18ms、RSS 约 90–95MB、217 个动作。
- 体积与启动内存随依赖树和实现阶段变化，以实测记录为准；新增依赖须说明用途、替代方案与体积代价。

## 7. 测试与验收

- **基线对照**：以 OpenConnector 1.12.1 原生实现为基准，记录 4 工具目标定义、`list_apps`/`search_actions`/`get_action_guide`/`execute_action` 的样例、setup 字段与错误语义。
- **MCP 端到端**：真实 MCP 客户端完成 `initialize → tools/list → list_apps → search_actions → get_action_guide → execute_action`；`/v1` 等价验证。
- **接入链路**：内置 Provider、凭据校验成功/失败、OAuth 配置/授权入口、自定义 MCP（假服务）、企业微信扫码（假服务）、禅道（假 REST）。
- **Provider 包**：内置/目录/zip 导入、启停、卸载、包自带依赖、安装后重建。
- **控制台**：无头浏览器检查关键路径与页面/入口一致性。
- **负向与安全**：未授权、错误 Token、未知动作、无效输入、凭据不回显、日志脱敏、越界入口/路由核对。
- **人工验证项**：真实 GitHub OAuth、真实企业微信（扫码、MCP URL）、真实禅道 21.7.9；自动化使用假服务，真实环境具备时记录结果。

## 8. 实现路线

分阶段实施见 [implementation-plan.md](implementation-plan.md)：基线对照 → 运行时核心 → 访问链路切换 → 接入可用性 → Provider 包与人工分发 → 控制台收尾 → 验收与文档。
