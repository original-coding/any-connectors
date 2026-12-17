# 文档

> 当前新架构起点；旧实现文档已删除。产品行为以 [functional-design.md](functional-design.md) 为准，架构以 [technical-design.md](technical-design.md) 为准。

## 核心文档

- [功能设计](functional-design.md) — 当前功能范围、Provider/连接/Agent/UI 行为；
- [技术设计](technical-design.md) — Node/Bun 最小控制面、OpenConnector Provider 运行时、Agent 接口与安全边界；
- [Provider 包规范](connector-packages.md) — OpenConnector 兼容 Provider 包形态、加载与禅道 Provider 约定；
- [决策记录](decisions.md) — 当前版本决策（不保留历史决策）；
- [路线图](roadmap.md) — Phase 0 起的实施顺序；
- [运行手册](runbook.md) — 当前状态与后续命令入口；
- [验收记录](acceptance-record.md) — 当前架构验收结果（当前为空）；
- [当前实施计划](../.scratch/minimal-runtime/spec.md) — M01–M09 待实施任务、依赖与验收要求。

## 流程与参考

- [参考资料](reference/README.md) — OpenConnector 运行时事实与禅道 REST 接口参考；
- [Agent 工作指南](../AGENTS.md) — 不变量、改动流程与约定；
- [Issue tracker](agents/issue-tracker.md) — 本地 Markdown 任务约定；
- [Triage 标签](agents/triage-labels.md) — 任务状态标签；

> 当前没有可执行的产品命令；Phase 0 的命令和结果会写入 [runbook.md](runbook.md) 与 [acceptance-record.md](acceptance-record.md)。
