# 文档

> 当前最小运行时已实现并验收；产品行为以 [functional-design.md](functional-design.md) 为准，架构以 [technical-design.md](technical-design.md) 为准。

## 核心文档

- [功能设计](functional-design.md) — 当前功能范围、Provider/连接/Agent/UI 行为；
- [技术设计](technical-design.md) — 实际 Node.js 最小控制面、OpenConnector 运行时、Provider 包、Agent 接口与安全边界；
- [Provider 包规范](connector-packages.md) — 已锁定的 `connector.json`、入口、加载与禅道 Provider 约定；
- [连接器接入实施标准](connector-onboarding-standard.md) — Provider 接入体验、官方引导、扫码/OAuth、清单一致性与验收的强制标准；
- [决策记录](decisions.md) — 当前版本决策；
- [路线图](roadmap.md) — 已完成阶段与未验证项；
- [运行手册](runbook.md) — 可用命令、开发/自动化/人工验收环境、恢复与排障；
- [人工验收环境](acceptance-env.md) — 独立部署、端口/数据目录隔离、快照部署与明确操作规则；
- [验收记录](acceptance-record.md) — 自动化结果、证据、限制与未验证项；
- [Phase 0 报告](reports/phase0-provider-runtime.md) — 运行时/打包体积与启动内存实测；
- [当前实施计划](../.scratch/minimal-runtime/spec.md) — M01–M09 任务与依赖（均已 resolved）。

## 流程与参考

- [参考资料](reference/README.md) — OpenConnector 运行时事实与禅道 REST 接口参考；
- [Agent 工作指南](../AGENTS.md) — 不变量、改动流程与约定；
- [Issue tracker](agents/issue-tracker.md) — 本地 Markdown 任务约定；
- [Triage 标签](agents/triage-labels.md) — 任务状态标签；

## 当前外部验证缺口

- 真实企业微信 MCP URL、权限与授权到期；
- 真实禅道 21.7.9 字段、分页、权限与 Token TTL；
- 真实 GitHub OAuth 授权流程（仅加载/动作目录/鉴权声明已验证）；
- 其他目标平台上的发行与浏览器验证。

以上均未在自动化中标记为通过；详细状态见 [验收记录](acceptance-record.md)。
