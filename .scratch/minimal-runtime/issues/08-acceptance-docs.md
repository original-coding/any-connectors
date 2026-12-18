# T08 验收、文档与交付

> Status: resolved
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

- 状态：已完成并验证（2026-12-18，Asia/Shanghai；Linux x86_64/WSL2、Node v24.22.1、npm 11.19.1）。
- 提交：实现 `3fd6954`（`T08：修复基线依赖复现并清理 vendored runtime 目标外模块`：`scripts/baseline.mjs`、vendor 清理、`pg` 移除、根 `package-lock.json`、`UPSTREAM.md`、`baseline-comparison.md`）；文档与验收记录 `eeb933f`（`T08：同步目标文档并新增验收记录`）；本 ticket 关闭记录与 `UPSTREAM.md` 实测数字同步为单独提交（提交号见 `git log`）；未 push。
- 分支 / worktree：`ticket/T08-acceptance` / `.worktrees/T08`（基于集成分支 `feature/minimal-runtime-v2` 的 `c5f30e2`）。
- 集成分支：`git merge feature/minimal-runtime-v2 --no-edit` → `Already up to date`（`feature/minimal-runtime-v2` 仍为 `c5f30e2`，T08 起始后无新提交/无冲突；T08 提交均已包含集成分支最新提交，待 lead 合并）；合并后复跑关键验证（`npm run verify`、`node scripts/baseline.mjs`）通过。
- 写作用域：`scripts/baseline.mjs`、`vendor/open-connector/**`（清理 + `UPSTREAM.md` + `package.json`）、根 `package-lock.json`、`docs/**`、`README.md`、`AGENTS.md`、`.scratch/minimal-runtime/**`、本 ticket。未改 `src/**`、`public/**`、`packages/**`、`test/**`（未新增/改写测试；现有 57 项与基线 fixture 不变）；未触碰 `tmp/acceptance`。

### A. 基线脚本复现修复

- 现象：T03 精简根依赖后 `node scripts/baseline.mjs` 失败：`Cannot find package '@hono/node-server' imported from .../tmp/baseline/native/package/src/server/oauth/routes.js`（解出的原生 1.12.1 包缺完整上游依赖）。
- 修复（`scripts/baseline.mjs`）：在 `tmp/baseline/native/package/` 内按上游 `package.json` 检测并安装缺失依赖：`npm install --omit=dev --ignore-scripts --no-audit --no-fund --prefer-offline`；使用可写 npm cache（默认仓库 `tmp/npm-cache`，可由 `npm_config_cache` 覆盖）；每次从 tarball 干净解包并暂存/放回已装 `node_modules` 以复用；以直接依赖 + `node_modules/.package-lock.json` 判断完整性；网络不可用/安装失败输出含 npm 退出码、cache 目录与手动安装命令的清晰错误并以非 0 退出；`--help`、文件头与 `baseline-comparison.md`、`runbook.md`、`openconnector.md` 说明同步。
- 结果：Node 24 下 `node scripts/baseline.mjs` exit 0（首轮联网安装约 131M 上游依赖；复跑约 1.6s 复用）；输出 58 OpenAPI 路径、5 MCP 工具、94 次调用；`test/fixtures/native-baseline-1.12.1.json` SHA-256 保持 `ac20e99e8e9ec3347b56d65edac464853d2bc4e4d41b29c64f4b57d216ce21e4` 未变（`git status` 无 fixture 变更）。

### B. 目标文档同步（目标导向，只保留当前版本）

- `docs/technical-design.md`：运行时组成与实际一致（vendored 核心、4 工具、单连接、单 Token、无审计/runs、无 resources、无 transit files/triggers/marketplace/proxy/files/入站 OAuth AS、仅 SQLite）；OpenAPI 23 条路径、`/openapi.json` 公开发现（边缘注入 Token）、`/v1/health` 需 Token、控制面 `/api/*` 适配器与 OpenAPI 控制面路径；MCP guide 完整输入/输出 schema 与 HTTP 同源；依赖/体积/启动/RSS 实测（清理后 `measure-runtime`）；已知限制（transit 类动作、SQLite-only、无审计等）。
- `docs/functional-design.md`：`credentialValidation` 规则、OpenAPI/单 Token/无审计/无 runs、guide 完整 schema、单连接、能力边界、7 环节证据链接、验收记录链接。
- `docs/connector-packages.md`：`credentialValidation` 以清单显式声明为准、未声明=未验证、实际校验由 `credentialValidators` 执行、setup 不暴露 `testAction`；vendored 来源/清理/依赖/体积/包加载/校验/zip/错误码/禅道/扫码事实更新。
- `docs/runbook.md`：vendored runtime 维护（`vendor/open-connector`、`UPSTREAM.md`、`npm install`/prune/重链）；4 工具与单连接；`/v1/health` 鉴权、`/openapi.json` 公开、控制面 `/api/*` 与适配器；动作调试/指南路由；包规范与 `credentialValidation`；文件动作限制；UI 检查/截图（`UI_SCREENSHOT_DIR=docs/acceptance/ui`）；Node 24、`npm run verify`、验收环境；排障（`/api/runs` 404、transit 限制、错误码、基线依赖失败）。
- `docs/acceptance-env.md`：命令、端口/数据目录、Node 选择、UI 检查与截图、环境核对与不触碰人工环境规则。
- `docs/reference/openconnector.md`、`docs/reference/README.md`：vendored 事实/依赖/体积、基线捕获（`scripts/baseline.mjs` + fixture + 原生 5→4 工具/58→23 路径/无审计/guide schema 对照）、移除能力、目标适配与限制。
- `docs/README.md`：加入 `core-chain-checklist.md`、`acceptance-record.md`、`acceptance/ui/` 与基线对照入口，保持阅读顺序。
- `README.md`、`AGENTS.md`：vendored 来源/维护、4 工具、验收命令与清单/记录入口、依赖/测试说明、Node 24、环境隔离、能力边界。
- `docs/core-chain-checklist.md`：§0 worktree/分支更新为仓库/集成分支当前状态；补充 T08 收口结果与验收记录链接；保留 T05/T07 内容与人工验证项；补 UI 截图引用；状态与实际一致。
- 新增 `docs/acceptance-record.md`：环境、命令与结果（逐条）、原生基线对照摘要、7 环节/Provider 包/控制台/安全范围核对、体积/依赖、证据链接、人工验证项（未验证 + 步骤/通过标准）、独立复核状态；不写 Token/凭据/请求响应正文。
- `docs/implementation-plan.md` T8：补充基线复现、vendor 清理与验收记录交付，移除旧访问层文件名引用；`docs/acceptance/ui/README.md` 增加验收记录链接。

### C. vendor 安全清理（T03 清理清单）

- 导入图核对：从 `connector-runtime.js`、`connector-build.js`、`provider.js`、`catalog-index.js`、`openapi.js` 与 KEEP Provider 追踪静态/动态 import，得到 110 个未到达模块；删除其中 96 个目标外模块（192 个 `.js`/`.d.ts`）与 15 个 PostgreSQL 迁移，共 207 文件；KEEP Provider 40 源码 + 4 catalog 逐字节未动。
- 删除范围：路由/服务（connection/runtime-app/event-verification/policy/run-log/scope/transit-file/trigger/oauth-client/marketplace/saas-*/runtime-jwt/policy-input/connection-input/console-paths/saas-completion-page、`server/oauth/**`、`server/proxy/**`、`server/files/**`、`server/event-verification/**`、`server/cloudflare/**`、actions 的 idempotency/run-log-summary）；能力目录（`marketplace/**`、`saas/**`、`mail/**`、triggers 实现、`custom-mcp/resources.js`、`core` 未用模块、`providers/{action-contracts.generated,http-json-runtime,provider-files}`、`storage/{postgres/**,trigger-store}`）。
- PostgreSQL：移除可选后端与 `pg` 依赖（`connector-runtime` 只创建 SQLite；`createNodeRuntimeDatabase`/`migration-source` 仅 SQLite；`RuntimeDatabase` 收敛为 5 个 store；删除 `postgres/**` 与 `migrations/postgresql/*.sql`）；`node_modules` 92 包 / 28.3 MiB（再移除 14 个 pg 相关包）。
- 其他清理：移除 `action-contracts.generated`（552KB 全量 Provider 动作名声明）并改写 `provider-executors.d.ts` 泛型；移除 `connection-service`/`execution-target`/`oauth-flow-service` 的注入式 marketplace/SaaS OAuth 死分支；移除 `runtime-api` 的 proxy/trigger 辅助；`sqlite/runtime-store.js` 移除 `SqliteMarketplaceStore` 与 marketplace 密钥轮换（迁移表与 `resetRuntimeData` 保留）；`runtime-token-service` 仅保留类型契约（实现移除）。
- 保留：KEEP Provider 及 `triggers/common/{encoding,integration,json}`、`triggers/signature`（GitHub trigger 定义依赖）；SQLite 完整迁移（`runs` 表 0 行）与保留 store 类（token/run log/idempotency/OAuth AS/policy）；17 个不被入口到达的类型/存根模块（`.d.ts` 引用所需）；`catalog-localization/zh-CN/**`（26KB 静态本地化数据）；Provider 通用能力与目标核心依赖。导入检查：JS 断链 0、`.d.ts` 断链 0。
- 结论与记录：`vendor/open-connector/UPSTREAM.md` 新增 T08 修改记录与“T08 清理结论”，更新依赖/体积/文件数；`action-contracts` 与 PostgreSQL 事实同步到 `technical-design`/`connector-packages`/`openconnector`/`acceptance-record`；KEEP Provider 校验和与基线 fixture 不变。

### D. 范围与仓库核对

- 目标外实现/路由/工具/文档：`list_connectors` 仅存在于基线 fixture 与参考对照语境；`src/mcp.js`、`src/agent-service.js`、`AGENT_TOOLS` 在 `src/` 不存在；目标文档无 `/v1/actions/:id/guide`、`/api/actions/:id/execute` 等旧路由（仅测试负向断言保留）；`/api/runs*`、`/api/files*`、触发器/marketplace/OAuth 客户端/runtime tokens/policy/scopes、`/v1/proxy/*`、`/docs`、`/oauth/mcp*` 等带 Token 404、未授权 401；无 `/api/runs` 文档误引、无过期命令/端口/数字。
- T01–T07 tickets 均 `Status: resolved`；本 ticket 收口为 resolved；`LICENSE`、`vendor/open-connector/{LICENSE.txt,LICENSE-APACHE-2.0.txt,NOTICE.md}` 保留；`UPSTREAM.md` 修改记录/清理结论/校验和完整；`git status` 干净（提交后）；无 `tmp/`、`data/`、凭据或调试文件入库；`tmp/acceptance` 未触碰（T08 前后顶层与二级路径 mtime/size 指纹一致 `6caad09b…`，未创建/启动/更新/重置）。
- 文档：`node scripts/check-docs.mjs` 通过（26 个 Markdown，无断链）。

### E. 最终验证（Node v24.22.1；均为真实执行结果）

- `npm test`：**57/57 通过**（0 失败/0 跳过，约 8.4s；含真实 MCP 客户端、`/v1` 等价、鉴权/越界/单连接/无审计、OpenAPI、Provider 包、禅道、扫码、生命周期/备份恢复、组成契约）。
- `ANY_CONNECTORS_NETWORK_TESTS=1 npm test`：**57/57 通过**；Hacker News 真实外网动作实际执行且通过（无“跳过 Hacker News 外网执行”诊断；外网可用，未伪造）。
- `node scripts/check-docs.mjs`：通过（26 个 Markdown；含 `.scratch`）。
- `node scripts/acceptance.mjs`：通过（独立端口 4515 / `data/acceptance`；健康、公开 OpenAPI、管理/Agent 鉴权、包安装、`/v1` 搜索、OpenAPI 控制面路径、MCP 4 工具与 `list_apps`/`search_actions`）。
- `node scripts/ui-check.mjs`：**19 组通过**；无 pageerror / JS console 错误；忽略 14 条预期失败请求资源日志；`data/acceptance-ui` 隔离清理；普通模式不写 `docs/acceptance/ui/`，无未提交差异。
- `npm run verify`：通过（上述测试 + 文档/ticket 检查 + 独立验收 + UI 检查）。
- `node scripts/baseline.mjs`：exit 0（58 路径、5 工具、94 调用；fixture SHA-256 `ac20e99e…` 未变；首轮安装原生依赖、复跑复用）。
- `node scripts/measure-runtime.mjs`：vendor 1,826,284 bytes（1.74 MiB）/ 361 文件 / 11 直接依赖；`packages/` 18,223 bytes / 7 文件；`node_modules` 92 包 / 29,639,067 bytes（28.3 MiB）/ `du` 40M；`startMs` 16；RSS 78.5 → 84.6 → 91.4MB；4 Provider / 217 动作。
- 合入集成分支后复跑关键验证：`npm run verify`、`node scripts/baseline.mjs` 通过；`git status` 干净。

### 偏差与未验证项

- **真实外部环境未验证**（人工验证项，如实标注）：真实 GitHub OAuth（授权/回调/token 交换/真实 API）、真实企业微信（扫码创建机器人、真实 MCP URL/权限）、真实禅道 21.7.9（真实 URL/Token/其余只读动作/Token 过期）、真实外部 MCP（SSE/Headers/OAuth 自动发现）均未执行；步骤与通过标准见 `docs/core-chain-checklist.md` 第 4 节与 `docs/acceptance-record.md` 第 7 节；自动化使用假服务/假配置，不冒充真实环境。
- **已知边界**：transit files 移除后依赖文件转存的 Provider 动作不可用（Provider 代码未改写，返回明确错误）；目标外 17 个类型/存根模块与 SQLite 目标外 store 类按 T03 保留策略保留（不加载/不挂载）；`runs` 表 0 行；完整 Token 仅在 Agent 页与配置片段按需展示（T07 取舍）；UI 仅有 Playwright 无头检查与截图人工目检（非 Chromium/移动端/真实人工交互未验证）。
- **基线脚本依赖网络**：首次或依赖缺失时需联网安装原生包完整上游依赖（隔离在 `tmp/baseline/native/package/`，不属于运行时）；网络不可用时清晰失败，不伪造基线。
- **独立 code-review 待 lead 执行**：T08 不自行宣称复核完成；由 lead 在集成分支触发 `code-review`（Standards/Spec 两轴），发现的问题由后续 fresh implementer 修复并在 `docs/acceptance-record.md`/本 ticket 补充；结果见后续修复提交。
- **不自行宣称独立复核通过**：验收记录“独立复核状态”写明待 lead 执行；T08 自查项（diff 范围、依赖、Provider 校验和、文档一致性、测试与基线）已核对，列于 `docs/acceptance-record.md` 第 8 节。
