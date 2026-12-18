# T06 Provider 包与人工分发

> Status: ready-for-agent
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

（完成后填写：提交号、命令、测试结果、包/校验和/体积记录、偏差/未验证项。）
