# T08 验收、文档与交付

> Status: ready-for-agent
> Slice: 验收收口
> Blocked by: T03、T04、T05、T06、T07
> Write scope: `docs/**`（除 T05 已建的 `docs/core-chain-checklist.md` 可补充）、`README.md`、`AGENTS.md`、`scripts/**`（验收/检查脚本）、`test/**`（仅补齐验收缺口）、`.scratch/minimal-runtime/**`、必要的最小修复。不引入新功能；不修改 Provider 行为。

## 目标

对新架构做最终验收与文档收口：全量自动化、真实 MCP 客户端端到端、原生基线对照、范围/边界核对、Provider 包回归、体积/依赖记录、无头 UI 检查；验收记录与目标文档一致；仓库只保留当前目标实现与文档，为独立 code-review 做好准备。

## 输入与上下文

- [实施计划](../../../docs/implementation-plan.md) T8；[功能设计](../../../docs/functional-design.md) 第 5 节验收标准；[技术设计](../../../docs/technical-design.md) 7；[运行手册](../../../docs/runbook.md)；[人工验收环境](../../../docs/acceptance-env.md)。
- [T01 基线对照](../baseline-comparison.md) 与 `test/fixtures/native-baseline-1.12.1.json`；T03–T07 的测试、`docs/core-chain-checklist.md`、`vendor/open-connector/UPSTREAM.md`、T05/T07 UI 检查与截图。
- Node 用 `.tools/node24/bin/node`（v24.22.1）；环境为 Linux x86_64。自动化验收只用 `data/acceptance*` 与假服务；**不得**创建/启动/更新/重置 `tmp/acceptance` 人工验收环境。

## 必须交付

1. **全量验收执行**（记录命令、环境、结果；证据脱敏）：
   - `npm test`；`ANY_CONNECTORS_NETWORK_TESTS=1 npm test`（Hacker News 外网可用的真实执行；不可用则如实记录跳过/失败原因，不伪造）。
   - 真实 MCP 客户端端到端（覆盖 `initialize → tools/list → list_apps → search_actions → get_action_guide → execute_action` 成功/失败）与 `/v1` 等价；与 T01 基线对照 diff（工具 5→4、参数/结果/路由差异逐项核对，除目标适配外无意外偏差）。
   - `npm run verify`（自动化测试 + 文档/ticket 链接检查 + 独立验收环境 + 无头 UI 检查）；`npm run test:ui`；如环境缺失明确记录。
   - Provider 包回归：内置/目录/zip、启停/卸载/重建、自带依赖、禅道假 REST、企业微信扫码（假服务）；范围与边界核对（禁用路由/工具/文档不出现，单 Token/单连接/无审计/凭据脱敏）。
   - 体积/依赖记录：`scripts/measure-runtime.mjs` 结果、vendor 大小、依赖数量/体积、启动内存；写入验收记录或文档。
2. **目标文档同步**（目标导向，不写变更历史；只保留当前版本）：
   - `README.md`、`AGENTS.md`、`docs/README.md`、`docs/functional-design.md`、`docs/technical-design.md`、`docs/implementation-plan.md`、`docs/runbook.md`、`docs/connector-packages.md`、`docs/acceptance-env.md`、`docs/reference/README.md`、`docs/reference/openconnector.md`；检查与实际实现一致：vendored 路径、4 工具名、访问链路（runtime 原生转发）、单连接/无审计、动作指南 `/api/actions/:actionId/agent.md`、Agent 页 4 工具、包来源/偏差、验收命令、`docs/core-chain-checklist.md` 入口、验收记录入口、文档链接无断链。
   - 新增 `docs/acceptance-record.md`：环境、命令、结果、证据（不写 Token/凭据/请求响应正文）、与 T01 基线对照、范围核对、人工验证项（真实 GitHub OAuth、真实企业微信扫码与 MCP URL、真实禅道 21.7.9：有环境则记录步骤与结果，无环境明确“未验证”）。引用 `docs/core-chain-checklist.md`、`UPSTREAM.md`、UI 截图。
   - 保持 `AGENTS.md`/README 中命令与目录准确；不把临时/历史内容写进产品文档。
3. **仓库收敛与检查**：
   - 检查 `git status`/`git diff`：只含当前目标实现、依赖、测试与文档；无遗留自写访问层、无 T01 前旧契约引用、无 `tmp/`/凭据/调试文件被提交；`vendor/open-connector/UPSTREAM.md` 修改记录完整；LICENSE/NOTICE 保留。
   - `.scratch/minimal-runtime/issues/`：T01–T07 均 `Status: resolved` 且有 Resolution；本 ticket 收口。
   - `node scripts/check-docs.mjs` 通过（覆盖 `.scratch` 链接）；`docs` 中无断链；无过期命令/端口/路径。
   - 清理：`data/` 下自动化数据、`.worktrees` 清理由 lead 收尾；本 ticket 不改人工验收环境。
4. **独立复核准备**：T08 完成后由 lead 在集成分支触发 `code-review`（Standards/Spec 两轴）；发现的问题由后续 fresh implementer 修复并在验收记录/Resolution 中补充；T08 不自行宣称独立复核已完成。

## 验收

- 满足 [功能设计](../../../docs/functional-design.md) 第 5 节验收标准，或对每项给出真实状态与证据；人工验证项未伪造。
- `npm run verify` 通过（或逐项记录失败/跳过原因）；真实 MCP 客户端、`/v1`、基线与范围核对通过。
- 目标文档与实现一致、无过期信息；验收记录完整脱敏；仓库收敛到当前目标实现。

## Resolution

（完成后填写：提交号、命令、结果、验收记录链接、文档同步清单、未验证项、待 code-review 项。）
