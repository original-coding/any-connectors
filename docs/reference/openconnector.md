# OpenConnector 参考事实

> 本文记录本项目依赖的 OpenConnector 事实，供 Provider、MCP 与运行时实现参考；产品行为以 [functional-design.md](../functional-design.md) 为准，目标架构以 [technical-design.md](../technical-design.md) 为准。

## 1. 参考基准

**当前参考固定为 `@oomol-lab/open-connector@1.12.1`（npm 包）。** 本项目以该版本为来源维护 vendored runtime（`vendor/open-connector/`）；来源 tarball、SHA-256、裁剪范围、Provider 文件校验和与修改记录见 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)。每个 Provider 包的参考来源与偏差记录在 `connector.json` 的 `providerReference` 中；版本升级须记录并重新对照 Provider 行为。

## 2. 已观察到的实现

- OpenConnector 提供大量 Provider 的目录与动作；Provider 以 TypeScript 源码组织，典型目录包含 `definition.ts`、`actions.ts`、`executors.ts` 与 provider-specific helper。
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
- API 包括 `createConnectorRuntime`、`customProviders`、`@oomol-lab/open-connector/provider` authoring helpers；构建 helper `getConnectorBuildOptions({ providers })` 用于按选定 Provider 裁剪目录资产。
- 运行时提供 MCP 工具面（`list_apps`、`list_connections`、`search_actions`、`get_action_guide`、`execute_action`）、`/mcp/tools`、`/v1`、`/openapi.json`、`/oauth/callback` 与管理 API。
- 运行时支持 Provider 的 OAuth / 自定义凭据、连接管理、自定义远端 MCP、凭据校验器与网络策略。

### 体积观察与 vendored 事实

- 完整 npm 包：tarball 14,663,299 bytes；解包约 175M（`du -sh`）、9,949 个文件。
- 本项目 vendored 裁剪（KEEP：`github`、`hackernews`、`wecom_bot`、`wecom_mcp`）：约 4.9M（文件内容合计 3.07 MiB）、568 个文件（上游保留 567 个：Provider 源码 40 个、catalog 4 个；另含 `UPSTREAM.md`）；仅移除其余 1,784 个 Provider 的源码与 catalog，Provider 文件与上游逐字节一致。
- 依赖：vendor `package.json` 声明 33 个直接依赖，随运行时组成收敛同步裁剪；安装后 `node_modules` 约 128M、366 个包（含传递依赖）。
- 启动（Node v24.22.1，默认 4 个内置 Provider，`node scripts/measure-runtime.mjs`）：冷启动约 18ms、RSS 约 90–95MB、217 个动作；单次实测，随机器负载波动。
- 完整 Docker 镜像约 445MB；因此运行时按选定 Provider 裁剪/打包，不带入全量 Provider。
- 详细数据、校验和与复现步骤见 [UPSTREAM.md](../../vendor/open-connector/UPSTREAM.md)。

## 4. Provider 包与自定义 Provider

- `customProviders` 可由宿主注册非内置 Provider：每个条目包含 catalog definition 与 `load` 函数，返回 executors 以及可选的 credential validators / proxy / OAuth 等；自定义 Provider 复用内置 Provider 使用的执行器定义与错误处理。
- 选择 Provider 的构建可减少随包带入的 Provider 与依赖。
- Provider 代码使用 Node/Bun API 与 npm 依赖；按需选择和审计。

## 5. 复用范围

- OpenConnector 内置 Provider（GitHub、Hacker News、企业微信 `wecom_bot`、`wecom_mcp`）直接复用；通用远端 MCP 复用其自定义 MCP 服务；禅道按同一 Provider 包格式实现。
- 核心链路（目录/setup、连接与凭据、OAuth、自定义 MCP、动作搜索/指南/执行、MCP、`/v1`、OpenAPI）沿用其已验证的实现与契约。
- 运行时按 [technical-design.md](../technical-design.md) 的目标组成维护与裁剪。

## 6. 许可

OpenConnector 使用 Modified Apache-2.0（见其 LICENSE/NOTICE）；本地复用保留其许可证与 NOTICE。对外提供托管连接器服务需要商业许可，本项目为本地自用，不提供托管服务。
