# 功能设计

> **实施基础原则：以 OpenConnector 的 Provider 实现为基准。** 已有 Provider 直接复用；禅道以 OpenConnector REST Provider 包为模板；不引入不兼容的 Provider 框架与格式。
>
> 本文件是当前产品行为基线。实现范围以本文件与 [decisions.md](decisions.md) 为准；架构和实现细节见 [technical-design.md](technical-design.md)。

## 1. 定位

Any Connectors 是本地单用户连接器网关：用户把外部系统的 Provider 接入本机，网关保存凭据、发现动作，Agent 通过本地 MCP 入口按需搜索与执行。目标是**用最少功能、最小依赖和体积**满足接入需要。

## 2. 范围

| 保留 | 不做 |
| --- | --- |
| 本地单用户、本地回环、单运行时 Token | 远程访问、多客户端、多用户、多租户、托管服务 |
| OpenConnector Provider / MCP Provider / 自定义远端 MCP 的复用 | 本地 stdio MCP、本地 MCP 进程、Go 网关 |
| 单连接配置/凭据 | 命名连接、多账号、多实例切换 |
| 人工分发 Provider 包、按需加载/裁剪 | 在线市场、远程目录、OOMOL Key、托管 OAuth |
| Provider 必需 OAuth 协议 scope | 运行时 Token 多 scope/授权分层、动作策略、JWT、PostgreSQL |
| 4 个 Agent 元工具、本地 HTTP `/v1`、OpenAPI | 审计、runs/回放、触发器、CLI/SDK、完整 OpenConnector 控制台 |
| 三页原生控制台、设置/备份/日志 | OpenAPI 模板、自定义接入 UI、响应映射/自定义脚本 |

## 3. 概念

- **Provider**：可执行外部动作的服务。当前复用 OpenConnector 的 Provider 定义与执行器；禅道由本项目提供 REST Provider 包。
- **连接器 / Connection**：一个 Provider 在本机的接入配置。一个连接器只有一份配置/凭据，不提供命名连接。
- **Action**：Provider 暴露的动作，按 `service.action` 命名、带输入/输出 schema 与读写提示。
- **Provider 包**：人工分发的 Provider 代码与元数据，按需安装、启用、禁用或卸载。
- **运行时 Token**：Agent 调用 `/mcp` 与 `/v1` 的单一本地 Bearer token。
- **Agent**：通过 MCP 4 个发现式元工具访问连接器与动作的外部客户端。

## 4. Provider 与接入

### 4.1 复用 OpenConnector

- OpenConnector 内置的 REST Provider（如 GitHub）和 MCP Provider（如 `wecom_mcp`）直接复用，不迁移为其他格式。
- **通用远端 MCP**：使用 OpenConnector 自定义 MCP 服务或对应 MCP Provider，不另写通用 MCP 客户端。
- **企业微信**：使用 OpenConnector `wecom_bot`（机器人 webhook / API 模式智能机器人）、`wecom_mcp` 或自定义 MCP 服务；MCP 执行由 OpenConnector 运行时负责。
- 企业微信机器人保留本地扫码创建智能机器人的接入体验（控制面/UI 薄包装，调用企业微信扫码服务并一次性读取结果，不修改 Provider 执行代码）；二维码 5 分钟过期并提示；双 upstream、直接工具名等剩余增强不默认实现。

### 4.2 禅道

- 本项目提供 OpenConnector REST Provider 包 `zentao`，直接调用禅道 21.7.9 REST API，不依赖额外 MCP 服务、本地进程或 `zentao-mcp`。
- 鉴权：禅道 URL + 手动 token；token 为凭据，不回显、不写日志。
- 动作只读，沿用 [禅道接口参考](reference/zentao/api/zentao-21.7.9-read-only.md) 中已选定的接口子集：
  `projects_list`、`project_get`、`project_executions_list`、`execution_tasks_list`、`task_get`、`users_list`、`project_team_workhour`、`execution_get`、`task_detail`、`task_effort_list`。
- 真实禅道 21.7.9 验证通过前，相关验收标记为未验证。

### 4.3 连接器接入引导基线

- 连接器接入是基础体验，不因“最小版本”直接删减：官方/本地化名称、描述、官网、鉴权方式、字段说明、官方文档/帮助链接、可用的扫码/OAuth/授权入口、连接测试和动作发现都要保留。
- 官方 Provider 已有、或官方客户端已提供且能通过控制面薄包装实现的扫码/授权流程应尽量保留；只有技术上不可行时才降级，并保留手动回退、记录原因。不得以“不支持”替代可行接入。
- 扫码等授权获取不得启动本地 CLI/MCP 子进程；控制面直接调用远端服务，一次性读取凭据并保存，Secret 不返回浏览器、不写日志。
- 测试覆盖官网/帮助/字段链接、可选 Provider 包和扫码入口；支持清单变化时同步 packages、裁剪列表和测试。

### 4.4 Provider 包

- 资源包人工分发；不做在线获取或自动更新。
- 包内使用 OpenConnector 兼容 Provider 模块，保留其 Provider-facing API 与执行器语义。
- 默认构建不包含全部 Provider；只构建/加载已需要的 Provider 及其依赖。
- 包的安装、更新、禁用、卸载由本地控制面管理；凭据语义遵循 OpenConnector Provider 的 auth 定义。

## 5. Agent 接口

- MCP 入口固定暴露 4 个发现式元工具：`list_connectors`、`search_actions`、`get_action_guide`、`execute_action`。
- 搜索返回摘要；`get_action_guide` 按需返回指南与完整输入/输出 schema，不把所有 Action 灌入 Agent 上下文。
- 等价的本地 HTTP API `/v1` 与运行时 OpenAPI；非 MCP 客户端可使用本地运行时 Token。
- 单一运行时 Token 拥有本地全部可用动作权限；不做运行时 scope、连接/动作授权或 allow/block。
- Provider 自身的 OAuth scope/授权要求保留，否则 OAuth Provider 无法连接。

## 6. 控制台

三个一级页，原生 HTML/CSS/JS，采用 OpenConnector 的视觉语言（浅色、侧栏、卡片、状态徽章、计数筛选、Underline tabs、模态框、代码块与复制）：

1. **连接器**：已安装 Provider 的搜索、带计数状态筛选、卡片/列表、接入与详情；Provider 配置、连接、测试、启用/禁用、动作浏览与调试、Provider 包管理。
2. **Agent 接入**：本地 MCP/HTTP 地址、运行时 Token 状态与轮换、MCP 配置片段、OpenAPI 入口。
3. **设置**：本地接入、数据/备份恢复/重置、最小运行日志与关于信息。

不展示在线市场、策略/授权、审计/runs、触发器、CLI/SDK、完整 OpenConnector 页面或未使用的 OpenConnector 功能。

## 7. 生命周期

- Provider 包安装 → 配置/连接 → 测试 → 保存并启用 → 动作发现/执行 → 禁用/卸载。
- Provider 提供凭据校验器时，保存前执行测试；测试失败不保存候选凭据。Provider 未声明校验能力时允许保存，但连接在控制台明确显示“未验证”，不得声称已测试。
- 仅保存一份连接配置；不提供连接名、账号切换或多连接管理。
- 失败时保留上次成功的配置/动作缓存，并展示可诊断但脱敏的错误。
- 动作调用直接执行；不做策略拦截、审计记录或可回放运行库。

## 8. 数据与安全

- 仅监听本地回环；运行时 Token 与管理访问保护本机控制面。
- Provider 凭据按 OpenConnector Provider 运行时的最小存储/加密能力保存；日志与错误不出现凭据或请求/响应正文。
- 本地主密钥/加密数据可备份、恢复和重置；当前 `master.key`、`settings.json`、`runtime/`、`packages/` 的文件布局见 [technical-design.md](technical-design.md)。
- 只保留最小脱敏运行日志；不建立审计库、不保存 runs 历史。

## 9. 验收要求

- 每个阶段必须通过可复现的测试/验收，并在 [acceptance-record.md](acceptance-record.md) 记录命令、环境、结果、证据与未验证项。
- 开发、自动化验收与人工验收环境必须隔离：开发使用 `data/default`（4310）；自动验收使用 `data/acceptance`（4515）与 `data/acceptance-ui`（4516）；人工验收环境默认 `tmp/acceptance`（4320），从提交快照部署，不随开发提交自动更新，且只在明确要求时创建/启动/更新/重置。
- 真实禅道实例的验证必须在具备环境后另行执行，未执行时明确标记。
- 体积/依赖变化必须记录；默认构建不得带入全部 OpenConnector Provider 生态。

## 10. 当前实现结论与未验证项

- 运行时与发行形态：Node.js（已验证 24.22.1），运行时 + 依赖；不使用 Bun/Go，不做单文件。
- Provider 核心：使用 OpenConnector 1.12.1 headless runtime，裁剪默认 Provider 代码与目录；未抽取核心。
- Provider 包：`connector.json` + OpenConnector 兼容入口；内置 Provider 通过 `builtinService` 选择；详见 [connector-packages.md](connector-packages.md)。
- Agent facade：控制面直接实现固定 4 元工具与 `/v1`，执行走 OpenConnector runtime；不直接暴露其管理/多连接 MCP 工具面。
- 企业微信：复用 `wecom_bot`、`wecom_mcp` 或自定义 MCP 服务；`wecom_bot` 的扫码创建与拒绝/过期/失败提示保留，双 upstream、直出工具名等增强不实现。
- OAuth：保留 Provider OAuth 接入；GitHub OAuth 是当前人工验收门，客户端配置在控制台本地完成。
- 未验证：真实企业微信 URL/权限/授权到期、真实禅道 21.7.9 字段/权限/Token TTL、真实 GitHub OAuth 授权流程；这些不得用假服务结果替代。
