# 最小运行时重建实施计划

> 本计划只针对当前新版目标；仓库从当前文档开始。
> 基线文档：[README.md](../../README.md)、[AGENTS.md](../../AGENTS.md)、[功能设计](../../docs/functional-design.md)、[技术设计](../../docs/technical-design.md)、[决策记录](../../docs/decisions.md)、[Provider 包规范](../../docs/connector-packages.md)。

## 首要原则

**以 OpenConnector 的 Provider 实现作为实施基础参考。** 每个任务中涉及 Provider、鉴权、MCP、动作或执行器的部分，都必须先检查 OpenConnector 现有实现：已有则直接复用；没有的（禅道）以其现有 REST/MCP Provider 包为模板，不建立不兼容的 Provider 框架；任何 Provider/包必须记录参考的 OpenConnector 版本/来源与偏差。该原则优先于本计划中的其他实现选择。

## 目标

以最小功能、最小依赖和最小体积，基于 OpenConnector 的 Provider 运行时重建本地单用户连接器网关：

- Provider 代码直接复用 OpenConnector，保持其兼容格式；
- 不支持本地 stdio；
- 通用远端 MCP、企业微信复用 OpenConnector 现有能力；
- 禅道以本项目自己的 OpenConnector REST Provider 包实现；
- 单用户、单运行时 Token、单连接配置/凭据；
- 不做策略/多 scope/多用户/命名连接/在线市场/审计/runs/触发器/CLI/SDK/完整 OpenConnector 控制台；
- 默认不打包全部 1,783 个 Provider；运行时不使用 Go。

## 环境与前提

- 运行时：Node.js 22.23.4+/24.22.1+/26.12.1+ 或 Bun 1.4.4+；Phase 0 根据实测选择并写入决策。
- 执行 Phase 0 前确认并记录满足要求的 Node/Bun 版本。
- 可访问 npm registry；Docker 仅在对比容器体积/行为时可选使用；
- 不需要 Go 工具链或 Go 版本；
- 真实禅道 21.7.9 环境不一定可用，真实环境验证失败/缺少环境时必须标记，不可伪造。

## 任务图

| ID | 任务 | 依赖 | 主要交付 |
| --- | --- | --- | --- |
| M01 | Phase 0：Provider 运行时与打包验证 | 无 | 运行时/打包/加载结论与实测数据 |
| M02 | 最小运行时与 Provider 包加载 | M01 | 无 Provider 基线、包加载、单连接/单 Token、基础 API |
| M03 | 通用远端 MCP 与企业微信复用 | M02 | 使用 OpenConnector 自定义 MCP/`wecom_mcp`；不重写 MCP 客户端 |
| M04 | Agent 接口（4 元工具 + `/v1` + OpenAPI） | M02 | MCP/HTTP 等价接口与鉴权 |
| M05 | 禅道 OpenConnector REST Provider | M02 | `zentao` Provider 包、假 REST 测试 |
| M06 | 设置、备份/恢复与最小日志 | M02 | 单 Token 生命周期、备份/恢复/重置、脱敏日志 |
| M07 | 三页原生控制台 | M03、M04、M05、M06 | 连接器/Agent 接入/设置，动作调试，包管理 |
| M08 | 打包、隔离验收环境与资源基线 | M07 | 可复现运行/验收命令、独立环境、体积/依赖基线 |
| M09 | 最终验收与复核 | M07、M08 | 全量测试、文档/范围复核、验收记录 |

执行顺序：先完成 M01，再 M02；M03–M06 在 M02 完成后可并行（写作用域不冲突时）；M07 之后才能完成最终 UI；M08/M09 收口。

**当前可执行任务：M01。** 依赖未完成的 ticket 不得开始。

## 全局约束

- **Provider 参考优先**：先查 OpenConnector Provider 实现并记录参考版本/来源；没有现成实现时复用其包结构/helpers；不得自建不兼容 Provider 框架。

- 所有 ticket 遵守 [AGENTS.md](../../AGENTS.md) 的不变量：不引入 Go、本地 stdio、命名连接、多用户/托管、策略/多 scope、在线市场、审计/runs、触发器/CLI/SDK/完整 OpenConnector 控制台。
- Provider 代码不得为接入而改写；需要的适配放在包入口/控制面。改动 provider-facing API 必须先更新决策与设计。
- 单连接：一个连接器一份配置/凭据；不暴露 OpenConnector 的多连接/多账号 API/UI。
- 默认构建不得包含全部 Provider；Base 无 Provider，按需包/裁剪；新增依赖必须记录用途与体积代价。
- 变更需同批更新测试、相关文档与 ticket；不写兼容层。
- 任何自动化/验收命令都必须可复现；无实际执行的检查不得写“通过”。
- 只保留当前版本；使用当前设计/代码/名称。
- 任务改变当前状态/命令时，同批更新 README、AGENTS、runbook、roadmap、acceptance-record 中的对应描述，不让入口文档保留过期的“尚未开始/不可运行”信息。

## 里程碑退出条件

1. **M01**：证明 Provider 能几乎原样复用；锁定运行时/包加载方式，有体积与内存实测；更新设计/决策。
2. **M02–M06**：最小控制面可运行；单 Token/单连接；Provider 包与 OpenConnector 能力接入；禅道 REST Provider 可执行；Agent 接口/设置/日志可用。
3. **M07**：三页控制台完整可用，不出现超范围功能。
4. **M08**：可复现打包与独立验收环境；默认构建无全量 Provider；依赖/体积有记录。
5. **M09**：全量验收通过，文档一致；真实禅道与任何未验证项明确标注。

## 验收证据

- 每个 ticket 写入执行命令、环境、结果、测试数量/覆盖、提交号与偏差。
- 体积/内存以“空载体 vs 加载目标 Provider”对比；不记录凭据或请求/正文。
- 真实禅道人工门单独标注；缺少真实环境不阻塞自动化交付，但不得标记为已验证。
- 最终验收记录写入 [docs/acceptance-record.md](../../docs/acceptance-record.md)。
