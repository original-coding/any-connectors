# 实施计划

> 本计划只描述当前已经达到的能力和接下来要做的事。产品行为见 [functional-design.md](functional-design.md)，架构见 [technical-design.md](technical-design.md)，逐项证据见 [core-chain-checklist.md](core-chain-checklist.md)，当前验收结果见 [acceptance-record.md](acceptance-record.md)。

## 1. 当前基线

| 能力 | 状态 |
| --- | --- |
| 核心链路：连接器接入 → 确认连接与动作 → Agent 接入 → 找到工具 → 取说明并调用 | 已打通，7 个环节通过 |
| Agent 访问 | `/mcp` 提供 `list_apps`、`search_actions`、`get_action_guide`、`execute_action` 4 个工具；`/v1` 与 `/openapi.json` 等价可用 |
| 连接器接入 | API Key、自定义凭据、OAuth、no-auth、企业微信机器人扫码、自定义远端 MCP 均可用 |
| Provider 包 | 内置可选包 `github`、`gitlab`、`hackernews`、`wecom_bot`、`wecom_mcp`；禅道 `zentao` 自定义包；支持本机目录、zip 安装，启停、卸载、导出与加载失败降级 |
| 控制台 | 连接器、Agent 接入、设置三页；接入引导、字段说明、动作浏览与调试、Provider 包管理、备份恢复与重置 |
| 平台发布 | Linux Docker Compose 与 Windows 托盘安装包均已验证；Windows 10/11 x64 与 Linux 部署通过 |
| 真实环境 | 企业微信机器人扫码与消息/文档接口通过；真实禅道 21.7.9 只读接口与账号密码自动登录通过；真实 MCP 客户端经本地服务完成 Hacker News 外网动作 |
| 自动化门禁 | `npm test`、UI 检查、脱敏截图与 `npm run verify` 通过；数量见验收记录 |

当前实现的职责边界、单 Token/多命名连接启停、本地加密、最小 SQLite schema 与能力边界以 [technical-design.md](technical-design.md) 为准。

## 2. 下一步目标

### 2.1 按业务需求扩展连接器生态（主线）

连接器是本项目持续增长的核心资产。后续按业务需求逐个接入，不预先堆叠无关 Provider：

- **优先复用**：OpenConnector 已提供的 Provider 直接复用，只做包入口、元数据、引导、扫码与裁剪等最小适配；偏差记录在 `connector.json` 的 `providerReference`。
- **自定义 Provider**：上游没有对应 Provider 时，按 `connector.json` + OpenConnector 兼容入口实现为 custom entry 包，参考 `zentao`；需要远端工具能力时优先使用自定义远端 MCP。
- **每个连接器的交付标准**：
  1. Provider 包与来源/版本/偏差记录；
  2. 鉴权方式、setup 字段、官网/帮助链接、凭据校验或明确的“未验证”声明；
  3. 动作目录、指南（完整输入/输出 schema）与真实执行；
  4. 安装、启用、配置、禁用、卸载、导出与 zip 往返；
  5. 假服务自动化测试、UI 检查、失败与脱敏断言；
  6. 具备真实环境时完成真实凭据验证并记录；不具备时明确列为未验证。
- **分发方式**：继续使用内置可选包、本机目录与 zip 人工分发；已安装包可导出，不做 registry 或自动更新。
- **业务接入顺序**：由实际使用场景决定 Provider 优先级；每接入一个连接器，保持既有 5 工具 MCP 契约、多命名连接启停与本地安全边界不变。

### 2.2 补齐剩余真实环境验证

当前尚未用真实外部环境覆盖的路径：

- 真实 GitHub OAuth：授权页跳转、`/oauth/callback` 换取 token、连接刷新与真实 GitHub 动作；
- 真实 GitLab 本地实例：自建 URL + Personal access token 校验、动作、MCP 调用；真实 OAuth 授权与 Token 过期/权限差异；
- 真实企业微信 MCP：私密 `wecom_mcp` URL 的校验、工具发现与调用；
- 真实外部 MCP：公网 Streamable HTTP / SSE、Headers 与 OAuth 自动发现/授权流程；
- 真实禅道边界补充：Token 过期与自动重登、分页/筛选/字段类型、权限差异。

### 2.3 发布与运维收口

- 每次连接器或核心链路变更后复跑 `npm run verify`，再基于当前状态构建 Linux 与 Windows 安装包。
- 在 Linux 与 Windows 目标机验证安装、升级、卸载、端口与数据目录保留规则；升级使用当前 schema，不做旧数据迁移。
- 人工验收环境继续独立部署，仅在明确要求时更新或重置。

### 2.4 文档与验收随交付更新

- 新连接器或行为变化先更新 [功能设计](functional-design.md)、[技术设计](technical-design.md)、[Provider 包规范](connector-packages.md) 与 [连接器接入实施标准](connector-onboarding-standard.md)，再实现。
- 每个阶段同步 [核心链路清单](core-chain-checklist.md) 与 [验收记录](acceptance-record.md)，只保留当前有效证据与未验证项。
- 文档直接描述当前目标与后续工作，不保留过期方案、历史任务或已完成迭代的流水记录。

## 3. 阶段完成标准

1. 新连接器在真实或假服务环境下完成“安装 → 接入 → 校验 → 动作发现 → 指南 → 执行 → MCP 调用”闭环，失败路径有脱敏提示。
2. 既有连接器、5 工具 MCP、`/v1`、控制台与发布包无回归；`npm run verify` 通过。
3. 自动化测试、UI 检查、Provider 包往返与文档检查通过；真实环境验证与未验证边界如实记录。
4. 仓库只保留当前实现、当前文档与仍待执行的任务；过期代码、文档与已完成任务不保留。
