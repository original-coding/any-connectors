# M09 最终验收与复核

> Status: resolved
> Slice: Phase 5
> Blocked by: M07、M08
> Write scope: 验收记录、必要文档同步、修复验证发现的问题；不引入新功能。

## 目标

对新架构做最终验收和独立复核，确保只交付当前范围。

## 验收内容

1. 自动化检查：各 ticket 的测试、Provider 未修改复用验证、单连接/单 Token、包安装/启用/禁用/卸载、备份/恢复/重置、日志脱敏、Agent 4 元工具与 `/v1`、UI 关键路径。
2. 范围复核：
   - 不存在 Go 代码/构建、非 OpenConnector Provider 格式、非当前契约/ticket/设计；
   - 不存在本地 stdio、`zentao-mcp`、外部 ZenTao MCP 服务依赖；
   - 不存在策略/多 scope/多用户/命名连接/在线市场/审计/runs/触发器/CLI/SDK/完整 OpenConnector 控制台；
   - 默认构建不包含全量 Provider；依赖/体积符合记录；
   - 复用 OpenConnector 代码/Provider 的许可证/NOTICE 完整。
3. 真实环境人工门：
   - 禅道 21.7.9 真实接口验证：有环境则执行并记录字段/权限/Token 行为；无环境则明确标记未验证；
   - 不能把假 REST/自动化结果写成真实验证通过。
4. 文档一致性：README、AGENTS、功能/技术设计、Provider 包规范、决策、路线图、runbook、验收记录相互一致，无过期信息。
5. 独立复核：使用 code-review 技能或其他独立复核方式检查已实现改动（标准轴与规格轴），修复发现的问题并验证。
6. 验收记录写入 [acceptance-record.md](../../../docs/acceptance-record.md)，含环境、命令、结果、证据、未验证项与提交号。

## 验收

- 所有自动化检查通过（或明确说明未运行/失败原因）；
- 范围复核无超范围/过期实现残留；
- 真实禅道人工门状态真实可信；
- 独立复核问题已处理；
- 文档与代码一致，没有过期设计信息。

## 备注

- 最终验收不引入 M01–M08 之外的新功能；需要的修复在本 ticket 内完成并记录。
- 若存在用户未接受的限制，保留明确记录，不伪造“全部通过”。

## Resolution

- 自动化：19 个用例通过；`ANY_CONNECTORS_NETWORK_TESTS=1` 下 Hacker News 外网执行通过；`npm run verify` 与 `npm run test:ui` 通过（见验收记录）。
- 范围复核：无 Go、本地 stdio、`zentao-mcp`、策略/多 scope/多用户/命名连接/市场/审计/runs/触发器/CLI/SDK；默认 Provider 集为空；OpenConnector LICENSE/NOTICE 保留在依赖包内。
- 独立复核：Standards/Spec 两个全新上下文 subagent 审查 `main...HEAD`，发现并修复：验收记录缺失、包清单双向校验、zip 绝对路径、host 配置重复、Token 轮换被环境变量覆盖、恢复 token 交接与跨文件系统移动、MCP test 入口、UI 确认按钮禁用、UI 测试覆盖。修复提交 `08589fe`。
- 真实禅道 21.7.9、真实企业微信 URL/权限/到期、真实 GitHub OAuth 未验证；验收记录明确标注，未伪造通过。
- 验收记录：[docs/acceptance-record.md](../../../docs/acceptance-record.md)。

## 代码审查后补充

- 代码审查后按人工确认完成 bug 修复、guide schema、凭据校验标识、OAuth 本地配置与授权入口、回环/局域网策略、依赖限制等处理；最新验收记录见 `docs/acceptance-record.md`。
