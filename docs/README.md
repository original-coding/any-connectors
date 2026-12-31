# 文档

> 文档以目标为导向：只描述要建成的产品形态、功能清单、实现路线与验收标准。
> 阅读顺序：核心目标 → 功能清单 → 技术方案 → 实现路线 → 运维与验收。

## 核心文档

- [功能设计](functional-design.md) — 核心目标、功能清单、核心链路与验收标准；
- [技术设计](technical-design.md) — 运行时组成、核心链路实现、Provider 包与安全边界；
- [实施计划](implementation-plan.md) — 当前基线、后续连接器生态目标、真实环境验证与发布收口；
- [Provider 包规范](connector-packages.md) — 包形态、人工分发、加载规则与 GitLab/禅道 Provider；
- [连接器接入实施标准](connector-onboarding-standard.md) — 接入体验、官方引导、扫码/OAuth 与清单一致性的强制标准。

## 运维与验收

- [运行手册](runbook.md) — 启动、配置、命令、Provider 包导入、Agent 接入与排障；
- [发布流程](release.md) — Linux Docker Compose 与 Windows 托盘发布、安装、升级与回滚；
- [人工验收环境](acceptance-env.md) — 独立部署、端口/数据目录隔离与操作规则；
- [核心链路实施与验收清单](core-chain-checklist.md) — 7 环节与接入标准逐项证据、人工验证步骤与 UI 检查；
- [验收记录](acceptance-record.md) — 环境、命令与结果、原生基线对照、范围核对、体积/依赖与人工项状态；
- [UI 验收截图](acceptance/ui/README.md) — 脱敏截图、内容说明与重新生成命令；
- [Agent 工作指南](../AGENTS.md) — 工作原则、改动流程与约定。

## 参考资料

- [参考资料](reference/README.md) — OpenConnector 运行时事实、基线捕获与禅道 REST 接口参考；
- [原生基线对照](reference/baseline-comparison.md) — 原生 1.12.1 捕获事实、5 工具保留、guide 上游形态与 23 路径对照；
- [Issue tracker](agents/issue-tracker.md) — 本地 Markdown 任务约定；
- [Triage 标签](agents/triage-labels.md) — 任务状态标签。

## 文档原则

- 从核心目标展开：核心目标 → 功能清单 → 核心链路 → 实现路线 → 验收标准。
- 只描述目标状态与实现方式；不记录变更历史、否定清单或“改了什么”。
- 设计变化时直接改写目标文档，保持文档与实际一致。
