# T10 单连接化收尾：移除命名连接与连接选择器分支

> Status: resolved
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

## Resolution

- **提交**：`04e3838`（T10：彻底单连接化，移除命名连接/连接选择器与连接请求分支）；直接在主工作区集成分支 `feature/minimal-runtime-v2` 完成。
- **实现**：
  - 删除 `readConnectionName` / `unsupported_connection_name` / 边缘 `assertDefaultConnection`；`/api/connections*`、`/v1/actions/*`、`/api/actions/:id/agent.md`、`/api/oauth/authorizations`、`/api/custom-mcp/:service/sync` 与 `ConnectorService` 不再读取连接名/别名/连接 ID，携带这些上游字段时忽略并始终使用唯一默认连接。
  - `ConnectionService` 公共方法移除连接名/连接 ID 参数，只读写内部固定 `default` 键；连接摘要与 MCP `capability.connection` 移除 `connectionName`/`default`；`execution-target`、`action-runner`、`mcp.js` 收敛为默认连接。
  - OAuth 流改为 state-only：移除 `startConnectionRequest`/`getConnectionRequest`/`cancelPendingRequests`/`rejectAuthorization`、`connection-request-store` 与其装配，新增 `request-transaction.d.ts` 承载保留 store 的请求事务类型。
  - 自定义 MCP 移除 `syncConnectionId`/同步 `connectionId` 字段与分支，同步始终使用默认连接；OpenAPI 移除相关字段/参数/描述与未使用 serializer。
  - 文档同步：functional-design/technical-design/runbook/reference/connector-packages/core-chain-checklist/acceptance-record/UPSTREAM；`UPSTREAM.md` 记录 T10 修改与清理结论（vendor 350 文件 / 1,713,940 bytes / 11 依赖）。
- **验证**（Node v24.22.1）：
  - `npm test`：58/58 通过；`ANY_CONNECTORS_NETWORK_TESTS=1 npm test`：58/58 通过（真实 Hacker News 动作执行）。
  - `node scripts/check-docs.mjs`：28 个 Markdown 通过；`node scripts/acceptance.mjs`：通过；`node scripts/ui-check.mjs`：19 组通过；`npm run verify`：通过。
  - `node scripts/baseline.mjs`：exit 0，fixture SHA-256 `ac20e99e…` 未变；`node scripts/measure-runtime.mjs`：vendor 1,713,940 bytes / 350 文件 / 11 依赖，`node_modules` 92 包 / 28.3 MiB，4 Provider / 217 动作。
  - `test/provider-list.test.js` 6/6 通过（KEEP Provider 校验和不变、裁剪幂等）。
  - 人工验收环境按新提交重新部署（`tmp/acceptance`，端口 4320）并验证健康检查、4 工具、公开 `/openapi.json`、鉴权与新鲜数据状态。
- **保留/边界**：SQLite 完整 schema/迁移保留（旧数据不迁移，只读写默认连接，历史非默认行被忽略）；OAuth state-only 仍按原行为在回调时一次性消费 state；自定义 MCP 更新范围保持仅显示名/启停（端点/传输/鉴权创建后固定）；真实 GitHub OAuth、真实企业微信、真实禅道 21.7.9、真实外部 MCP 仍为人工验证项。
