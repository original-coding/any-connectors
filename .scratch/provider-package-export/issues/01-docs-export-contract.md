# T01 导出能力与加载失败降级契约文档

> Status: resolved
> Slice: 契约
> Blocked by: none
> Write scope: `docs/functional-design.md`、`docs/technical-design.md`、`docs/connector-packages.md`、`docs/runbook.md`。只改这四份目标文档；不改代码、测试、脚本、vendor、packages、验收记录、截图或 `.scratch` 其他文件。

## 目标

按 `AGENTS.md` 的契约先行要求，在实现前把「Provider 资源包界面导出」与「Provider 加载失败降级」的目标契约写入目标文档，作为 T02–T06 的唯一验收依据。文档保持目标导向、只写目标状态，不写变更历史、不写待办清单。

## 输入与上下文

- 规划与已确认决策：[spec.md](../spec.md)（目标、设计决策 1–12、设计 1–5、任务图、测试矩阵、验收）。
- 现有目标文档相关位置：
  - [functional-design.md](../../../docs/functional-design.md) §2.1 连接管理、§2.2 Provider 包与人工分发、§2.4 控制台、§5 验收标准；
  - [technical-design.md](../../../docs/technical-design.md) §4.2 控制面适配器、§4.4 Provider 包与人工分发、§4.5 控制台、§6 依赖与体积、§7 测试与验收；
  - [connector-packages.md](../../../docs/connector-packages.md) §2 人工分发、安装与存储、§3 入口与加载契约、§5 依赖与体积；
  - [runbook.md](../../../docs/runbook.md) §4 Provider 包与人工分发、§7 排障。
- 现有实现事实（仅作定位，不写进目标文档）：`src/package-manager.js` 的 `loadEnabled()` 目前任一启用包加载失败会抛错并使启动失败；`packages/zentao` 是唯一 `entry` 自定义包，其余四个包为 `builtinService`；`public/app.js` 已有 `downloadBackup()` 与 `api(..., { raw: true })` 下载模式。

## 必须交付

四份文档都要更新为与下列契约完全一致的目标状态，且相互不矛盾：

### 1. `docs/functional-design.md`

- §2.2 增加 **导出资源包** 能力：已安装的 custom entry Provider 包从连接器详情页导出当前安装版本；未安装且随包附带的 custom entry Provider 包从「安装 Provider 包」弹窗对应行导出随包版本；导出 zip 可通过控制台/API 再次安装到另一 any-connectors；`builtinService` 包（GitHub、Hacker News、企业微信机器人、企业微信 MCP）不提供导出；已安装的包不在弹窗重复提供导出。
- §2.2 明确导出内容只含包自身文件（`connector.json`、入口/Provider 代码、资源文件、包自带真实 `node_modules`），排除 `.installed.json`、安装临时目录、宿主 `node_modules` 链接/junction、凭据与数据；文件名 `<service>-<version>.zip`；不生成 `.sha256` 文件，界面显示 zip 的 SHA-256 供复制；导出不依赖 Provider 是否启用或成功加载。
- §2.2 明确构建期不强制生成 Provider zip 或 `.sha256`，界面导出是必需产出通道；分发仍为 zip/本机目录人工安装，不建 registry/自动更新。
- §2.2 增加 **加载失败降级**：启用包加载失败不再阻断应用启动；失败按包记录，失败 Provider 不注册动作、不进入目录/MCP/`/v1`，其他 Provider 正常工作；失败包在连接器列表显示「加载失败」，详情可查看错误并导出、禁用、卸载；修复入口后重新启用/重装可恢复；禁用包仍保留连接与导出能力。
- §2.1 连接状态补充「已禁用」与「加载失败」的区分（加载失败是启用包的加载状态，不是禁用）；§2.4 控制台补充包导出入口、导出结果对话框（文件名 + 完整 SHA-256 可复制 + 关闭）和失败包详情。
- §5 验收标准补充导出与加载失败降级验收项（已安装/随包导出、往返安装加载、exclusions、禁用/失败可导出、`builtinService` 无导出、无 `.sha256` 文件、构建不强制 Provider zip）。

### 2. `docs/technical-design.md`

- §4.2 控制面适配器路径清单包含两个导出路由；说明它们由边缘处理、不转发 runtime、不依赖 runtime 状态。
- §4.4 新增 **资源包导出**：
  - 路由：`GET /api/packages/:service/export`（已安装）与 `GET /api/packages/bundled/:service/export`（随包）；`service` 走 `isServiceId` 校验；不提供 `.sha256` 下载路由。
  - 成功响应：`Content-Type: application/zip`、`Content-Disposition: attachment; filename="<service>-<version>.zip"`、`Content-Length`、`X-Package-SHA256: <64 hex>`；成功返回二进制 zip，不套 JSON；错误沿用管理面 JSON 错误信封。
  - 错误：未安装/随包不存在 404 `package_not_found`；非法 service 路径 404；`builtinService` 400 `package_not_exportable`；清单损坏/非法/`service` 不一致 400 `invalid_package`。
  - 导出核心：共享包目录遍历；`lstat`/dirent 判断不跟随符号链接/junction；排除 `.installed.json`；保留包自带真实 `node_modules`；不读取包目录之外；稳定排序 + 固定时间戳 + 固定压缩参数保证同内容重复导出 SHA-256 稳定；zip 唯一顶层目录 `<service>/`；文件名安全字符处理；不生成 `.sha256` 文件；不加载 Provider 入口、不读取凭据、不访问 runtime、不触发 runtime 重启或连接变更；禁用/加载失败包只要包目录可读即可导出（不要求入口可加载）。
  - 与 `treeChecksum()` 共用遍历/排除规则，checksum 行为不变。
  - 构建与发布不强制生成 Provider zip/`.sha256`；`scripts/release.*` 不改为打包 Provider 资源包；不新增运行时依赖（复用 `fflate` 与 Node `crypto`）。
- §4.4 新增 **加载失败降级**：
  - 启动/重建时 `loadEnabled()` 按包捕获加载失败（记录失败 `service`、错误码/消息），继续加载其他包；保持 `.installed.json` 与包文件不变；runtime 仅注册成功加载的 custom providers；失败 Provider 的动作不进入目录、`/v1` 与 MCP `list_apps`/`search_actions`。
  - 控制面暴露：`GET /api/connectors` 中失败包条目 `status: "load_failed"` 且带 `loadError: { code, message }`；`GET /api/connectors/:service` 返回仅包信息详情：`{ service, displayName, loadFailedPackage: true, loadError: { code, message }, package: <publicPackage> }`；`package.enabled` 保持 `true`。
  - 恢复：修复入口后重新启用/重启、重装有效包或禁用后重启用，成功后清除失败状态并恢复正常；`builtinService` 与远端 MCP 不受影响；安装期入口校验仍保持非破坏性（安装失败不替换现有包）。
- §4.5 控制台补充导出按钮位置与导出结果对话框、加载失败列表/详情展示。
- §7 测试与验收的目标描述可补充导出/加载失败自动化与 UI 检查（计数由 T06 最终同步；T01 不写死具体数字，除非已有对应事实）。

### 3. `docs/connector-packages.md`

- §2 人工分发/安装与存储：
  - 新增 **界面导出**：已安装 custom entry 包（正常/禁用/加载失败）与未安装随包 custom entry 包可导出；`builtinService` 不导出；导出不依赖启用状态或加载成功；已安装包从详情页导出当前安装版本，未安装随包从安装弹窗导出随包版本。
  - 明确导出 zip 布局与排除项：唯一顶层目录 `<service>/`；含 `connector.json`、入口/Provider 代码、资源文件与包自带真实 `node_modules`；不含 `.installed.json`、安装临时目录、宿主 `node_modules` 链接/junction、凭据与数据；路径使用 `/`、稳定排序、固定时间戳（同内容重复导出 SHA-256 稳定）；文件名 `<service>-<version>.zip`，不生成 `.sha256` 文件，界面展示 SHA-256 供核对。
  - 明确导出 zip 可直接作为上传 zip 再安装（现有根目录/唯一顶层目录规则兼容）；分发仍以人工 zip/本机目录为主，不建 registry/自动更新；构建期不强制生成 Provider zip/`.sha256`，手工 `dist/packages/` 不作为实现依赖。
  - **加载失败降级**：启用包加载失败按包记录、不阻断启动与其他包加载；失败 Provider 不注册动作/不进入 MCP；包文件与 `.installed.json` 不变；失败包可导出、禁用、卸载；修复或重装/重新启用后恢复；安装期入口校验失败仍不替换现有包。
  - 错误码补充 `package_not_exportable`，并说明导出错误映射（`package_not_found`、`invalid_package`）。
- §3 入口与加载契约：说明加载失败的判定（入口不可加载、导出形状不符、`definition.service` 不一致等）在安装期拒绝安装；在启动/重建期降级为按包失败并保持可导出/可禁用/可卸载。
- §5 依赖与体积：说明导出复用现有 `fflate` 与 Node `crypto`，不新增运行时依赖。
- §6 信任与安全：导出内容不含 `.installed.json`、宿主链接、凭据、数据目录或 runtime；导出结果只含包自身文件与 SHA-256。

### 4. `docs/runbook.md`

- §4 增加控制台导出操作与 API 示例（安装/已安装来源与随包来源各一条 `curl`，保存 zip 与 `X-Package-SHA256` 核对；强调不生成 `.sha256` 文件、导出后可在另一实例通过「安装 Provider 包」上传 zip 安装）。
- §4 补充加载失败降级说明：启动不再因单个坏包失败；控制台列表「加载失败」、详情可导出/禁用/卸载；修复入口后重新启用或重装恢复；查看日志事件 `package_load_failed`。
- §7 排障增加「Provider 包加载失败」条目与 `package_not_exportable` 错误码说明。
- §6.2 测试命令旁的数量说明如与现状不一致可留待 T06 统一更新；本 ticket 不要求提前写新数字。

## 契约要点（实现与文档必须一致）

1. 导出 API：`GET /api/packages/:service/export`、`GET /api/packages/bundled/:service/export`；成功 200 二进制 zip，头：`Content-Type: application/zip`、`Content-Disposition: attachment; filename="<service>-<version>.zip"`、`Content-Length`、`X-Package-SHA256`（64 位小写 hex，整份 zip 的 SHA-256）。
2. 错误：404 `package_not_found`；非法 service 路径 404；400 `package_not_exportable`（`builtinService`）；400 `invalid_package`（清单损坏/非法/`service` 不一致）；一律管理面 JSON 错误信封。
3. 导出内容：唯一顶层目录 `<service>/`；包含包内全部常规文件（含包自带真实 `node_modules`）；排除 `.installed.json` 与所有符号链接/junction；不读包外路径；稳定排序 + 固定时间戳保证重复导出 SHA-256 稳定；不生成 `.sha256` 文件。
4. 导出独立于 runtime：不加载 Provider、不读凭据、不触发 runtime 重启、不改连接或包文件；禁用包、加载失败包、清单合法但入口不可加载的包都可导出；清单损坏返回 400。
5. 加载失败降级：启动/重建按包记录失败并继续；失败 Provider 不进入目录/`/v1`/MCP；`GET /api/connectors` 失败项 `status:"load_failed"` + `loadError`；详情 `loadFailedPackage:true` + `loadError` + `package`（`enabled:true`）；修复/重装/重新启用后恢复。
6. 控制台：详情页（正常/禁用/失败 custom entry）与安装弹窗未安装随包 custom entry 提供导出；`builtinService` 不提供；已安装包不在弹窗重复提供；导出后显示文件名与完整 SHA-256（可复制）对话框；不提供 `.sha256` 下载。
7. 构建/依赖/边界：release 不强制 Provider zip/`.sha256`；不新增运行时依赖；不改 Provider 业务代码；不把自研连接器改成内置 Provider；不触碰人工验收环境。

## 约束

- 遵守 `AGENTS.md` 文档原则与工作原则；不写历史、不写待办、不写与目标无关的实现细节。
- 不得修改 `vendor/open-connector/**`、`packages/**`、`src/**`、`public/**`、`test/**`、`scripts/**`。
- 不触碰 `tmp/acceptance`、`data/default`；不提交临时产物。
- 完成时不要自行改 `Status` 或追加 `## Resolution`（由 merger 关闭）。

## 验收

- 四份目标文档覆盖上述契约要点且相互一致；链接有效。
- `./scripts/run.sh node scripts/check-docs.mjs` 通过。
- `git diff` 仅涉及写作用域内四份文档；提交信息为中文。
- 实现阶段（T02–T06）可直接以本 ticket 与四份文档作为契约验收，无需再向 lead 询问设计决定。

## Resolution

- **提交**：合并提交 `ee21dca`（`合并 T01：导出与加载失败降级契约文档`，主工作区 `feature/provider-package-export` 上 `git merge --no-ff ticket/ppe-t01-docs`，无冲突）；实现提交 `f8dd1ed`（`文档：补充 Provider 资源包导出与加载失败降级契约`，worktree `.worktrees/ppe-t01`，基线 `4dcb820`）。
- **修改文件**：仅写作用域四份文档——`docs/functional-design.md`、`docs/technical-design.md`、`docs/connector-packages.md`、`docs/runbook.md`（4 files changed, 73 insertions(+), 14 deletions(-)）；未改代码、`vendor/`、`packages/`、验收记录、`AGENTS.md`、`README.md`、`.scratch` 其他文件。
- **契约核对（要点 1–7）**：
  1. 导出 API：`GET /api/packages/:service/export` 与 `GET /api/packages/bundled/:service/export` 在技术设计 §4.2/§4.4、包规范 §2、runbook §4.1 一致；成功响应 200 二进制 zip，`Content-Type: application/zip`、`Content-Disposition: attachment; filename="<service>-<version>.zip"`、`Content-Length`、`X-Package-SHA256`（64 位小写 hex，整份 zip）。
  2. 错误：404 `package_not_found`、非法 `service` 路径 404、400 `package_not_exportable`、400 `invalid_package`，沿用管理面 `{error:{code,message}}` JSON 信封，四份文档一致。
  3. 导出内容：唯一顶层 `<service>/`、包内常规文件（含包自带真实 `node_modules`）、排除 `.installed.json` 与全部符号链接/junction、不读包外路径、稳定排序与固定时间戳/压缩参数保证 SHA-256 稳定、不生成 `.sha256` 文件；技术设计与包规范一致。
  4. 独立于 runtime：不加载入口、不读凭据/数据、不触发重启或连接变更；禁用包、加载失败包、清单合法但入口不可加载/缺失的包可导出，清单缺失/损坏返回 `invalid_package`。
  5. 加载失败降级：按包记录并继续加载其他包；失败 Provider 不进入目录/`/v1`/MCP；列表 `status: "load_failed"` + `loadError`，详情 `loadFailedPackage: true` + `loadError` + `package`（`enabled: true`）；修复、重装、禁用后重新启用可恢复；与安装期非破坏性校验区分。
  6. 控制台：详情页（正常/禁用/加载失败）与安装弹窗未安装随包 custom entry 提供导出；`builtinService` 不提供；已安装包不在弹窗重复提供；结果对话框含文件名、完整可复制 SHA-256、关闭；无 `.sha256` 下载。
  7. 构建/依赖/边界：release 不强制 Provider zip/`.sha256`，不新增运行时依赖（复用 `fflate` 与 Node `crypto`），不改 Provider 业务代码、不把禅道改为内置 Provider，未触碰人工验收环境。
- **验证**（合并后集成分支 `ee21dca`，Node v24.22.1，`./scripts/run.sh`）：
  - `./scripts/run.sh node scripts/check-docs.mjs` → 通过：扫描 38 个 Markdown 文件。
  - `./scripts/run.sh npm test` → 59/59 通过（fail 0、cancelled 0、skipped 0）。
  - `git status --short` 干净；`.worktrees/ppe-t01` 保留未删除。
- **复核结论 / 保留意见**：
  - 四份文档相互一致，未发现与 ticket 契约要点冲突或遗漏；允许合并并关闭。
  - 保留意见（非阻塞，T06 处理）：`docs/technical-design.md` §7 仍写 `npm test`（59 项）与 `ui-check.mjs`（19 组）并已列出新增导出/加载失败自动化与 UI 检查；T02–T05 落地后实际数量会变化，T06 需统一同步此两处计数及 `docs/runbook.md` §6.2 数量说明。
  - 提醒 T02：`technical-design.md` 明确“排除 `.installed.json`（任意层级）”，与现有 `treeChecksum()` 在任意层级跳过 `.installed.json` 的行为一致，实现时请保持两条路径同一规则。
  - 契约要点 7 中的“不改 Provider 业务代码/不把自研连接器改成内置 Provider/不触碰人工验收环境”为实现约束，未写入目标文档正文（符合目标文档原则）；现有文档已明确禅道为 custom entry 包、四个内置 Provider 为 `builtinService`。
