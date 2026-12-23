# T02 导出核心（文件收集 + deterministic zip + SHA-256）

> Status: resolved
> Slice: 导出核心
> Blocked by: T01
> Write scope: `src/package-manager.js`、`test/package.test.js`。不改 `src/app.js`、`src/connector-service.js`、`src/runtime-manager.js`、`public/**`、`scripts/**`、`vendor/**`、`packages/**`、`docs/**`（其他文件由 T03–T06 负责）。

## 目标

在 `src/package-manager.js` 实现共享的包目录遍历与 `exportPackage(service, source)`，同时服务于已安装包与随包包，输出内容确定、可重复、带 SHA-256 的 zip；并用 `test/package.test.js` 覆盖核心测试矩阵。T03 的 API、T05 的失败包导出、T04 的界面导出都复用这一核心。

## 输入与上下文

- 契约：[T01 ticket](01-docs-export-contract.md)、[spec.md](../spec.md)「设计 / 1. 导出核心」与「T02 导出核心」、[connector-packages.md](../../../docs/connector-packages.md)、[technical-design.md](../../../docs/technical-design.md) §4.4。
- 现有实现：`src/package-manager.js` 的 `treeChecksum()`（跳过 `.installed.json` 与符号链接、`localeCompare` 排序）、`readManifest()`/`validateManifest()`（必填字段、`entry`/`builtinService` 互斥、`entry` 不得逃出包目录）、`installedDir()`、`readInstalled()`、`prepareImport()`（会为缺 `node_modules` 的包创建宿主链接）、`installZip()`（唯一顶层目录规则）、`installDirectory()`。`fflate` 已是运行时依赖；Node `crypto` 已有 `createHash`。
- 测试参考：`test/package.test.js` 顶部已有 `rawPackageFiles`、`bundledPackage`、`withTempDirs`、`installZipBuffer`、`executeEcho`、`installedPackages` 等 helper 与现有 checksum/安装/更新用例。
- 环境：Node v24.22.1，命令经 `./scripts/run.sh`；不要改 `package.json` 依赖。

## 必须交付

### 1. 共享包文件遍历/收集（`src/package-manager.js`）

- 抽出共享 helper（如 `collectPackageFiles(directory)` / 内部 walk），返回稳定排序的文件列表（相对路径用 `/` 分隔，内容为该文件字节），满足：
  - 仅按包目录递归；不跟随符号链接或目录 junction（用 `readdir(..., { withFileTypes: true })` 或 `lstat` 判断；`isSymbolicLink()` 的条目直接跳过；只收常规文件）；
  - 排除 `.installed.json`（与现有 `treeChecksum` 一致，任意层级名为 `.installed.json` 的条目都排除）；
  - 保留包自带的真实 `node_modules` 目录及其真实文件；
  - 不读取包目录之外的路径；
  - 排序稳定（按相对路径确定的字节/码点顺序；与现有 checksum 的排序兼容，保证 checksum 不因排序方式改变而改变——若现有 `localeCompare` 排序必须保持则保留，导出可用同一顺序或显式 `/` 路径排序，但要保证两者共用排除规则且各自稳定）。
- 重构 `treeChecksum()` 复用同一遍历/排除规则；**现有 `test/package.test.js` 的所有 checksum 行为必须不变**（尤其安装后 `checksum` 值、更新后 checksum 变化、备份/恢复校验）。

### 2. `exportPackage(service, source)`（`PackageManager` 方法）

- 参数与来源：
  - `source === "installed"`：目录为 `installedDir(service)`；未安装（缺少 `connector.json`/目录）返回 404 `package_not_found`；
  - `source === "bundled"`：目录为 `bundledDir/<service>`；不存在返回 404 `package_not_found`；
  - 其他 `source` 返回 400 `invalid_input`（内部契约，API 只暴露两种来源）。
- 校验（顺序合理即可，错误码必须一致）：
  - `service` 经 `SERVICE_ID` 校验，非法返回 400 `invalid_input`（API 层会先返回 404）；
  - 读取并校验 `connector.json`（复用 `readManifest()`）：缺失/JSON 损坏/缺必填字段/`entry` 逃出包目录等 → 400 `invalid_package`；
  - 清单 `service` 必须等于参数 `service`，否则 400 `invalid_package`；
  - 清单声明 `builtinService` → 400 `package_not_exportable`（消息可操作、中文）；
  - 清单 `entry` 路径只做清单级校验，**不加载/import 入口、不 stat 入口是否可加载**；入口文件损坏或缺失不得阻止导出（保证加载失败包可导出）。包内现有文件原样收集。
  - 不提供/不生成任何 `.sha256` 文件。
- 打包：
  - 使用 `fflate.zipSync`（复用已有依赖）生成 zip；唯一顶层目录固定为 `<service>/`，条目键为 `<service>/<相对路径>`，路径分隔符 `/`；
  - 固定时间戳（如 `2000-01-01T00:00:00Z` 或 fflate 可接受的固定 `mtime`）、固定压缩选项、稳定条目顺序，保证同一包内容在不同时间、不同进程内重复导出得到**逐字节相同**的 zip 与相同 SHA-256；
  - 用 Node `crypto` 计算整份 zip 的 SHA-256（小写 hex）；
  - 文件名固定为 `<service>-<version>.zip`；对 `version` 做安全字符处理（禁止路径分隔符 `/`、`\`、控制字符、`..` 等；只保留安全字符或替换为 `-`/`_`，处理后的文件名不含路径分隔符；正常版本号如 `1.0.0` 保持原样）；
  - 返回 `{ buffer, filename, sha256, service, version }`，其中 `buffer` 为 `Buffer`（或 `Uint8Array`，但 T03 需要可直接放入 `Response` 与 `content-length`；推荐 `Buffer`）。
- 独立于 runtime：
  - `exportPackage` 不调用 `prepareImport()`、不 import 入口、不读取 `.installed.json` 内容、不访问 runtime/凭据/日志中的秘密、不改写包文件、不重启 runtime、不生成任何文件（包括 `.sha256` 与临时文件；zip 在内存中生成）。
  - 不导入/调用 `prepareImport` 或 `loadEnabled` 等加载路径。
- 保持 `treeChecksum()` 对外行为；不破坏安装、更新、启停、卸载、备份/恢复、zip 安装现有路径。

### 3. 测试（追加到 `test/package.test.js`，复用现有 helper；每个用例自清理）

最低覆盖：

1. **已安装 custom entry 导出**：安装测试包后 `app.packages.exportPackage("...", "installed")` → `unzipSync(buffer)` 含 `<service>/connector.json` 与入口文件；不含 `.installed.json`；文件名 `<service>-<version>.zip`；`sha256` 等于对 `buffer` 实算的 SHA-256。
2. **随包未安装 custom entry 导出**：对仓库随包 `packages/zentao` 调 `exportPackage("zentao", "bundled")` → 含 `zentao/connector.json`、`zentao/index.js`、`zentao/provider.js`；文件名 `zentao-1.0.0.zip`；不包含 `.installed.json`。也可用自定义 `bundledDir` 构造随包 fixture（直接实例化 `PackageManager`），但必须至少覆盖真实 `packages/zentao`。
3. **包自带真实 `node_modules` 在 zip 中**：构造带自有 `node_modules/bundled-dep/...` 的包（参考现有 `bundledPackage()`），安装后导出：zip 含包内真实依赖文件；且导出的 zip 可再次 `installZip` / 安装并执行动作（往返）；安装后宿主 `node_modules` 链接不得出现在 zip（见下）。
4. **宿主 `node_modules` 链接/junction 不在 zip**：未自带依赖的包安装后会在包目录生成指向宿主 `node_modules` 的符号链接；导出结果中不得包含该链接，也不得包含链接目标（整棵宿主 `node_modules` 树）中的任何文件；zip 条目数量/路径明确断言（例如只有 connector.json、index.js 等）。
5. **重复导出 SHA-256 稳定**：同一来源连续导出两次（必要时另起 `new PackageManager(...)` 实例）→ `sha256` 与 `buffer` 逐字节一致；zip 条目时间戳固定（可解压检查 mtime 或至少比较两次 buffer 相等）。
6. **文件名与版本安全**：正常 `<service>-<version>.zip`；清单 `version` 含路径分隔符/控制字符时导出文件名不含 `/`、`\` 或控制字符，且 `package_not_exportable` 无关（只要清单其余合法）；服务 `service` 非法/路径穿越（如 `../x`）被 `SERVICE_ID` 或目录校验拒绝，不读取包外文件。
7. **`builtinService` 导出被拒**：随包 `packages/github` 或安装后的内置包（`builtinService`）→ 400 `package_not_exportable`；错误对象带 `status`/`code`，消息可操作且不含包内容。
8. **禁用包可导出**：安装后 `setEnabled(service, false)` 再导出 → 成功，zip 内容完整。
9. **入口损坏/缺失仍可导出**：安装有效包后把 `index.js` 改成语法错误或删除入口文件（不重启），`exportPackage` 仍成功并带上包内现状文件；清单 `connector.json` 损坏/缺失则 400 `invalid_package`；未安装返回 404 `package_not_found`。
10. **不产生 `.sha256` 文件**：导出前后检查数据目录/包目录文件集合，无 `.sha256` 新增文件；zip 条目中也没有 `.sha256`。
11. **checksum 回归**：现有 checksum 相关断言全部保持通过；可补一条确认导出排除规则与 `treeChecksum` 一致（符号链接与 `.installed.json` 均不计入）。

## 验收

- `./scripts/run.sh npm test` 全部通过（不得减少现有测试覆盖；`test/package.test.js` 现有用例不改语义，仅在必要处适配 helper）。
- 新增测试覆盖上述 11 项；测试使用假包/临时目录，不访问外网、不读真实凭据、不触碰 `tmp/acceptance` 或 `data/default`。
- 无新增依赖；`package.json`/`package-lock.json` 不变；`vendor/**` 与 `packages/**` 未改。
- 提交信息中文；完成时不要自行改 `Status` 或追加 `## Resolution`（由 merger 关闭）。

## Resolution

- **提交**：合并提交 `449a33b`（`合并 T02：Provider 包导出核心`，主工作区 `feature/provider-package-export` 上 `git merge --no-ff ticket/ppe-t02-export-core`，`ort` 策略无冲突）；实现提交 `3bd3616`（`实现 Provider 包导出核心：共享遍历、确定性 zip 与 SHA-256`，worktree `.worktrees/ppe-t02`，基线 `23c6bd2`）。
- **修改文件**：仅 `src/package-manager.js`（+88/-14）与 `test/package.test.js`（+551/-1 净增）；`package.json`/`package-lock.json`、`vendor/**`、`packages/**`、`docs/**`、`public/**`、`scripts/**` 及 `.scratch` 其他 ticket/spec 未改；`.worktrees/ppe-t02` 保留未删除。
- **实现核对**：
  - 共享遍历 `walkPackageFiles()`/`collectPackageFiles()`：`readdir(..., { withFileTypes: true })` 逐层递归，`isSymbolicLink()` 条目直接跳过（Windows junction 在 libuv 中同样映射为 `UV__DT_LINK`，`Dirent.isSymbolicLink()` 为 true，见 libuv `src/win/fs.c` 对 `FILE_ATTRIBUTE_REPARSE_POINT` 的 `d_type` 赋值）；只收常规文件；任意层级 `.installed.json` 排除；保留包自带真实 `node_modules`；不跟随链接、不读取包外路径。
  - `treeChecksum()` 改为消费同一遍历结果，保留原逐目录 `localeCompare` 遍历顺序，checksum 值不变；另用含嵌套目录、大小写与连字符名的 fixture 对照基线旧算法，旧 hash 与新安装 checksum 同为 `3095a39b6a330ce47d095e1fb6fc483f02e8fb9d807defd09cd7315dce6f874e`；导出条目在共用排除规则之上按相对路径 UTF-8 字节序稳定排序。
  - `exportPackage(service, source)`：`SERVICE_ID` 与来源校验（非法 400 `invalid_input`）；目录存在性检查；`readManifest()` 清单级校验（缺失/损坏/必填字段/`entry` 逃逸/`service` 不一致 → 400 `invalid_package`）；`builtinService` → 400 `package_not_exportable`；不加载/import 入口、不要求入口存在或可加载；不调用 `prepareImport`/`loadEnabled`、不读取 `.installed.json` 内容、不访问 runtime；zip 由 `fflate.zipSync` 在内存生成，唯一顶层 `<service>/`，固定 `level: 6`/`mem: 8`/本地时间 `2000-01-01T00:00:00`（DOS 时间字段跨时区一致）；SHA-256 对整份 `Buffer` 实算；文件名 `<service>-<安全 version>.zip`；无 `.sha256` 与临时文件。
  - 确定性实测：`packages/zentao` 在 `TZ=UTC`、`Asia/Shanghai`、`America/New_York` 三个独立进程中导出的 `sha256` 均为 `0033978e8db3070e83fba3e31854f24c1847e17dc3279303df9cc45024acd5fb`、长度 5020；测试中相隔 2.1 秒及新建 `PackageManager` 实例的两次导出逐字节一致，中央目录条目序与时间固定。
- **错误码与边界判断**：已安装来源目录不存在、或目录存在但缺少 `connector.json` → 404 `package_not_found`；`connector.json` 存在但损坏/非法（含 `service` 不一致、`entry` 逃逸、缺必填）→ 400 `invalid_package`；随包目录不存在 → 404 `package_not_found`，随包目录存在但清单缺失/损坏/非法 → 400 `invalid_package`。判断：已安装侧按 spec「未安装/不存在 404（或现有等价错误）」并与现有 `readInstalled()`（缺清单即视为未安装）一致，可接受；随包侧无「未安装」语义，缺清单按清单非法 400 合理。**要求 T06** 将文档措辞精确为「已安装目录/清单不存在 404；清单存在但损坏/非法 400」，并写明随包清单缺失为 400；需同步位置：`docs/connector-packages.md` 第 42、48 行，`docs/technical-design.md` 第 109、111 行，`docs/runbook.md` 第 105、202 行（`docs/functional-design.md` 第 39 行一并核对）。
- **测试覆盖（ticket 11 项）**：新增 12 个用例——已安装导出（资源/嵌套文件、SHA-256、文件名、无 `.installed.json`/`.sha256`）；重复导出逐字节稳定（2.1 秒间隔、跨实例、中央目录时间与条目序）；真实 `packages/zentao` 随包导出；版本文件名净化与非法 service/source；`builtinService`（随包 `github` 与安装后）拒绝且不泄露内容；错误映射；自带真实 `node_modules` 导出后往返安装并执行动作；宿主 `node_modules` 链接/孤立符号链接/嵌套 `.installed.json` 排除；禁用包导出且不改启用状态与文件；入口语法损坏与缺失仍可导出（并验证运行中服务未受影响）；无 `.sha256`/临时文件且不改写数据目录与包目录；导出条目与 `treeChecksum` 排除规则一致。现有 checksum、安装、备份/恢复等 9 个用例语义未改。
- **验证**（合并后 `449a33b`，Node v24.22.1，经 `./scripts/run.sh`）：
  - `./scripts/run.sh npm test` → 71/71 通过（fail 0、cancelled 0、skipped 0；其中 `test/package.test.js` 21/21）。
  - `./scripts/run.sh node scripts/check-docs.mjs` → 通过：扫描 38 个 Markdown 文件。
  - `git status --short` 干净；合并后 `git diff --stat 23c6bd2..449a33b` 仅上述两个文件。
- **结论与遗留**：
  - 复核未发现功能/契约缺陷，允许合并并关闭。
  - 给 T03（API）：直接使用 `exportPackage` 返回的 `{ buffer, filename, sha256, service, version }`；`filename` 已做安全处理，`version` 为清单原值；`package_not_found`（404）用于未安装/随包不存在，非法 `service` 路径由 API 层先校验返回 404，`package_not_exportable`/`invalid_package` 映射 400；`X-Package-SHA256` 使用返回的 `sha256`。
  - 给 T05（加载失败包导出）：导出不依赖 `.installed.json` 与运行时状态，只要已安装目录与合法 `connector.json` 存在即可；失败包清单仍合法时可直接调用 `installed` 来源，无需额外分支。
  - 给 T06（文档）：除上述导出错误措辞精确化外，同步 `npm test` 计数（本任务后 71 项，T03–T05 落地后会再变）与 runbook 错误码说明；本任务未改文档正文。
  - 低风险观察（非阻塞、非 T02 引入）：`readManifest()` 不拒绝 `connector.json` 本身为符号链接（沿用现有安装/校验语义）；若已安装目录的 `connector.json` 被外部替换为指向包外的符号链接，导出会读取该清单内容，但 zip 不收录该链接。按 ticket 要求复用 `readManifest()`，未额外加固。
