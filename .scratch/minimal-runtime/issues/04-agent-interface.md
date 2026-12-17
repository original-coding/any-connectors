# M04 Agent 接口：4 元工具、本地 HTTP 与 OpenAPI

> Status: resolved
> Slice: Phase 1
> Blocked by: M02
> Write scope: Agent MCP/HTTP 适配层、OpenAPI 定义与生成、相关测试、`docs/technical-design.md` 与接口说明；不写 UI（M07）。

## 目标

在最小运行时上提供固定 Agent 接口：

- MCP 4 个发现式元工具：`list_connectors`、`search_actions`、`get_action_guide`、`execute_action`；
- 等价本地 HTTP `/v1`；
- 运行时 OpenAPI；
- 单一运行时 Token；
- 不直接暴露 OpenConnector 的完整管理/多连接/多用户工具面。

## 交付物

1. MCP 服务：只暴露上述 4 个工具；搜索返回摘要，guide 按需返回 schema；执行走统一运行时路径。
2. 本地 HTTP `/v1`：与 MCP 等价的发现/搜索/guide/执行能力；运行时 Token 认证；不暴露 Provider 凭据。
3. 运行时 OpenAPI：描述当前接口，只包含当前 OpenAPI/动作结果/4 元工具契约。
4. 不实现运行时 Token 多 scope、动作策略、动作授权、审计/runs；Provider 必需的 OAuth scope 不在此层扩展。
5. 测试：工具数量/名称固定；MCP 与 HTTP 行为一致；未授权/错误 Token；用未修改 Provider 执行动作；缺少/错误输入的错误；搜索/guide 的最小披露；不泄露凭据/管理接口。
6. 文档同步：说明 Agent 如何连接、OpenAPI 入口、认证与错误行为。

## 验收

- Agent 可见 MCP 工具恰好为 4 个；
- 通过 MCP 与 `/v1` 都能发现连接器/搜索动作/取 guide/执行动作；
- OpenAPI 与服务行为一致，无过期或非当前契约；
- 未修改 Provider 可通过本接口执行；
- 不做策略、多用户、命名连接或审计；
- 测试通过，文档同步。

## 备注

- 不新增 Provider 的 UI/连接管理能力；这些由 M02/M03/M06/M07 负责。
- 与 OpenConnector 内部 MCP 的映射应保持薄层；不要为了复用而暴露其全部 management/connection 工具。

## Resolution

- MCP 固定 4 个元工具：`list_connectors`、`search_actions`、`get_action_guide`、`execute_action`。
- `/v1` 等价能力：`GET /v1/connectors`、`GET /v1/actions/search`、`GET /v1/actions/:id/guide`、`POST /v1/actions/:id`；OpenAPI 位于 `/openapi.json`。
- 搜索仅返回摘要；schema 通过 guide 按需获取；执行走统一 runtime；不暴露管理接口、连接名、凭据或 run 元数据；未添加 Token scope/策略/审计。
- 测试覆盖工具数量/名称、MCP/HTTP 一致、401/错误 Token、未知动作、guide、不暴露管理接口。
- 实现提交 `cf8fc1f`，复核修复 `08589fe`。

## 代码审查后补充

- `get_action_guide` 同时返回 markdown guide 与完整输入/输出 JSON Schema；OpenAPI `/v1/health` 标记为免认证。
