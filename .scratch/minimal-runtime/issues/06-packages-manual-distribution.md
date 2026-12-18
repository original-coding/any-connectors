# T06 Provider 包与人工分发

> Status: resolved
> Slice: Provider 包
> Blocked by: T02
> Write scope: `packages/**`、`src/package-manager.js`、`scripts/prune-runtime.mjs`、`scripts/measure-runtime.mjs`、`test/package.test.js`、`test/provider-list.test.js`、`test/wecom-scan.test.js`、`test/zentao.test.js`、`docs/connector-packages.md`、`docs/reference/openconnector.md`、`.scratch` 记录。不修改 `vendor/open-connector/src/**`（Provider 文件不得改写）；不修改 `src/app.js`/`public/**`（UI 安装入口由 T05/T07 验证）。

## 目标

在 vendored runtime 基础上确认并补齐 Provider 包与人工分发能力：内置可选包、本机目录、zip 导入、启停/卸载/重复安装更新、包自带依赖、安装/启停/卸载后重建 runtime、内置裁剪一致、禅道包、企业微信扫码、来源/偏差记录与体积/依赖记录。

## 输入与上下文

- [功能设计](../../../docs/functional-design.md) 2.2；[技术设计](../../../docs/technical-design.md) 4.4、5、6；[实施计划](../../../docs/implementation-plan.md) T6；[Provider 包规范](../../../docs/connector-packages.md)；[连接器接入标准](../../../docs/connector-onboarding-standard.md)。
- [T02 ticket](02-vendored-runtime-core.md) 已建立 `vendor/open-connector/`（KEEP：`github`、`hackernews`、`wecom_bot`、`wecom_mcp`）与 `UPSTREAM.md`；[T03 ticket](03-runtime-composition.md) 负责 runtime 路由/MCP，不涉及 Provider 行为。
- 现有实现：`src/package-manager.js`、`packages/{github,hackernews,wecom_bot,wecom_mcp,zentao}`、`src/wecom-scan-service.js`、`src/connector-service.js` 的 `/api/packages*` 与 `/api/connectors/:service/{enable,disable}`、`/api/mcp-services*`；测试见 `test/{package,provider-list,wecom-scan,zentao}.test.js`。
- Node 用 `.tools/node24/bin/node`。

## 必须交付

1. **内置可选 Provider 与裁剪一致性**：
   - `packages/*/connector.json` 的 `providerReference` 更新为 vendored 来源与偏差事实（例如 `vendor/open-connector/src/providers/...` + 上游 1.12.1、文件未改写；`zentao` 记录为 OpenConnector 兼容自定义 Provider 与只读 10 动作、URL+手动 Token、校验器、偏差原因）；`help` 保留（wecom_bot/wecom_mcp）；`credentialValidation` 与实际一致。
   - `scripts/prune-runtime.mjs` 与 `KEEP`、`packages` 清单、`vendor/open-connector` 目录/catalog/registry 完全一致；`node scripts/prune-runtime.mjs` 幂等；`test/provider-list.test.js` 守护双向一致（无多余/缺失内置 Provider；vendor 中非 KEEP 不存在；Provider 文件校验和与上游一致或能由 `UPSTREAM.md` 验证）。
2. **人工分发与加载**：
   - 验证并补充测试：内置包安装（`service`）、本机目录安装（相对/绝对路径、校验 `connector.json`/入口不得逃出包目录）、zip 安装（根目录或唯一顶层目录、拒绝绝对路径/`..`/非法 zip）、重复安装即更新、启停、卸载（删除包与本地连接）、包自带 `node_modules` 保留、未自带依赖时符号链接宿主 `node_modules`、安装/启停/卸载后 runtime 重建并即时生效、未在 KEEP 的内置 Provider 不可安装、自定义入口加载失败不替换现有包、校验和/来源/版本可见。
   - 核对 `src/package-manager.js` 在 vendored runtime 下解析 `@oomol-lab/open-connector/provider` 与 `getConnectorAssetDirectory()`；如 `runtimeNodeModules`/bundledDir 在部署布局下有问题则修复。
   - 人工分发信任提示/文档保留（安装第三方 Provider 即信任其代码）。
3. **禅道包与企业微信扫码**：
   - 禅道包保持只读 10 动作、URL + 手动 Token、校验器、假 REST 测试与 `providerReference`；确认在新 runtime 下单连接保存/校验失败保留旧连接/执行/错误脱敏通过；`provider.js`/`index.js` 仍符合 OpenConnector 兼容入口（不因裁剪破坏 `@oomol-lab/open-connector/provider` 导出）。
   - 企业微信扫码：控制面 `WecomScanService` 本地生成二维码、5 分钟有效、轮询一次性读取、服务端保存走 runtime 连接流程（校验器）、Secret 不出服务端、失败/过期手动回退；不启动 CLI/子进程；`wecom_bot` 与 `wecom_mcp` 不混用。测试覆盖保持并通过。
4. **体积与依赖记录**：
   - 更新 `scripts/measure-runtime.mjs` 适配 vendored runtime（必要时含 vendor 大小、Provider 子集、依赖数量与体积、启动内存）；运行并记录到 `docs/reference/openconnector.md` 或 T02 的 `UPSTREAM.md`（与 T02 记录一致，不冲突）。
   - 依赖审计：除既有 `@oomol-lab/open-connector`（file:vendor）、`fflate`、`qrcode-svg` 外不新增运行时依赖；如确需新增说明用途/替代/体积。
5. **文档同步**：更新 `docs/connector-packages.md`（vendored 来源、校验和/偏差、内置包表、人工分发行为、加载契约、禅道/扫码）与 `docs/reference/openconnector.md` 中由 T06 影响的事实；保持目标导向，不写变更历史。
6. **验证**：`npm test`（含 package/provider-list/wecom-scan/zentao）、`node scripts/check-docs.mjs`；若联动 UI 安装入口（可运行 `node scripts/ui-check.mjs`）记录结果；安装/运行冒烟在 Node 24 下通过。

## 验收

- 内置/目录/zip 导入、启停、卸载、重复安装更新、安装后重建、包自带依赖全部自动化通过；非 KEEP 内置 Provider 不可安装；自定义包加载失败不替换现有包。
- 禅道假 REST 与扫码测试通过；Provider 行为未被改写；引导元数据完整；偏差与来源有记录。
- 裁剪列表、包清单、vendor、测试、文档一致；体积/依赖有记录；无新增运行时依赖（或已记录理由）。

## Resolution

- 状态：已实现并验证（2026-12-18，Asia/Shanghai；Node v24.22.1、npm 11.19.1）。
- 实现提交：`ac5ae74`（`T06：完善 Provider 包人工分发与校验`）；本 ticket 关闭记录单独提交。
- 集成分支：基于 `feature/minimal-runtime-v2`（`26e2bb9`）；完成后执行 `git merge feature/minimal-runtime-v2 --no-edit` → `Already up to date`（当时 T03 尚未合入集成分支，无新提交可合并）；未 push（由 merger 合入）。

### 交付与证据

- **内置包来源与偏差**：`packages/{github,hackernews,wecom_bot,wecom_mcp,zentao}/connector.json` 的 `providerReference` 记录 vendored 路径、上游 1.12.1、Provider 文件逐字节一致（SHA-256 见 `vendor/open-connector/UPSTREAM.md`）或禅道自定义兼容包偏差；`source`/`license` 与 NOTICE 引用同步；`credentialValidation` 与 Provider 实际校验器一致（测试对照 executor/validator 与禅道 `load()`）；`help` 保留在 `wecom_bot`/`wecom_mcp`。
- **Provider 文件未改写（独立核对）**：上游 tarball SHA-256 `265c43d2e97914cbc717bbbbd41dce9af1f28a2ec691eb9d32b1f045d6232e44` 校验一致；KEEP 40 个源码文件 + 4 个 catalog 文件与上游解包内容及 `UPSTREAM.md` 校验和全部一致；vendor 内除 `registry.generated.js`、`apps-index.json`（生成文件）与 `UPSTREAM.md` 外，其余文件与上游逐字节一致。
- **裁剪与清单一致性**：`scripts/prune-runtime.mjs` 连续执行幂等（移除 0 项、vendor 内容不变）；`KEEP`、`packages` 内置包、vendor Provider 目录/catalog/registry/apps-index 双向一致；非 KEEP（如 `slack`、`notion`、`google_drive`、`zentao`）不在 vendor 且不可作为内置 Provider 安装。
- **人工分发与加载**：
  - 目录（相对/绝对路径）与 zip（根目录/唯一顶层目录）安装；拒绝绝对路径、`..`、嵌套 `..`、盘符、反斜杠、非法 zip、缺少/嵌套/多顶层 `connector.json`。
  - 清单与入口校验：必填字段、service 格式、entry/builtinService 互斥、builtinService 与 service 一致且存在于裁剪 catalog、入口路径与真实路径不得逃出包目录、入口必须为文件且可加载并导出有效 `CustomProvider`；错误返回 400 与 `invalid_package`/`unsafe_zip`/`invalid_zip`/`unknown_bundled_provider`/`package_load_failed`，不触碰现有包。
  - 重复安装即更新（旧文件移除，版本/校验和/来源/动作即时切换，同内容校验和确定）；入口加载失败不替换现有包，runtime 保持可用；暂存目录无残留。
  - 启停通过 `.installed.json` 的 `enabled` 与 runtime 重建即时生效，保留包文件与本地连接（禁用期间连接不显示，启用后恢复）；卸载删除包目录与本地连接并重建；内置/目录/zip 包安装后无需手动重启。
  - 包自带 `node_modules` 保留（启停、备份/恢复后仍可用）；未自带时创建指向宿主 `node_modules` 的符号链接，`@oomol-lab/open-connector/provider` 解析到 `vendor/open-connector/src/provider.js`，`getConnectorAssetDirectory()` 解析到 `vendor/open-connector/assets/open-connector/`。
  - 校验和（64 位 SHA-256，排除 `.installed.json` 与依赖链接）、来源、版本与 `installedAt` 在 `/api/packages`、连接器详情与 `.installed.json`（0600）可见；安装第三方 Provider 的信任提示保留在 UI 与文档。
- **禅道与企业微信扫码**：禅道只读 10 动作、URL + 手动 Token、校验器（`projects_list`）、v2+v1 假 REST 执行、404/500 错误脱敏与校验失败保留旧连接（连接 ID 不变）通过；`index.js`/`provider.js` 兼容入口与 `@oomol-lab/open-connector/provider` 解析通过。企业微信扫码完整 API 流程经 runtime 校验器保存连接：本地 SVG 二维码、5 分钟有效期、轮询一次性读取、Secret/Bot ID 不出服务端与日志、失败/过期回退保持；与 `wecom_mcp` 不混用；源码核对不引入 `child_process`/CLI。
- **体积与依赖**：未新增运行时依赖（根直接依赖仍为 `@oomol-lab/open-connector` 的 `file:vendor/open-connector`、`fflate`、`qrcode-svg`；`package.json`/`package-lock.json` 无变化；vendor 声明 33 个直接依赖）。`node scripts/measure-runtime.mjs` 记录：vendor 3,221,155 bytes（3.07 MiB）/568 文件（Provider 源码 40、catalog 4）；`packages/` 18,223 bytes（0.02 MiB）/7 文件；`node_modules` 366 包、81,739,373 bytes（78.0 MiB）；默认 4 Provider 启动约 17–18ms，RSS 约 83–85 → 89–91 → 94–96MB，217 动作（GitHub 147、Hacker News 14、企业微信机器人 54、企业微信 MCP 2）。
- **包校验和（当前安装值，SHA-256）**：`github` `7807fa420f3d3c4b4c6a9d54d632c28fec86f2944307e359aa17d25bca3f4d3a`；`hackernews` `100ef4a8b86ad0a41d5c641d71ded7a75b0e4d4d3edde9ff078dcff33d7d596f`；`wecom_bot` `e3f5e4231ad05518249ff3554a9bb1fad92cb505aef2fa590912cda43f95e129`；`wecom_mcp` `1dba9de902226b4683e3f45ca08f853a12f76baea2988c7765d9a40fff76306e`；`zentao` `bb7669b851c36c48ac1502c815b29d74cb6768100f8ab272c142a0cff4b72270`。

### 验证命令与结果

- `npm test`：41 项全部通过（`package.test.js` 9、`provider-list.test.js` 6、`wecom-scan.test.js` 7、`zentao.test.js` 3；其余既有测试保持通过；Hacker News 外网执行按默认跳过，真实外部环境为人工项）。
- `node scripts/check-docs.mjs`：通过（扫描 24 个 Markdown 文件）。
- `node scripts/measure-runtime.mjs`：输出如上；`--providers=github` 子集冒烟通过（1 Provider、147 动作）。
- `node scripts/ui-check.mjs`：通过（登录、安装/禁用/启用包、凭据连接保存/删除、已校验标记、GitHub OAuth 配置/授权入口、企业微信官网/帮助链接与扫码入口、动作调试真实执行、Token 轮换、备份恢复）；未触碰 `tmp/acceptance`。
- 独立核对：上游 tarball SHA-256 与 44 个 KEEP 文件校验和；`du -sh`：vendor 4.8M、packages 64K、node_modules 128M。

### 偏差与未验证项

- 真实 GitHub OAuth、真实企业微信（扫码创建智能机器人、MCP URL/权限）、真实禅道 21.7.9 字段/权限/Token TTL 未验证；自动化使用假 fetch/假 REST/假 MCP，真实环境具备时人工验证。
- 偏差仅限包装与边界：内置 Provider 文件未改写；`wecom_bot`/`wecom_mcp` 的 `help`、本地扫码薄包装、`credentialValidation`/NOTICE 引用属于包装层；禅道为无上游对应的自定义 Provider（URL + 手动 Token、只读 10 动作、v2/v1 混用）。
- 安装阶段验证入口模块可加载与导出形状，`provider.load()` 仍由 runtime 按需调用；安装后外部破坏包文件导致 runtime 重建失败的情形不属于安装替换保护，需修复或卸载包。
- 扫码失败/过期的手动回退界面呈现由 T05/T07 的 UI 检查覆盖；本 ticket 覆盖服务端行为、API 与假 fetch 流程。
- 完成时集成分支 `feature/minimal-runtime-v2` 仍为 `26e2bb9`（T03 尚未合入）；如随后合入 T03，由 merger 重跑 `npm test`、`node scripts/check-docs.mjs` 与 `node scripts/measure-runtime.mjs`。
