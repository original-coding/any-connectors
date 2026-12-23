# T04 UI 导出（详情页/禁用/失败/安装弹窗 + 下载与 SHA-256 对话框 + UI 检查）

> Status: ready-for-agent
> Slice: 控制台导出
> Blocked by: T03, T05
> Write scope: `public/app.js`、`public/styles.css`、`scripts/ui-check.mjs`。不改 `src/**`、`test/**`、`vendor/**`、`packages/**`、`docs/**`（文档/验收/截图入档由 T06 负责；如 `scripts/ui-check.mjs` 之外需要改动请报告 blocker）。不触碰 `tmp/acceptance`、`data/default`。

## 目标

在控制台提供 Provider 资源包导出入口与结果反馈，并扩展无头 UI 检查覆盖导出可见性、下载、SHA-256 对话框、禁用与加载失败包导出。依赖 T03 的导出 API 与 T05 的加载失败列表/详情状态。

## 输入与上下文

- 契约：[T01 ticket](01-docs-export-contract.md)、[spec.md](../spec.md)「设计 / 3. 界面」「T04 UI 导出」、[functional-design.md](../../../docs/functional-design.md) §2.2/§2.4、[technical-design.md](../../../docs/technical-design.md) §4.4/§4.5、[runbook.md](../../../docs/runbook.md) §4。
- 现有实现：
  - `public/app.js`：`request()` 的 `raw: true`（`api(path, { raw: true })` 返回 Response，非 2xx 时解析 JSON 错误）、`downloadBackup()` 的 blob 下载与 `Content-Disposition` 解析、`openModal()`/`closeModal()`/`copyText()`/`toast()`、`renderDetail()`（正常详情、`disabledPackage` 分支）、T05 新增的 `loadFailedPackage` 分支、`openPackageModal()`（`available` 行、`installedServices` 集合、`data-bundled` 安装按钮）、`renderConnectorList()`、`statusText()`。
  - `src/app.js`（T03）：`GET /api/packages/:service/export`、`GET /api/packages/bundled/:service/export`，响应头 `Content-Disposition`、`X-Package-SHA256`。
  - `scripts/ui-check.mjs`：19 组检查已通过；结构为顺序脚本，`pass(label)` 记录组；`captureScreenshot(name, opts)` 仅在 `UI_SCREENSHOT_DIR` 时写图；`authedJson`/`installBundledViaUi`/`backToList`/`openTab` 等 helper；section 11（第 18 组）后 zentao 已卸载、其余四个内置包已安装；section 12 为重置组。可用 `dataDir`（`data/acceptance-ui`）直接读写假包文件。`npm test`/`verify` 不需要 Chrome；当前环境有 Chrome 与 `playwright-core`（node_modules 中已可解析）。
- 环境：Node v24.22.1；`./scripts/run.sh node scripts/ui-check.mjs`；不新增依赖。

## 必须交付

### 1. `public/app.js` 导出逻辑

新增导出函数（如 `exportProviderPackage(service, source, triggerButton)`）：

- 路径：`source === "bundled"` → `/api/packages/bundled/${encodeURIComponent(service)}/export`；否则 `/api/packages/${encodeURIComponent(service)}/export`；用 `api(path, { raw: true })`。
- 解析 `Content-Disposition` 的 filename（含引号；回退 `${service}.zip`）与 `X-Package-SHA256`（缺失时显示空/提示，不伪造）。
- 触发浏览器下载 blob（与 `downloadBackup()` 一致的 anchor + `URL.createObjectURL`/`revokeObjectURL` 做法），不下载 `.sha256` 文件、不发起额外下载。
- 成功后显示 **导出结果对话框**（复用 `openModal`，`role="dialog"`）：
  - 标题如「资源包已导出」；说明文件名与可再次通过「安装 Provider 包」上传安装；
  - 显示**完整** SHA-256（只读输入框或等宽代码，便于复制；不截断）；
  - 「复制」按钮复用 `copyText(sha256, "SHA-256 已复制。")`；「关闭」按钮调用 `closeModal()`；
  - 明确不提供 `.sha256` 下载链接。
- 失败时 `toast(error.message, "error")`，不改变页面状态；导出按钮在请求中禁用防重复（不因运行状态禁用；禁用/失败包导出按钮保持可用）。
- 对可导出的旧包/失败包导出失败（如清单损坏）给出后端错误信息即可。

### 2. 导出入口（可见性严格按契约）

- 正常详情页：当 `detail.package && !detail.package.builtinService` 时，在包操作区（与禁用包/卸载包按钮同区）显示「导出资源包」按钮（建议稳定选择器如 `#export-package`），点击导出已安装版本（`installed`）。`builtinService` 包（GitHub、Hacker News、企业微信机器人、企业微信 MCP）不显示。
- `disabledPackage` 分支：当 `!detail.package?.builtinService` 时显示「导出资源包」按钮（已安装版本，`installed`）；禁用状态不禁用该按钮。`builtinService` 禁用包不显示。
- 失败包详情分支（T05 的 `loadFailedPackage`）：添加「导出资源包」按钮（已安装版本，`installed`），保留 T05 的禁用/卸载入口；导出按钮不因加载失败而禁用。
- 「安装 Provider 包」弹窗 `available` 行：
  - 仅当该行**未安装**（不在 `installedServices`）且为 custom entry（`!item.builtinService && item.entry`）时，在「安装」按钮旁增加「导出」按钮（建议 `data-export-bundled="<service>"`），点击导出随包版本（`bundled`）；
  - 已安装的 available 行只显示「已安装」徽章，不重复提供导出；
  - `builtinService` 行（无论是否安装）不显示导出；
  - 不改变现有安装按钮行为与可用性判断。
- 不改变现有安装/启用/禁用/卸载按钮行为与正常详情渲染；不把 `builtinService` 的 UI 改成可导出。

### 3. 样式（`public/styles.css`）

- 视需要补充导出结果对话框内 SHA-256 行/只读输入/复制按钮布局（可复用 `.field`、`.input`、`.row`、`.modal-actions`、`.help`），不破坏现有样式；不新增外部资源/CSP 违规。

### 4. 扩展 `scripts/ui-check.mjs`

在现有 19 组之外新增 **1 组**（共 20 组）导出检查，位置建议放在 section 11（包弹窗/导航/hash 检查）之后、section 12 重置之前（此时 zentao 未安装、其余四个内置包已安装；具体插入点可按脚本状态调整并说明），使用实时 `dataDir` 与 Chrome 下载事件（`page.waitForEvent("download")`）与请求跟踪，验证：

1. **内置 `builtinService` 不显示导出**：
   - 已安装的 `github` 详情页无「导出资源包」按钮；
   - 在弹窗中：已安装的 `github`/`hackernews`/`wecom_bot` 行无导出按钮；`zentao`（未安装 custom entry）行显示「导出」；
   - 可选但推荐：卸载 `wecom_mcp` 后其行仅显示「安装」、无「导出」；禁用 `wecom_bot` 后其禁用详情无导出按钮，之后重新启用（或按当前状态清理）。
2. **未安装随包 custom entry 导出**：打开「安装 Provider 包」弹窗，点击 `zentao` 行「导出」→ 捕获下载：
   - 文件名 `zentao-1.0.0.zip`；
   - 读取导出 API 响应头 `X-Package-SHA256`，与下载文件实算 SHA-256、对话框内显示的 SHA-256 三者一致；
   - 对话框含完整 64 位 hash、复制按钮、关闭按钮；点击复制（可 stub/允许 clipboard 权限）后 toast 或至少按钮存在且不报错；关闭对话框；
   - 无 `.sha256` 请求、无第二个下载、无 `.sha256` 文件链接；
   - 下载 zip 可解压且不含 `.installed.json`（可在浏览器环境用 Node 侧 `unzipSync` 读取下载文件，或校验 API 侧已有测试；UI 组内至少断言文件名与 hash）。
3. **已安装 custom entry 导出**：在弹窗安装 zentao → 详情页出现「导出资源包」→ 点击 → 下载 `zentao-1.0.0.zip`、hash 三方一致、对话框出现并关闭。
4. **禁用包导出**：详情页禁用 zentao → 进入禁用详情分支 → 出现「导出资源包」→ 点击导出成功（hash 一致）；不因禁用而禁用按钮。
5. **加载失败包导出**：在禁用状态把 `dataDir/packages/zentao/index.js` 写坏（保留原文以便恢复）；点击「启用」触发 runtime 重建 → 进入加载失败详情分支：显示「加载失败」与脱敏错误、存在「导出资源包」、「禁用包」「卸载包」入口；点击导出成功（`zentao-1.0.0.zip`、hash 一致）；随后恢复 `index.js` 或卸载 zentao 清理（保证后续重置组状态不受影响；若保持 zentao 已安装，确认现有后续断言仍成立）。
6. **保存截图（仅在 screenshot 模式）**：通过 `captureScreenshot` 增加至少导出结果对话框截图（如 `09-package-export.png`）与加载失败详情（如 `10-package-load-failed.png`）；文件名可在 T06 更新 README 时同步。截图前遵守现有脱敏扫描（无 Token/凭据/真实数据）。

注意：

- 不得降低现有 19 组断言或删减覆盖；如新流程改变既有包状态（如 zentao 已安装）需在组内清理并确保后续组（含重置组）仍通过。
- `page.waitForEvent("download")` 与 `page.waitForResponse` 需放在点击操作的同一 Promise 等待组合中，避免竞态；下载文件可 `download.path()` 读取后计算 SHA-256。
- 导出按钮在截图/检查中必须有稳定选择器；保持中文界面文案与现有风格。
- 不产生未处理的 pageerror/console error；预期失败请求资源日志沿用现有过滤机制；页面错误与 console 错误必须为 0。
- 不触碰 `tmp/acceptance` 与 `data/default`；`data/acceptance-ui` 结束后保持清理。

## 验收

- `./scripts/run.sh node scripts/ui-check.mjs` 通过 **20 组**（普通模式不写 `docs/acceptance/ui/`）。
- `UI_SCREENSHOT_DIR=docs/acceptance/ui ./scripts/run.sh node scripts/ui-check.mjs` 通过并生成新截图（T06 负责最终入档与 README；T04 至少确认截图可生成、脱敏扫描通过）。
- `./scripts/run.sh npm test` 通过（不回归后端/已有测试）；`./scripts/run.sh node scripts/check-docs.mjs` 通过。
- 无新增依赖；不改 `vendor/**`、`packages/**`、`src/**`、`test/**`、`docs/**`。
- 提交信息中文；完成时不要自行改 `Status` 或追加 `## Resolution`（由 merger 关闭）。
