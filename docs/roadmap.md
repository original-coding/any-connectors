# 路线图

> 当前 M01–M09 已实现并关闭；任务卡、依赖与验收要求见 [.scratch/minimal-runtime/spec.md](../.scratch/minimal-runtime/spec.md)。实现/验收证据见 [acceptance-record.md](acceptance-record.md)。

## Phase 0：Provider 运行时与打包验证 — 已完成

- 使用 Node.js 24.22.1 + `@oomol-lab/open-connector@1.12.1`；
- 未修改的 Hacker News/GitHub Provider 可执行/加载；
- 自定义 Provider 通过 `customProviders`，远端 MCP 通过自定义 MCP 服务；
- 默认构建裁剪 Provider 代码与目录；
- 体积/内存与结论见 [Phase 0 报告](reports/phase0-provider-runtime.md)。

## Phase 1：最小控制面 — 已完成

- 本地回环 HTTP 服务、单一运行时 Token、管理面鉴权；
- 单连接、凭据校验与保存、Provider 包安装/启用/禁用/卸载；
- SQLite/主密钥、设置、备份/恢复/重置、最小脱敏日志；
- Agent 4 元工具、`/v1` 与 OpenAPI；
- 不引入策略、多用户、市场、审计、命名连接、本地 stdio。

## Phase 2：禅道 REST Provider — 已完成（假服务）/ 真实环境未验证

- `packages/zentao` 为 OpenConnector 兼容包，10 个只读动作；
- 假 REST 覆盖 v2+v1、分页/错误/凭据校验；
- 真实禅道 21.7.9 字段、权限、Token TTL 仍为人工门。

## Phase 3：三页原生控制台 — 已完成

- 连接器、Agent 接入、设置三页；OpenConnector 风格卡片、筛选、详情、动作调试；
- 不展示/实现策略、市场、审计/runs、命名连接或完整 OpenConnector 页面。

## Phase 4：打包、隐私与隔离验收 — 已完成

- 运行/验收命令见 [runbook.md](runbook.md)；
- 独立验收端口/数据目录/进程；
- 依赖与体积记录、日志脱敏、备份/恢复/重置；
- 未验证项明确记录。

## Phase 5：验收与发布准备 — 已完成（真实外部环境除外）

- 自动化验收、无头 UI 检查、Provider 包安装/移除、备份恢复与重置；
- 真实企业微信/禅道/GitHub OAuth 人工验证仍待环境；
- 独立复核与范围检查结果见 [acceptance-record.md](acceptance-record.md)。
