# Any Connectors

> 本地单用户连接器网关：在本机接入、配置、启用外部 Provider，让 Agent 通过本地 MCP 4 元工具或 HTTP `/v1` 按需发现和执行动作。Provider 执行基础复用 OpenConnector。

**当前状态：最小运行时已实现。** Node.js 24.22.1 实测；默认构建只保留本项目可选 Provider 包（GitHub、Hacker News、企业微信机器人 `wecom_bot`、企业微信 `wecom_mcp`）的 OpenConnector 代码与目录，不注册其余 1,700 余个 Provider。真实企业微信 URL/权限与真实禅道 21.7.9 环境仍未验证，见 [验收记录](docs/acceptance-record.md)。

开发与 agent 入口：[AGENTS.md](AGENTS.md)；文档入口：[docs/README.md](docs/README.md)。

## 快速开始

需要 Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`（本仓库在 24.22.1 验证）。

```sh
npm install
npm start                 # http://127.0.0.1:4310
npm run token             # 在另一个终端查看本地运行时 Token
```

首次启动会生成主密钥、SQLite 数据和单一运行时 Token，保存在 `data/default/`。浏览器打开 `http://127.0.0.1:4310`，输入 Token 进入三页控制台。数据目录可用 `ANY_CONNECTORS_DATA_DIR` 修改；只允许回环监听。

主要命令：

```sh
npm test                  # 自动化测试（离线部分；禅道/远端 MCP 使用假服务）
ANY_CONNECTORS_NETWORK_TESTS=1 npm test   # 额外执行未修改 Hacker News Provider 的外网动作
npm run check             # Markdown 相对链接与 ticket 状态检查
npm run verify            # 测试 + 文档检查 + 独立端口/数据目录验收
npm run test:ui           # 可选的无头浏览器 UI 检查（需要本机 Chrome + playwright-core）
```

开发与自动化验收使用仓库工作区：`npm start` 的 `data/default`（端口 4310），`npm run verify` 的 `data/acceptance`（端口 4515），`npm run test:ui` 的 `data/acceptance-ui`（端口 4516）。人工验收环境使用独立部署，默认位于 **`tmp/acceptance`**（端口 4320），从提交快照部署，**不随开发提交自动更新，且仅在明确要求时创建/启动/更新/重置**：

```sh
bash scripts/acceptance-env.sh deploy                 # 默认部署 tmp/acceptance（默认 ref main）
bash scripts/acceptance-env.sh deploy --ref <分支>    # 从指定提交快照部署
cd tmp/acceptance && ./acceptance-env.sh token         # 查看该环境 Token
```

完整命令、隔离保证与部署规则见 [运行手册](docs/runbook.md) 和 [人工验收环境](docs/acceptance-env.md)。

## 当前功能边界

**保留**

- OpenConnector 内置 Provider 原样复用：GitHub（OAuth/API key/自定义凭据，动作目录）、Hacker News（无需凭据）、企业微信机器人 `wecom_bot`（群 webhook + API 模式智能机器人 54 个动作，支持本地扫码创建机器人）、企业微信 `wecom_mcp`（单 MCP URL + `list_tools`/`call_tool`）；
- 通用远端 MCP：通过 OpenConnector 自定义 MCP 服务添加、鉴权、同步工具、调用；
- 禅道：本项目 OpenConnector REST Provider 包，只读 10 个动作，URL + 手动 Token，假 REST 测试；
- 单运行时 Token、单连接配置、本地 Provider 包安装/禁用/卸载；
- Agent MCP 4 个发现式元工具、本地 HTTP `/v1` 与运行时 OpenAPI；
- 三页原生控制台；设置、备份/恢复/重置、Token 轮换、最小脱敏运行日志；
- 独立本地验收环境。

**当前不做**

- 本地 stdio MCP、任何本地 MCP 子进程/`zentao-mcp`；
- Go 运行时、非 OpenConnector 兼容的 Provider 格式/执行器；
- 运行时 Token 多 scope/授权分层、动作策略/拦截、多用户/多租户、JWT、PostgreSQL；
- 命名连接、多账号、多实例连接切换；
- 在线市场、远程目录、OOMOL Key、远程/多客户端访问；
- 审计、`runs` 历史/回放、触发器/Webhook、CLI/SDK、完整 OpenConnector Web 控制台。

## 技术实现

- **运行时**：Node.js 单进程；Provider 运行时为 `@oomol-lab/open-connector@1.12.1` headless runtime，Provider-facing API 不变。
- **默认构建**：`npm install` 后自动执行 `scripts/prune-runtime.mjs`，把 OpenConnector 包裁剪到 GitHub、Hacker News、企业微信机器人、企业微信 MCP 四个可选 Provider；其余 Provider 代码/目录不进入默认运行时。OpenConnector 自身依赖树仍然由 npm 安装（体积记录见 Phase 0 报告），未抽取 Provider 核心。
- **Provider 包**：人工分发的目录/zip，`connector.json` 包装清单 + OpenConnector 兼容入口；仓库内置可选包位于 `packages/`。详见 [Provider 包规范](docs/connector-packages.md)。
- **存储**：数据目录内含 `runtime/connect.sqlite`（OpenConnector 运行时数据库）、`packages/`、`settings.json`、`master.key`、`logs/app.log`。凭据由 OpenConnector 加密存储；`runLimit: 0`，不保留 runs。
- **接入体验**：保留 Provider/官方客户端实际提供的接入引导作为基础要求，没有的信息不补造；Provider 详情显示官网、字段说明链接和官方接入帮助；企业微信机器人支持本地浏览器扫码创建并绑定，扫码结果由服务端一次性读取，Secret 不返回浏览器。
- **安全边界**：只监听回环；单一运行时 Token 同时保护管理面和 Agent 入口；Provider 网络默认允许内网（本项目决定）；沿用 OpenConnector 的 `OOMOL_CONNECT_*` 环境变量语义，显式设为非真值可关闭内网访问（回环/链路本地/云元数据始终阻止）；日志与错误不回显凭据，不保存请求/响应正文。

## 文档

- [功能设计](docs/functional-design.md) — 当前功能范围与行为基线；
- [技术设计](docs/technical-design.md) — 实际架构、运行时、Provider 包与接口；
- [Provider 包规范](docs/connector-packages.md) — 当前已锁定的包格式与加载规则；
- [决策记录](docs/decisions.md) — 当前版本决策；
- [路线图](docs/roadmap.md) — 已完成的阶段；
- [运行手册](docs/runbook.md) — 可用命令、隔离验收、恢复与排障；
- [验收记录](docs/acceptance-record.md) — 自动化结果、证据与未验证项；
- [Phase 0 报告](docs/reports/phase0-provider-runtime.md) — 运行时/打包实测；
- [当前实施计划](.scratch/minimal-runtime/spec.md) — M01–M09 任务与依赖（均已 resolved）；
- [参考资料](docs/reference/README.md) — OpenConnector 运行时与禅道 API 事实。
