# Any Connectors

> 本地单用户连接器网关：在本地接入、配置、启用外部 Provider，并让 Agent 通过本地 MCP 入口按需发现和执行动作。新架构直接复用 OpenConnector 的 Provider 运行时与 Provider 能力；不再保留 Go 网关。

**当前状态：新架构起点。** 旧 Go 网关、旧资源包/契约、历史设计、旧 ticket 与运行脚本已删除；本仓库现在只有新方向文档和上游参考，产品代码从零开始。当前没有可运行命令，下一步是 Phase 0 最小运行时验证。

开发与 agent 入口：[AGENTS.md](AGENTS.md)；文档入口：[docs/README.md](docs/README.md)。

## 目标

- 本地单用户、本地回环、一个控制台、一个本地运行时 Token；
- 以**最小功能、最小依赖、最小体积**满足接入 Agent 的需求；
- 复用 OpenConnector 的 Provider 定义/执行器、MCP Provider、自定义 MCP 服务和 Provider 运行时兼容边界；
- 一个连接器一份配置/凭据；Agent 不直接接触上游凭据；
- Provider 包人工分发，不做在线市场、远程目录或托管服务。

## 当前功能边界

**保留**

- OpenConnector 内置的 REST Provider（如 GitHub）与 MCP Provider（企业微信 `wecom_mcp`、其他 `*_mcp`）；
- 通用远端 MCP：使用 OpenConnector 自定义 MCP 服务或对应 Provider；
- 禅道：我们自己的 OpenConnector REST Provider 包，只读，使用禅道 URL + 手动 token；
- 单运行时 Token、单连接配置、按需 Provider 包/裁剪构建；
- Agent MCP 4 个发现式元工具、本地 HTTP `/v1` 与 OpenAPI；
- 三页原生控制台；设置、备份/恢复/重置、最小脱敏运行日志；
- 独立本地验收环境。

**不保留**

- 本地 stdio MCP，以及任何本地 MCP 子进程/`zentao-mcp` 可执行文件；
- Go 网关、旧 JSON/E1 资源包格式、旧契约、旧兼容层；
- 运行时 Token 多 scope/授权分层、策略/动作拦截、多用户/多租户、JWT、PostgreSQL；
- 命名连接、多账号、多实例连接切换；
- 在线市场、远程目录、OOMOL Key、托管 OAuth、远程/多客户端访问；
- 审计、`runs` 记录、可回放运行记录、触发器/Webhook、CLI/SDK、完整 OpenConnector Web 控制台。

## 技术方向

- **实施首位原则：以 OpenConnector Provider 实现为基础参考**——已有 Provider 直接复用；没有的（禅道）以其 REST Provider 包为模板；不另建不兼容的 Provider 框架；每个 Provider 变更记录参考来源与偏差。
- 运行时：Node.js（22.23.4+/24.22.1+/26.12.1+）或 Bun（1.4.4+），最终发行形态由 Phase 0 的体积和加载验证决定；**不再使用 Go**。
- Provider 基座：OpenConnector headless runtime 的 Provider 能力与 provider-facing API；不把 Provider 迁移到旧格式。
- Provider 包：OpenConnector 兼容 Provider 模块 + 最小包装元数据；默认构建不包含全部 1,783 个 Provider，只包含/加载需要的 Provider 与依赖。
- 单进程最小控制面负责本地单用户、单 Token、单连接、UI、设置/备份/日志和 Agent 接口；不引入 OpenConnector 的策略、多用户、市场、审计等能力。
- 具体运行时裁剪方式（官方 headless runtime / 最小 Provider 核心）、打包格式和自定义 Provider 加载方式在 Phase 0 验证后锁定。

## 文档

- [功能设计](docs/functional-design.md) — 当前功能范围与行为基线；
- [技术设计](docs/technical-design.md) — 新架构、运行时、Provider 包与接口边界；
- [Provider 包规范](docs/connector-packages.md) — OpenConnector 兼容 Provider 包的当前实现标准；
- [决策记录](docs/decisions.md) — 当前版本决策（不含历史决策）；
- [路线图](docs/roadmap.md) — 从 Phase 0 开始的实施顺序；
- [运行手册](docs/runbook.md) — 当前状态与后续命令入口；
- [验收记录](docs/acceptance-record.md) — 新架构验收记录（当前为空）；
- [当前实施计划](.scratch/minimal-runtime/spec.md) — M01–M09 待实施任务与依赖。
- [参考资料](docs/reference/README.md) — OpenConnector 运行时与禅道 API 事实。
