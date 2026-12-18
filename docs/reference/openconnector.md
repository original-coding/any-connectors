# OpenConnector 参考事实

> 本文记录本项目依赖的 OpenConnector 事实，供 Provider、MCP 与运行时实现参考；产品行为以 [functional-design.md](../functional-design.md) 为准，目标架构以 [technical-design.md](../technical-design.md) 为准。

## 1. 参考基准

**当前参考固定为 `@oomol-lab/open-connector@1.12.1`（npm 包）。** 本项目以该版本为来源维护 vendored runtime（`vendor/open-connector/`）；来源 tarball（SHA-256 `265c43d2e97914cbc717bbbbd41dce9af1f28a2ec691eb9d32b1f045d6232e44`）、裁剪范围、Provider 文件校验和与修改记录见 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)。每个 Provider 包的参考来源与偏差记录在 `connector.json` 的 `providerReference` 中；版本升级须记录并重新对照 Provider 行为。

## 2. 已观察到的实现

- OpenConnector 提供大量 Provider 的目录与动作；Provider 以 TypeScript 源码组织，典型目录包含 `definition.ts`、`actions.ts`、`executors.ts` 与 provider-specific helper。
- 内置 Provider 的目录资产为 `assets/open-connector/catalog/apps/<service>.json`，包含 `service`、`displayName`、`homepageUrl`、`authTypes`/`auth` 与动作摘要；执行器模块 `src/providers/<service>/executors.js` 导出 `executors` 与可选的 `credentialValidators`（按 auth 类型提供 `apiKey`、`customCredential`、`oauth2` 校验器）。
- Provider 执行器直接依赖 OpenConnector 的 provider-facing API（`ProviderDefinition`、`ActionDefinition`、execution context、fetcher、凭据/OAuth、`ProviderRequestError` 等）。
- 目录中包含多个 `*_mcp` Provider（含 `wecom_mcp`）。
- 支持管理员添加自定义远端 MCP 服务，并把工具同步为动作。
- 不存在名为 `zentao` 的现成 Provider；禅道由本项目以 OpenConnector REST Provider 包实现。
- 自定义 MCP 使用远端 HTTP，不提供本地 stdio MCP。

## 3. Headless Runtime

OpenConnector 提供可嵌入的 headless runtime（npm 包 `@oomol-lab/open-connector`）：

- 版本 1.12.1；要求 Node.js `^22.23.4 || ^24.22.1 || >=26.12.1` 或 Bun 1.4.4+；本项目选择 Node.js。
- 本项目的运行时副本位于 `vendor/open-connector/`；根 `package.json` 以 `file:vendor/open-connector` 引用，安装后 `node_modules/@oomol-lab/open-connector` 链接到 vendor，`@oomol-lab/open-connector` 及其 `./provider`、`./build` 导出均由该副本提供。Provider 子集裁剪与运行时修改记录见 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)。
- 职责：Provider、授权、凭据与存储、Provider 目录、`/v1` 与 `/mcp` HTTP 边界。
- 宿主负责 HTTP server、配置与进程生命周期；`connector.fetch(request)` 是运行时 HTTP 边界。
- API 包括 `createConnectorRuntime`、`customProviders`、`getConnectorAssetDirectory`、`@oomol-lab/open-connector/provider` authoring helpers；构建 helper `getConnectorBuildOptions({ providers })` 按选定 Provider 生成目录资产与迁移目录。
- `getConnectorAssetDirectory()` 在 Node 下返回 `vendor/open-connector/assets/open-connector/`；`getConnectorBuildOptions({ providers })` 从该目录复制所选 Provider 的 catalog 并重建 `apps-index.json`。
- 运行时提供 MCP 工具面（上游 1.12.1 为 `list_apps`、`list_connections`、`search_actions`、`get_action_guide`、`execute_action`）、`/mcp/tools`、`/v1`、`/openapi.json`、`/oauth/callback` 与管理 API；本项目目标组成按 [技术设计](../technical-design.md) 收敛为 4 工具与单连接。
- 运行时支持 Provider 的 OAuth / 自定义凭据、连接管理、自定义远端 MCP、凭据校验器与网络策略。

### 体积观察与 vendored 事实

- 完整 npm 包：tarball 14,663,299 bytes；解包约 175M（`du -sh`）、9,949 个文件。
- 本项目 vendored 裁剪（KEEP：`github`、`hackernews`、`wecom_bot`、`wecom_mcp`）：`vendor/open-connector/` 3,221,155 bytes（3.07 MiB，含 `UPSTREAM.md`）、568 个文件（上游保留 567 个：Provider 源码 40 个、catalog 4 个；另含 `UPSTREAM.md`）；仅移除其余 1,784 个 Provider 的源码与 catalog；除 `src/providers/registry.generated.js` 与 `assets/open-connector/catalog/apps-index.json` 两个生成文件外，Provider 文件与上游逐字节一致，SHA-256 清单见 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)。
- 内置可选包（`packages/`）合计 18,223 bytes（0.02 MiB）、7 个文件：5 个 `connector.json` 与禅道入口/Provider 文件；Provider 行为代码全部来自 vendor 或自定义包自身。
- 依赖：根 `package.json` 直接依赖 3 个（`@oomol-lab/open-connector` 的 `file:vendor/open-connector`、`fflate`、`qrcode-svg`）；vendor `package.json` 声明 33 个直接依赖；安装后 `node_modules` 366 个包（含传递依赖）、81,739,373 bytes（78.0 MiB）。
- 启动（Node v24.22.1，默认 4 个内置 Provider，`node scripts/measure-runtime.mjs`）：冷启动约 17–18ms、RSS 约 83–85 → 89–91 → 94–96MB、217 个动作（GitHub 147、Hacker News 14、企业微信机器人 54、企业微信 MCP 2）；单次实测，随机器负载波动。
- 复测：`node scripts/measure-runtime.mjs` 输出 vendor 体积/文件数/Provider 文件数/catalog 数、`packages/` 体积与包清单、依赖数量/体积与启动数据；`--providers=a,b` 可测子集，`--providers=` 测空 Provider 集。
- 完整 Docker 镜像约 445MB；因此运行时按选定 Provider 裁剪/打包，不带入全量 Provider。
- 详细数据、校验和与复现步骤见 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)。

## 4. Provider 包与自定义 Provider

- `customProviders` 可由宿主注册非内置 Provider：每个条目包含 catalog definition 与 `load` 函数，返回 executors 以及可选的 credential validators / proxy / OAuth 等；自定义 Provider 复用内置 Provider 使用的执行器定义与错误处理。
- 自定义 Provider 的 `definition.service` 必须与注册/包 `service` 一致，action id 以 `<service>.` 开头；`registerCustomProviders` 拒绝与内置 Provider 重复的 service。
- 自定义凭据保存在保存前调用 `credentialValidators.customCredential`（`api_key` / `oauth2` 对应 `apiKey` / `oauth2`）；没有校验器时 runtime 仍保存连接，控制面显示“未验证”。
- 包入口加载契约、清单校验、目录/zip 安装、启停/卸载与依赖解析见 [Provider 包规范](../connector-packages.md)。安装后的自定义包在未自带 `node_modules` 时获得指向宿主 `node_modules` 的符号链接，因此 `@oomol-lab/open-connector/provider` 解析到 vendored runtime（`vendor/open-connector/src/provider.js`）；包自带的 `node_modules` 保留。
- 安装器使用 `getConnectorAssetDirectory()` 检查内置 Provider 是否存在于当前裁剪后的 catalog；不在 KEEP 中的内置 Provider 与不一致的 `builtinService` 会被拒绝。
- 内置可选 Provider（GitHub、Hacker News、企业微信 `wecom_bot`、`wecom_mcp`）由 `vendor/open-connector/` 的裁剪与 `scripts/prune-runtime.mjs` 限定，随 runtime 提供；Provider 文件与上游逐字节一致，包装偏差记录在 `connector.json` 的 `providerReference`。
- 选择 Provider 的构建可减少随包带入的 Provider 与依赖；Provider 代码使用 Node/Bun API 与 npm 依赖，按需选择和审计。

## 5. 复用范围

- OpenConnector 内置 Provider（GitHub、Hacker News、企业微信 `wecom_bot`、`wecom_mcp`）直接复用；通用远端 MCP 复用其自定义 MCP 服务；禅道按同一 Provider 包格式实现。
- 核心链路（目录/setup、连接与凭据、OAuth、自定义 MCP、动作搜索/指南/执行、MCP、`/v1`、OpenAPI）沿用其已验证的实现与契约。
- 运行时按 [technical-design.md](../technical-design.md) 的目标组成维护与裁剪；Provider 文件的偏差与包装适配记录在 `packages/*/connector.json` 与 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)。
- 依赖保持最小：Provider 包不新增运行时依赖，仅使用根 `package.json` 中已记录的 3 个直接依赖。

## 6. 许可

OpenConnector 使用 Modified Apache-2.0（见其 LICENSE/NOTICE）；本地复用保留其许可证与 NOTICE。对外提供托管连接器服务需要商业许可，本项目为本地自用，不提供托管服务。
