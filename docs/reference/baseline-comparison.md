# 原生基线对照

> 原生基线来自完整 `@oomol-lab/open-connector@1.12.1`，用于核对本项目 MCP、OpenAPI 与接入流程的契约。本项目当前行为以 [功能设计](../functional-design.md)、[技术设计](../technical-design.md) 为准。

## 1. 捕获与复现

- 脚本：`scripts/baseline.mjs` 将 1.12.1 tarball 解到 `tmp/baseline/native/package/`，在隔离目录安装完整上游依赖（首次需网络），启动原生 runtime、假禅道 REST 与假远端 MCP。
- 客户端：`@modelcontextprotocol/client` 与服务端 HTTP 调用；捕获脱敏后的 initialize、tools/list、`/mcp/tools`、工具成功/失败、setup、连接、OAuth 配置与自定义 MCP 样例。
- 产物：稳定 fixture [native-baseline-1.12.1.json](../../test/fixtures/native-baseline-1.12.1.json)（58 条 OpenAPI 路径、5 个 MCP 工具、94 次调用）；临时样例写入被忽略的 `tmp/baseline/samples.json`。
- 上游来源：`@oomol-lab/open-connector@1.12.1`，tarball SHA-256 `265c43d2e97914cbc717bbbbd41dce9af1f28a2ec691eb9d32b1f045d6232e44`。
- 复现：`./scripts/run.sh node scripts/baseline.mjs`；重复执行 fixture 字节不变（SHA-256 `c1adcbf79ccbaadb7d0f953478c79ef729708899aff809be2b78b719dc80749e`）。

## 2. 原生 MCP 基线

- `initialize` 协商 `2025-11-25`，`serverInfo` 为 `oomol-connect@0.1.0`；capabilities 含 `tools` 与 `resources`。
- 5 个工具：`list_apps`、`list_connections`、`search_actions`、`get_action_guide`、`execute_action`；说明含连接选择、策略与审计措辞。
- 成功结果：`{ok:true,data}`；失败：`{ok:false,error}`；`execute_action` 结果带 `executionId`、`auditPersisted`，MCP 结果另带 `connection`。
- 错误码：`unknown_action`、`invalid_input`（含 `details`）、`authorization_failed` 等；`isError` 与 content/structuredContent 语义沿用 MCP 规范。
- 鉴权：admin 与 runtime 双 Token；`/openapi.json` 原生不公开；`/v1/health` 需 Token。
- 存储：SQLite 完整迁移 schema，含 `runs`、`runtime_tokens` 等表；可选 PostgreSQL。

## 3. 5 工具保留与差异

| 原生工具 | 当前实现 | 变化 |
| --- | --- | --- |
| `list_apps` | 保留 | 参数与结果形状沿用；说明去掉策略措辞 |
| `list_connections` | 保留 | 只返回已启用连接，返回 `connectionName/accountLabel/default/available`；不返回凭据 |
| `search_actions` | 保留 | 参数与摘要结果沿用；`available` 仍依据本地连接状态 |
| `get_action_guide` | 保留并适配 | `actionId` + 可选 `connectionName`；`capability` 去 `policy`，不增加 `inputSchema`/`outputSchema`；markdown 保持上游形态（示例 + 参数表 + MCP `connectionName` 提示），不暴露原始 Schema |
| `execute_action` | 保留并收敛 | `actionId`、`input` + 可选 `connectionName`；移除审计与连接元数据；错误码与脱敏语义沿用 |

补充：

- `initialize` 只声明 `tools`，不注册 resources/prompts；instructions 描述 5 工具、`connectionName` 选择、默认连接与调用顺序；`serverInfo.name` 沿用 `oomol-connect`，`serverInfo.version` 使用 any-connectors 应用版本（来自 `package.json`）。
- `/mcp/tools` 恰为 5 项，name/title/description 与 `tools/list` 一致。
- 失败统一使用规范结果字段；`structuredContent` 为对象，数组结果放在字段中。
- 当前实现与该适配由 `test/runtime-composition.test.js`、`test/mcp-client.test.js`、`test/agent.test.js` 对照验证。

## 4. 路由与 OpenAPI 适配

原生 `/openapi.json` 共 58 条路径；当前实现恰为 23 条：

```text
/health
/v1/health
/v1/providers
/v1/providers/{service}/setup
/v1/actions
/v1/actions/search
/v1/actions/{actionId}
/api/providers
/api/providers/{service}
/api/actions
/api/actions/search
/api/actions/{actionId}
/api/actions/{actionId}/agent.md
/api/connections
/api/connections/{service}
/api/oauth/configs
/api/oauth/configs/{service}
/api/oauth/authorizations
/api/custom-mcp
/api/custom-mcp/{service}
/api/custom-mcp/{service}/sync
/mcp
/mcp/tools
```

- `/openapi.json` 为公开发现文档，边缘注入本地 Token 后转发，Token 不进入 URL 或响应。
- `/oauth/callback` 保留，但不属于 OpenAPI `paths`。
- 移除的 35 条路径覆盖连接请求流/apps、策略/令牌/scope、runs/审计、文件、触发器、市场与入站 OAuth AS；对应路由、工具与能力不暴露。
- 多连接：请求中的 `connectionName` 选择命名连接，未提供时使用服务默认连接；`/api/connections` 按 service 列出/读写多个命名连接；连接名称可独立修改，首个连接自动成为默认，可指定任意已接入连接为默认（`PATCH`）；控制台摘要含非敏感 `publicValues` 供编辑凭据预填，Agent 面剥离；连接可单独停用，停用后不出现在 MCP 列表/动作可用性/执行中；`connectionId`/appId 未恢复。
- 当前实现由 `test/runtime-composition.test.js` 与 `scripts/acceptance.mjs` 断言路径集合、方法集、鉴权与越界 404。

## 5. 接入流程基线事实

- `/v1/providers` 返回摘要；`/api/providers` 含 setup，`/api/providers/:service` 含完整动作与原始 auth 定义。
- GitHub：`oauth2`、`api_key`、`custom_credential` 三种鉴权；OAuth 配置不回显 secret；授权 URL 含 `client_id`、`redirect_uri`、`response_type=code`、`state`、`scope`。
- 企业微信机器人：`api_key` 与 `custom_credential`，字段说明带官方帮助链接；企业微信 MCP：单 `mcpUrl` 自定义凭据。
- Hacker News：no-auth；禅道：自定义 Provider 包，URL + 账号密码，54 个只读动作。
- 自定义 MCP：创建/同步/失败保留工具/执行/删除；工具名映射为 `<service>.<tool>`，读取提示映射为 `read`，否则 `destructive`。
- 接入流程的字段、错误与引导以 Provider 当前返回值为准；本项目不补造 Provider 未提供的信息。

## 6. 未在基线中验证的路径

- 真实 GitHub OAuth 的授权跳转、回调 token 交换与真实 GitHub 动作。
- 真实企业微信机器人扫码/消息接口与企业微信 MCP 私密 URL（可参考 [验收记录](../acceptance-record.md) 的真实环境结果）。
- 真实禅道 21.7.9 的完整字段、分页、Token TTL 与权限边界。
- 公网外部 MCP 的 SSE、Headers、OAuth 自动发现与令牌交换。
- 原生基线脚本只模拟 `allowPrivateNetwork: true` 与 LAN 假服务；网络策略变体由自动化测试覆盖。
