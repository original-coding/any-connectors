# 验收记录

> 当前版本的环境、自动化门禁、原生基线对照、接入范围核对、体积与依赖、真实环境验证与未验证边界。
> 本记录只写环境、端口、数据目录、命令与脱敏结果；不含 Token、凭据、请求/响应正文或真实业务数据。逐项证据见 [core-chain-checklist.md](core-chain-checklist.md)，原生基线事实见 [reference/baseline-comparison.md](reference/baseline-comparison.md)。

## 1. 环境

| 项 | 值 |
| --- | --- |
| 日期 | 2026-12-24（Asia/Shanghai） |
| 系统 | Linux 6.6.114.1-microsoft-standard-WSL2 x86_64（WSL2） |
| Node / npm | v24.22.1 / 11.19.1（仓库 `.tools/node24`） |
| 自动化环境 | `data/acceptance`（端口 4515）、`data/acceptance-ui`（端口 4516）、临时数据目录与端口 |
| 人工验收环境 | `tmp/acceptance`（端口 4320）；本轮未创建、启动、更新或重置 |
| 假服务 | 假禅道 REST、假 GitLab REST、假远端 MCP（Streamable HTTP，可切换失败）、浏览器层模拟企业微信扫码、假 GitHub OAuth 配置 |
| 真实环境 | Windows 10/11 x64 与 Linux 目标机、企业微信机器人、禅道 21.7.9、Hacker News 外网；真实 GitLab 本地实例未验证 |

## 2. 自动化门禁

| 命令 | 结果 |
| --- | --- |
| `npm test` | 104/104 通过，0 失败、0 跳过；覆盖真实 MCP 客户端端到端、`/v1` 等价、鉴权与越界、多命名连接（API Key/OAuth，连接改名、默认连接选择、编辑凭据预填、单独停用/启用、MCP 过滤与停用连接跳过后台健康检查）、无审计、OpenAPI 23 路径、OAuth 配置与回调、已保存 Provider 凭据定期校验与自定义 MCP 定期同步（同步结果写入连接健康，含 JSON 导入、回环权限手动许可、OAuth2 回环拒绝、连接异常恢复状态、发布卸载脚本默认保留用户数据与显式清除、Windows 卸载选项默认未勾选）、最小 SQLite schema、应用版本号从 package.json 传递到健康检查/MCP/发布元数据、Provider 包安装/导出/重新安装与版本更新提示/加载失败降级/本地模块缓存刷新、禅道假 REST、GitLab 假 REST、企业微信扫码、生命周期与备份恢复、运行时队列失败恢复与安装元数据损坏恢复 |
| `ANY_CONNECTORS_NETWORK_TESTS=1 npm test` | 通过；执行真实 Hacker News 外网动作 |
| `node scripts/check-docs.mjs` | 通过；扫描全部 Markdown 文档，无断链 |
| `npm run check:release-version` | 通过；当前提交的发布 tag 必须与 `package.json` 的 `version` 一致（不一致会失败） |
| `npm run check:packages` | 通过；`packages/<service>/` 内容变更必须递增 `connector.json` 的独立版本号（未升版本会失败） |
| `node scripts/acceptance.mjs` | 通过；独立端口 4515 / `data/acceptance`，覆盖健康检查、公开 `/openapi.json`、鉴权、Provider 包、`/v1`、MCP 5 工具与越界 404 |
| `node scripts/ui-check.mjs` | 22 组通过；无 pageerror / JS console 错误；浏览器预期失败请求单独计数；`data/acceptance-ui` 隔离并清理 |
| `UI_SCREENSHOT_DIR=docs/acceptance/ui node scripts/ui-check.mjs` | 通过；生成 10 张脱敏截图（69–243KB），逐张检查 |
| `npm run verify` | 通过；串联发布版本检查、包版本检查、测试、文档检查、独立验收与 UI 检查 |
| `node scripts/baseline.mjs` | 通过；原生 1.12.1 fixture 可复现，SHA-256 不变 |
| `node scripts/measure-runtime.mjs` | 通过；数据见第 5 节 |

## 3. 原生基线对照

基线锚点：[native-baseline-1.12.1.json](../test/fixtures/native-baseline-1.12.1.json)（上游 `@oomol-lab/open-connector@1.12.1`，58 条 OpenAPI 路径、5 个 MCP 工具、94 次脱敏调用）。完整事实与复现见 [reference/baseline-comparison.md](reference/baseline-comparison.md)。

| 对照项 | 原生 1.12.1 | 当前实现 | 证据 |
| --- | --- | --- | --- |
| MCP 工具 | 5 个，含 `list_connections`，声明 `resources` | 恰 5 个：`list_apps`、`list_connections`、`search_actions`、`get_action_guide`、`execute_action`；`list_connections` 保留，只返回已启用连接；`connectionName` 可选；无 `resources`/`prompts` | `test/runtime-composition.test.js`、`test/mcp-client.test.js`、`test/agent.test.js` |
| OpenAPI | 58 条路径 | 23 条目标路径；`/openapi.json` 公开发现并由边缘注入 Token；边缘方法集与文档一致 | `test/runtime-composition.test.js`、`test/agent.test.js`、`scripts/acceptance.mjs` |
| 审计与连接 | `executionId`、`auditPersisted`、`connection` 元数据、runs 表、多连接 | 成功 `meta:{}`、失败 `meta:{actionId}`；无审计/连接元数据；`/api/runs` 404；多命名连接，`connectionName` 选择，缺省使用服务默认连接；连接名称可独立修改，第一个连接自动成为默认，可指定任意已接入连接为默认；连接可单独停用，停用后不出现在 MCP 列表/动作可用性/执行中 | `test/mcp-client.test.js`、`test/runtime-composition.test.js`、`test/onboarding.test.js` |
| Guide | 无完整输入/输出 schema | `capability` 去 `policy`，不含 schema；markdown 保持上游形态（示例 + 参数表 + MCP `connectionName` 提示），不暴露原始 schema；MCP 与 HTTP `agent.md` 同源 | `test/mcp-client.test.js`、`test/onboarding.test.js` |
| 鉴权 | admin/runtime 双 Token、会话、scope、OAuth AS | 单一本地 Token；公开 `/health`、`/oauth/callback*`、静态控制台与 `/openapi.json`；其余需 Token | `test/agent.test.js`、`test/lifecycle.test.js`、`test/runtime-composition.test.js` |
| 存储 | SQLite 多迁移或 PostgreSQL | 仅 SQLite，最小 `schema.sql` 5 张表；无迁移框架、`runs` 等历史表；不兼容旧数据目录 | `test/lifecycle.test.js`、`test/runtime-composition.test.js` |
| Provider 行为 | OpenConnector 内置 Provider | KEEP Provider 源码与 catalog 与上游逐字节一致（含 GitLab）；禅道为同格式自定义包 | `test/provider-list.test.js`、`test/zentao.test.js` |

结论：差异均来自目标组成收敛（5 工具、23 路径、单 Token/多命名连接（可单独停用）、无策略/审计、无目标外能力）与明确的 guide 上游形态、`/openapi.json` 公开发现适配；Provider 执行逻辑未被改写。

## 4. 范围核对

### 4.1 核心链路 7 环节

7 个环节全部走通：选择连接器 → 获取接入信息 → 完成接入 → 确认连接与动作 → Agent 接入 → 找到连接器与工具 → 取说明并调用。自动化覆盖字段与引导、凭据/OAuth/扫码/自定义 MCP、连接状态、动作调试、5 工具 MCP、`/v1` 等价与脱敏错误；真实 MCP 客户端完成 `initialize → tools/list → list_apps → list_connections → search_actions → get_action_guide → execute_action`。逐项证据见 [core-chain-checklist.md](core-chain-checklist.md)。

### 4.2 Provider 包与人工分发

- 内置可选包 `github`、`gitlab`、`hackernews`、`wecom_bot`、`wecom_mcp` 与禅道自定义包 `zentao` 均可加载、启用、禁用、卸载。
- 支持仓库内置包、本机目录与 zip 安装；重复安装即更新；包自带依赖与宿主 runtime 共享同一模块实例（Windows junction，其他平台符号链接）。
- 包版本独立于应用版本（禅道包当前 v1.1.0）；`/api/packages` 暴露已安装/随包版本、校验和与 `updateAvailable`；控制台已安装行与连接器详情提供「重新安装」，可把随包版本同步到本机并保留连接与凭据。
- 自定义入口每次 runtime 重建从独立加载副本导入，嵌套多文件包重新安装后立即切换本地模块与动作，不命中 Node ESM 旧缓存、不依赖重启进程。
- 已安装包与未安装随包 custom entry 包均可导出资源包；导出含包自身文件，排除 `.installed.json`、安装临时目录、宿主 `node_modules` 链接、凭据与数据；不生成 `.sha256`。
- 启用包加载失败不阻断启动；失败包装包记录、不进入目录/MCP/`/v1`，可查看脱敏错误、导出、禁用、卸载；修复、重装或重新启用后恢复。

### 4.3 控制台

连接器、Agent 接入、设置三个页面与入口均可用；接入表单、字段引导、官网/帮助链接、状态徽章、错误提示、动作浏览与调试、Provider 包管理、Token 查看/复制/轮换、备份/恢复/重置与脱敏日志均由无头 UI 检查覆盖，无死链或空入口。

### 4.4 安全与边界

- 只监听回环；单一本地 Token；每个连接器可指定一个默认连接；凭据加密保存、不回显、不写日志。
- 目标外能力不可达：连接请求流/多租户、审计/runs、文件转存、触发器、marketplace、代理、入站 OAuth AS、MCP resources 与控制台外的 `/docs`。
- 依赖仅 SQLite；运行时不含 PostgreSQL 后端或 `pg`。
- KEEP Provider 与 catalog 校验和通过；vendor 修改与上游差异记录在 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)。

## 5. 体积与依赖

实测环境：Node v24.22.1、npm 11.19.1；`node scripts/measure-runtime.mjs`。

| 项 | 实测 |
| --- | --- |
| `vendor/open-connector/` | 1,853,004 bytes（1.77 MiB）、328 文件、11 个直接依赖；KEEP Provider 源码 46 个、catalog 5 个 |
| `packages/` | 44,387 bytes、8 文件；内置 5 包 + 禅道自定义包 |
| 根直接依赖 | 3 个：`@oomol-lab/open-connector`（`file:vendor`）、`fflate`、`qrcode-svg`；`@modelcontextprotocol/client` 为开发依赖 |
| `node_modules` | 92 个包、29,639,067 bytes（28.3 MiB） |
| 启动（5 内置 Provider） | `startMs` 10；RSS 79 → 84.3 → 89.9 MB；5 Provider / 237 动作（GitHub 147、GitLab 20、Hacker News 14、企业微信机器人 54、企业微信 MCP 2） |
| 发布产物 | Windows 1.1.0 tar.gz 40.0 MiB；Linux 1.1.0 tar.gz 77.0 MiB（去除 Dockerfile 中重复的 Node 层前为 119.4 MiB） |

资源包导出复用 `fflate` 与 Node `crypto`，未新增运行时依赖；构建不强制生成 Provider zip 或 `.sha256`。

## 6. 真实环境验证

| 项 | 覆盖内容 | 结果 |
| --- | --- | --- |
| Windows 10/11 x64 | 发布包安装、托盘、默认端口 4331、开机自启、退出与卸载；新增卸载时是否清除用户数据选项（默认保留） | 原安装/托盘/卸载已通过（用户真机确认）；新增卸载选项待真机复验 |
| Linux | Docker Compose 部署、默认端口 4330、通过 `wecom_bot` 连接器包完成消息通知与文档相关接口 | 通过（用户确认） |
| 真实企业微信机器人 | 扫码创建/绑定机器人、连接保存、消息与文档接口 | 通过（用户确认） |
| 真实禅道 21.7.9 | URL + 账号密码登录、凭据校验、54 个只读动作（首轮 10 个真实已验、补齐 44 个按源码核对）、MCP `list_apps`/`search_actions`/`execute_action` | 首轮主流程通过（内网真实实例）；补齐读接口待真实验证，边界见第 7 节 |
| 真实 Hacker News | 真实 MCP 客户端经本地服务执行 `hackernews.get_item` | 通过 |
| 真实 GitHub OAuth | 授权跳转、`/oauth/callback`、token 交换与真实 GitHub 动作 | 未验证 |
| 真实 GitLab 本地实例 | 自建 URL + Personal access token 保存校验、动作与 MCP 调用；OAuth 授权 | 未验证（自动化使用假 GitLab REST） |
| 真实企业微信 MCP | 私密 `wecom_mcp` URL 的校验、工具发现与调用 | 未验证（扫码与机器人路径已验证） |
| 真实外部 MCP | 公网 Streamable HTTP / SSE、Headers、OAuth 自动发现/授权 | 未验证 |

自动化对上述未验证路径使用假服务与假配置，不冒充真实环境结果。真实环境验证步骤与通过标准见 [core-chain-checklist.md](core-chain-checklist.md) 第 4 节。

## 7. 已知边界与未验证项

- 真实 GitHub OAuth、真实 GitLab 本地实例与真实外部 MCP 的公网 OAuth 自动发现/SSE 尚未验证；后续按 [实施计划](implementation-plan.md) 补齐。
- 真实禅道已验证首轮 10 个只读接口与 v1 `/tokens` 登录；补齐的 44 个只读动作已按 21.7.9 源码核对、待真实实例验证；Token TTL 到期、字段完整类型/分页边界、真实 404/500/403、独立只读账号 ACL、多人任务 `team[]`、经典项目 `executionID` 与站点安全策略差异待补充。
- 依赖 transit files 的 Provider 动作不可用（Provider 代码不改，错误提示明确）；触发器专用元数据不暴露。
- 自定义 MCP 的更新范围与上游一致：仅显示名/启停可更新，端点、传输与鉴权创建后固定；SSE 真实端点未验证。
- 旧版本数据目录与备份不兼容当前最小 schema；升级需重置数据目录并重新接入。
- 自动化 UI 检查为 Chromium 无头环境，不代表真实浏览器人工交互、移动端或非 Chromium 内核验证。
- 原生基线首次捕获需要网络安装完整上游依赖，隔离在 `tmp/baseline/`，不属于交付运行时。

## 8. 证据链接

- 7 环节与接入标准逐项证据：[core-chain-checklist.md](core-chain-checklist.md)
- Provider 包规范：[connector-packages.md](connector-packages.md)
- 上游来源、校验和、vendor 差异与体积复测：[UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)
- 原生基线与 5 工具保留、58→23 路径对照：[reference/baseline-comparison.md](reference/baseline-comparison.md)
- 基线 fixture：[native-baseline-1.12.1.json](../test/fixtures/native-baseline-1.12.1.json)
- UI 检查与脱敏截图：[acceptance/ui/README.md](acceptance/ui/README.md)
- 上游参考事实：[reference/openconnector.md](reference/openconnector.md)
- 共享契约：[runtime-contract.mjs](../scripts/runtime-contract.mjs)
- 验收脚本：[acceptance.mjs](../scripts/acceptance.mjs)、[ui-check.mjs](../scripts/ui-check.mjs)、[verify.mjs](../scripts/verify.mjs)、[measure-runtime.mjs](../scripts/measure-runtime.mjs)、[check-docs.mjs](../scripts/check-docs.mjs)
