# M05 禅道 OpenConnector REST Provider

> Status: ready-for-agent
> Slice: Phase 2
> Blocked by: M02
> Write scope: `providers/zentao/**` 或 M01 确定的 Provider 包目录、对应测试；`docs/functional-design.md`、`docs/connector-packages.md` 的必要同步；不写 UI（M07）。

## 目标

**以 OpenConnector 现有 REST Provider 包为模板。** 以 OpenConnector REST Provider 包实现禅道 21.7.9 只读接入；直接调用禅道 REST，不依赖任何 MCP 服务、本地进程或 `zentao-mcp`。

## 交付物

1. OpenConnector 兼容 Provider 包 `zentao`（记录参考的 OpenConnector REST Provider 模板/版本与偏差）：
   - `definition`/`actions`/`executors`（及必要 helper）；
   - 自定义凭据：禅道 URL + 手动 token；token secret、不回显；
   - 只读动作：`projects_list`、`project_get`、`project_executions_list`、`execution_tasks_list`、`task_get`、`users_list`、`project_team_workhour`、`execution_get`、`task_detail`、`task_effort_list`；
   - 使用 OpenConnector 的 fetcher/signal/ProviderRequestError 语义；返回动作 schema 约定的数据，不做业务汇总/指标计算。
2. Provider 包可由 M02 的本地包加载路径安装/启用；动作与凭据描述来自 Provider definition。
3. 测试：
   - 假禅道 REST API：登录/Token 获取、项目/执行/任务/用户/成员/工时接口、分页/字段/错误；
   - token 缺失/错误、401/403、404/500、请求失败；
   - 只读动作列表与 schema；
   - 凭据不写日志/错误/输出；
   - 不启动本地进程、不访问外部 MCP 服务。
4. 文档：真实禅道 21.7.9 接口验证状态与未验证项；使用说明（URL/token，只读）。

## 验收

- `zentao` 包可安装/启用，动作列表与选定 10 个只读动作一致；
- 通过假 REST 服务完成动作调用；真实禅道验证若环境不具备则明确标注未验证；
- 不包含 `zentao-mcp`、外部 MCP 服务、本地 stdio 或额外进程；
- 凭据最小披露、单连接约束；
- 测试与文档同步。

## 备注

- 真实禅道 21.7.9 的字段/权限/Token 行为以 [禅道接口参考](../../../docs/reference/zentao/api/zentao-21.7.9-read-only.md) 为准；真实环境未验证前不得声称通过。
- 若 M01 决定 Provider 核心的 API 与 OpenConnector 现有 REST Provider 不完全相同，以保持 Provider 代码原样为优先，先补最小适配并记录决策。
