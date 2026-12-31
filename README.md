# Any Connectors

> 本机单用户连接器网关：用最小配置把外部系统接入本机，让 Agent 通过本地 MCP 找到并调用这些系统的工具。核心链路对标 OpenConnector 已验证的实现，连接器包复用 OpenConnector Provider 包。
> 运行时核心以 vendored 形式维护在 [`vendor/open-connector/`](vendor/open-connector/UPSTREAM.md)（来源 `@oomol-lab/open-connector@1.12.1`，只保留目标组成）。

## 核心目标

- **接入**：在控制台选择/导入连接器，按 Provider 与官方提供的引导完成配置或授权，并确认连接可用。
- **调用**：Agent 只配置本地 MCP 地址与 Token，即可找到连接器与工具、获取调用说明并执行。
- **本地**：单用户、回环访问、单 Token、同一连接器多命名连接（默认连接可在已接入连接中指定，可单独停用）；凭据本地加密保存，不回显、不写日志。

**当前阶段**：核心链路、Windows / Linux 部署、企业微信机器人与真实禅道主流程已验证；后续以按业务需求扩展连接器生态为主，并补齐剩余真实环境验证，见 [实施计划](docs/implementation-plan.md)。

## 功能清单

- **连接器接入**：Provider 目录与详情、鉴权方式与字段、官网/帮助链接、凭据校验、OAuth、企业微信机器人本地扫码、自定义远端 MCP、多命名连接管理、默认连接选择、连接名称独立编辑与停用/启用、动作浏览与调试。
- **Provider 包与人工分发**：复用 OpenConnector 兼容 Provider 包；内置可选包 `github`、`gitlab`、`hackernews`、`wecom_bot`、`wecom_mcp`，禅道 `zentao` 自定义包；支持从仓库内置包、本机目录、zip 导入，已安装/随包 custom entry 资源包导出，启用/禁用/卸载，包自带依赖；单个启用包加载失败不阻断启动，可在控制台查看、导出、禁用或卸载。
- **Agent 访问**：本地 MCP `/mcp` 提供 4 个工具（`list_apps`、`search_actions`、`get_action_guide`、`execute_action`）；配套 HTTP `/v1`、`/openapi.json` 与 `/oauth/callback`；单 Token 鉴权。
- **控制台**：连接器、Agent 接入、设置；接入流程、字段引导、状态与错误提示对齐 OpenConnector 已验证的可用性。
- **本地运行与安全**：回环监听、单 Token、多命名连接、凭据加密、日志脱敏、数据目录可重置；网络策略沿用 OpenConnector 环境变量语义；仅 SQLite 存储。
- **能力边界**：不含连接请求流/多租户、策略/审计（runs）/transit files/触发器/marketplace/代理/入站 OAuth AS；依赖文件转存的 Provider 动作不可用（详见 [技术设计](docs/technical-design.md) 第 3、5 节）。

核心链路与目标行为见 [功能设计](docs/functional-design.md)；运行时与实现见 [技术设计](docs/technical-design.md)；实施路线见 [实施计划](docs/implementation-plan.md)；逐项验收证据见 [核心链路清单](docs/core-chain-checklist.md)；最终验收结果见 [验收记录](docs/acceptance-record.md)。

## 快速开始

项目 Node 固定为 24.22.1，由 `bash scripts/setup-env.sh` 准备到 `.tools/node24`；`./scripts/run.sh` 会在缺失时自动准备。项目脚本、npm 脚本和发布构建都使用这个 Node，不需要手动修改 `PATH`。

默认安装列表准备项目 Node 与 UI 检查依赖 `playwright-core`（安装到 `tmp/ui-deps`），并假定系统已有 curl/wget、git、Docker 等运行依赖。`--full` 是可选全量列表，只在 Ubuntu/Debian 上通过 apt 把 curl、git、Docker Engine、Docker Compose v2 等系统依赖安装到系统，不进入项目目录；如果脚本把当前用户加入 docker 组，需要重新登录后 docker 命令才可用。脚本只安装缺失项；检测到已有 Docker CE/Compose 时会跳过 `docker.io`/`docker-compose-v2`，避免与 `containerd.io` 冲突。

```sh
bash scripts/setup-env.sh                  # 默认：项目 Node + UI 检查依赖
# bash scripts/setup-env.sh --full         # 干净 Ubuntu 22.04：同时把系统可选依赖装到系统
./scripts/run.sh npm ci
./scripts/run.sh npm start                 # http://127.0.0.1:4310
./scripts/run.sh npm run token             # 在另一个终端查看本地运行时 Token
```

首次启动生成主密钥、SQLite 数据与单一运行时 Token，保存在 `data/default/`。浏览器打开 `http://127.0.0.1:4310`，输入 Token 进入控制台。数据目录可用 `ANY_CONNECTORS_DATA_DIR` 修改；服务只监听回环。依赖安装会把 `node_modules/@oomol-lab/open-connector` 链接到 `vendor/open-connector` 并运行 `scripts/prune-runtime.mjs` 裁剪内置 Provider；重放/重链与修改记录见 [UPSTREAM.md](vendor/open-connector/UPSTREAM.md)。

主要命令（`./scripts/run.sh <命令>` 使用项目 Node/npm；项目脚本和 npm 脚本会自动使用它）：

```sh
./scripts/run.sh npm test                  # 自动化测试（离线部分；禅道/GitLab/远端 MCP 使用假服务）
ANY_CONNECTORS_NETWORK_TESTS=1 ./scripts/run.sh npm test   # 额外执行未修改 Hacker News Provider 的外网动作
./scripts/run.sh node scripts/check-docs.mjs               # 文档相对链接检查
./scripts/run.sh node scripts/acceptance.mjs               # 独立端口/数据目录验收（data/acceptance、4515）
./scripts/run.sh node scripts/ui-check.mjs                 # 无头浏览器 UI 检查（data/acceptance-ui、4516；需本机 Chrome + setup-env 准备的 tmp/ui-deps）
UI_SCREENSHOT_DIR=docs/acceptance/ui ./scripts/run.sh node scripts/ui-check.mjs   # 重新生成脱敏截图到 docs/acceptance/ui/
./scripts/run.sh npm run verify            # 测试 + 文档检查 + 独立验收 + UI 检查
bash scripts/release.sh                   # 基于当前项目状态：发布前检查 + 构建 Linux Docker Compose 与 Windows 托盘安装包
./scripts/run.sh node scripts/measure-runtime.mjs          # 复测 vendor/依赖体积与启动数据
./scripts/run.sh node scripts/baseline.mjs                 # 复现 OpenConnector 1.12.1 原生基线（首次需联网在临时目录安装原生依赖）
```

测试数量、UI 组数与截图清单以 [验收记录](docs/acceptance-record.md) 为准；原生基线 fixture `test/fixtures/native-baseline-1.12.1.json` 对照 5 工具、58→23 条路径、无审计与 guide 上游形态。验收记录与人工验证项见 [验收记录](docs/acceptance-record.md)、[核心链路清单](docs/core-chain-checklist.md) 与 [UI 截图](docs/acceptance/ui/README.md)。

开发与自动化验收使用仓库工作区：开发 `data/default`（端口 4310），`npm run verify` / `scripts/acceptance.mjs` 的 `data/acceptance`（端口 4515），`npm run test:ui` 的 `data/acceptance-ui`（端口 4516）。人工验收环境为独立部署，默认 `tmp/acceptance`（端口 4320），从提交快照部署，不随开发提交自动更新，且仅在明确要求时创建/启动/更新/重置。生产部署默认端口为 Linux `4330`、Windows `4331`，与开发 `4310`、人工验收 `4320`、自动化验收 `4515/4516` 区分，可在同一环境共存：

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
- [发布流程](docs/release.md) — Linux Docker Compose 与 Windows 托盘发布、安装、升级与回滚；
- [人工验收环境](docs/acceptance-env.md) — 独立部署与操作规则；
- [核心链路实施与验收清单](docs/core-chain-checklist.md) — 7 环节与接入标准逐项证据、人工验证步骤与 UI 检查；
- [验收记录](docs/acceptance-record.md) — 环境、命令与结果、基线对照、范围核对与人工项状态；
- [UI 验收截图](docs/acceptance/ui/README.md) — 脱敏截图与重新生成命令；
- [参考资料](docs/reference/README.md) — OpenConnector 运行时事实、基线捕获与禅道 API；
- [Agent 工作指南](AGENTS.md) — 工作原则、改动流程与约定。
