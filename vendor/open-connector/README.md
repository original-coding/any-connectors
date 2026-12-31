# @oomol-lab/open-connector（Any Connectors vendored runtime）

本目录是 [Any Connectors](../../README.md) 维护的 OpenConnector runtime 副本，来源固定为
`@oomol-lab/open-connector@1.12.1`（npm 完整发行包），保留包名与 `.`、`./build`、`./provider`
导出，供本项目的本地连接器网关作为运行时核心使用。

- 来源 tarball、SHA-256、裁剪方式、KEEP Provider 校验和、修改记录与清理结论：
  [UPSTREAM.md](UPSTREAM.md)。
- 目标架构与运行时组成：[technical-design.md](../../docs/technical-design.md) 第 3 节。
- 产品行为与接入体验：[functional-design.md](../../docs/functional-design.md)。
- 与 OpenConnector 原生实现的对照：[openconnector.md](../../docs/reference/openconnector.md)。

## 目标组成

- **Provider 与包**：内置可选 Provider 固定为 `github`、`hackernews`、`wecom_bot`、`wecom_mcp`；
  支持 `customProviders` 注册、`getConnectorBuildOptions({ providers })` 按选定集合生成 catalog
  与迁移资产；KEEP Provider 源码与 catalog 与上游 1.12.1 逐字节一致。
- **连接与凭据**：同一连接器多命名连接，可指定默认连接（首个连接自动成为默认）；连接名称可独立修改；连接可单独停用/启用，停用保留凭据且不出现在 MCP 列表/动作执行中；凭据本地加密保存、不回显、不写日志；保存前可执行 Provider
  凭据校验器。
- **授权**：Provider OAuth 客户端配置（`PUT /api/oauth/configs/:service`，不回显 secret）、授权发起与
  `/oauth/callback`；自定义远端 MCP 的 no-auth / headers / OAuth。
- **自定义远端 MCP**：`/api/custom-mcp` 新增、更新显示名/启停、同步、删除；工具同步为动作。
- **动作**：目录、搜索、详情、指南（`/api/actions/:actionId/agent.md`）与执行
  （`POST /v1/actions/:actionId`）；指南与 MCP `get_action_guide` 同源，保持上游形态（示例与参数说明，不含原始 schema）；
  执行结果无审计元数据。
- **MCP**：`POST /mcp` 恰 5 个工具：`list_apps`、`list_connections`、`search_actions`、`get_action_guide`、
  `execute_action`；`GET /mcp/tools` 同源摘要；无 `resources`/`prompts`。
- **HTTP / OpenAPI**：`/v1` 发现与动作链路、`/openapi.json` 恰 23 条目标路径、单 Token 鉴权与
  回环访问。
- **存储与网络**：仅本地 SQLite（完整迁移与 schema 保留，`runs` 等历史表存在但不写入）；
  沿用 OpenConnector 网络策略（默认允许内网，回环/链路本地/云元数据始终阻止）。

目标外能力已从本副本移除，不加载也不暴露对应路由、工具或文档；删除与保留清单见
[UPSTREAM.md](UPSTREAM.md) 的清理结论与修改记录。

## 目标路由（OpenAPI 23 条路径）

`/health`、`/v1/health`、`/v1/providers`、`/v1/providers/{service}/setup`、`/v1/actions`、
`/v1/actions/search`、`/v1/actions/{actionId}`、`/api/providers`、`/api/providers/{service}`、
`/api/actions`、`/api/actions/search`、`/api/actions/{actionId}`、
`/api/actions/{actionId}/agent.md`、`/api/connections`、`/api/connections/{service}`、
`/api/oauth/configs`、`/api/oauth/configs/{service}`、`/api/oauth/authorizations`、
`/api/custom-mcp`、`/api/custom-mcp/{service}`、`/api/custom-mcp/{service}/sync`、`/mcp`、`/mcp/tools`；
另保留公开的 Provider OAuth 回调 `/oauth/callback`。

## 维护约定

- 修改运行时模块须登记到 [UPSTREAM.md](UPSTREAM.md) 的修改记录；KEEP Provider 文件与 catalog
  不得改写，`test/provider-list.test.js` 校验 SHA-256 清单。
- `scripts/prune-runtime.mjs` 只保留 KEEP Provider 与 catalog 并重建 registry/catalog index，
  可重复执行（`npm install` 的 `postinstall` 会调用）；`npm test` 校验裁剪幂等。
- 目标组成与共享契约常量见 `scripts/runtime-contract.mjs`。

## 许可

上游采用 Modified Apache-2.0；本目录保留 [LICENSE.txt](LICENSE.txt)、
[LICENSE-APACHE-2.0.txt](LICENSE-APACHE-2.0.txt) 与 [NOTICE.md](NOTICE.md)。本项目本地自用，
不提供托管服务。
