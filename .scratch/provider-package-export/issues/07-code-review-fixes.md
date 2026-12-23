# T07 独立复核修复（code-review）

> Status: ready-for-agent
> Slice: 复核修复
> Blocked by: T06
> Write scope: `src/package-manager.js`、`src/runtime-manager.js`、`src/connector-service.js`、`public/app.js`、`test/package.test.js`、`test/package-load-failure.test.js`、`test/package-export-api.test.js`、`test/helpers.js`（仅测试 helper 去重）、`scripts/ui-check.mjs`（仅必要断言/命名）、`docs/connector-packages.md`、`docs/technical-design.md`、`docs/functional-design.md`（仅必要澄清）、`docs/acceptance-record.md`、`docs/core-chain-checklist.md`。不改 `vendor/**`、`packages/**`、`public/styles.css`（除非导出按钮 helper 改动需要，尽量不动）、`package.json`/lock、`scripts/release.*`、`AGENTS.md`/`README.md`（计数不变）。不触碰 `tmp/acceptance`、`data/default`。

## 背景

T01–T06 全部合并并关闭后，lead 在集成分支 `feature/provider-package-export`（HEAD `cc4eeab`，固定点 `main`=`b078e6e`）执行 `code-review`（Standards / Spec 两轴，fresh sub-agents；diff `git diff main...HEAD`）。本 ticket 集中修复复核发现的问题；实现后由 merger 合并并关闭。

复核原始结论摘要：

- **Standards（7 项：硬性 1 / 判断 6）**：最严重为加载失败消息脱敏对含空格绝对路径失效；其余为 `ConnectorService.loadFailure` 直读 `RuntimeManager.loadFailures`、`source` 校验在 app/connector-service/package-manager 三层重复且错误码不一致、`listConnectors` 失败/禁用条目构造重复、`public/app.js` 导出按钮/监听三分支重复、结果对话框 `data-export-source`/`data-export-service` 死属性、测试 helper 重复与 `assertExportResult` 硬编码 zentao。
- **Spec（3 项：硬性 1 / 观察 2）**：最严重为自定义 Provider 定义未在安装期完整校验——action 归属错误/重复 action/保留 service 名（如 `constructor`）等会通过 `prepareImport`、替换旧包后在 `createConnectorRuntime` 抛错，导致安装 500、旧包被替换、`restart()` 与冷启动失败（已由 lead 实测复现）；观察项为损坏 `connector.json` 的包不进入 `load_failed` 列表、`release` 未实跑与 Windows junction 仅 Linux 验证。
- **范围蔓延**：未发现。

## 必须修复

### 1. 【硬性】自定义 Provider 定义校验与启动/安装一致性（Spec）

事实：`vendor/open-connector/src/server/custom-providers.js` 在创建 runtime 时校验 `assertCustomProviderDefinition`：`assertProviderId(service)`（`/^[a-z0-9_-]+$/`）、保留名 `["__proto__", "constructor", "prototype"]`、每个 action 满足 `action.service === service` 且 `action.id.startsWith(`${service}.`)` 且 action.id 不重复、`definition.triggers ?? []` 每项 `provider === service` 且 `key.startsWith(`${service}.`)`、`definition.triggerPermissions ?? []` 每项 `id.startsWith(`${service}.`)`；另有 `bundledServices`/重复 service 冲突检查（`Provider service already registered`）。当前 `prepareImport()` 仅检查 `definition.service === manifest.service` 与 `actions` 为数组，导致畸形定义在安装时被接受、旧包被替换、runtime 创建全局失败。

要求：

- 在 `src/package-manager.js` 的 `prepareImport()` 中补齐与 runtime 注册一致的校验（导入入口后、返回 provider 前）：
  - 拒绝保留 service 名（`__proto__`、`constructor`、`prototype`）；
  - `definition` 为对象、`actions` 为数组（已有）且每个 action 为对象：`action.service === service`、`typeof action.id === "string"` 且以 `${service}.` 开头、action.id 不重复；
  - `definition.triggers` 若存在必须为数组，每项为对象且 `provider === service`、`key` 为字符串且以 `${service}.` 开头；
  - `definition.triggerPermissions` 若存在必须为数组，每项为对象且 `id` 为字符串且以 `${service}.` 开头；
  - 违反时抛出 400 `invalid_package`（可操作中文消息，含具体原因；不泄露绝对路径/凭据/堆栈）。
  - 不要添加 runtime 未要求的额外约束（如 action id 全量正则）以免误拒合法包。
- 安装期：畸形定义必须在替换现有包之前被拒绝（400 `invalid_package`，现有包文件/校验和/动作保持可用）；`installDirectory` 的原子替换与 staging 清理逻辑保持。
- 启动/重建期：`loadEnabled()` 对既有/被外部改坏定义的启用包按包降级记录失败（`code` 保留 `invalid_package`），继续加载其他包；并补充 service 冲突保护：启用 custom 包的 service 与已启用 `builtinService` 或先前已加载 custom 包重复时，按包记录失败并跳过（记录 `invalid_package`，消息脱敏），不让 `registerCustomProviders` 的冲突错误打断启动。
- 测试（加入 `test/package.test.js` 与 `test/package-load-failure.test.js`）：
  - 安装 action 归属错误的包覆盖现有有效包 → 400 `invalid_package`、旧包保留且动作仍可执行、无 500、无 `runtime_started` 后异常；
  - 安装保留 service 名（如 `constructor`）包 → 400 `invalid_package`、不安装、应用继续可用；
  - 安装重复 action id 的包 → 400 `invalid_package`；trigger/triggerPermission 归属错误 → 400 `invalid_package`（可合并断言）；
  - 已安装有效包被外部改坏为 action 归属错误后 `restart()`/冷启动：应用仍启动、该包 `status:"load_failed"` 且 `loadError.code === "invalid_package"`、其他 Provider 仍可执行、失败包可导出、修复后重启恢复；
  - 保留 service / 重复 service 场景至少覆盖一种（可在 load-failure 测试中构造）。
- 文档：在 `docs/connector-packages.md` §2/§3 与 `docs/technical-design.md` §4.4（加载失败判定/安装期校验）补充“定义注册契约（action 归属与唯一性、保留 service 名、trigger/triggerPermission 归属、service 冲突）在安装期拒绝且不替换现有包；启动/重建期按包降级”。`docs/functional-design.md` 如无需改可不动。

### 2. 【硬性】加载失败消息脱敏对含空格路径失效（Standards）

问题：`loadFailureMessage()` 的路径正则 `[^\s"'`<>|]+` 遇到空格截断，`/home/John Doe/...` 会残留 ` Doe/...`。

要求：

- 修改 `src/package-manager.js` 的 `loadFailureMessage()`：先替换包目录（现有逻辑），再对剩余绝对路径（POSIX `/...`、`file://...`、Windows 盘符 `C:\...`/`C:/...`）做整段替换，路径可含空格，终止于引号、反引号、换行或消息结尾；保持负向条件避免破坏正常文本与已插入的 `<package>`/`<path>`；保留长度截断、堆栈剥离、空消息回退。
- 测试（`test/package-load-failure.test.js`）：构造入口静态 import 一个位于“含空格路径”的外部缺失模块（在临时目录创建如 `John Doe` 目录/缺失 js 文件，绝对路径 import），破坏后重启 → `loadError.message` 不含该路径任何片段（如 `John Doe`）、不含 `/tmp`/工作区绝对路径、不含堆栈，含可操作中文提示；原有脱敏用例保持通过。

### 3. 判断项（低风险清理，除注明保留外）

1. **`RuntimeManager` 暴露失败查询**：在 `src/runtime-manager.js` 增加 `loadFailure(service)` 方法返回 `{ code, message } | undefined`；`ConnectorService.loadFailure()` 改为调用 `this.runtime?.loadFailure?.(service)`，不再直接读 `loadFailures` Map；`loadFailures` 继续保持内部实现（`open()`/`close()` 重置、`runtime_started` 日志）。行为与测试不变。
2. **去掉重复校验**：`ConnectorService.exportPackage()` 不再重复校验 service/source（`PackageManager.exportPackage` 已校验；边缘路由已对非法 service 返回 404）；保留调用 `packages.exportPackage` 与脱敏日志。错误行为与测试不变。
3. **`listConnectors()` 条目构造去重**：把失败条目与禁用/缺目录条目的公共包摘要字段（`displayName`/`categories`/`authTypes`/`authLabels`/`actionCount`/`kind`/`version`/`source`）用一个小私有 helper 复用，输出字段与现有契约完全一致。
4. **`public/app.js` 导出按钮去重**：抽出 `exportButtonHtml(packageInfo)`（仅在 `packageInfo && !packageInfo.builtinService` 返回 `#export-package` 按钮）与 `bindExportButton(service)`（绑定点击调用 `exportProviderPackage(service, "installed", ...)`）；正常、禁用、失败三个分支复用；`detail.package` 与 `packageInfo` 读取一致；UI 行为与选择器不变。
5. **删除死属性/参数**：移除结果对话框未使用的 `data-export-source`/`data-export-service` 与 `openExportResultModal({ filename, sha256, source, service })` 中未使用参数（改为 `{ filename, sha256 }`），或改为在 UI 断言中使用（二选一，保持 UI 检查通过）。
6. **UI 断言命名/参数化**：`scripts/ui-check.mjs` 的 `assertExportResult` 若不具通用性，改为参数化期望顶层目录/文件（或更名为 `assertZentaoExportResult`），避免“通用断言”硬编码 `zentao`；不得削弱断言。
7. **测试 helper 去重（可选，低风险）**：把 `test/package.test.js` 与 `test/package-export-api.test.js` 重复的递归文件列举、zip 上传 helper，以及 `test/package-load-failure.test.js` 重复的 request helper，尽量上移到 `test/helpers.js` 复用；若改动面大或影响稳定性，可保留并在 `docs/acceptance-record.md` §16 的「保留判断项」说明理由。

### 4. 观察项文档化

- **损坏清单边界**：在 `docs/connector-packages.md` §2/§3（及 `docs/acceptance-record.md` §16）明确：`connector.json` 缺失/损坏的目录不参与加载与已安装列表，不属于 `load_failed` 降级记录；导出按契约返回 404（已安装目录/清单不存在）或 400 `invalid_package`（清单存在但损坏）；恢复方式为重新安装或删除该目录。不得声称损坏清单包可查看/禁用/卸载。
- **release 与平台边界**：在 `docs/acceptance-record.md` §16（并核对 §15.7）如实注明：未实跑 `scripts/release.*`（需要 Docker/npm ci/网络）；已静态确认 release 脚本与 `packages/` 未改、未新增 Provider zip/`.sha256` 强制产物；Windows junction 排除未在原生 Windows 实跑（Linux 符号链接 + libuv 语义 + 既有 Windows 包安装测试为证据）。如 `docs/core-chain-checklist.md` 状态有相关表述需同步。
- **独立复核记录**：在 `docs/acceptance-record.md` 新增 `## 16. 独立复核与修复（2026-12-23）`：两轴发现（Standards 7 / Spec 3，区分硬性与观察）、修复项与提交号、保留判断项、复跑结果（`npm test`/`check-docs`/`acceptance`/`ui-check`/`verify` 实际数字）、未验证/边界。`docs/core-chain-checklist.md` 可补一行状态指向该节。

## 保留/判断项（在 Resolution 或 §16 记录）

- 自定义 MCP 记录与 custom provider 同 service 的冲突由 runtime 启动时报错（upstream `assertNoCustomMcpOverlap` 既有语义，本次复核未要求变动）；如未处理需如实列为已知边界。
- 测试 helper 若未上移，说明理由。
- `scripts/release.mjs` 未实跑、Windows junction 未真机验证（如实标注）。

## 验收

- `./scripts/run.sh npm test` 全通过（89 项 + 新增；记录实际总数）。
- `./scripts/run.sh node scripts/ui-check.mjs` **20 组**通过（若改动影响断言需说明）。
- `./scripts/run.sh node scripts/check-docs.mjs`、`./scripts/run.sh node scripts/acceptance.mjs`、`./scripts/run.sh npm run verify` 通过。
- 复核硬性 2 项均有自动化回归测试；判断项按上述处理或记录保留理由。
- 不新增依赖；不改 `vendor/**`、`packages/**`；不触碰 `tmp/acceptance`、`data/default`；提交信息中文。
- 完成后不要改 ticket 的 `Status`/`## Resolution`（由 merger 关闭）。
