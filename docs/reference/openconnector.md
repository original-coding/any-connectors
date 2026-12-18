# OpenConnector 参考事实

> 本文记录当前可参考的 OpenConnector 实现事实；实际接入方向以 [functional-design.md](../functional-design.md)、[technical-design.md](../technical-design.md) 与 [decisions.md](../decisions.md) 为准。

## 0. 参考基准

OpenConnector Provider 是当前实施的基础参考。**当前参考已固定为 `@oomol-lab/open-connector@1.12.1`（npm 包）**；来源与每个包参考的源文件/偏差记录在包的 `connector.json` 与 [Phase 0 报告](../reports/phase0-provider-runtime.md) 中。未记录的版本升级不得静默改变 Provider 行为。

M01 已实测：Node.js 24.22.1 可直接使用 headless runtime；`getConnectorBuildOptions` 支持按 Provider 选择目录资产；默认构建通过裁剪脚本只保留 GitHub、Hacker News、企业微信机器人 `wecom_bot`、企业微信 `wecom_mcp`。官方按需构建在 Node 下不重写执行器注册表，因此本项目补充了 Provider 目录/注册表裁剪。

## 1. 已观察到的实现

本地运行 OpenConnector（官方镜像/源码）后在调研时确认；以下数量为调研快照，实际以 M01 记录的版本为准：

- 它提供 1,783 个 Provider 的目录与工具 Action；GitHub Provider 有上百个动作（一次观察为 147 个）；
- Provider 以 TypeScript 源码组织，典型目录包含 `definition.ts`、`actions.ts`、`executors.ts` 与 provider-specific runtime/helper 文件；
- Provider 执行器直接依赖 OpenConnector 的 provider-facing API（`ProviderDefinition`、`ActionDefinition`、execution context、fetcher、凭据/OAuth、ProviderRequestError 等）；
- Provider 目录中包含大量 `*_mcp` Provider（约 31 个），包括 `wecom_mcp`；
- 支持管理员添加自定义远端 MCP 服务，并把其工具同步为动作；
- 不存在名为 `zentao`/`zentao_mcp` 的现成 Provider；
- 自定义 MCP 是远端 HTTP，不提供本地 stdio MCP。

## 2. Headless Runtime

OpenConnector 提供可嵌入的 headless runtime（npm 包 `@oomol-lab/open-connector`）：

- 当前固定版本 1.12.1；支持 Node.js 22.23.4+/24.22.1+/26.12.1+ 或 Bun 1.4.4+（本项目选择 Node.js）；
- 职责包括：Provider、授权、凭据与存储、Provider 目录、`/v1` 与 `/mcp` HTTP 边界；
- 宿主负责 HTTP server、配置和进程生命周期；
- API 包括 `createConnectorRuntime`、`customProviders`、`@oomol-lab/open-connector/provider` authoring helpers；
- 构建 helper 包括 `getConnectorBuildOptions({ providers })`，用于选中 Provider 的裁剪构建；
- 运行时支持 Provider 的 OAuth/自定义凭据与连接管理。

### 体积观察（用于当前技术决策）

- npm 包解包约 148MB、约 9,930 个文件；裁剪到 3 个可选 Provider 后约 4.7MB；
- 完整 Docker 镜像约 445MB（`/app` 约 318MB；其中 catalog 约 105MB、node_modules 约 124MB、src 约 87MB）；
- 官方完整单文件二进制约 235–255MB（随平台不同）；
- 因此不能把完整运行时/全部 1,783 Provider 作为默认依赖；当前方向是仅构建/加载需要的 Provider，并评估抽取最小 Provider 核心。

## 3. Provider 包与自定义 Provider

- `customProviders` 可由宿主在代码中注册非内置 Provider：每个条目包含 catalog definition 和 load 函数，返回 executors 以及可选的 credential validators/proxy/oauth 等；
- 自定义 Provider 可以复用内置 Provider 使用的执行器定义与错误处理；
- 选择 Provider 的构建可减少随包带入的 Provider 与依赖；
- Provider 代码使用 Node/Bun API 和 npm 依赖；部分 Provider 会导致额外依赖（如云 SDK、邮件、数据库等），因此应按需选择和审计。

## 4. 当前不复用的能力

以下 OpenConnector 能力明确不进入当前产品（见 [decisions.md](../decisions.md)）：

- 运行时 Token 多 scope/授权分层、Access Policy、连接/动作授权；
- 多用户/多租户、JWT、PostgreSQL、托管 OAuth、OOMOL Key；
- 在线市场/远程目录；
- 审计、runs/回放、触发器/Webhook；
- CLI/SDK、完整 OpenConnector Web 控制台；
- 本地 stdio MCP（OpenConnector 本身也没有这类自定义 Provider）。

## 5. 当前复用结论

- OpenConnector 内置 Provider（GitHub 等）与企业微信 `wecom_mcp`：直接复用；
- 通用远端 MCP：复用 OpenConnector 自定义 MCP 服务或 MCP Provider；
- 禅道：不在 OpenConnector 目录中，由本项目以 OpenConnector REST Provider 包格式实现，直接调用禅道 API，不依赖额外 MCP 服务；
- Provider 代码不迁移、不改写；控制面只做最小适配与资源裁剪。

## 6. 许可

OpenConnector 使用 Modified Apache-2.0（见其 LICENSE/NOTICE）；本地复用需保留其许可证与 NOTICE。对外提供托管连接器服务需要商业许可，当前产品不提供托管服务。
