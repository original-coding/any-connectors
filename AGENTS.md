# Any Connectors Agent 工作指南

> 项目入口：[README.md](README.md)；产品目标与功能清单：[docs/functional-design.md](docs/functional-design.md)；技术方案：[docs/technical-design.md](docs/technical-design.md)；实施路线：[docs/implementation-plan.md](docs/implementation-plan.md)。
> 命令与验收环境：[docs/runbook.md](docs/runbook.md)、[docs/acceptance-env.md](docs/acceptance-env.md)；逐项验收证据：[docs/core-chain-checklist.md](docs/core-chain-checklist.md)；验收记录：[docs/acceptance-record.md](docs/acceptance-record.md)。

## 项目目标

本机单用户连接器网关：用最小配置把外部系统接入本机，让 Agent 通过本地 MCP 找到并调用这些系统的工具。

- 核心链路对标 OpenConnector：从连接器接入流程，到 Agent 通过 MCP 找到某个连接器的工具并完成调用。
- 运行时保持最小：本地单用户、回环访问、单 Token、同一连接器多命名连接（默认连接可在已接入连接中指定，可单独停用）；只包含核心链路与接入体验所需能力。
- 连接器包复用 OpenConnector Provider 包，允许最小接入适配；人工分发导入（内置包、本机目录、zip）是必需能力。
- 连接器生态按业务需求持续扩展：优先复用上游 Provider，无现成 Provider 时按同一包格式实现；每个新连接器都完成接入、动作、MCP 与验收闭环。
- 接入体验沿用 Provider/官方真实提供的引导、字段与帮助链接；凭据只留在本地。

## 文档原则

- **目标导向**：只描述要建成的产品形态、功能清单、核心链路、实现路线与验收标准。
- **只写目标状态**：不写变更历史、不做事项清单、“之前如何/现在改成什么”。
- **从核心目标展开**：核心目标 → 功能清单 → 核心链路 → 实现路线 → 验收。
- 设计变化时直接改写目标文档，保持文档与目标一致；旧内容不保留。
- 文档入口与阅读顺序见 [docs/README.md](docs/README.md)。

## 工作原则

1. **核心链路对标 OpenConnector**：MCP、`/v1`、连接/凭据/OAuth/自定义 MCP、动作发现与执行沿用其已验证的实现与契约；最小运行时只做本地壳、接入体验、控制台与产品边界（鉴权、回环、越界路径、转发）。
2. **连接器包复用优先**：Provider 代码不改写；只在包入口、元数据、引导、扫码、裁剪等边界做最小适配；偏差记录在 `connector.json` 的 `providerReference` 与验收记录。
3. **人工分发导入**：仓库内置可选包、本机目录、zip 安装、资源包导出（已安装/随包 custom entry）、包独立版本号、随包重新安装同步、启用/禁用/卸载、包自带依赖、重建 runtime 时刷新本地模块缓存贯穿实现与验收；包内容变化必须递增 `connector.json` 的 `version`，由 `scripts/check-package-versions.mjs`（`npm run verify` 的前置检查）守护；单个启用包加载失败不阻断启动，失败包保持可查看、可导出、可禁用/卸载与可恢复。
4. **MCP 工具面**：`list_apps`、`list_connections`、`search_actions`、`get_action_guide`、`execute_action`；工具名、描述、schema、结果与错误语义沿用 OpenConnector；默认连接可在已接入连接中指定，省略 `connectionName` 时使用它；也可通过 `connectionName` 选择命名连接；停用的连接不出现在 MCP 列表/动作可用性/执行中。
5. **可用性向 OpenConnector 学习**：字段引导、官网/帮助链接、OAuth/扫码/手动回退、校验/未验证、状态与错误提示、动作调试对齐其已验证流程；并执行 [连接器接入实施标准](docs/connector-onboarding-standard.md)。
6. **运行时组成最小**：只包含 [技术设计](docs/technical-design.md) 第 3 节的目标能力；新增能力需属于核心链路与接入体验。
7. **本地与安全默认**：只监听回环；单一本地 Token；同一连接器支持多个命名连接并可指定默认连接；凭据本地加密保存、不回显、不写日志；错误与验收证据脱敏；最小披露。
8. **只保留当前版本**：直接更新/重置代码与文档，不写兼容层，不保留历史实现。
9. **依赖审计**：新增依赖前说明用途、替代方案与体积代价；Provider 按需打包，不带入全量 Provider 生态；运行时只用 SQLite，不引入 PostgreSQL/`pg` 等目标外依赖。
10. **验证与复核**：真实 MCP 客户端、原生基线对照、人工分发回归、无头 UI 检查；实现与最终验证分开复核（可用 code-review 技能）。
11. **vendored runtime 维护**：`vendor/open-connector/` 来源固定为 `@oomol-lab/open-connector@1.12.1`；KEEP Provider 文件与上游逐字节一致（`UPSTREAM.md` SHA-256 清单）；运行时模块修改、清理与依赖变更登记在 `UPSTREAM.md` 修改记录，并保持 `npm test` 与裁剪幂等通过。

## MCP 实现标准

任何自研或适配的 MCP 实现必须遵循 MCP 规范，不能只以某个客户端能跑通为准：

- `tools/call` 只使用规范结果字段（`content`、`structuredContent`、`isError`、`_meta`）；`content` 是 content block 数组。
- `structuredContent` 如提供必须是 JSON 对象（record），不得是数组或原始值；数组结果放入对象字段（如 `data`），`content` 文本与之一致。
- 严格遵守 initialize/协议版本、工具 schema、错误码与传输语义；不添加非标准顶层字段、客户端专用绕过或针对单一客户端的特殊分支。
- 严格客户端（如 WorkBuddy Private Executor）按规范拒绝数组型 `structuredContent` 并报 `-32603`；这视为实现缺陷，不能归为客户端兼容问题。
- 自动化测试必须覆盖工具结果的 `structuredContent` 类型；工具面变更同步 `docs/technical-design.md`、`docs/core-chain-checklist.md` 与 `test/mcp-client.test.js`/`test/agent.test.js`。

## 改动流程

1. 判断改动属于：核心链路、运行时/依赖、Provider 包与人工分发、接入体验、控制台、文档。
2. **契约先行**：改 MCP 工具、HTTP API、连接/包格式或产品行为时，先更新 [功能设计](docs/functional-design.md)、[技术设计](docs/technical-design.md) 或 [实施计划](docs/implementation-plan.md)，再写测试与实现。
3. **先垂直切片**：每个任务交付可运行、可验收的端到端能力；不以“代码写完”为完成。
4. **独立复核**：集成者复核 diff、依赖与体积、安全边界与文档一致性。
5. **完成定义**：相关测试通过；目标文档同步；依赖与体积有记录；人工验证项明确标注；仓库只保留当前目标实现。

## 导航

| 任务 | 先读 |
| --- | --- |
| 核心目标、功能清单、核心链路、验收 | [docs/functional-design.md](docs/functional-design.md) |
| 运行时组成、核心链路实现、Provider 包、安全 | [docs/technical-design.md](docs/technical-design.md) |
| 当前状态与后续连接器生态目标 | [docs/implementation-plan.md](docs/implementation-plan.md) |
| Provider 包与人工分发 | [docs/connector-packages.md](docs/connector-packages.md) |
| 连接器接入体验标准 | [docs/connector-onboarding-standard.md](docs/connector-onboarding-standard.md) |
| 启动、命令、排障 | [docs/runbook.md](docs/runbook.md) |
| Linux Docker Compose / Windows 托盘发布与安装 | [docs/release.md](docs/release.md) |
| 人工验收环境 | [docs/acceptance-env.md](docs/acceptance-env.md) |
| 7 环节逐项验收与人工验证项 | [docs/core-chain-checklist.md](docs/core-chain-checklist.md) |
| 验收记录、基线与体积/依赖 | [docs/acceptance-record.md](docs/acceptance-record.md)、[docs/reference/openconnector.md](docs/reference/openconnector.md) |
| vendored runtime 来源、修改记录与清理结论 | [vendor/open-connector/UPSTREAM.md](vendor/open-connector/UPSTREAM.md) |
| 上游事实 | [docs/reference/README.md](docs/reference/README.md) |
| 全部文档 | [docs/README.md](docs/README.md) |

## 验收环境隔离

- 开发/自动化验收使用仓库工作区：开发 `data/default`（端口 4310）；自动验收 `data/acceptance`（端口 4515）、`data/acceptance-ui`（端口 4516）。`npm test`、`npm run verify`、`npm run test:ui` 只更新这些开发/自动化环境。
- 人工验收环境使用独立部署，默认位于项目 `tmp/acceptance`（端口 4320、数据 `tmp/acceptance/data`），从提交快照部署，不随开发提交自动更新。
- 生产部署默认端口为 Linux `4330`、Windows `4331`；开发 `4310`、人工验收 `4320`、自动化验收 `4515/4516` 与之区分。
- **运行实例验证**：仓库改动、`npm test` 通过或包文件更新，不代表某个已部署实例已经生效；用户询问实例的 MCP/动作时，以该实例的 `/api/connectors/:service` 或实际 MCP 结果为准。Provider 包更新需在实例重新安装并重建 runtime，`src/`、`public/` 等应用代码变更需重新部署或重启应用进程；实例位置、重装与重启步骤见 [docs/runbook.md](docs/runbook.md)。
- **只读查看与实例变更**：用户只要求访问或查看运行实例时，默认只做只读检查，不重装 Provider 包、不重启应用进程、不更新部署、不修改实例数据；重新安装包、重启服务、部署新代码或修改实例数据需用户明确要求。
- **未明确要求时不得创建、启动、更新或重置人工验收环境**；只有用户明确要求时才执行 `scripts/acceptance-env.sh deploy`、`start`、`reset` 等操作。开发提交、自动测试与浏览器检查不得触碰它。
- 验收证据只写环境、端口、数据目录与命令；不写 Token、凭据或请求/响应正文。

## 命令

开发启动、Token、测试、自动化验收、人工验收环境部署/管理、UI 检查与 Provider 包处理见 [docs/runbook.md](docs/runbook.md) 与 [docs/acceptance-env.md](docs/acceptance-env.md)。

项目 Node 固定为 24.22.1，由 `bash scripts/setup-env.sh` 准备到 `.tools/node24`；`./scripts/run.sh <命令>` 使用项目 Node/npm（项目脚本与 npm 脚本自动使用）。默认安装列表准备项目 Node 与 UI 检查依赖（`tmp/ui-deps` 的 playwright-core），系统运行依赖（curl/git/Docker 等）需已就绪；干净 Ubuntu 22.04 可用 `bash scripts/setup-env.sh --full` 将这些可选系统依赖安装到系统。常用门禁：`./scripts/run.sh npm test`、`ANY_CONNECTORS_NETWORK_TESTS=1 ./scripts/run.sh npm test`、`./scripts/run.sh npm run check:release-version`、`./scripts/run.sh npm run check:packages`、`./scripts/run.sh node scripts/check-docs.mjs`、`./scripts/run.sh node scripts/acceptance.mjs`、`./scripts/run.sh node scripts/ui-check.mjs`、`./scripts/run.sh npm run verify`、`./scripts/run.sh node scripts/measure-runtime.mjs`、`./scripts/run.sh node scripts/baseline.mjs`（首次需联网安装原生依赖）。UI 截图入档：`UI_SCREENSHOT_DIR=docs/acceptance/ui ./scripts/run.sh node scripts/ui-check.mjs`；自动化数量、UI 检查组数与截图清单以 [docs/acceptance-record.md](docs/acceptance-record.md) 与 [docs/acceptance/ui/README.md](docs/acceptance/ui/README.md) 为准，自动化结果与人工项登记到 [docs/acceptance-record.md](docs/acceptance-record.md) 与 [docs/core-chain-checklist.md](docs/core-chain-checklist.md)。

## 约定

- 文档与提交信息用中文；代码标识符与对外协议字段用英文。
- 代码路径、Provider 包使用当前命名。
- 复用 OpenConnector 代码/Provider 时保留其许可证与 NOTICE；本地自用，不提供托管服务。
- 实验性内容放入被忽略的 `tmp/`；新增文件属于当前目标。
- 问题与任务使用本地 issue tracker：[docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)；triage 标签：[docs/agents/triage-labels.md](docs/agents/triage-labels.md)。
