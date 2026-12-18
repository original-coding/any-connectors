# T10 单连接化收尾：移除命名连接与连接选择器分支

> Status: in_progress
> Slice: 运行时/连接
> Blocked by: T09
> Write scope: `vendor/open-connector/**`、`src/**`、`test/**`、`docs/**`、`vendor/open-connector/UPSTREAM.md`、`.scratch/minimal-runtime/**`、`scripts/**`（如需）。不引入新功能；不改写 KEEP Provider 文件；不触碰 `tmp/acceptance`（重新部署时除外）。

## 背景

产品单连接：每个连接器只有一份默认连接，不考虑多连接。当前实现虽只允许默认连接，但仍保留 OpenConnector 上游的多连接选择器（`connectionName`/`alias`/`x-oo-connector-alias`/`x-oo-connector-app-id`/`connectionId`）并逐项返回 400，且 `ConnectionService`/OAuth 流仍带命名连接与连接请求分支。按用户明确要求彻底单连接化：移除选择器读取、命名连接分支与相关连接请求/同步连接选择逻辑；任何情况下只读写默认连接，传入这些字段被忽略（不再 400）。

## 目标行为

1. **无选择器**：`/api/connections*`、`/v1/actions/*`、`/api/actions/:id/agent.md`、`/api/oauth/authorizations`、`/api/custom-mcp/:service/sync`、`/api/connectors*`、`/v1/providers/*/setup` 等不再读取 `connectionName`/`alias`/`connectionId`/`x-oo-connector-alias`/`x-oo-connector-app-id`；携带这些字段的请求按默认连接处理（忽略），不再返回 `unsupported_connection_name`。
2. **默认连接唯一**：运行时常量 `default` 作为内部存储键；`ConnectionService` 公共方法不再接受连接名/连接 ID 选择器；只读取/写入默认连接；任何请求都不会创建或选中第二份连接；保存/删除/OAuth/自定义 MCP 同步均作用于默认连接。
3. **响应去多连接词汇**：连接摘要不再返回 `connectionName`/`default`/`alias`/`isDefault` 等命名连接字段（保留 `id`/`service`/`authType`/`configured`/`virtual`/`profile`/`status` 等必要字段）；MCP guide 的 `capability.connection` 同步收敛；OpenAPI 移除连接名/别名/连接 ID 参数、`connectionId` 同步字段与 `unsupported_connection_name` 错误说明。
4. **OAuth/自定义 MCP/存储收敛**：移除 OAuth 连接请求（`startConnectionRequest`/connection-request store）与自定义 MCP `syncConnectionId` 分支；`OAuthFlowService` 只保留 state 流程；SQLite schema/迁移保留（旧数据不迁移，仅默认行被读取），运行时不再构造 connection-request store；`readConnectionName` 删除。
5. **文档同步**：functional-design/technical-design/runbook/checklist/acceptance-record/reference/UPSTREAM 等移除多连接选择器与 400 说明；写明“仅默认连接，传入连接名/连接 ID 等字段被忽略，不创建第二连接”。

## 验收

- 测试覆盖：带 `connectionName`/`alias`/`connectionId`/`x-oo-connector-alias`/`x-oo-connector-app-id` 的保存/删除/OAuth 授权/动作执行/指南/自定义 MCP 同步均按默认连接成功，结果一致；不会产生第二条连接；`unsupported_connection_name` 不再出现；连接摘要无 `connectionName`/`default`；MCP guide `capability.connection` 无 `connectionName`；OpenAPI 无相关参数/字段/错误；connection-request 路由/库不存在。
- `npm test`（全部测试）、`node scripts/check-docs.mjs`、`node scripts/acceptance.mjs`、`node scripts/ui-check.mjs`、`npm run verify` 通过；`test/provider-list.test.js` 校验和不变；`node scripts/baseline.mjs` fixture 不变（原生基线仍记录上游多连接参数，属对照事实）。
- 人工验收环境从新提交重新部署并验证（`tmp/acceptance`，端口 4320）。
- 提交中文；ticket `Status: resolved` + `## Resolution`（提交号、命令、结果、清理项、偏差/未验证项）。
