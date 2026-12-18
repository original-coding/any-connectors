# 验收记录

> 当前版本验收只记录 M01–M09 最小运行时。凭据、请求/响应正文不进入本文件。

## 验收概览

- 日期：2026-12-17
- 分支：`feature/minimal-runtime`
- 实现提交：`cf8fc1f`（最小运行时、Agent 接口、禅道 Provider、三页控制台）
- 复核修复提交：`08589fe`（Token 持久轮换、跨文件系统恢复、Agent 接口收敛、MCP test、UI 修复）
- 验收记录与 ticket 收口随当前分支最终文档提交；ticket 状态均已 `resolved`
- 人工验收反馈修正：`7d3612a`、`4bd04d8`、`56aa4ce`（最终确定本项目默认允许内网，沿用 OpenConnector 环境变量语义）
- 代码审查后修正：`eb1ed6c`（校验能力/未验证标识、恢复原子性、guide schema、合并 OAuth 验收步骤、包自带依赖、过滤修复）
- 验收环境隔离规则：`7bdecb7`（环境分离规则、部署脚本与文档）、`76e7b6d`（部署 npm 缓存修复）、`8018ee5`（人工验收 Node 版本探测）
- 企业微信机器人与 Provider 接入引导：`b9d106d`（`wecom_bot` 包、官网/帮助链接、字段说明链接）
- 企业微信机器人本地扫码：`e3daa38`（本地二维码、服务端轮询、一次性凭据保存、手动回退）
- 连接器接入引导基线：`651c1ee`（接入引导作为基础要求、禅道官网、Provider 清单一致性检查）
- 连接器接入实施标准：`6f9e2ed`（独立标准文档、AGENTS 指针化、verify 纳入 UI 无头检查）

## 人工验收反馈修正

人工验收后确认：本项目默认允许 Provider 访问内网，不再新增自定义开关或 UI 展示；直接沿用 OpenConnector 的环境变量语义。

- 未设置 `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK` 时，本项目默认允许 RFC1918/内网 Provider 目标。
- 显式设为非真值（如 `false`）可关闭内网访问；`OOMOL_CONNECT_EGRESS_TRUSTED_HOSTS` 沿用 OpenConnector 的可信主机语义。
- 回环/链路本地/云元数据始终阻止；禅道内网连接使用内网地址或主机名，不能是 `127.0.0.1`。
- 企业微信内置 `wecom_mcp` 的校验器是 OpenConnector 上游实现，自身不传递内网许可；它仍只接受公网 MCP URL。内网/本地测试使用自定义 MCP 服务。`wecom_bot` 支持本地扫码创建智能机器人；二维码协议与官方 `wecom-cli` 同源，扫码结果只读取一次并由服务端保存，Secret 不返回浏览器。
- 测试覆盖默认允许与显式关闭两种策略；修正后重新执行 `npm test`（26 例）、`npm run verify`、`npm run test:ui`，均通过。

## 验收环境分离

- 开发：当前工作区，`data/default`，端口 `4310`。
- 自动化验收：当前工作区，`data/acceptance`（verify，端口 `4515`）与 `data/acceptance-ui`（UI check，端口 `4516`），每次结束后清理。
- 人工验收：独立部署，默认 `tmp/acceptance`，端口 `4320`，数据 `tmp/acceptance/data`，从提交快照部署。规则与命令见 [人工验收环境](acceptance-env.md)。
- 人工验收环境按明确要求创建并更新于 `tmp/acceptance`，端口 `4320`；当前快照以 `tmp/acceptance/deploy.env` 为准（最近一次更新 `main@4b8ad60e`），运行状态以 `./acceptance-env.sh status` 为准。Token 通过 `cd tmp/acceptance && ./acceptance-env.sh token` 获取，不写入本记录。
- 自动测试与开发命令不会创建、启动、更新或重置该环境；开发提交、`npm test`、`npm run verify`、`npm run test:ui` 均未触碰它。
- 部署脚本已用临时目标 `tmp/acceptance-script-test` 验证并从提交快照安装依赖；默认人工验收环境已按用户明确要求创建。

## 环境

- 操作系统：Linux x86_64（WSL2 环境）
- Node.js：`v24.22.1`
- npm：`11.19.1`
- OpenConnector：`@oomol-lab/open-connector@1.12.1`（headless runtime，Node.js）
- 依赖：直接依赖 `@oomol-lab/open-connector`、`fflate`；npm 依赖树 701 个节点、约 128MB `node_modules`
- 浏览器：本机 Chrome，无头 UI 检查使用 playwright-core
- 未使用 Docker、Go、Bun；未使用真实外部凭据

## 已执行命令与结果

| 命令 | 结果 |
| --- | --- |
| `ANY_CONNECTORS_NETWORK_TESTS=1 npm test` | **通过**：26 个用例，0 失败；包含未修改 Hacker News 的外网动作执行。 |
| `npm test` | **通过**：26 个用例，0 失败；Hacker News 外网执行按环境变量跳过，禅道/远端 MCP 使用假 HTTP 服务。 |
| `npm run verify`（设置 `ANY_CONNECTORS_NETWORK_TESTS=1`） | **通过**：自动化测试 + 文档检查（26 个 Markdown 文件）+ 独立验收环境 + UI 无头检查。 |
| `npm run test:ui` | **通过**：登录、安装/禁用/启用包、凭据连接保存/删除、“已校验”标记、GitHub OAuth 配置/授权入口、企业微信官网/帮助链接与扫码入口、动作调试真实执行、Token 轮换、备份恢复。 |
| `npm run check` | **通过**：Markdown 相对链接与 9 个 ticket 状态检查。 |
| `npm run prepare-runtime` | **通过**：OpenConnector 默认 Provider 集裁剪为 GitHub/Hacker News/企业微信机器人/企业微信 MCP。 |
| `node scripts/measure-runtime.mjs`（空/HN/GitHub） | **通过**：Provider 数 0/1/1，动作数 0/14/147；RSS 84.2/86.7/87.5MB；启动耗时 12/15/18ms。 |

独立验收环境：端口 `4515`，数据目录 `data/acceptance`，从空目录启动，验证管理鉴权、Provider 包安装、Agent 动作搜索、MCP 4 元工具，结束后停止进程并删除验收数据；不读取 `data/default`，不打印 Token。

UI 检查：端口 `4516`，数据目录 `data/acceptance-ui`，使用假禅道 REST 服务完成真实凭据保存/校验与动作调试；验证 GitHub OAuth 客户端配置保存与授权入口（不执行真实授权）；验证企业微信机器人/企业微信 MCP 的官网与官方接入帮助链接，以及企业微信机器人扫码入口；截图输出 `data/acceptance-ui-result.png`（被 gitignore，不提交）；结束后清理验收数据和备份文件。

## 覆盖范围

- M01：未修改 Hacker News/GitHub Provider 加载与执行/动作目录；自定义 Provider `customProviders`；OpenConnector 自定义 MCP 服务；默认构建裁剪；体积/内存/依赖基线。
- M02：无 Provider 启动、单一 Token、单连接、包安装/启用/禁用/卸载、包自带依赖保留/备份恢复、校验失败保留、动作发现/执行、默认不含全量 Provider。
- M03：通用远端 MCP（no-auth/headers）发现/调用/失败保留；企业微信机器人 `wecom_bot` 54 个动作、API Key/自定义凭据字段与本地扫码创建（5 分钟过期、一次性读取、Secret 不出服务端）；企业微信 `wecom_mcp` 包动作与凭据字段；无本地 stdio/MCP 子进程。
- M04：MCP 固定 4 元工具、`/v1` 等价、OpenAPI（health 不要求认证）、鉴权失败/未知动作、guide 返回完整输入/输出 schema、无凭证/管理接口泄露。
- M05：禅道包 10 个只读动作、假 REST v2+v1、分页/字段/404/500/凭据失败、Token 不回显、无 runs。
- M06：Token 轮换及重启持久、备份/恢复/损坏校验/settings/master key 预校验与失败回滚、重置、日志与备份文件名脱敏。
- M07：三页 UI 与无头关键路径；无校验器连接显示“未验证”；OAuth 客户端配置与授权入口；不引入 React/Vite。
- M08：可复现命令、隔离验收环境、文档/依赖状态检查、资源基线。
- M09：自动化、范围复核、独立 review、验收记录与 ticket 收口。

## 独立复核

使用 code-review 技能的标准轴与规格轴两个全新上下文 subagent 审查 `main...HEAD`：

- 发现并修复：验收记录过期、包装清单 `entry`/`builtinService` 互斥校验不可达、zip 绝对路径校验、host 配置重复、Token 轮换被环境变量覆盖、恢复 Token 交接错误、跨文件系统恢复 EXDEV、MCP 显式测试入口、UI 确认按钮禁用、UI 依赖弹窗关闭与测试覆盖不足。
- 修复后重新执行 `npm test`、`npm run verify`、`npm run test:ui`，均通过。
- 未发现范围外的 Go/stdio/策略/多用户/审计/触发器/CLI/SDK 实现；未发现默认注册全量 Provider。

## 代码审查后的确认与修正

代码审查后按人工确认决定实施：

- 恢复确认只在 UI；API 不增加二次确认。恢复前校验 settings/master key，替换失败时回滚。
- Provider 包可声明 `credentialValidation`；有校验器保存前测试，没有校验器允许保存但显示“未验证”。
- `get_action_guide` 返回 markdown guide 与完整输入/输出 schema。
- OAuth 保留；OAuth client 配置在控制台本地完成；GitHub OAuth 由人工验证。
- 企业微信内置 `wecom_mcp` 由人工真实 URL 验证；通用 MCP 保持自动化。
- 接受 701 节点/约 128MB 运行时依赖限制。
- 回环始终阻止；本机服务通过局域网 IP 或解析到局域网 IP 的域名访问；测试使用本机非回环 IP。
- 管理 API 的 q/status 过滤修复；无用的 token 参数与部分死代码清理。

## 已知限制

- 默认构建只保留 GitHub、Hacker News、企业微信机器人、企业微信 MCP 四个 OpenConnector 可选 Provider；其他 OpenConnector Provider 当前不可安装（扩展需同步裁剪列表与可选包）。
- OpenConnector 包裁剪后约 4.7MB，但其 npm 依赖树仍为 701 节点/约 128MB；未抽取 Provider 核心、未做 bundler 裁剪（已接受）。
- Provider 网络默认允许内网（本项目决定）；显式设置 `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK=false` 可关闭。OpenConnector 始终阻止回环/链路本地/云元数据；`127.0.0.1`、`localhost` 和解析到回环的域名不可用；本机服务需使用局域网 IP 或解析到该 IP 的域名。企业微信内置校验器自身不传递内网许可，只接受公网 URL；内网测试请走自定义 MCP 服务。
- 企业微信内置 Provider 的凭据校验器拒绝私有/回环测试地址，因此自动化只验证包/动作与凭据字段；通用 MCP 调用链由自定义 MCP 假服务覆盖。企业微信机器人扫码链路使用假企业微信扫码服务做自动化，真实扫码/真实机器人连接为人工门；企业微信 MCP 真实接入也为人工门。
- 备份包含全部本地凭据与主密钥，文件本身等同敏感数据。
- 恢复的 EXDEV 回退路径已实现，但未在独立文件系统上单独测试；当前测试覆盖的是校验失败不替换数据与正常恢复。
- 测试依赖本机非回环 IPv4 假服务；没有可用地址时相应用例跳过，验收记录不宣称测试完全自包含。

## 未验证项（不得视为通过）

- **真实禅道 21.7.9**：字段/分页/权限/Token TTL 未验证；仅使用假 REST 验证请求路径、错误与只读动作设计。
- **真实企业微信**：MCP URL、权限、授权到期/失效未验证；机器人真实扫码与真实群 webhook/智能机器人连接未验证。扫码服务的 generate/query(init) 可达性已核对，完整扫码由人工门验证；自动化使用假扫码服务。
- **真实 GitHub OAuth**：本地自动化验证了 GitHub Provider 加载、动作目录、OAuth 客户端配置保存与授权 URL 生成；真实授权流程由人工按 runbook 执行，当前记录为待人工验证。
- **Platform/发行**：仅在本机 Node.js 24.22.1/Linux 验证；其他 Node 版本与平台未执行。
- 依赖树最小化（701 节点）未进一步裁剪。
