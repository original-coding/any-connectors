# Any Connectors Agent 工作指南

> 项目入口：[README.md](README.md)；产品行为基线：[docs/functional-design.md](docs/functional-design.md)；架构基线：[docs/technical-design.md](docs/technical-design.md)；当前决策：[docs/decisions.md](docs/decisions.md)。
> 当前处于新架构起点：旧 Go 实现、旧资源包/契约、旧 ticket 与历史设计已删除，产品代码尚未开始。

## 首要原则

**以 OpenConnector 的 Provider 实现作为实施基础参考。** 任何 Provider、鉴权、MCP、动作或执行器相关设计与实现，先检查 OpenConnector 现有实现并以其为基准：

- OpenConnector 已有的 Provider 直接复用，不改写、不迁移到旧格式；
- 需要自定义的 Provider（禅道）以 OpenConnector 现有 REST Provider 包（definition/actions/executors/provider-facing helpers）为模板，不自建另一套 Provider 框架；
- 不引入与 OpenConnector Provider 格式、执行语义或 provider-facing API 不兼容的实现；
- 每个 Provider 变更记录参考的 OpenConnector 版本/来源与任何偏差；
- 只有 OpenConnector 没有相应能力且经过明确决策时，才通过薄适配或新 Provider 实现。

## 不变量

1. **本地单用户**：只在本机回环使用；不引入远程访问、多客户端、多用户、多租户、托管服务。一个本地运行时 Token。
2. **Provider 复用优先**：直接使用 OpenConnector Provider 的定义/执行器与其 provider-facing runtime API；不迁移到旧的 JSON/E1 资源包格式，不重写 OpenConnector 已提供且满足需求的 Provider。
3. **不支持本地 stdio**：不捆绑、不拉起本地 MCP 子进程；不使用 `zentao-mcp`；仅使用 OpenConnector Provider、远端 MCP/自定义 MCP 服务与必要的 REST 执行器。
4. **最少功能**：不做运行时 Token 多 scope/授权分层、策略/动作拦截、命名连接/多账号、在线市场/远程目录、审计/runs、触发器/Webhook、CLI/SDK、完整 OpenConnector 控制台。Provider 必需的 OAuth 协议 scope 保留。
5. **单连接**：一个连接器一份配置/凭据；不提供命名连接、多账号或多实例切换。
6. **最小依赖与体积**：默认构建不包含全部 1,783 个 Provider；按需打包/加载 Provider 及其依赖；不引入未使用的 OpenConnector 能力；具体体积/内存目标在 Phase 0 实测后写入。
7. **只保留当前版本**：不保留历史设计、旧代码、旧契约或兼容层；破坏性变化直接重置/重建并更新文档。
8. **最小披露**：日志、错误与验收证据不出现凭据、请求/响应正文或未脱敏敏感数据；只保留最小运行日志，不做审计库。

## 当前 Provider 策略

| 目标 | 当前实现方向 |
| --- | --- |
| GitHub 等 OpenConnector 内置 REST/MCP Provider | 直接原样复用 |
| 通用远端 MCP | OpenConnector 自定义 MCP 服务或对应 MCP Provider |
| 企业微信 | OpenConnector `wecom_mcp` 或自定义 MCP 服务；二维码/到期/双 upstream/直出工具名等增强默认不做，如保留只做最小控制面/UI 包装 |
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

## 改动流程

1. 先判断改动属于：功能边界、Provider 兼容、运行时/依赖、Provider 包、UI、Agent 接口或文档。
2. **契约先行**：改 Provider 包装/加载协议、Agent 工具、HTTP API 或数据/备份格式时，先更新技术设计与决策，再写测试和实现。
3. **Provider 代码兼容优先**：不为了接入而改写 OpenConnector Provider；需要适配时在包入口/控制面做薄包装。改造 Provider-facing API 需要单独决策。
4. **先垂直切片**：每个任务交付可运行、可验收的端到端能力；不以“代码写完”为完成。
5. **独立复核**：实现与最终验证不放在同一上下文；集成者复核 diff、依赖与体积、安全边界和文档一致性。
6. **不留旧版本**：不写兼容分支；过期设计、代码与 ticket 直接删除，只保留当前版本。
7. **依赖审计**：新增任何依赖前说明用途、替代方案与体积代价；不允许为一个动作带入整套 Provider 生态。

**完成定义**：相关测试通过；功能/技术/运维文档同步；依赖与体积有记录；未验证项明确标注；不引入超范围功能或历史兼容。

## 命令

当前没有可运行的产品命令。Phase 0 只做最小运行时验证；Phase 1 开始后再在 `docs/runbook.md` 固化开发、构建、测试与隔离验收命令。不要恢复旧 Go 命令或旧脚本。

## 约定

- 文档与提交信息用中文；代码标识符与对外协议字段用英文。
- 安全默认：只监听本地回环；凭据由 OpenConnector 运行时的最小存储能力或本地加密文件管理，不回显、不写日志。
- 代码路径、Provider 包和提交信息不保留旧实现名称（如旧资源包/E1/`zentao-mcp`）。
- 复用 OpenConnector 代码/Provider 时保留其许可证与 NOTICE；本地自用不得扩展为其托管服务。
- 新增文件应属于当前目标；不确定时先放进 Phase 0 验证，不要提前固化。

## Agent skills

- 问题与任务使用本地 issue tracker，见 [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)。
- triage 标签见 [docs/agents/triage-labels.md](docs/agents/triage-labels.md)。
