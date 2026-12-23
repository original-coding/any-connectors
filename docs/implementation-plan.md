# 实施计划

> 目标：把当前实现收敛到 [functional-design.md](functional-design.md) 描述的目标形态——核心链路对标 OpenConnector，运行时按目标组成交付，接入可用性与连接器包复用到位。
> 实现方式：最小运行时 + 裁剪后的 OpenConnector runtime 核心；连接器包复用 OpenConnector Provider 包，允许最小接入适配。

## 1. 目标形态与验收锚点

完成后应达到：

1. **核心链路**：真实 MCP 客户端只配本地 MCP 地址与 Token，完成 `initialize → tools/list → list_apps → search_actions → get_action_guide → execute_action`；同一流程在 `/v1` 上等价可用；与 OpenConnector 1.12.1 原生实现对照一致。
2. **MCP 契约**：`tools/list` 恰为 4 个工具——`list_apps`、`search_actions`、`get_action_guide`、`execute_action`；工具名、描述、schema、结果与错误语义沿用 OpenConnector，`/mcp/tools`、UI 配置片段、文档与实际工具清单一致。
3. **接入闭环**：选择连接器 → 获取接入信息 → 完成接入 → 确认连接与动作 → Agent 接入 → 找到连接器与工具 → 取说明并调用，7 个环节全部走通。
4. **Provider 包**：内置可选包、本机目录、zip 导入；启用/禁用/卸载；包自带依赖；安装后重建 runtime；内置 Provider 行为与上游一致；禅道、企业微信扫码、引导偏差有记录。
5. **人工分发与本地运行**：人工分发导入（Provider 包）可正常安装、启停、卸载与加载；本地单用户、回环、单 Token、单连接、凭据本地加密、日志脱敏。
6. **控制台**：连接器、Agent 接入、设置三个页面与功能清单一致；接入流程、字段引导、状态与错误提示对齐 OpenConnector 已验证的可用性；关键路径无头 UI 检查通过。
7. **文档**：目标文档与实现一致；验收记录覆盖环境、命令、结果与人工验证项。

## 2. 任务路线

| ID | 任务 | 依赖 | 交付物 |
| --- | --- | --- | --- |
| T1 | 基线对照与目标清单 | 无 | OpenConnector 1.12.1 原生基线样例；4 工具目标定义与对照清单 |
| T2 | 运行时核心（vendored） | T1 | 本地维护的 runtime 核心；Provider 包加载与人工分发能力；选定内置 Provider |
| T3 | 运行时能力落地 | T2 | 4 工具 MCP、单连接、单 Token、动作/OAuth/自定义 MCP、包加载与重建；路由与目标组成一致 |
| T4 | 访问链路切换 | T3 | MCP、`/v1`、OpenAPI 由 runtime 原生提供；最小运行时只做鉴权、回环与转发；访问链路只保留 runtime 原生这一套实现 |
| T5 | 接入流程与可用性对齐 | T4（审计可先做） | 7 环节 checklist 通过；UI/连接/OAuth/自定义 MCP/扫码/动作调试对齐上游 |
| T6 | Provider 包与人工分发 | T2（可并行 T3） | 内置可选 Provider、人工分发导入/启停/卸载、禅道包、企业微信扫码、偏差记录 |
| T7 | 控制台收尾 | T4、T5、T6 | 页面与入口白名单；Agent 接入页配置片段与工具清单一致；无死链 |
| T8 | 验收、文档与交付 | T3–T7 | 自动化、真实 MCP 客户端、范围核对、UI 检查；验收记录；仓库收敛到当前目标实现与文档 |

关键路径：`T1 → T2 → T3 → T4 → T5/T7 → T8`。T5 的审计清单可在 T2/T3 期间先行；T6 可在 T2 后并行。可并行任务的写作用域见第 4 节。

## 3. 任务说明

### T1 基线对照与目标清单

- 用 OpenConnector 1.12.1 原生 runtime（`tmp/phase0/oomol-lab-open-connector-1.12.1.tgz` 或 npm 安装）启动样本环境（Hacker News、GitHub；自定义 MCP 假服务可选）。
- 用真实 MCP 客户端（`@modelcontextprotocol/client`）记录原生基线与对照样例：`initialize`、`tools/list`、`/mcp/tools`、`list_apps`、`search_actions`、`get_action_guide`、`execute_action`（成功、未知动作、无效输入、未连接/失败）；保存脱敏后的 schema 与请求/响应样例。
- 记录接入流程样例：`/api/providers`、`/v1/providers/:service/setup?locale=zh-CN`、`PUT /api/connections/:service`（成功/校验失败/旧连接保留）、OAuth 配置与授权 URL、`/api/custom-mcp` 增删改与同步。
- 产出目标对照清单：MCP 4 工具（参数、结果、错误）、接入 7 环节、Provider 包与人工分发、控制台页面/入口、运行时组成。样例与记录放在 `tmp/` 或验收记录（脱敏），不进入产品文档。
- 确认目标 Provider 集：`github`、`hackernews`、`wecom_bot`、`wecom_mcp` + `zentao`。

验收：基线可复现；原生 5 工具样例与目标 4 工具对照清楚；7 环节与运行时组成清单完整。

### T2 运行时核心（vendored）

- 以 `@oomol-lab/open-connector@1.12.1` 为来源，在仓库内维护 runtime 核心（建议 `vendor/open-connector/`，保持包名/导出 API 兼容），记录上游版本、来源与修改；保留 LICENSE/NOTICE。
- 只保留内置可选 Provider（`github`、`hackernews`、`wecom_bot`、`wecom_mcp`）的代码与目录；Provider 文件保持上游原样（记录校验和/差异）。
- 保留包加载与人工分发所需机制：`getConnectorBuildOptions`/目录资产生成、`customProviders` 注册、包安装后重建 runtime、`@oomol-lab/open-connector/provider` 导出兼容。
- 应用改为引用本地 runtime；`RuntimeManager` 与禅道包导入保持可用。
- 选定内置 Provider 的加载、动作目录与执行通过；Provider 文件与上游一致（除 Provider 子集裁剪）。

验收：`npm start` 正常；选定 Provider 可加载与执行；Provider 文件校验记录；来源/许可证记录；体积记录。

### T3 运行时能力落地

按 [technical-design.md](technical-design.md) 第 3 节“运行时组成”交付：

- **MCP 4 工具**：`list_apps`、`search_actions`、`get_action_guide`、`execute_action`；工具名、描述、schema、结果与错误语义沿用 OpenConnector；工具面按单连接与无审计执行面收敛（`get_action_guide(actionId)`、`execute_action(actionId, input)`）；`/mcp/tools` 与 instructions 同 4 工具一致。
- **单连接**：默认连接；连接读取/保存/删除走 `/api/connections` 最小路径；MCP 与 guide/execute 使用默认连接。
- **单 Token 与本地边界**：单一本地 Bearer Token 保护管理面与 Agent 入口；回环访问。
- **动作与授权**：目录、搜索、详情、指南、执行；Provider OAuth；自定义远端 MCP 工具同步。
- **Provider 包加载**：内置可选包与 `customProviders`、包安装后重建、目录资产生成。
- **运行时组成一致**：路由与可观察能力与 [technical-design.md](technical-design.md) 第 3 节组成一致；多连接、策略治理、runs、触发器、市场、代理、文件、MCP resources 等不进入组成，对应路由/工具/文档不出现。
- 调整运行时组成时同步清理路由注册、注入依赖、类型与测试；保持 Provider 执行路径不变；耦合较深的内部占位记录进 T8 清理清单。

验收：`tools/list` 恰为 4 工具；与 T1 原生基线对照仅少多连接/审计相关项；`/mcp/tools` 一致；真实 MCP 客户端链路通过；路由与工具集合与目标组成一致（越界入口不可达）；无悬空引用；选定 Provider 回归通过；范围核对通过。

### T4 访问链路切换

- 最小运行时转发 runtime 原生访问链路：`/mcp`、`/mcp/tools`、`/v1/*`、`/openapi.json`、`/oauth/callback`；边缘做鉴权、回环与越界路径拒绝；`/api/*` 仅保留控制台所需适配。
- 访问链路只保留 runtime 原生这一套实现（MCP、`/v1`、OpenAPI 与 runtime 控制面）；仓库不保留自写 MCP/Agent 访问层或自写动作执行/指南路由，最小运行时只包含鉴权、回环、越界拒绝、转发与控制台适配。
- 控制台与文档引用统一到实际路由：动作指南走 `/api/actions/:actionId/agent.md`；Agent 接入页配置片段与 4 工具一致；`/openapi.json` 指向运行时文档。
- 测试：真实 MCP 客户端端到端、`/v1` 等价、鉴权失败、越界路由、单连接断言；MCP 测试以原生基线为对照锚点。

验收：端到端通过；仓库只有 runtime 原生访问链路；UI/文档引用的接口全部存在；测试以原生基线为对照锚点。

### T5 接入流程与可用性对齐

按 7 环节审计当前控制台与控制面，逐项对齐 OpenConnector 已验证行为与 [connector-onboarding-standard.md](connector-onboarding-standard.md)：

1. Provider 列表/详情：名称、描述、官网、分类、鉴权方式、动作；
2. setup 字段：全部鉴权方式；标签/必填/占位/说明/secret；注册/帮助；回调地址；缺失 OAuth 配置提示；
3. 接入执行：凭据校验成功/失败与旧连接保留；OAuth 配置/授权/回调完成态；自定义 MCP 增删改/同步/失败保留；no-auth；扫码/过期/回退；
4. 连接确认：已连接/待配置/已禁用、已校验/未验证、启停/删除；
5. 动作：列表/搜索、指南、调试执行、结果/错误；
6. Agent 接入：MCP/HTTP/OpenAPI 地址、Token、配置片段、4 工具说明；
7. 状态与错误：脱敏、可操作、空态/失败态。

- 产出 `docs/core-chain-checklist.md`（逐项：目标/实现/证据），随实现更新。
- 改动集中在控制面与 UI；Provider 行为与访问链路契约保持对标一致。

验收：checklist 全部通过或有明确人工验证项；无头 UI 检查覆盖主要路径；官网/帮助可点；失败/过期/保存失败提示明确且脱敏；扫码 Secret 不出服务端；动作调试走真实执行。

### T6 Provider 包与人工分发

- 内置可选 Provider：`github`、`hackernews`、`wecom_bot`、`wecom_mcp`；构建裁剪与 Provider 清单保持一致。
- 人工分发导入：仓库内置可选包、本机目录、zip；启用/禁用/卸载；重复安装即更新；包自带 `node_modules` 处理；安装/启停/卸载后重建 runtime；保留 `src/package-manager.js`、`/api/packages*`、安装 UI 与相关测试。
- `zentao` 包：OpenConnector 兼容 custom provider；只读 10 动作；URL + 账号密码，v1 `/tokens` 自动换 session Token 并 401 重登；凭据校验器先登录再调用 `projects_list`；假 REST 测试；`providerReference` 记录。
- 企业微信扫码：控制面薄包装，保存走 runtime 连接流程；失败/过期/回退；不启动 CLI/子进程。
- 引导元数据：官网/`help`/字段链接保留；Provider 来源与偏差记录。
- 同步 `scripts/prune-runtime.mjs`、Provider 清单一致性测试、包管理测试与文档。

验收：内置/目录/zip 导入、启停、卸载、安装后重建、包自带依赖全部通过；未在裁剪集合的内置 Provider 不可安装；禅道/扫码测试通过；Provider 行为未被改写；偏差有记录。

### T7 控制台收尾

- 页面与入口：连接器（列表/详情/接入/动作调试/Provider 包管理）、Agent 接入、设置（Token、数据目录等极简项）；页面与入口按功能清单收敛，Provider 包管理入口与包状态展示保留。
- Agent 接入页：MCP/HTTP/OpenAPI 地址、Token 查看/复制/轮换、客户端配置片段（4 工具）、工具说明；空态与失败态清晰。
- 界面对齐 OpenConnector 可用性：字段引导、官网/帮助、状态徽章、错误提示、动作调试交互。

验收：页面/入口与功能清单一致；无头 UI 检查通过；无死链或空入口；截图存档（不含敏感信息）。

### T8 验收、文档与交付

- 全量自动化测试；真实 MCP 客户端端到端；与 T1 基线对照 diff；范围与边界核对；无头 UI 检查；Provider 包回归；体积/依赖记录。
- 基线复现：`scripts/baseline.mjs` 在解出的原生包目录内安装/复用完整上游依赖（首次联网），fixture 保持可复现。
- vendor 清理：按 T3 清理清单删除未引用目标外模块与可选 PostgreSQL 后端，保留 KEEP Provider、依赖的公共模块与最小运行时实际构造的 store 类/类型声明；T09–T11 继续清理无调用方 store/类型模块、命名连接分支与上游迁移/旧 schema，改为当前最小 `schema.sql`（5 张表），并收敛 README；更新 `vendor/open-connector/UPSTREAM.md` 与体积/依赖记录。
- 文档同步：`README.md`、`AGENTS.md`、`docs/README.md`、`docs/functional-design.md`、`docs/technical-design.md`、`docs/implementation-plan.md`、`docs/runbook.md`、`docs/connector-packages.md`、`docs/acceptance-env.md`、`docs/reference/*`、`docs/core-chain-checklist.md`；保持目标导向风格。
- 交付前收敛仓库：只保留当前目标实现、依赖、测试与文档；检查 `git diff`；独立复核（可用 code-review 技能）。
- 验收记录：新增 `docs/acceptance-record.md`（环境、命令、结果、证据、基线对照、范围核对、体积/依赖与人工验证项）；不写凭据与请求/响应正文；引用 `docs/core-chain-checklist.md`、`UPSTREAM.md`、UI 截图。
- 环境纪律：不触碰人工验收环境，除非用户明确要求；自动验收使用隔离环境；真实外部环境不伪造。

验收：满足 [functional-design.md](functional-design.md) 第 5 节验收标准；验收记录完整；独立复核通过；仓库只保留当前目标实现与文档。

## 4. 并行与写作用域

- 可并行：T5 的审计清单在 T2/T3 期间可先行；T6 在 T2 后可并行；T7 在 T4 后。
- 建议写作用域：
  - T2/T3：`vendor/open-connector/`、运行时加载、`scripts/prune-runtime.mjs`、相关测试；
  - T4：`src/app.js`、访问链路转发与鉴权、旧访问层移除、路由测试；
  - T5/T7：`public/`、`src/connector-service.js`、`src/wecom-scan-service.js`、UI 检查；
  - T6：`packages/`、`src/package-manager.js`、Provider 清单/安装 UI、`/api/packages*`、禅道包；
  - 文档/验收：`docs/`、`test/`、验收脚本。
- 每完成一个任务即运行相关测试并更新对照清单/checklist，问题不推迟到 T8。

## 5. 实施注意事项

- **Node 版本**：满足 OpenConnector 要求 `^22.23.4 || ^24.22.1 || >=26.12.1`（实测 24.22.1）；开工前确认可用版本。
- **数据**：使用当前最小 schema（5 张表）；不提供旧数据兼容；切换/升级后重置开发/验收数据目录。
- **运行时来源**：固定 OpenConnector 1.12.1；Provider 文件不改写；vendored 修改保持可追踪、可重放。
- **人工验证项**：真实 GitHub OAuth、真实企业微信（扫码、MCP URL）、真实禅道 21.7.9；自动化用假服务，真实环境具备时验证并记录。
- **许可证**：保留上游 LICENSE/NOTICE；本地自用，不提供托管服务。
- **文档风格**：目标导向；只写目标形态、功能清单、实现路线与验收；不写变更历史与否定清单。
