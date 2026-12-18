# T02 运行时核心（vendored）

> Status: ready-for-agent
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

（完成后填写：提交号、命令、结果、体积/校验和、偏差/未验证项。）
