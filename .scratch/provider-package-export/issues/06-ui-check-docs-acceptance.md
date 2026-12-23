# T06 UI 检查、文档与验收（截图、文档同步、验收记录、全量门禁、人工往返）

> Status: resolved
> Slice: 验收收口
> Blocked by: T04, T05
> Write scope: `docs/**`（含 `docs/acceptance/ui/**` 截图与 README）、`AGENTS.md`、`README.md`、`scripts/acceptance.mjs`（仅在确需补自动验收时）、`.scratch/provider-package-export/**`（仅在本 ticket 需要补充证据时；不要改已 resolved ticket 的 Status/Resolution）。不改产品代码（`src/**`、`public/**`）、`test/**`、`vendor/**`、`packages/**`；如 UI 检查脚本存在小缺陷需修复可改 `scripts/ui-check.mjs`，但需在报告中说明。不触碰 `tmp/acceptance`、`data/default`。

## 目标

在 T04/T05 合并后完成整体验收与文档收口：运行全部门禁、重新生成并人工检查脱敏截图、更新目标文档与测试/检查组计数、补充核心链路清单与验收记录，并完成「导出禅道 zip → 安装到隔离 any-connectors → 10 个只读动作可加载」的往返验证（不得触碰人工验收环境 `tmp/acceptance`）。

## 输入与上下文

- 契约与证据要求：[spec.md](../spec.md)「T06 UI 检查、文档与验收」「验收」「测试矩阵」、[T01 ticket](01-docs-export-contract.md)、T02–T05 的 ticket 与 Resolution；[AGENTS.md](../../../AGENTS.md) 验收与文档原则。
- 现有文档/门禁：
  - 文档：[functional-design.md](../../../docs/functional-design.md)、[technical-design.md](../../../docs/technical-design.md)、[connector-packages.md](../../../docs/connector-packages.md)、[runbook.md](../../../docs/runbook.md)、[core-chain-checklist.md](../../../docs/core-chain-checklist.md)、[acceptance-record.md](../../../docs/acceptance-record.md)、[docs/README.md](../../../docs/README.md)、[docs/acceptance/ui/README.md](../../../docs/acceptance/ui/README.md)、[README.md](../../../README.md)、[AGENTS.md](../../../AGENTS.md)。
  - 计数位置（用 `grep` 全面核对）：`npm test` 当前 59 项；UI 检查当前 19 组；脱敏截图当前 8 张；`docs/acceptance-record.md` §1/§2 当前汇总与历史章节；`docs/core-chain-checklist.md` §0/§5.2/§7 等。
  - 命令：`./scripts/run.sh npm test`、`./scripts/run.sh node scripts/check-docs.mjs`、`./scripts/run.sh node scripts/acceptance.mjs`、`./scripts/run.sh node scripts/ui-check.mjs`、`./scripts/run.sh npm run verify`、`UI_SCREENSHOT_DIR=docs/acceptance/ui ./scripts/run.sh node scripts/ui-check.mjs`。当前环境有 Chrome 与 `playwright-core`（node_modules 中可解析；若在 worktree 中运行，需确认 `node_modules/playwright-core` 与 `.tools` 可用）。
  - 人工验收环境 `tmp/acceptance`（端口 4320）**不得**创建/启动/更新/重置；自动验收仅用 `data/acceptance`（4515）、`data/acceptance-ui`（4516）与临时目录。
- 当前分支：`feature/provider-package-export` 的 worktree（T04/T05 合并后）。修改前先确认 `git log --oneline -10` 能看到 T01–T05 合并提交。

## 必须交付

### 1. 全量门禁与截图

- 运行并记录实际结果：
  - `./scripts/run.sh npm test`（记录实际测试总数与通过数）；
  - `./scripts/run.sh node scripts/check-docs.mjs`；
  - `./scripts/run.sh node scripts/acceptance.mjs`；
  - `./scripts/run.sh node scripts/ui-check.mjs`（确认 20 组；如 T04 合并后组数不同则按实际记录并同步文档）；
  - `UI_SCREENSHOT_DIR=docs/acceptance/ui ./scripts/run.sh node scripts/ui-check.mjs`（重新生成全部脱敏截图，含新增导出/加载失败截图）；
  - `./scripts/run.sh npm run verify`（测试 + 文档 + 独立验收 + UI 检查）；
  - 可选：`./scripts/run.sh node scripts/measure-runtime.mjs`（无依赖变化时应与既有体积一致，记录现状）。
- 逐张人工检查新截图：无 Token、凭据、真实数据或本机绝对路径敏感信息；单张大小符合惯例（< 500KB）；如脚本脱敏不完整，修复后再生成。
- 更新 `docs/acceptance/ui/README.md`：列出新增截图（文件名、内容、脱敏要点、重新生成命令）与总张数；更新 `docs/core-chain-checklist.md`、`docs/README.md`、`README.md` 等处“8 张”为实际张数。

### 2. 目标文档最终同步与计数

- 全面 `grep` 核对并更新“当前/基线”表述中的数字与能力：`npm test` 数量、UI 检查组数、截图张数、`exports`/导出能力描述。
  - `README.md`（测试基线、UI 组数、截图张数、Provider 包能力简述）；
  - `AGENTS.md`（常用门禁的测试数量、UI 组数与 Provider 包/导出相关约定如需要）；
  - `docs/runbook.md`（§6.2 测试/验收命令与数量、§4 导出与加载失败操作）；
  - `docs/technical-design.md` §7（自动化测试数量与覆盖项、UI 组数）；
  - `docs/core-chain-checklist.md`（§0 环境/命令/数量、§5.2 UI 组表与组数、§7 状态汇总，并新增 Provider 导出与加载失败降级相关核对条目/小节）；
  - `docs/acceptance-record.md`（新增本次验收记录；更新 §1/§2 当前汇总中的测试数、UI 组数、截图张数；保留历史章节作为记录，不篡改历史事实，但当前基线以最新为准）；
  - `docs/functional-design.md`/`docs/technical-design.md`/`docs/connector-packages.md`/`docs/runbook.md`：核对 T01 契约与实现一致；如实现与 T01 有经 lead/merger 确认的偏差，以实现为准修正文档并在验收记录说明。
  - 其他出现 `59 项`/`19 组`/`8 张` 且描述当前状态的位置（用 `grep -rn` 确认），历史记录章节可保持原样并注明时点。
- 在 `docs/core-chain-checklist.md` 增加 Provider 资源包导出/加载失败降级条目（已安装导出、随包未安装导出、`builtinService` 无导出、zip 内容与 exclusions、文件名与 SHA-256、无 `.sha256` 文件、禁用/失败包可导出、导出 zip 安装往返、加载失败不阻断启动/失败状态暴露/修复恢复、构建不强制 Provider zip）；更新状态汇总。

### 3. 验收记录（`docs/acceptance-record.md` 新增章节，日期 2026-12-23）

新增如「## 15. Provider 资源包界面导出与加载失败降级（2026-12-23）」，包含：

- 环境（Linux、Node v24.22.1、集成分支与提交、数据目录/端口仅自动化环境）；
- 变更概要（导出核心/API/UI、加载失败降级；未改 Provider 代码、未新增依赖、未改 vendor/packages）；
- 命令与实际结果（`npm test` 数量/通过、check-docs 扫描数、acceptance、UI 组数、verify、截图张数、截图逐张检查）；
- **人工/隔离往返验证**：从运行中的隔离实例（临时数据目录 + 临时端口，或 `data/acceptance` 类临时环境；不使用 `tmp/acceptance`、不写生产环境）导出随包/已安装禅道 zip，记录文件名与 SHA-256（可只记前缀/哈希值，不记 Token/凭据/敏感路径），安装到另一个隔离 any-connectors 数据目录/端口，验证 `/api/connectors` 与 `/v1/providers` 中出现 `zentao` 且 10 个只读动作加载（可列动作名或数量）、`/mcp/tools` 4 工具可用、导出 zip 不含 `.installed.json`/宿主 `node_modules` 链接/凭据；验证后清理全部临时目录与进程。**不得使用真实禅道凭据/真实外部服务**；本项验证“导出包可安装并加载动作”，真实禅道凭据验证仍为人工验证项。
- 安全与最小披露核对：导出 zip 条目清单不含 `.installed.json`、`node_modules` 宿主链接、`dataDir`/凭据/日志；响应只含 zip 与 SHA-256/文件名；错误信息脱敏；未触碰 `tmp/acceptance`、`data/default`。
- 未验证项：真实环境（GitHub OAuth、企业微信、真实禅道凭据等）仍按既有清单；本次不新增真实外部验证。真实 Windows 下导出/加载失败行为如未在真机验证需注明（自动化 Linux 验证）。
- 结论与提交号（T02–T06）。

### 4. 可选：`scripts/acceptance.mjs` 补充

- 若希望把导出往返纳入 `npm run verify` 自动验收，可扩展 `scripts/acceptance.mjs`：安装 `hackernews`（或随包导出）→ 调用导出 API 校验头与 zip → 安装导出 zip 到同一/临时环境并校验动作；保持脚本隔离、清理、不输出敏感信息。非强制，但若新增需确保 `npm run verify` 通过并在验收记录说明。

## 验收

- 全部门禁实际运行通过：`npm test`、`check-docs`、`acceptance`、`ui-check`（实际组数）、`verify`；截图模式通过且截图逐张检查。
- 当前状态计数（测试/UI 组/截图/文档）在 README、AGENTS、runbook、technical-design、checklist、acceptance-record 中一致；历史记录不被误改。
- 新增验收记录如实、脱敏、可复现；隔离往返验证完成并可复核。
- 未修改产品代码/测试/provider 代码；无新增依赖；未触碰 `tmp/acceptance`、`data/default`；未提交临时产物（`dist/`、临时数据目录等）。
- 提交信息中文；完成时不要自行改 `Status` 或追加 `## Resolution`（由 merger 关闭）。

## Resolution

- **合并与关闭**：合并提交 `a74bd2b`（`合并 T06：验收记录、文档同步与脱敏截图`，主工作区 `feature/provider-package-export` 上 `git merge --no-ff ticket/ppe-t06-acceptance`，`ort` 策略无冲突，19 files changed）；T06 实现提交 `2953421`（10 张截图、`scripts/ui-check.mjs` 截图数据目录遮罩、UI README）、`2af94f3`（目标文档、错误措辞、计数与清单同步）、`d542e97`（验收记录 §15）；关闭提交（含本 Resolution 与下述复核措辞修正）见 `git log`。
- **修改文件（T06 分支，19 个）**：`docs/**`（`functional-design.md`、`technical-design.md`、`connector-packages.md`、`runbook.md`、`core-chain-checklist.md`、`acceptance-record.md`、`docs/README.md`、`docs/acceptance/ui/README.md` 及 8 张 PNG：新增 `09-package-export.png`、`10-package-load-failed.png`，重拍 `02`/`03`/`04`/`05`/`06`/`08`）、`AGENTS.md`、`README.md`、`scripts/ui-check.mjs`（+2 行截图模式 `dataDir → data/acceptance-ui` 遮罩）。**未改** `src/**`、`public/**`、`test/**`、`vendor/**`、`packages/**`、`package.json`/`package-lock.json`、`scripts/release.*`；T06 分支未改 `.scratch`（本 ticket 仅由 merger 置 `resolved` 并追加本 Resolution）；`.worktrees/ppe-t06` 保留未删除。
- **diff 审查结论**：允许合并；未发现越界改动或与 T02/T03/T05 实现边界不符的功能/契约问题。逐项核对：
  - **范围与 `ui-check` 小修复**：仅上述路径；`scripts/ui-check.mjs` 的 +2 行为 `captureScreenshot()` 内新增 `masks.push([dataDir, "data/acceptance-ui"])`，位于 `if (!screenshotDir) return;` 之后，普通模式不执行；遮罩在 `assertScreenshotClean` 与截图前应用、`finally` 中恢复 DOM，不影响页面断言与普通模式检查。
  - **计数一致**：`npm test` 89 项、UI 20 组、截图 10 张在 `README.md`、`AGENTS.md`、`docs/README.md`、`docs/runbook.md` §6.2、`docs/technical-design.md` §7、`docs/core-chain-checklist.md`、`docs/acceptance-record.md` §1/§2.2/§15、`docs/acceptance/ui/README.md` 一致；历史章节（T08/T09/T12 的 `59/59`、`19 组`、`8 张`）保留时点未篡改；`docs/release.md` 的 `59/59` 为历史容器验证事实，未改。
  - **导出错误措辞**：已按 T02/T03/T05 实现精确化，`docs/connector-packages.md`、`docs/technical-design.md` §4.4、`docs/runbook.md` §4.1/§7、`docs/functional-design.md`、checklist 与验收记录一致——已安装目录或清单不存在、随包目录不存在 → 404 `package_not_found`；清单存在但损坏/非法/`service` 不一致、随包目录存在但清单缺失 → 400 `invalid_package`；对照 `src/package-manager.js` 的 `exportPackage()`/`readManifest()` 实际分支核对一致。
  - **验收记录 §15**：证据真实、脱敏，无 Token/凭据/请求响应正文/敏感本机路径；隔离往返（随包导出 `zentao-1.0.0.zip`，5020B，SHA-256 `0033978e…`；安装到实例 A 后再导出同哈希；上传安装到实例 B；10 个只读动作、`/v1/providers`、MCP 4 工具）与 T02 导出实测 SHA-256/大小一致；未验证项如实列出；未触碰 `tmp/acceptance`（mtime 保持 `09:39`）与 `data/default`（主工作区不存在）；T06 worktree `tmp/` 验证后为空。
  - **截图**：10 张存在且大小 68–214KB（均 < 500KB）；T06 逐张检查说明之外，merger 逐张复核 01–10：无 Token、凭据、真实数据或本机绝对路径；`03` 假禅道地址/账号脱敏、`04` 无 clientId/clientSecret、`07` Token 占位、`08` 数据目录显示 `data/acceptance-ui`、`09` 仅文件名与整份 zip SHA-256、`10` 错误已脱敏且无动作/接入表单。
  - **复核措辞修正（关闭提交，经 lead 确认的最小修正）**：
    1) `docs/acceptance/ui/README.md` 与 `docs/core-chain-checklist.md` 中 `09-package-export.png` 的来源由「随包禅道导出」更正为「已安装禅道导出」：`scripts/ui-check.mjs` 12.3 在已安装禅道详情导出时经 `runExport(..., beforeClose)` 截图；随包与已安装导出文件名、字节与 SHA-256 相同，对话框内容等价；`docs/acceptance-record.md` §15.4 按「先随包、后已安装」记录导出顺序、§15.5 未对 09 标注来源，核对无不一致，未改。
    2) `docs/acceptance-record.md` §15.3 仓库核对中 `.tools` 改为「worktree 中 `.tools` 为本地工具链符号链接，未跟踪、未入库；主工作区 `.tools/` 被忽略」（实测 worktree `git status` 仅 `?? .tools`，无临时产物入库）。
  - **截图来源与遮罩**：T06 在 `.worktrees/ppe-t06` 以 `UI_SCREENSHOT_DIR=docs/acceptance/ui` 重拍 10 张；设置页数据目录在截图前替换为 `data/acceptance-ui`、截图后恢复 DOM；截图模式未写 `docs/acceptance/ui/` 之外的跟踪文件。
- **验证结果（合并后主工作区，Node v24.22.1，经 `./scripts/run.sh`）**：
  - `npm test`：**89/89 通过**（fail 0、cancelled 0、skipped 0，约 16.8s；`test/package.test.js` 21、`test/package-export-api.test.js` 12、`test/package-load-failure.test.js` 6）。
  - `node scripts/check-docs.mjs`：通过（扫描 38 个 Markdown 文件）。
  - `npm run verify`：通过——89 项测试 + 文档/ticket 检查（38）+ 独立验收环境（`data/acceptance`、4515）+ UI 无头检查 **20 组**（无 pageerror/JS console 错误；忽略 14 条预期失败请求的浏览器资源日志）。
  - `git status --short` 干净（普通 UI 检查仅写被忽略的 `data/acceptance-ui-result.png`）；未重跑截图模式、未覆盖 T06 已提交截图；`docs/acceptance/ui/` 除复核修正的 README 外无改动；未触碰 `tmp/acceptance`、`data/default`；未删除 `.worktrees/ppe-t06`。
  - 与 T06 记录差异：T06 在 `.worktrees/ppe-t06` 实测 89/89、verify 通过；本次主工作区复跑一致（verify 内 `npm test` 约 16.9s）。T06 记录的 17.7s、measure-runtime 等为当时 worktree 实测值；本次核对 `vendor/open-connector` 321 文件/1,665,698 bytes、`packages/` 7 文件/21,520 bytes 与记录一致，未改 T06 记录。
- **未验证项**：同验收记录 §15.7——真实 GitHub OAuth、真实企业微信、真实禅道凭据、真实外部 MCP 仍为人工验证项；Windows 真机导出/加载失败未复测（Linux 自动化验证）；真实浏览器人工交互与非 Chromium 未验证；本次未重跑 `ANY_CONNECTORS_NETWORK_TESTS=1` 与 `node scripts/baseline.mjs`（未改 Provider/Agent 行为，无依赖变化）。
- **结论与给 lead 的注意**：T06 已合并并关闭，无阻塞遗留；复核修正已随关闭提交入库。可选后续：`docs/release.md` 的 `59/59` 为历史容器验证时点，后续发布验证可另记；worktree `.tools` 符号链接属本地工作区环境，未入库，不影响仓库。
