# 最小运行时目标实施（按新规划）

> 目标文档是唯一事实源：[功能设计](../../docs/functional-design.md)、[技术设计](../../docs/technical-design.md)、[实施计划](../../docs/implementation-plan.md)、[连接器接入实施标准](../../docs/connector-onboarding-standard.md)、[Provider 包规范](../../docs/connector-packages.md)。
> 本 spec 只把实施计划中的 T1–T8 落成可执行任务图；需求、契约与验收标准以目标文档为准。

## 目标

把当前实现收敛到新规划描述的目标形态：

1. 以 `@oomol-lab/open-connector@1.12.1` 为来源，在仓库内维护裁掉非目标组成的 runtime 核心（`vendor/open-connector/`）；Provider 代码复用上游，保持 `@oomol-lab/open-connector/provider` 导出兼容。
2. MCP 恰为 4 个工具：`list_apps`、`search_actions`、`get_action_guide`、`execute_action`；`/v1`、`/openapi.json`、`/mcp/tools` 与工具面一致；单连接默认连接、单本地 Token、无审计执行面。
3. 访问链路只保留 runtime 原生一套实现：最小运行时只做鉴权、回环、越界拒绝与转发；移除自写 MCP / Agent 服务。
4. 接入闭环 7 环节、Provider 包人工分发、企业微信扫码、禅道包、控制台三页与可用性对齐目标文档；目标组成之外的路由、工具、文档条目不可达/不出现。
5. 验收记录、独立复核与仓库收敛完成；人工验证项如实标注。

## 任务图

| ID | 任务 | 依赖 | 交付 |
| --- | --- | --- | --- |
| T01 | 原生基线对照与目标清单 | 无 | 原生 1.12.1 基线样例、4 工具目标对照 |
| T02 | 运行时核心 vendored | T01 | `vendor/open-connector/`、来源/校验和/体积记录 |
| T03 | 运行时组成收敛 | T02 | 4 工具 MCP、单连接、无审计、目标路由与 OpenAPI |
| T04 | 访问链路切换 | T03 | runtime 原生 `/mcp`、`/v1`、`/openapi.json`、`/oauth/callback` 转发；自写访问层退场 |
| T05 | 接入流程与可用性对齐 | T04 | `docs/core-chain-checklist.md`；7 环节与接入标准通过 |
| T06 | Provider 包与人工分发 | T02 | 内置/目录/zip、启停/卸载、重建、禅道/扫码、偏差记录 |
| T07 | 控制台收尾 | T04、T05、T06 | 页面与入口收敛、Agent 页 4 工具、无头 UI 检查与截图 |
| T08 | 验收、文档与交付 | T03–T07 | 全量验证、文档同步、验收记录、独立复核与清理 |
| T09 | 独立复核修复 | T08 | `code-review` Standards/Spec 两轴发现的硬性/功能缺陷与清理项修复 |
| T10 | 单连接化收尾 | T09 | 移除命名连接/连接选择器/连接请求分支，仅保留默认连接 |
| T11 | 存储与 schema 清理 | T10 | 移除上游迁移框架/旧 schema/多连接存储列，改为最小当前 schema |
| T12 | 深度复核清理 | T11 | OAuth 回调集成覆盖、策略残留裁剪、文档计数与注释核对 |

关键路径：`T01 → T02 → T03 → T04 → T05 → T07 → T08 → T09 → T10 → T11 → T12`；`T06` 在 `T02` 后可并行。

## 全局约束

- 遵守 [AGENTS.md](../../AGENTS.md)：只保留当前目标实现；中文文档/提交；凭据不写日志、不回显、验收证据脱敏；不触碰人工验收环境。
- 运行时来源固定 OpenConnector 1.12.1；Provider 文件保持上游原样（记录校验和/差异）；修改 runtime 核心必须记录在 `vendor/open-connector/UPSTREAM.md`。
- 运行时组成以 [技术设计](../../docs/technical-design.md) 第 3 节为准；多连接、策略治理、runs、触发器、市场、代理、文件、MCP resources、入站 OAuth AS 不进入组成，对应路由/工具/文档不出现。
- 每张 ticket 完成即运行相关测试并更新对照清单/checklist；测试使用真实 MCP 客户端或以原生基线为锚点。
- 每张 ticket 在独立 worktree（`.worktrees/TNN`）基于集成分支开工；完成前把集成分支最新提交合入本分支；通过 merger 子代理合入集成分支。
- 集成分支：`feature/minimal-runtime-v2`。Node 使用仓库 `.tools/node24/bin/node`（v24.22.1）。

## 关闭方式

本地 Markdown issue tracker（[约定](../../docs/agents/issue-tracker.md)）：完成时设 `Status: resolved`，追加 `## Resolution`（提交号、命令、结果、证据、偏差/未验证项）。
