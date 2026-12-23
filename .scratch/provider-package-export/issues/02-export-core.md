# T02 导出核心（文件收集 + deterministic zip + SHA-256）

> Status: ready-for-agent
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
