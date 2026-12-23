# Provider 资源包界面导出实施规划

> 基线：`main` = `0a0c081`（远端已同步；Windows Provider 包 junction 修复已包含）。
> 状态：待实施；供另一会话按本规划执行。
> 目标文档：`docs/functional-design.md`、`docs/technical-design.md`、`docs/connector-packages.md`、`docs/runbook.md`。
> 本规划不改变 Provider 代码（不改 `packages/zentao/provider.js`、`index.js`），不把自研连接器改成应用内置 Provider。

## 目标

给自定义入口 Provider 包增加可在控制台导出的能力，使自研连接器能够以资源包形式分发：

- 已安装的 Provider 包可以从连接器详情页导出当前安装版本；
- 未安装、随 any-connectors 附带的 Provider 包可以从「安装 Provider 包」弹窗直接导出；
- 导出的 zip 可再次通过控制台/API 安装到另一 any-connectors；
- 导出不依赖 Provider 是否启用或是否成功加载；
- 同一份导出核心同时服务于已安装包和随包包，不新增构建期 Provider zip 的强制要求。

## 已确认的设计决策

1. 所有自研连接器（含禅道和以后新增的）统一走**可安装 Provider 资源包**；不改成应用内置 Provider。
2. 现有 GitHub、Hacker News、企业微信机器人、企业微信 MCP 仍是 `builtinService`，不提供导出。
3. 界面提供导出入口：
   - 已安装的自定义入口 Provider：连接器详情页（含已禁用/加载失败状态）。
   - 未安装、随包附带的 custom entry Provider：「安装 Provider 包」弹窗对应行。
   - `builtinService` 不显示导出。
4. 已安装时导出数据目录中的当前版本；未安装时导出随包版本。
5. 导出内容只包含 Provider 包自身文件：`connector.json`、入口/Provider 代码、资源文件、包自带的真实 `node_modules`；必须排除 `.installed.json`、安装临时目录、运行时创建的宿主 `node_modules` 链接/junction、凭据和数据。
6. 导出文件名固定为 `<service>-<version>.zip`；不生成 `.sha256` 文件；导出完成后界面显示 zip 的 SHA-256 供复制。
7. 分发方式为 zip/本机目录，通过控制台/API 人工安装；暂不建立 registry、自动更新服务或独立 MCP 分发。
8. 不支持本设计之前的旧 any-connectors 版本；不做跨版本兼容承诺。
9. 依赖规则不变：宿主提供 `@oomol-lab/open-connector/provider`；Provider 额外 npm 依赖必须随包提供；安装时不联网 `npm install`；不得复制 OpenConnector runtime。Windows 使用 junction，Linux/macOS 使用符号链接。
10. 同一个 `service` 的新包覆盖旧包，连接/配置保留并重建 runtime；不强制版本递增，版本递增作为分发纪律。
11. 构建期不强制生成 Provider zip 和 `.sha256`；界面导出是必需的产出通道。现有手工生成的 `dist/packages/` 目录不作为实现依赖。
12. 已安装但禁用、以及加载失败的 custom entry 包仍可导出；导出不要求 Provider 成功加载。

## 非目标

- 不把禅道改成 OpenConnector 内置/上游 Provider，也不修改 `vendor/open-connector` 的 Provider 文件、KEEP、catalog 或 checksum。
- 不改 Provider 的业务逻辑、动作集合、鉴权方式。
- 不增加独立 MCP 服务、自动更新、内部 registry、包市场。
- 不引入新的运行时依赖；复用 `fflate` 与 Node `crypto`。
- 不修改 release 构建以强制产出 Provider 资源包；`scripts/release.mjs` 继续只打包应用。
- 不新增跨版本兼容层；不保证在设计前版本上安装新资源包。

## 现有实现锚点

- `packages/zentao`：当前唯一自定义入口包（`entry: "index.js"`）；其他四个包为 `builtinService`。
- `src/package-manager.js`：
  - `treeChecksum()` 遍历包文件并跳过 `.installed.json` 与符号链接；
  - `prepareImport()` 在缺少 `node_modules` 时创建指向宿主 `node_modules` 的链接/junction；
  - `loadEnabled()` 加载已启用包，当前任一包失败会抛错。
- `src/runtime-manager.js`：`open()` 接收 `loaded.customProviders` 并创建 runtime。
- `src/connector-service.js`：`packageList()`、`detail()`、`installPackageFrom*`、`uninstallPackage()`；当前禁用包的详情是 `disabledPackage` 分支。
- `src/app.js`：`/api/packages`、`/api/packages/install`、`/api/packages/:service` 管理路由。
- `public/app.js`：`renderDetail()`、`openPackageModal()`、`downloadBackup()` 与 `api(..., { raw: true })` 下载模式。
- `scripts/ui-check.mjs`：无头 UI 检查与截图入口。
- 当前无 Provider 包 UI 导出；当前服务启动采用 fail-fast 加载，失败包会导致应用无法启动。

## 设计

### 1. 导出核心

新增一个共享的包文件遍历/打包逻辑，建议放在 `src/package-manager.js` 或独立模块中：

- `collectPackageFiles(directory)` 或等价 helper：
  - 按包目录遍历，排除 `.installed.json`；
  - 用 `lstat`/dirent 判断，**不跟随符号链接/junction**；跳过符号链接；
  - 保留包自带的真实 `node_modules` 目录及其真实文件；宿主 `node_modules` 链接会被符号链接判断跳过；
  - 不读取包目录之外的路径；
  - 返回稳定排序的相对路径和内容。
- `exportPackage(service, source)`（source 为 `installed` 或 `bundled`）：
  - 校验 `service` 合法；读取并校验 `connector.json`；
  - 拒绝 `builtinService` 包（`package_not_exportable`）；
  - 已安装包用 `installedDir(service)`；随包包用 `bundledDir/<service>`；
  - 用 `fflate.zipSync` 生成 zip，唯一顶层目录使用 `<service>/`，文件路径使用 `/` 分隔；
  - 使用固定时间戳和稳定排序，保证同一内容重复导出的 SHA-256 稳定；
  - 计算 zip 的 SHA-256 并返回 `{ buffer, filename, sha256, service, version }`；
  - `filename = `${service}-${version}.zip``；对文件名做安全字符处理，禁止路径分隔符/控制字符。
- 可复用/重构 `treeChecksum()` 与导出遍历，避免两套排除规则；重构后现有 `test/package.test.js` 的 checksum 行为必须不变。
- 导出不得触发 Provider 加载、不得读取/写入凭据、不得访问 runtime、不得随包生成 `.sha256` 文件。

### 2. API

在 `src/app.js` 的管理路由中新增（需要 `isServiceId` 校验）：

```text
GET /api/packages/:service/export
  → 导出已安装的 custom entry Provider 包
GET /api/packages/bundled/:service/export
  → 导出随包附带的 custom entry Provider 包
```

响应：

```text
Content-Type: application/zip
Content-Disposition: attachment; filename="<service>-<version>.zip"
Content-Length: <bytes>
X-Package-SHA256: <64 hex>
```

- 成功时返回二进制 zip；不使用 JSON 包装。
- 错误：
  - 未安装/不存在：404 `package_not_found`（或现有等价错误）；
  - 非 custom entry / `builtinService`：400 `package_not_exportable`；
  - 清单损坏/入口不可读：沿用现有 400 `invalid_package` 或明确的导出错误；
  - 路径非法：沿用 404/安全拒绝。
- 不提供 `.sha256` 下载路由。
- API 必须独立于 runtime 加载状态；禁用/加载失败的包只要能读到包目录即可导出。

### 3. 界面

- `public/app.js`：
  - 连接器详情页：当 `packageInfo` 且 `!packageInfo.builtinService` 时，在包操作区添加「导出资源包」按钮；已安装时 GET `/api/packages/:service/export`。
  - 禁用包详情分支（`detail.disabledPackage`）：同样显示「导出资源包」。
  - 加载失败包详情分支（由任务 T05 提供）：也显示「导出资源包」。
  - 「安装 Provider 包」弹窗：对 available 列表中**未安装**且为 custom entry（无 `builtinService`、有 `entry`）的包，在安装按钮旁增加「导出」；GET `/api/packages/bundled/:service/export`。已安装的 available 行不重复提供导出（详情页提供已安装版本）；`builtinService` 不显示导出。
  - 导出下载复用现有 `api(path, { raw: true })` 模式：解析 `Content-Disposition` 文件名与 `X-Package-SHA256`；
  - 下载后显示导出结果对话框（或等价的现有模态）：
    - 文件名；
    - SHA-256 完整值（可复制）；
    - 关闭按钮；
    - 不下载 `.sha256` 文件。
  - 禁用/加载失败状态下导出按钮不因运行状态禁用。
- 不改变现有安装/启用/禁用/卸载按钮行为。

### 4. 加载失败前提（Q3 的必要实现）

当前 `PackageManager.loadEnabled()` 遇到任意启用包加载失败会抛错，`App.start()` 随之失败；这样「加载失败的包仍可从界面导出」无法成立。因此必须做最小降级：

- 将 Provider 包加载失败从应用启动失败改为**按包记录失败**：
  - `loadEnabled()` 继续加载其他包；记录失败 service、错误消息/码、保持 `.installed.json` 与包文件不变；
  - `RuntimeManager` 使用成功的 custom providers 启动 runtime；不注册失败 Provider 的动作；
  - 暴露失败状态给 `ConnectorService` 的列表/详情 API；
- 详情页对启用但加载失败的 custom entry 包返回仅包信息的详情（类似现有 `disabledPackage` 分支，但带 `loadError`）；界面显示失败状态和导出/卸载/禁用入口；
- 失败 Provider 不进入 MCP 工具/list_apps；
- 测试覆盖：安装有效包后破坏其入口/使其加载失败，重建/重启应用仍能启动并可导出；其他正常 Provider 仍可加载。
- 此项为已确认设计 Q3（加载失败可导出）的落地前提，不实现则不能声称满足 Q3。

### 5. 构建与版本

- 不修改 `scripts/release.mjs`、`scripts/release.sh` 来强制生成 Provider zip 或 `.sha256`。
- 如后续需要批量分发，可另建辅助命令，但不纳入本次验收必需项。
- `connector.json` 的版本不强制递增；同一 service 可覆盖更新。导出文件名按清单中的 `version`。
- 不修改 `packages/zentao/provider.js`、`index.js`；禅道继续作为 custom entry Provider。
- 不使用手工生成的 `dist/packages/zentao-1.0.0.zip` 作为测试来源或交付前提；需要时由新导出逻辑重新生成。

## 任务图

| ID | 任务 | 依赖 | 交付 |
| --- | --- | --- | --- |
| T01 | 更新目标文档契约 | 无 | 功能/技术/包规范/runbook 先写清导出 API、内容、文件名、哈希、无 .sha256 文件、构建可选 |
| T02 | 导出核心与测试 | T01 | 共享包遍历、`exportPackage`、deterministic zip、SHA-256、已安装/随包来源；`test/package.test.js` |
| T03 | 导出 API | T02 | 两个 GET 路由、响应头、错误码、安全校验；测试 |
| T04 | UI 导出 | T03、T05 | 详情页/禁用页/失败页/弹窗导出按钮、下载与 SHA-256 结果对话框；`scripts/ui-check.mjs` |
| T05 | 加载失败降级 | T02 | 非致命包加载失败、失败状态暴露、失败包详情/UI 可导出；测试 |
| T06 | UI 检查、文档与验收 | T04、T05 | UI 检查/截图、目标文档同步、验收记录、全量门禁 |

关键路径：`T01 → T02 → T03 → T05 → T04 → T06`；T04 需等待 T05 的失败详情状态。

## 详细任务

### T01 目标文档契约

先更新，遵循 `AGENTS.md` 的契约先行：

- `docs/functional-design.md`：Provider 包管理增加「导出资源包」能力、custom entry 与 builtinService 的区别、已安装/随包来源。
- `docs/technical-design.md`：导出 API、文件内容、SHA-256 响应头、独立于 runtime、加载失败降级、构建不强制 Provider zip。
- `docs/connector-packages.md`：包界面导出、zip 内容与 exclusions、文件名、无 `.sha256` 文件、同一顶层目录 `<service>/`、构建可选。
- `docs/runbook.md`：控制台操作和 API 导出示例（仍以人工分发为主）。
- 保持文档目标导向，不写变更历史；待实现完成后再写验收证据。

### T02 导出核心

- 在 `src/package-manager.js` 实现共享文件收集与 `exportPackage`。
- 保留现有 `treeChecksum` 行为；如抽取 traversal，需确保 checksum 与现有测试一致。
- 不跟随 symlink/junction；排除 `.installed.json`；包含真实 `node_modules`。
- zip 根目录 `<service>/`；固定 mtime/排序；返回 zip buffer、文件名、SHA-256。
- 校验：
  - `connector.json` 的 `service` 与参数一致；
  - `builtinService` 拒绝；
  - service/文件名安全；拒绝路径逃逸。
- 测试：
  - 已安装导出和随包导出；
  - `.installed.json` 不在 zip；
  - 安装后生成的宿主 `node_modules` 链接不在 zip；
  - 包自带真实 `node_modules` 在 zip 中；
  - 重复导出 SHA-256 稳定；
  - 文件名 `<service>-<version>.zip`；
  - `builtinService` 导出被拒；
  - 禁用包可导出。

### T03 导出 API

- `src/app.js` 新增两个 GET 路由，注意与现有 `/api/packages/:service` 正则及 `bundled` 路径的优先级。
- `src/connector-service.js` 增加对应导出方法（调用 package manager，不调用 runtime）。
- 响应头/二进制响应；错误映射复用现有 `adminError` / 错误码。
- 测试（可在 `test/package.test.js` 或新测试文件）：
  - 200 + zip 可解压；
  - `Content-Disposition` 文件名、`X-Package-SHA256` 等于 zip 哈希、`Content-Length`；
  - 404/400 错误；
  - 不生成 `.sha256` 文件/路由；
  - 禁用和加载失败包可导出（加载失败相关依赖 T05）。

### T04 UI 导出

- 修改 `public/app.js`：
  - 详情页操作区；
  - `disabledPackage` 分支；
  - 失败包详情分支（T05）；
  - `openPackageModal()` available 行（仅未安装 custom entry）；
  - 下载和 SHA-256 结果对话框；复制哈希。
- 复用 `request(..., { raw: true })`；读取 `content-disposition` 和 `x-package-sha256`。
- 确保 installed 版本与 bundled 版本的路由选择正确，已安装行不在弹窗重复导出。
- 不改 `builtinService` 的 UI。
- 在 `scripts/ui-check.mjs` 增加 UI 检查组：
  - 自定义已安装 Provider 显示导出按钮；
  - 未安装的随包 custom entry 显示导出按钮；
  - `builtinService` 不显示；
  - 导出后文件下载和 SHA-256 显示；
  - 禁用/失败包导出入口。
- 视需要更新 `public/styles.css` 的模态/按钮样式；截图入档到 `docs/acceptance/ui/` 如项目惯例要求。

### T05 加载失败降级

- `src/package-manager.js`：`loadEnabled()` 改按包捕获加载失败，记录失败信息，继续处理其他包；不删除包、不改 `.installed.json` 的启用状态。
- `src/runtime-manager.js`：传递/保存失败列表；启动 runtime 时过滤失败 Provider；不因失败包阻塞启动。
- `src/connector-service.js`：暴露失败包的 `loadError`；`detail()` 对「已启用但加载失败」的 custom entry 包返回包详情而非抛出；保留 `disabledPackage` 语义。
- `public/app.js`：失败包详情的状态文案和「导出资源包」入口；不把失败包显示为正常可用 Provider。
- 测试：
  - 用有效包安装后修改入口使其加载失败，重启/重建应用仍启动；
  - 失败包可导出；其他正常 Provider 仍加载；
  - 失败 Provider 不出现在 MCP 工具/list_apps 中；
  - 修复/重新安装/禁用后恢复正常。
- 如执行时发现启动模型不适合改动，必须在验收前显式说明 Q3 未满足，不可静默跳过。

### T06 UI 检查、文档与验收

- 运行：
  - `./scripts/run.sh npm test`
  - `./scripts/run.sh node scripts/check-docs.mjs`
  - `./scripts/run.sh node scripts/ui-check.mjs`
  - 项目要求的其它门禁（如 `./scripts/run.sh npm run verify`）。
- 同步真实测试数量（`npm test` 当前 59，新增后更新 `AGENTS.md`、`docs/acceptance-record.md`、`docs/release.md` 等处的计数/说明）。
- 更新：
  - `docs/core-chain-checklist.md`：Provider 导出、禁用/失败包导出、包内容 exclusions、安装往返。
  - `docs/acceptance-record.md`：新增本次验收证据（环境、命令、结果、无凭据/数据泄露）与未验证项；必要时 UI 截图。
  - `docs/functional-design.md`/`docs/technical-design.md`/`docs/connector-packages.md`/`docs/runbook.md` 最终同步。
- 人工验证：从已安装禅道导出 zip，安装到另一个隔离 any-connectors 环境，确认 10 个只读动作加载；无需触碰 `tmp/acceptance`（除非用户明确要求）。
- 变更提交使用中文；不提交临时产物（`dist/` 通常被忽略）。

## 测试矩阵（最低）

| 场景 | 预期 |
| --- | --- |
| 已安装 custom entry 导出 | zip 可解压，含 connector.json/provider，无 `.installed.json` |
| 随包未安装 custom entry 导出 | 同上，来源为 bundled 版本 |
| 包自带真实 node_modules | zip 包含该目录 |
| 安装后宿主 node_modules 链接/junction | zip 不包含链接目标 |
| `builtinService` | 无导出入口；API 拒绝 |
| 禁用包 | 仍可导出 |
| 加载失败包 | 应用仍可启动，详情/API 可导出（T05） |
| 未安装包 / 不存在 | 404 |
| 非法 service/路径 | 404/400，不读取越界文件 |
| 文件名与 SHA-256 | `<service>-<version>.zip`；X-Package-SHA256 正确；无 `.sha256` 文件 |
| 重复导出 | 同一包 SHA-256 稳定 |
| 包安装往返 | 导出 zip 可安装并加载动作 |
| UI | 详情页/弹窗按钮可见性、下载、SHA-256 对话框、禁用/失败入口 |
| 构建 | 不新增 Provider zip 强制产物；release 仍通过 |

## 验收

- 已安装和随包包都能在界面导出，且导出结果可由 any-connectors 安装、加载；
- 导出内容符合 exclusions，不包含宿主 runtime 链接/凭据/数据；
- 禁用和加载失败包可导出；`builtinService` 无导出；
- 不生成 `.sha256` 文件；界面显示 SHA-256；构建不强制 Provider zip；
- Provider 代码未改动；不把自研连接器改为应用内置 Provider；
- 测试、UI 检查、文档检查、验收记录完整；无新增运行时依赖。

## 约束与注意

- 遵守 `AGENTS.md`：目标文档同步、中文文档/提交、凭据与验收证据脱敏、不触碰人工验收环境（未明确要求时）。
- 不得修改 `vendor/open-connector` Provider 文件或 `KEEP`/checksum；不得修改禅道 Provider 逻辑。
- 不得把 OpenConnector runtime 复制进 Provider 包；不得回退 Windows junction 修复。
- 导出 zip 必须使用包自身文件；不得读取或包含 `.installed.json`、数据目录、凭据或宿主 runtime。
- 加载失败导出依赖 T05；若 T05 被取消，需先调整已确认的 Q3 决策。
- 当前恢复/备份/安装/卸载逻辑不得被导出破坏；导出不应触发 runtime 重启或连接变更。
- Node 使用项目固定版本（仓库 `.tools/node24`；命令通过 `./scripts/run.sh`）。
- 不要求正式发布前版本兼容；不为设计前版本增加兼容层。
