# T02 运行时核心（vendored）

> Status: resolved
> Slice: 运行时核心
> Blocked by: T01
> Write scope: `vendor/open-connector/**`、`package.json`、`package-lock.json`、`scripts/prune-runtime.mjs`、`scripts/measure-runtime.mjs`、`test/provider-list.test.js`、`docs/technical-design.md`、`docs/reference/openconnector.md`、`docs/connector-packages.md`（仅 vendored 来源/路径相关段落）。不修改 `src/`（应用仍引用 `@oomol-lab/open-connector`，切换由 T04 完成；T03 才裁剪组成）。

## 目标

以 `@oomol-lab/open-connector@1.12.1` 为来源，在仓库内维护裁剪后的 runtime 核心 `vendor/open-connector/`；应用改为引用本地 runtime；Provider 文件保持上游原样并记录校验和；保留包加载与人工分发机制。

## 输入与上下文

- [实施计划](../../../docs/implementation-plan.md) T2；[技术设计](../../../docs/technical-design.md) 第 3、6 节；[Provider 包规范](../../../docs/connector-packages.md)；[OpenConnector 参考](../../../docs/reference/openconnector.md)。
- 来源 tarball：`tmp/phase0/oomol-lab-open-connector-1.12.1.tgz`（完整 1.12.1，含全部 Provider 与 assets）。当前 `node_modules/@oomol-lab/open-connector` 是已裁剪副本（不可作为唯一来源，校验和以 tarball 为准）。
- 内置可选 Provider 集固定：`github`、`hackernews`、`wecom_bot`、`wecom_mcp`；`KEEP` 与 `packages/*/connector.json` 的 `builtinService` 保持一致。
- T01 基线文件：`test/fixtures/native-baseline-1.12.1.json`、`.scratch/minimal-runtime/baseline-comparison.md`。
- Node 用 `.tools/node24/bin/node`（v24.22.1）。

## 必须交付

1. **`vendor/open-connector/`**：
   - 从 1.12.1 tarball 复制完整包，再裁剪为非 KEEP Provider 的代码与 catalog 资产：删除 `src/providers/<other>` 与 `assets/open-connector/catalog/apps/<other>.json`；`src/providers/registry.generated.js` 只保留 KEEP 的 executor 导入；`assets/open-connector/catalog/apps-index.json` 用上游 `createCatalogIndex` 重建（与现有 `scripts/prune-runtime.mjs` 逻辑一致）；`assets/open-connector/catalog/apps/empty`（如有）保留。
   - 保留 `LICENSE.txt`、`LICENSE-APACHE-2.0.txt`、`NOTICE.md`、`README.md`、`package.json`、`src/provider.d.ts`、`src/provider.js`、`src/server/connector-build.js`、`src/server/connector-runtime.js`、全部必要运行时模块与依赖声明；`package.json` 保持包名 `@oomol-lab/open-connector` 与 exports（`.`、`./build`、`./provider`）兼容。
   - **Provider 文件保持上游原样**：`src/providers/{github,hackernews,wecom_bot,wecom_mcp}/**` 与 `assets/.../apps/{...}.json` 必须与 tarball 字节一致；其余非 Provider 模块在 T02 也保持上游原样（T03 才做目标组成修改）。
   - `vendor/open-connector/UPSTREAM.md`：上游来源（npm `@oomol-lab/open-connector@1.12.1`、tarball SHA-256、日期）、裁剪范围与方式、保留文件的 SHA-256 清单（Provider 源码与 catalog 文件）、体积记录、修改记录（T02 为空；T03 起追加，文件+原因+基线对照）、复现/重放步骤。
   - 记录裁剪后体积（`du -sh vendor/open-connector`、文件数）与依赖数量/体积摘要。
2. **引用切换**：
   - 根 `package.json` 的依赖改为 `"@oomol-lab/open-connector": "file:vendor/open-connector"`；`npm install` 后 `node_modules/@oomol-lab/open-connector` 应链接到 `vendor/open-connector`（验证并记录）；更新 `package-lock.json`。
   - `scripts/prune-runtime.mjs` 同步：目标仍为 `node_modules/@oomol-lab/open-connector/`（链接到 vendor），KEEP 列表不变；保持幂等、可重复执行（`npm install` 的 postinstall 运行不破坏 vendor）；如脚本需防误删/校验来源，补充清晰注释。
   - `scripts/measure-runtime.mjs` 适配 vendor 路径并实测裁剪后大小/依赖数，结果写入 UPSTREAM.md/文档。
   - `package-manager.js` 经根 `node_modules` 解析 `@oomol-lab/open-connector/provider` 与 `getConnectorAssetDirectory()` 保持可用；禅道包安装/执行、内置包安装、包自带依赖测试通过。
   - 现有 `src/` 不改也能正常运行：`npm start`/验收脚本冒烟与全部 `npm test` 通过。
3. **测试与文档**：
   - `test/provider-list.test.js` 校验：KEEP 与包清单一致；vendor 中对应 provider 代码与 catalog 存在；非 KEEP provider 不存在；vendor 文件与 `UPSTREAM.md` 校验和一致（或至少校验 Provider 文件未改）。
   - 更新 `docs/technical-design.md`（运行时来源/结构/依赖与体积：vendored 位置、维护方式）、`docs/reference/openconnector.md`（参考基准与 vendored 事实）、`docs/connector-packages.md`（Provider-facing API 由 vendored runtime 提供；包依赖解析仍走宿主 `node_modules`）。保持目标导向，不写变更历史。
4. **验收命令**：`npm test`、`node scripts/check-docs.mjs`、`npm run test:ui`（或至少安装/运行冒烟）在 Node 24 下通过；记录在 Resolution。

## 验收

- 应用从 `vendor/open-connector` 加载运行；`@oomol-lab/open-connector/provider` 解析到 vendored 包。
- Provider 文件与上游一致（校验和证据）；非 KEEP Provider 不在 vendor；`prune-runtime.mjs` 幂等。
- 包安装/启停/卸载/重建 runtime、禅道假 REST、企业微信扫码现有测试通过；体积与依赖有记录。
- 文档目标导向且与实现一致；`UPSTREAM.md` 可追踪、可重放。

## Resolution

- 状态：已实现并验证（2026-12-18，Asia/Shanghai；Node v24.22.1、npm 11.19.1）。
- 实现提交：`584a528`（`T02：引入 vendored OpenConnector 运行时核心`）；本 ticket 关闭记录单独提交。
- 集成分支：基于 `feature/minimal-runtime-v2`（`476a1e3`）；实现后执行 `git merge feature/minimal-runtime-v2 --no-edit` → `Already up to date`，随后重跑 `npm run verify` 通过；未 push（由 merger 合入）。

### 交付与证据

- **vendored runtime**：`vendor/open-connector/` 由完整 tarball（14,663,299 bytes，SHA-256 `265c43d2e97914cbc717bbbbd41dce9af1f28a2ec691eb9d32b1f045d6232e44`）复制后裁剪：删除 1,784 个非 KEEP Provider 目录与 1,784 个 catalog 文件，重建 `src/providers/registry.generated.js` 与 `assets/open-connector/catalog/apps-index.json`；保留 `LICENSE.txt`、`LICENSE-APACHE-2.0.txt`、`NOTICE.md`、`README.md`、上游 `package.json`/exports 与迁移资产。
- **Provider 文件一致性**：KEEP 4 个 Provider 的 40 个源码文件 + 4 个 catalog 文件共 44 个保持上游字节一致，SHA-256 清单写入 `vendor/open-connector/UPSTREAM.md`，`test/provider-list.test.js` 逐项校验；与上游解包内容独立比对，除 `registry.generated.js`、`apps-index.json` 两个生成文件外，vendor 中其余文件全部字节一致，且被删文件全部属于非 KEEP Provider 源码或 catalog。
- **引用切换**：根 `package.json` 改为 `"@oomol-lab/open-connector": "file:vendor/open-connector"`，`package-lock.json` 更新为 `link: true` + `vendor/open-connector` 条目；安装后 `node_modules/@oomol-lab/open-connector` → `../../vendor/open-connector`（realpath 指向 vendor）；`packages/zentao/provider.js` 可解析 `@oomol-lab/open-connector/provider`。
- **脚本**：`scripts/prune-runtime.mjs` 校验链接目标真实路径必须等于 `vendor/open-connector` 且 KEEP 文件齐全后才裁剪非 KEEP 内容，幂等（连续执行两次移除 0 项、vendor 内容不变）；`scripts/measure-runtime.mjs` 输出 vendor 体积/文件数/Provider 文件数、依赖树与冷启动数据。
- **测试与文档**：`test/provider-list.test.js` 覆盖 KEEP/包清单一致、catalog/registry 仅 KEEP、UPSTREAM 校验和、链接与 `packages/zentao` 解析、裁剪幂等；同步 `docs/technical-design.md` 第 1/3/6 节、`docs/reference/openconnector.md`、`docs/connector-packages.md` 的 vendored 来源/路径/体积与依赖事实。

### 验证命令与结果

```sh
export PATH=/home/lightning/work/any-connectors/.tools/node24/bin:$PATH
npm install --no-audit --no-fund
node scripts/measure-runtime.mjs
npm run verify               # = npm test + check-docs + 独立验收环境 + 无头 UI 检查
node scripts/check-docs.mjs
readlink node_modules/@oomol-lab/open-connector
```

- `npm install`：exit 0（added 321 packages）；postinstall `prune-runtime` 输出 `removed 0 provider dirs, 0 catalog entries`（vendor 已预裁剪，幂等）；`readlink` 为 `../../vendor/open-connector`。
- `npm run verify`：**29/29 测试通过**（含包安装/启停/卸载/自带依赖、禅道假 REST、企业微信扫码、Provider 清单与 vendored 校验、生命周期的备份/恢复/重置）、`check-docs` 扫描 24 个 Markdown 通过、独立验收环境（端口 4515，`data/acceptance`）通过、无头 UI 检查通过。
- `node scripts/check-docs.mjs`：通过（24 个 Markdown 文件）。
- `node scripts/measure-runtime.mjs`（默认 4 个内置 Provider）：`vendor` 3,221,155 bytes / 3.07 MiB、568 个文件、40 个 Provider 源码文件、4 个 catalog、33 个声明直接依赖；`node_modules` 366 个包 / 81,739,373 bytes（78.0 MiB）；`startMs` 18、RSS 84.0→89.6→94.7 MB、`providerCount` 4、`actionCount` 217。
- 体积：`du -sh vendor/open-connector` = 4.9M（约 4.8–4.9M，随块分配浮动）；568 个文件（上游保留 567 个 + `UPSTREAM.md`）；上游保留文件内容合计 3,208,863 bytes（3.06 MiB）。完整上游解包 175M / 9,949 文件。
- 安装可重放性：隔离副本 `npm ci`（322 packages）与“registry 锁文件安装 → 切到 `file:vendor/open-connector` 后 `npm install`”均成功生成 vendor 符号链接并幂等执行 postinstall。
- `UPSTREAM.md` 记录来源、tarball SHA-256、裁剪范围、44 个文件校验和、体积/依赖、修改记录（T02 为空）与重放步骤。

### 偏差与未验证项

- 范围：未修改 `src/`、`public/`、`packages/`；`packages/*/connector.json` 的 `providerReference` 更新留给 T06；非 Provider 运行时模块（triggers、marketplace、mail、saas、catalog-localization 等）与 33 个依赖声明按 ticket 保持上游原样，目标组成与依赖裁剪由 T03 处理。
- Provider 文件未改写；`UPSTREAM.md` 记录的非 Provider 修改在 T02 为空。
- 启动耗时/RSS 为单次实测，随机器负载波动；`du -sh` 有块分配取整，体积以文件内容合计为准。
- 未验证项：真实 GitHub OAuth、真实企业微信（扫码/MCP URL）、真实禅道 21.7.9 外部环境（本 ticket 使用现有假服务测试）；`npm test` 默认跳过 Hacker News 外网执行（如需执行设置 `ANY_CONNECTORS_NETWORK_TESTS=1`）。
- 未 push；待 merger 合入集成分支。
