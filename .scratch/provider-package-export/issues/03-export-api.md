# T03 导出 API（两个 GET 路由 + 响应头 + 错误映射）

> Status: resolved
> Slice: 导出 API
> Blocked by: T02
> Write scope: `src/app.js`、`src/connector-service.js`、`test/package-export-api.test.js`（新文件）。不改 `src/package-manager.js`、`src/runtime-manager.js`、`public/**`、`scripts/**`、`vendor/**`、`packages/**`、`docs/**`。与 T05 并行：`src/connector-service.js` 只新增导出方法，不修改 `listConnectors()`/`detail()`/`publicPackage()`（T05 负责失败状态）；如发生文本冲突由 merger 处理，不要改 T05 的语义。

## 目标

在管理面新增两个导出路由，把 T02 的 `PackageManager.exportPackage` 暴露为二进制 zip 下载，带正确响应头与错误映射；补 API 级测试。导出必须独立于 runtime 加载状态，不触发 runtime 重启或连接变更。

## 输入与上下文

- 契约：[T01 ticket](01-docs-export-contract.md)、[spec.md](../spec.md)「设计 / 2. API」「T03 导出 API」、[technical-design.md](../../../docs/technical-design.md) §4.2/§4.4、[runbook.md](../../../docs/runbook.md) §4。
- 现有实现：
  - `src/app.js`：`routeAdmin()` 中 `/api/packages` 路由（`GET /api/packages`、`POST /api/packages/install`、`/^\/api\/packages\/([^/]+)(?:\/(enable|disable))?$/`）；`adminError()` / `notFound()` / `safeError()`；响应统一由 `fetch()` 加两个安全头；`/api/backup` 已有二进制附件响应范例（`content-type`/`content-disposition`/`content-length`）。
  - `src/connector-service.js`：`installPackageFromPath`、`installPackageFromZip`、`uninstallPackage`、`packageList` 等；`httpError` 用于 404/400 业务错误。
- 现有测试：`test/package.test.js`；`test/helpers.js` 的 `makeApp`、`installTestProvider`（`echo_probe` 自定义入口包）、`TOKEN` 等可直接复用。包 `packages/zentao`（随包 custom entry）与 `packages/github`（随包 `builtinService`）可用于 bundled 路由测试。
- 环境：Node v24.22.1，`./scripts/run.sh`；不新增依赖。

## 必须交付

### 1. `src/connector-service.js`

- 新增 `exportPackage(service, source)`（或等价命名）：校验 `isServiceId(service)`（非法 400 `invalid_input` 或交给 package manager）、`source` 为 `"installed" | "bundled"`，直接调用 `this.packages.exportPackage(service, source)` 并返回 `{ buffer, filename, sha256, service, version }`。
- 不调用 `this.runtime` 任何方法；不重启 runtime；不修改连接/包/日志中的秘密；不记录包内容。
- 可记录最小脱敏日志（可选，例如 `package_exported` { service, source, version }，不得含 zip 内容/凭据）。

### 2. `src/app.js`

在 `routeAdmin()` 中、现有 `/api/packages` 逻辑附近新增（注意与 `/api/packages/:service`、`/api/packages/bundled/...` 的匹配优先级；`bundled` 本身也是合法 service 名，勿让 `/api/packages/bundled/:service/export` 被已安装路由误匹配）：

```text
GET /api/packages/:service/export          → exportPackage(service, "installed")
GET /api/packages/bundled/:service/export  → exportPackage(service, "bundled")
```

- 路径段先 `decodePathSegment`，再经 `isServiceId` 校验；非法/编码穿越路径返回 404（`notFound()` 既有行为，不泄露目录信息）。
- 成功返回 `200`：
  - body = 导出 zip 字节；
  - `Content-Type: application/zip`；
  - `Content-Disposition: attachment; filename="<service>-<version>.zip"`（使用 T02 返回的已净化 `filename`）；
  - `Content-Length: <buffer.length>`；
  - `X-Package-SHA256: <sha256>`；
  - `Cache-Control: no-store`（可选但推荐）。
- 错误：沿用管理面 `{ error: { code, message } }` JSON 信封（抛出 `status`/`code` 的业务错误，或 `adminError`）；不得返回 zip 片段/包文件内容/绝对路径/凭据。
  - 未安装 / 随包不存在：404 `package_not_found`；
  - 非 custom entry / `builtinService`：400 `package_not_exportable`；
  - 清单损坏/非法/`service` 不一致：400 `invalid_package`；
  - 非法 service 路径：404；
  - 未授权：401 `unauthorized`（既有边缘鉴权）。
- 不提供 `.sha256` 下载路由：`/api/packages/:service/export.sha256`、`/api/packages/bundled/:service/export.sha256` 等必须 404（不能命中放宽的正则）。
- 导出不要求包启用或成功加载；API 内不得检查 runtime/provider 状态。禁用包、加载失败包（T05 完成后）、入口损坏包可导出；清单损坏返回 400。
- 不改变现有 `/api/packages*`、`/api/connectors*`、备份/恢复/重置路由行为；不把导出路径加入转发白名单（由边缘本地处理，不转发 runtime）。

### 3. 测试 `test/package-export-api.test.js`（新文件，使用 `makeApp` 与 `installTestProvider` 等 helper）

最低覆盖：

1. **已安装导出成功**：安装 `echo_probe`（`installTestProvider(ctx, "echo")`）→ `GET /api/packages/echo_probe/export`：
   - 200；`content-type` 为 `application/zip`；
   - `content-disposition` 含 `attachment; filename="echo_probe-1.0.0.zip"`；
   - `x-package-sha256` 为 64 位小写 hex 且等于对响应字节实算 SHA-256；
   - `content-length` 等于响应字节数；
   - `unzipSync` 后含 `echo_probe/connector.json`、`echo_probe/index.js`，不含 `.installed.json`，不含宿主 `node_modules` 相关条目。
2. **随包导出成功**：`GET /api/packages/bundled/zentao/export` → 200，文件名 `zentao-1.0.0.zip`，zip 含 `zentao/connector.json`、`zentao/index.js`、`zentao/provider.js`，无 `.installed.json`；即使 zentao 尚未安装也可导出。
3. **`builtinService` 拒绝**：安装 `hackernews`（或直接随包）后 `GET /api/packages/hackernews/export` → 400 `package_not_exportable`；`GET /api/packages/bundled/github/export` → 400 `package_not_exportable`；响应为 JSON 错误信封、非 zip。
4. **404/400 错误**：
   - 未安装的合法 service：`GET /api/packages/echo_probe/export` → 404 `package_not_found`；
   - 不存在的随包：`GET /api/packages/bundled/no_such/export` → 404 `package_not_found`；
   - 非法 service 路径（如 `Bad`, `..`, 编码斜杠/点段）→ 404；
   - 清单损坏（安装有效包后把 `dataDir/packages/<service>/connector.json` 写坏）→ 400 `invalid_package`；
   - 未授权请求 → 401。
5. **`.sha256` 路由不存在**：`GET /api/packages/echo_probe/export.sha256` 与 `GET /api/packages/bundled/zentao/export.sha256` → 404；导出后数据目录与包目录不新增 `.sha256` 文件。
6. **禁用包可导出**：`POST /api/connectors/echo_probe/disable` 后 `GET /api/packages/echo_probe/export` 仍 200 且 zip 完整；确认导出不改连接状态、不触发 runtime 重启（例如导出前后 `/api/connectors` 中该服务状态仍为 disabled/连接摘要不变；或断言导出前后服务状态一致）。
7. **重复导出一致**：同一资源两次 GET 的 `x-package-sha256` 与字节相同。
8. **安装往返（API）**：把已安装导出响应的 buffer 以 multipart 上传 `POST /api/packages/install` → 200 安装成功；`echo_probe` 动作可再次执行（`POST /v1/actions/echo_probe.echo` 或 `executeEcho` 等价调用），证明导出 zip 可再安装并加载动作。若删除/替换冲突需先卸载原包再安装同一导出包，确保从导出 zip 安装路径真实走通。
9. **导出独立于 runtime 加载**：入口损坏但不重启时导出仍 200（例如把已安装 `echo_probe/index.js` 写坏后直接 GET 导出成功）；不要求 T05 的加载失败降级（T04/T06 再覆盖失败包 API/UI 集成）。

## 验收

- `./scripts/run.sh npm test` 全部通过（现有 59 项 + 新增；不得删减既有断言）。
- 新增测试使用临时数据目录与假包，不访问外网、不读真实凭据、不触碰 `tmp/acceptance` 或 `data/default`。
- 无新增依赖；`vendor/**`、`packages/**`、`public/**` 未改；`/openapi.json` 路径集不变（导出是边缘管理路由，不进 OpenAPI）。
- 提交信息中文；完成时不要自行改 `Status` 或追加 `## Resolution`（由 merger 关闭）。

## Resolution

- **提交**：合并提交 `e793494`（`合并 T03：Provider 包导出 API`，主工作区 `feature/provider-package-export` 上 `git merge --no-ff ticket/ppe-t03-export-api`，`ort` 策略无冲突）；实现提交 `4acbc69`（`实现 Provider 包导出 API：两个 GET 路由、响应头与错误映射`，worktree `.worktrees/ppe-t03`，基线 `f595d47`）。
- **修改文件**：仅 `src/app.js`（+30）、`src/connector-service.js`（+15）、新增 `test/package-export-api.test.js`（+455）；T02 已改的 `src/package-manager.js` 未被再改；`src/runtime-manager.js`、`public/**`、`scripts/**`、`vendor/**`、`packages/**`、`docs/**`、`.scratch` 其他 ticket/spec 未改；`package.json`/锁文件、`.worktrees/ppe-t03` 未动；`git status --short` 干净。
- **diff 复核结论**：未发现功能/契约缺陷，允许合并。逐项核对：
  - **路由与优先级**（`src/app.js`）：`/api/packages/bundled/:service/export` 先于 `/api/packages/:service/export` 匹配，故 `bundled` 作为合法 service 名时 `GET /api/packages/bundled/export` 导出已安装的 `bundled`，`/api/packages/bundled/<x>/export` 始终走随包来源，`/api/packages/bundled/bundled/export` 不会回退到已安装包；两个正则均锚定 `/export` 结尾，`.sha256`、多余路径段、尾斜杠与非 GET 方法均落空为 404（不泄露 `not_found` 细节）。导出路由位于既有 `/api/packages`、`/api/packages/install` 与 `/api/packages/:service` 正则之间，未改变既有 `/api/packages*` 匹配行为。
  - **先解码再校验**：路径段统一 `decodePathSegment` 后经 `isServiceId`（`[a-z0-9_-]{1,100}`）校验，非法/编码斜杠/点段穿越返回通用 404；合法编码（如 `echo%5Fprobe`）可正常导出且字节一致。`ConnectorService.exportPackage` 再次校验 service 与来源（非法 400 `invalid_input`）。
  - **响应头**：成功 `200`，`Content-Type: application/zip`、`Content-Disposition: attachment; filename="<service>-<version>.zip"`、`Content-Length` 为实际字节数、`X-Package-SHA256` 为整份 zip 的 64 位小写 hex、`Cache-Control: no-store`；文件名沿用 T02 已净化 `filename`（版本串含 `/`、`..`、引号、换行、制表符时响应头仍安全）；`X-Content-Type-Options: nosniff`/`Referrer-Policy: no-referrer` 由 `fetch()` 统一附加。
  - **错误映射**：未安装/随包不存在 404 `package_not_found`；`builtinService` 400 `package_not_exportable`；清单损坏、非法或 `service` 不一致 400 `invalid_package`；未授权 401 `unauthorized`（`WWW-Authenticate: Bearer`）；全部为 JSON `{error:{code,message}}` 信封，无 `Content-Disposition`/`X-Package-SHA256`、无 zip 片段、无数据目录绝对路径或清单原文。已安装目录存在但缺 `connector.json` 归为 404 `package_not_found`，与 T02 已接受决策、现有 `readInstalled()` 语义和本 ticket 一致（文档措辞精确化见给 T06 的说明）。
  - **`.sha256`**：无下载路由（已安装/随包/带尾段均 404）；成功、失败与拒绝导出均不在数据目录或包目录产生 `.sha256` 文件。
  - **独立性与副作用**：`ConnectorService.exportPackage` 只调用 `this.packages.exportPackage` 并记最小脱敏日志 `package_exported`（service/source/version），不访问 `this.runtime`、不加载/import 入口、不改包文件与启用状态；导出入口在 `routeAdmin()` 内本地处理，未加入 `isForwardableControlPlanePath()`/OpenAPI（路径集仍 23 条），不进转发白名单；禁用包与入口损坏包导出均 200，导出前后 runtime 实例引用、`/api/connectors` 快照与包启用状态不变（测试断言）。
  - **测试覆盖**：12 个用例覆盖 ticket 9 项并补充 bundled 名称优先级、编码路径、方法限制、`ConnectorService` 参数校验、已安装清单缺失 404、版本文件名净化等边界；含往返安装（导出 zip 经 multipart `/api/packages/install` 重新安装并执行 `echo_probe.echo`）、禁用包导出、入口损坏导出、文件名/响应头安全。
- **给 T05 合并的风险提示**：T03 在 `src/connector-service.js` 的唯一改动是在 `packageList()` 之后、`upstreamError()` 之前新增 `exportPackage()` 方法（约 429–443 行），属独立方法区；T05 预期改动位于 `listConnectors()`（约 54–109 行）、`detail()`（约 122–214 行）及紧随 `listConnectors()` 之后新增的 `loadFailure()` 辅助方法。两区域不相邻、无文本重叠，`ort` 合并预计无冲突（T05 分支当前基于 `f595d47`，合并前需先纳入 T03 tip `e793494` 或 rebase；T05 未改 `src/app.js`、`src/package-manager.js` 的 `exportPackage` 区与 `test/package-export-api.test.js`）。合并/变基后务必保留 `exportPackage()` 方法，并运行 `npm test` 确认 T03 的 12 个导出 API 用例与 T05 的加载失败用例同时通过；失败包导出复用 `installed` 来源即可，无需为导出另加分支。
- **给 T04 的注意**：
  - 已安装详情/禁用页/失败页用 `GET /api/packages/<service>/export`；「安装 Provider 包」弹窗的未安装 custom entry 行用 `GET /api/packages/bundled/<service>/export`；按「已安装/随包」语境选路由，不要按 service 名推断（service 名可为 `bundled`）。
  - 用现有 `api(path, { raw: true })` 读取原始响应：文件名取 `Content-Disposition` 的 `filename="..."`（已净化，可能不等于清单原始 version），SHA-256 取 `X-Package-SHA256`；错误响应为 JSON 信封，需按非 2xx/内容类型走既有错误提示，不解析为 zip。
  - 导出不改变 runtime/连接状态，按钮无需等待 runtime 就绪；`builtinService` 不显示导出；不下载 `.sha256`。
- **给 T06 的注意**：
  - 文档措辞精确化（沿用 T02 遗留）：`docs/technical-design.md` 第 109/111 行等「清单缺失 400」应改为「已安装目录或清单不存在 → 404 `package_not_found`；清单存在但损坏/非法/`service` 不一致 → 400 `invalid_package`；随包目录不存在 404，随包目录存在但清单缺失/损坏 400」。同步核对 `docs/connector-packages.md`、`docs/runbook.md`、`docs/functional-design.md`。
  - 测试计数：本任务合并后 `npm test` 为 83 项（T02 后 71 + T03 新增 12）；T05 落地后会再变，请统一更新 `AGENTS.md`、`docs/acceptance-record.md` 等计数。`/openapi.json` 路径集不变（23 条），导出为边缘管理路由、不进入 OpenAPI 或转发白名单；无新增依赖。
  - 验收需覆盖导出入口可见性（正常/禁用/失败/弹窗）、下载文件名与 SHA-256 对话框、以及“已安装行不重复导出、builtinService 无导出”；本任务未改文档正文与 UI。
- **验证**（Node v24.22.1，经 `./scripts/run.sh`）：
  - 合并前在 `.worktrees/ppe-t03` 运行 `node --test test/package-export-api.test.js` → 12/12 通过（fail 0、skipped 0）。
  - 合并后（`e793494`）`./scripts/run.sh npm test` → 83/83 通过（fail 0、cancelled 0、skipped 0，约 15.0s）。
  - 合并后 `./scripts/run.sh node scripts/check-docs.mjs` → 通过：扫描 38 个 Markdown 文件。
  - 合并后 `git diff --stat f595d47..e793494` 仅上述 3 个文件；关闭提交前 `git status --short` 干净。
- **结论与遗留**：T03 已合并并关闭；无阻塞遗留。仅余 T06 的文档错误措辞与计数同步。
