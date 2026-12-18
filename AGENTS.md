# Any Connectors Agent 工作指南

> 项目入口：[README.md](README.md)；产品行为基线：[docs/functional-design.md](docs/functional-design.md)；架构基线：[docs/technical-design.md](docs/technical-design.md)；当前决策：[docs/decisions.md](docs/decisions.md)。
> 当前最小运行时（M01–M09）已实现；命令见 [docs/runbook.md](docs/runbook.md)，验收状态见 [docs/acceptance-record.md](docs/acceptance-record.md)。

## 首要原则

**以 OpenConnector 的 Provider 实现作为实施基础参考。** 任何 Provider、鉴权、MCP、动作或执行器相关设计与实现，先检查 OpenConnector 现有实现并以其为基准：

- OpenConnector 已有的 Provider 直接复用，不改写，保持其兼容格式；
- 需要自定义的 Provider（禅道）以 OpenConnector 现有 REST Provider 包（definition/actions/executors/provider-facing helpers）为模板，不自建另一套 Provider 框架；
- 不引入与 OpenConnector Provider 格式、执行语义或 provider-facing API 不兼容的实现；
- 每个 Provider 变更记录参考的 OpenConnector 版本/来源与任何偏差；
- 只有 OpenConnector 没有相应能力且经过明确决策时，才通过薄适配或新 Provider 实现。

## 不变量

1. **本地单用户**：只在本机回环使用；不引入远程访问、多客户端、多用户、多租户、托管服务。一个本地运行时 Token。
2. **Provider 复用优先**：直接使用 OpenConnector Provider 的定义/执行器与其 provider-facing runtime API；Provider 包只使用 OpenConnector 兼容格式，不重写 OpenConnector 已提供且满足需求的 Provider。
3. **不支持本地 stdio**：不捆绑、不拉起本地 MCP 子进程；不使用 `zentao-mcp`；仅使用 OpenConnector Provider、远端 MCP/自定义 MCP 服务与必要的 REST 执行器。
4. **最少功能**：不做运行时 Token 多 scope/授权分层、策略/动作拦截、命名连接/多账号、在线市场/远程目录、审计/runs、触发器/Webhook、CLI/SDK、完整 OpenConnector 控制台。Provider 必需的 OAuth 协议 scope 保留。
5. **单连接**：一个连接器一份配置/凭据；不提供命名连接、多账号或多实例切换。
6. **最小依赖与体积**：默认构建不包含全部 1,783 个 Provider；按需打包/加载 Provider 及其依赖；不引入未使用的 OpenConnector 能力；体积/内存基线见 [Phase 0 报告](docs/reports/phase0-provider-runtime.md) 与 [验收记录](docs/acceptance-record.md)。
7. **只保留当前版本**：当前版本只使用当前设计与实现；变更直接更新/重置，不维护兼容层。
8. **最小披露**：日志、错误与验收证据不出现凭据、请求/响应正文或未脱敏敏感数据；只保留最小运行日志，不做审计库。

## 当前 Provider 策略

| 目标 | 当前实现方向 |
| --- | --- |
| GitHub 等 OpenConnector 内置 REST/MCP Provider | 直接原样复用 |
| 通用远端 MCP | OpenConnector 自定义 MCP 服务或对应 MCP Provider |
| 企业微信 | OpenConnector `wecom_bot`（机器人，保留本地扫码创建与控制面一次性凭据保存）、`wecom_mcp` 或自定义 MCP 服务；双 upstream/直出工具名等剩余增强默认不做，如保留只做最小控制面/UI 包装 |
| 禅道 | 本项目自己的 OpenConnector REST Provider 包；只读；禅道 URL + 手动 token；不依赖外部 ZenTao MCP 服务 |
| 本地 stdio MCP | 不支持 |

## 导航

| 任务 | 先读 |
| --- | --- |
| 功能范围、状态、UI/Agent 行为 | [docs/functional-design.md](docs/functional-design.md) |
| 新架构、运行时、Provider 包、接口 | [docs/technical-design.md](docs/technical-design.md) |
| 当前实现决策 | [docs/decisions.md](docs/decisions.md) |
| Provider 包与加载 | [docs/connector-packages.md](docs/connector-packages.md) |
| 实施顺序 | [docs/roadmap.md](docs/roadmap.md) |
| 当前可执行命令与限制 | [docs/runbook.md](docs/runbook.md) |
| 上游事实 | [docs/reference/README.md](docs/reference/README.md) |
| 当前实施计划 | [.scratch/minimal-runtime/spec.md](.scratch/minimal-runtime/spec.md) |
| 全部文档 | [docs/README.md](docs/README.md) |

## 连接器接入基线

- 连接器的接入引导是产品基础能力，不得因“最小版本”直接删除：官方/本地化名称、描述、官网、鉴权方式、字段说明、官方文档/帮助链接、可用的扫码/OAuth/授权入口、连接测试和动作发现都要保留。
- 官方 Provider 已有、或官方客户端已提供且能通过控制面薄包装实现的扫码/授权流程应尽量保留；只有技术上不可行时才降级，并保留手动回退、记录原因；不得直接写“不支持”。
- 扫码等授权获取不得通过启动本地 CLI/MCP 子进程实现；控制面直接调用远端服务，一次性读取凭据并保存，Secret 不返回浏览器、不写日志。
- 测试必须覆盖官网/帮助/字段链接和扫码入口；Provider 支持清单变化时同步 `packages/*`、`scripts/prune-runtime.mjs` 裁剪列表与测试。

## 改动流程

1. 先判断改动属于：功能边界、Provider 兼容、运行时/依赖、Provider 包、UI、Agent 接口或文档。
2. **契约先行**：改 Provider 包装/加载协议、Agent 工具、HTTP API 或数据/备份格式时，先更新技术设计与决策，再写测试和实现。
3. **Provider 代码兼容优先**：不为了接入而改写 OpenConnector Provider；需要适配时在包入口/控制面做薄包装。改造 Provider-facing API 需要单独决策。
4. **先垂直切片**：每个任务交付可运行、可验收的端到端能力；不以“代码写完”为完成。
5. **独立复核**：实现与最终验证不放在同一上下文；集成者复核 diff、依赖与体积、安全边界和文档一致性。
6. **只保留当前版本**：不写兼容分支；被替代的设计、代码与 ticket 直接删除，只保留当前版本。
7. **依赖审计**：新增任何依赖前说明用途、替代方案与体积代价；不允许为一个动作带入整套 Provider 生态。

**完成定义**：相关测试通过；功能/技术/运维文档同步；依赖与体积有记录；未验证项明确标注；不引入超范围功能或兼容层。

## 验收环境隔离

- 开发/自动化验收使用仓库工作区：开发 `data/default`（端口 4310）；自动验收 `data/acceptance`（端口 4515）、`data/acceptance-ui`（端口 4516）。`npm test`、`npm run verify`、`npm run test:ui` 只更新这些开发/自动化环境。
- 人工验收环境使用独立部署，默认位于项目 `tmp/acceptance`（端口 4320、数据 `tmp/acceptance/data`），从提交快照部署，不随开发提交自动更新。
- **未明确要求时不得创建、启动、更新或重置人工验收环境**；只有用户明确要求时才执行 `scripts/acceptance-env.sh deploy`、`start`、`reset` 等操作。开发提交、自动测试与浏览器检查不得触碰它。

## 命令

当前可运行命令（开发启动、Token、测试、自动化验收、人工验收环境部署/管理、UI 检查、运行时裁剪）见 [docs/runbook.md](docs/runbook.md) 与 [docs/acceptance-env.md](docs/acceptance-env.md)。

## 约定

- 文档与提交信息用中文；代码标识符与对外协议字段用英文。
- 安全默认：只监听本地回环；凭据由 OpenConnector 运行时的最小存储能力或本地加密文件管理，不回显、不写日志。
- 代码路径、Provider 包和提交信息使用当前命名，不混入 Go/E1/`zentao-mcp` 等非当前实现名称。
- 复用 OpenConnector 代码/Provider 时保留其许可证与 NOTICE；本地自用不得扩展为其托管服务。
- 新增文件应属于当前目标；实验性内容放入被忽略的 `tmp/`，不要提前固化为产品功能。

## Agent skills

- 问题与任务使用本地 issue tracker，见 [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)。
- triage 标签见 [docs/agents/triage-labels.md](docs/agents/triage-labels.md)。
