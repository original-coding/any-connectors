# Any Connectors

> 本机单用户连接器网关：用最小配置把外部系统接入本机，让 Agent 通过本地 MCP 找到并调用这些系统的工具。核心链路对标 OpenConnector 已验证的实现，连接器包复用 OpenConnector Provider 包。

## 核心目标

- **接入**：在控制台选择/导入连接器，按 Provider 与官方提供的引导完成配置或授权，并确认连接可用。
- **调用**：Agent 只配置本地 MCP 地址与 Token，即可找到连接器与工具、获取调用说明并执行。
- **本地**：单用户、回环访问、单 Token、单连接；凭据本地加密保存，不回显、不写日志。

## 功能清单

- **连接器接入**：Provider 目录与详情、鉴权方式与字段、官网/帮助链接、凭据校验、OAuth、企业微信机器人本地扫码、自定义远端 MCP、单连接管理、动作浏览与调试。
- **Provider 包与人工分发**：复用 OpenConnector 兼容 Provider 包；内置可选包 `github`、`hackernews`、`wecom_bot`、`wecom_mcp`，禅道 `zentao` 自定义包；支持从仓库内置包、本机目录、zip 导入，启用/禁用/卸载，包自带依赖。
- **Agent 访问**：本地 MCP `/mcp` 提供 4 个工具（`list_apps`、`search_actions`、`get_action_guide`、`execute_action`）；配套 HTTP `/v1`、`/openapi.json` 与 `/oauth/callback`；单 Token 鉴权。
- **控制台**：连接器、Agent 接入、设置；接入流程、字段引导、状态与错误提示对齐 OpenConnector 已验证的可用性。
- **本地运行与安全**：回环监听、单 Token、单连接、凭据加密、日志脱敏、数据目录可重置；网络策略沿用 OpenConnector 环境变量语义。

核心链路与目标行为见 [功能设计](docs/functional-design.md)；运行时与实现见 [技术设计](docs/technical-design.md)；实施路线见 [实施计划](docs/implementation-plan.md)。

## 快速开始

需要 Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`（本仓库在 24.22.1 验证）。

```sh
npm install
npm start                 # http://127.0.0.1:4310
npm run token             # 在另一个终端查看本地运行时 Token
```

首次启动生成主密钥、SQLite 数据与单一运行时 Token，保存在 `data/default/`。浏览器打开 `http://127.0.0.1:4310`，输入 Token 进入控制台。数据目录可用 `ANY_CONNECTORS_DATA_DIR` 修改；服务只监听回环。

主要命令：

```sh
npm test                  # 自动化测试（离线部分；禅道/远端 MCP 使用假服务）
ANY_CONNECTORS_NETWORK_TESTS=1 npm test   # 额外执行未修改 Hacker News Provider 的外网动作
npm run check             # 文档相对链接检查
npm run verify            # 测试 + 文档检查 + 独立端口/数据目录验收
npm run test:ui           # 无头浏览器 UI 检查（需要本机 Chrome + playwright-core）
```

开发与自动化验收使用仓库工作区：开发 `data/default`（端口 4310），`npm run verify` 的 `data/acceptance`（端口 4515），`npm run test:ui` 的 `data/acceptance-ui`（端口 4516）。人工验收环境为独立部署，默认 `tmp/acceptance`（端口 4320），从提交快照部署，不随开发提交自动更新，且仅在明确要求时创建/启动/更新/重置：

```sh
bash scripts/acceptance-env.sh deploy                 # 部署 tmp/acceptance
bash scripts/acceptance-env.sh deploy --ref <分支>    # 从指定提交快照部署
cd tmp/acceptance && ./acceptance-env.sh token         # 查看该环境 Token
```

完整命令、隔离保证与部署规则见 [运行手册](docs/runbook.md) 和 [人工验收环境](docs/acceptance-env.md)。

## 文档

- [功能设计](docs/functional-design.md) — 核心目标、功能清单、核心链路与验收；
- [技术设计](docs/technical-design.md) — 运行时组成、核心链路实现与 Provider 包；
- [实施计划](docs/implementation-plan.md) — 实现路线与任务；
- [Provider 包规范](docs/connector-packages.md) — 包形态、人工分发、加载与禅道 Provider；
- [连接器接入实施标准](docs/connector-onboarding-standard.md) — 接入体验的强制标准；
- [运行手册](docs/runbook.md) — 命令、数据、验收环境与排障；
- [人工验收环境](docs/acceptance-env.md) — 独立部署与操作规则；
- [参考资料](docs/reference/README.md) — OpenConnector 运行时与禅道 API 事实；
- [Agent 工作指南](AGENTS.md) — 工作原则、改动流程与约定。
