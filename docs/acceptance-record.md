# 验收记录

> T08 验收收口与 T09 独立复核修复复跑：环境、命令与真实结果、原生基线对照、接入 7 环节/Provider 包/控制台/安全范围核对、体积与依赖、证据链接、人工验证项、独立复核与修复结果。
> 本记录只写环境、端口、数据目录、命令与脱敏结果；**不包含 Token、凭据或请求/响应正文**。逐项实现证据见 [core-chain-checklist.md](core-chain-checklist.md)；原生基线与清理事实见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md) 与 [baseline-comparison.md](../.scratch/minimal-runtime/baseline-comparison.md)。

> 当前发布验收进展（2026-12-23）：Windows 版本已完成验收；Linux 已通过 `wecom_bot` 连接器包完成消息通知与文档相关接口测试；真实禅道 21.7.9 选定只读接口已验证，剩余边界见 §12。Windows Provider 包安装修复见 §14（真机复测待完成）。Provider 资源包界面导出与加载失败降级（T01–T07，含 T07 独立复核修复）已通过自动化与隔离往返验收；当前基线 `npm test` 93 项、UI 检查 20 组、脱敏截图 10 张，见 §15–§16。

## 1. 环境

| 项 | 值 |
| --- | --- |
| 日期 | 2026-12-18（Asia/Shanghai） |
| 系统 | Linux 6.6.87.2-microsoft-standard-WSL2 x86_64（WSL2） |
| Node / npm | v24.22.1 / 11.19.1（仓库 `.tools/node24/bin`；或 nvm/系统 Node 24） |
| 集成分支 | `feature/minimal-runtime-v2`；T08 起始 `c5f30e2`（含 T01–T07）；T09 起始 `00b2580`（含 T01–T08 与 T09 ticket）；T09 合并结果见 [T09 ticket Resolution](../.scratch/minimal-runtime/issues/09-code-review-fixes.md) |
| T08 分支 / worktree | `ticket/T08-acceptance` / `.worktrees/T08`；实现提交 `3fd6954`（基线脚本修复 + vendored runtime 清理 + `UPSTREAM.md`）；收口提交见 [T08 ticket Resolution](../.scratch/minimal-runtime/issues/08-acceptance-docs.md) |
| T09 分支 / worktree | `ticket/T09-review-fixes` / `.worktrees/T09`；修复提交 `5c91b34`（缺陷修复、测试、UI 与端口）、`a959d46`（vendor 清理、README、目标文档与截图）；验收记录/checklist 更新与 ticket 关闭提交见 [T09 ticket Resolution](../.scratch/minimal-runtime/issues/09-code-review-fixes.md) |
| 最终收口 | 集成分支 `feature/minimal-runtime-v2`；T09 合并提交 `2bd2fca`；T10 `04e3838`、T11 存储/schema 清理 `3bc4a1e`、验收环境重部署重置修复 `a8bfe5f`、T12 深度复核清理 `3159aeb`、关闭 `03228a4` 见 §9–§11；T01–T12 ticket 分支与实现 worktree 已清理；脱敏截图由主工作区集成环境复拍确认 |
| T06 特性验收（Provider 资源包导出与加载失败降级） | 2026-12-23；集成分支 `feature/provider-package-export`（基线 `b9abee5`，T01–T05 已合并）；worktree `.worktrees/ppe-t06`（`ticket/ppe-t06-acceptance`）；T06 提交 `2953421`（截图/UI README）、`2af94f3`（文档/清单）、本验收记录提交见 `git log`；结果见 §15 |
| T07 独立复核修复 | 2026-12-23；集成分支 `feature/provider-package-export`（基线 `689ae08`，T01–T06 已合并并关闭）；worktree `.worktrees/ppe-t07`（`ticket/ppe-t07-review-fixes`）；提交 `fb594cc`（硬性修复与回归测试）、`9e71686`（判断项清理）、本记录与文档同步提交见 `git log`；结果见 §16 |
| 自动化环境 | `data/acceptance`（端口 4515）、`data/acceptance-ui`（端口 4516）、`mkdtemp` 临时目录；T06 隔离往返另用临时数据目录与端口 4525/4526；不触碰 `data/default` 与 `tmp/acceptance` |
| 人工验收环境 | `tmp/acceptance`（端口 4320）**未触碰**：T09 未执行 `acceptance-env.sh` 的 `deploy`/`start`/`stop`/`reset`，自动化仅使用 `data/acceptance*` 与临时目录 |
| 假服务 | 假禅道 REST（LAN、假 Token）、假远端 MCP（Streamable HTTP、可切换 `tools/list` 失败，含 `get-item`/`sum.v1` 边缘 ID 用例）、浏览器层模拟企业微信扫码响应、假 GitHub OAuth 配置与验收 fixture Provider |
| 证据入口 | 本记录、[core-chain-checklist.md](core-chain-checklist.md)、[UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)、[native-baseline-1.12.1.json](../test/fixtures/native-baseline-1.12.1.json)、[acceptance/ui/](acceptance/ui/README.md)、[T01–T12 tickets](../.scratch/minimal-runtime/issues/) |

## 2. 命令与结果

所有命令在 `.worktrees/T09` 根执行，Node v24.22.1；结果均为 T09 复核修复后实际运行（未伪造）。最终收口时在主工作区 `feature/minimal-runtime-v2` 复跑 `npm run verify` 并通过，同时从主工作区复拍 8 张脱敏截图。T10–T12 收尾后的最终复跑结果见 §9–§11。**当前基线（T07，2026-12-23）见 §2.2、§15–§16**：`npm test` 93/93、UI 检查 20 组、脱敏截图 10 张；T06 时点为 89/89（保留在 §15），T08/T09/T12 的历史实测保持原记录，不篡改历史事实。

| 命令 | 结果 |
| --- | --- |
| `npm install --no-audit --no-fund` | 通过：依赖经 `file:vendor/open-connector` 链接；`postinstall` 裁剪幂等（移除 0 个 Provider/0 个 catalog）；`node_modules` 92 包（`measure-runtime` 口径） |
| `npm test` | **59/59 通过**（T12 最终；T09 时点为 58/58），0 失败、0 跳过。覆盖真实 MCP 客户端端到端、`/v1` 等价、鉴权/越界/单连接/无审计、OpenAPI 23 路径与方法集、Action ID 边缘对齐、OAuth 配置回显/合并/secret 不回显与 OAuth 回调换取/重放/拒绝/脱敏、单连接选择器被忽略、自定义 MCP 同步忽略 `connectionId`、最小 SQLite schema、Provider 包、禅道假 REST、企业微信扫码、生命周期/备份恢复与组成契约 |
| `ANY_CONNECTORS_NETWORK_TESTS=1 npm test` | **59/59 通过**（T12 最终；T09 时点为 58/58）；`test/agent.test.js` 的真实 Hacker News 外网动作（`hackernews.get_item`）实际执行且通过，无“跳过 Hacker News 外网执行”诊断 |
| `node scripts/check-docs.mjs` | 通过：扫描 **30** 个 Markdown（含 `.scratch`、T09–T12 ticket），无断链 |
| `node scripts/acceptance.mjs` | 通过：独立端口 4515 / `data/acceptance`；覆盖健康检查、公开 `/openapi.json`（23 路径集合与共享契约一致）、管理/Agent 鉴权、Provider 包安装、`/v1` 搜索、OpenAPI 控制面路径、`/mcp/tools`、MCP 4 工具及 `list_apps`/`search_actions`、`/api/runs` 404；输出脱敏，结束后清理 |
| `node scripts/ui-check.mjs` | **19 组通过**；无 pageerror / JS console 错误；忽略 14 条预期失败请求的浏览器资源日志；`data/acceptance-ui` 隔离并清理；普通模式不写 `docs/acceptance/ui/` |
| `UI_SCREENSHOT_DIR=docs/acceptance/ui node scripts/ui-check.mjs` | 19 组通过并重新生成 **8 张**脱敏 PNG（91–221KB，单张 < 500KB），逐张检查；最终由主工作区集成环境复拍（设置页数据目录显示主工作区下 `data/acceptance-ui`），不替代人工验收环境；截图与说明见 [acceptance/ui/](acceptance/ui/README.md) |
| `npm run verify` | 通过：59 项测试 + 文档/ticket 链接检查 + 独立验收环境 `data/acceptance` + UI 19 组无头检查全链路 |
| `npm run test:ui` | 与 `node scripts/ui-check.mjs` 相同，**19 组通过** |
| `node scripts/prune-runtime.mjs` | 幂等：连续执行移除 0 个 Provider/0 个 catalog；`test/provider-list.test.js` 连续执行两次后 vendor 文件集合与 SHA-256 不变 |
| `node scripts/baseline.mjs` | **exit 0**：在 `tmp/baseline/native/package/` 安装/复用完整上游隔离依赖；输出 58 条 OpenAPI 路径、5 个 MCP 工具、94 次调用；fixture SHA-256 保持 `ac20e99e8e9ec3347b56d65edac464853d2bc4e4d41b29c64f4b57d216ce21e4` 未变 |
| `node scripts/measure-runtime.mjs` | 通过（T12 实测）：vendor 1,664,148 bytes（1.59 MiB）/ 321 文件 / 11 直接依赖；`packages/` 18,223 bytes / 7 文件；`node_modules` 92 包 / 29,639,067 bytes（28.3 MiB）；启动 `startMs` 10、RSS 77.9 → 83.0 → 88.7MB、4 Provider / 217 动作 |
| 仓库核对 | `git status` 干净（提交后）；无 `tmp/`、凭据、调试文件入库；`tmp/acceptance` 未触碰；`docs` 无断链；KEEP Provider 校验和不变 |

### 2.1 基线脚本复现说明

- 失败现象（T08 起始）：T03 精简根依赖后，`node scripts/baseline.mjs` 解出的原生 1.12.1 包缺少完整上游依赖（如 `@hono/node-server`），报 `Cannot find package '@hono/node-server' imported from .../tmp/baseline/native/package/src/server/oauth/routes.js`。
- 修复：`scripts/baseline.mjs` 在 `tmp/baseline/native/package/` 内按上游 `package.json` 检测并安装缺失依赖（`npm install --omit=dev --ignore-scripts --no-audit --no-fund --prefer-offline`；可写 cache 默认仓库 `tmp/npm-cache`；重新解包时暂存并复用已装 `node_modules`；校验直接依赖与隐藏锁文件；网络不可用/安装失败给出含 npm 退出码、cache 目录与手动命令的清晰错误）。
- T09 可移植性：报错文案不再硬编码用户主目录，改为通用 Node 24 指引；泄漏自检由固定 `/home/lightning` 改为通用 home 路径模式（POSIX `/home/<user>`、`/Users/<user>` 与 Windows `C:\Users\<user>`），fixture 字节不变。
- 结果：Node 24 下 `node scripts/baseline.mjs` exit 0；重跑复用依赖；fixture 字节未变（见上表与 [baseline-comparison.md](../.scratch/minimal-runtime/baseline-comparison.md) §1）。
- 注意：原生包完整依赖仅存在于 `tmp/baseline/native/package/node_modules`（被忽略、按需安装），**不属于**交付运行时依赖；交付运行时仅 3 个直接依赖 + vendor 11 个声明依赖。

### 2.2 当前基线（T07，2026-12-23）

T07 独立复核修复后的当前测试/UI/截图基线与覆盖项（T06 收口结果保留在 §15，历史 T08/T09/T12 结果保留在第 2 节与 §8–§14）：

| 命令 | 结果（T07 实测） |
| --- | --- |
| `npm test` | **93/93 通过**（fail 0、cancelled 0、skipped 0，约 17.9s；T07 新增 4 项：安装期定义契约与内置冲突拒绝、启动/冷启动定义降级与恢复、重复 service 冲突降级、含空格外部路径脱敏） |
| `node scripts/check-docs.mjs` | 通过：扫描 **39** 个 Markdown 文件（T06 时点 38；新增 T07 ticket） |
| `node scripts/acceptance.mjs` | 通过：独立端口 4515 / `data/acceptance`；健康检查、公开发现文档、管理/Agent 鉴权、Provider 包、`/v1` 搜索、OpenAPI 控制面路径、MCP 4 工具与 `list_apps`/`search_actions` |
| `node scripts/ui-check.mjs` | **20 组通过**（T07 复跑；导出断言已参数化，组数与行为不变）；无 pageerror / JS console 错误；忽略 14 条预期失败请求的浏览器资源日志；`data/acceptance-ui` 隔离并清理；普通模式不写 `docs/acceptance/ui/` |
| `UI_SCREENSHOT_DIR=docs/acceptance/ui node scripts/ui-check.mjs` | T07 未重拍，沿用 **10 张**脱敏 PNG（68–214KB，T06 在 `.worktrees/ppe-t06` 重拍并逐张检查；T07 未改截图相关界面显示） |
| `npm run verify` | 通过：93 项测试 + 文档/ticket 检查 + 独立验收环境 `data/acceptance` + UI 20 组无头检查 |
| `node scripts/measure-runtime.mjs` | T07 未重跑（未改 `vendor/**`、`packages/**` 与依赖）；沿用 T06 实测：vendor 1,665,698 bytes / 321 文件；`packages/` 21,520 bytes / 7 文件；`node_modules` 92 包 / 28.3 MiB；启动 `startMs` 13、RSS 79.4→84.4→90.1MB、4 Provider / 217 动作 |
| 隔离往返验证 | T07 未重跑（未改导出格式/Provider 包）；沿用 T06 实测：禅道 zip 导出 → 另一隔离实例安装 → 10 个只读动作、4 个 MCP 工具（见 §15.4） |

## 3. 原生基线对照摘要

基线锚点：[native-baseline-1.12.1.json](../test/fixtures/native-baseline-1.12.1.json)（上游 `@oomol-lab/open-connector@1.12.1`，tarball SHA-256 `265c43d2…`；58 条 OpenAPI 路径、5 个 MCP 工具、94 次脱敏调用）。完整逐项对照见 [baseline-comparison.md](../.scratch/minimal-runtime/baseline-comparison.md) 与 [openconnector.md](reference/openconnector.md)。

| 对照项 | 原生 1.12.1 | 目标运行时（T01–T12） | 核对结果 |
| --- | --- | --- | --- |
| MCP 工具 | 5 个（含 `list_connections`）；`resources` capability | 恰 4 个：`list_apps`、`search_actions`、`get_action_guide`、`execute_action`；无 `resources`/`prompts`；instructions 改写为 4 工具/单连接/无策略 | `test/runtime-composition.test.js`、`test/mcp-client.test.js`、`test/agent.test.js` 与真实 `initialize`/`tools/list` 对照通过 |
| OpenAPI 路径 | 58 条（含 runs/files/triggers/proxy/多连接/OAuth AS 等） | 23 条目标路径（providers/actions/connections/oauth configs+authorizations/custom-mcp/mcp/tools/health）；`/openapi.json` 公开发现（边缘注入 Token）；`/v1/health` 需 Token；边缘方法白名单与 OpenAPI 一致 | `test/runtime-composition.test.js`、`test/agent.test.js`、`scripts/acceptance.mjs` 断言路径集合、方法集、禁用词与鉴权 |
| 审计/多连接 | `executionId`/`auditPersisted`/`connection` 元数据；`runs` 写入；命名连接 | 成功 `meta:{}`、失败 `meta:{actionId}`；无 execution/audit/connection 元数据；`runs` 0 行；`/api/runs` 404；单连接：连接名/别名/连接 ID 等上游选择器被忽略并始终作用于默认连接（T10），响应无命名连接字段 | `test/mcp-client.test.js`、`test/runtime-composition.test.js`、`test/onboarding.test.js`、`test/agent.test.js` 通过 |
| Guide schema | `capability` 含 `policy`、无 `inputSchema`/`outputSchema`；markdown 无输出 schema | `capability` 去 `policy`、增 `inputSchema`/`outputSchema`；markdown 含 `## Input Schema` / `## Output Schema`；MCP 与 HTTP `agent.md` 除 Execute 传输示例外同源 | `test/mcp-client.test.js`、`test/onboarding.test.js` 通过 |
| Action ID | 动作 ID 语法 `[a-z0-9_-]{1,100}` + `[A-Za-z0-9_.-]{1,128}`（自定义 MCP 工具名） | 边缘/控制面与 runtime 使用同一语法；含 `-`/`.` 的合法动作（如 `get-item`、`sum.v1`）可查详情、指南、`/v1` 执行与 UI 调试；编码斜杠/点段穿越拒绝 | `test/onboarding.test.js`「Action ID 边缘校验…」、UI 自定义 MCP 组通过 |
| 鉴权 | admin/runtime 双 Token；`/v1/health` 401 无 Token；`/openapi.json` 非公开 | 单一本地 Token；公开仅 `/health`、静态控制台、`/oauth/callback*`、`/openapi.json`（边缘注入 Token）；`/v1/health`、`/mcp*`、`/api/*` 需 Token；401 形状对齐原生 | `test/agent.test.js`、`test/mcp-client.test.js`、`test/lifecycle.test.js`、`test/runtime-composition.test.js` 通过 |
| 动作结果/错误 | `ok`/`data`/`nextCursor` 与错误码沿用；执行带审计元数据 | 结果/错误码沿用（`unknown_action`、`invalid_input` + `details`、`authorization_failed` 等）；无审计元数据；提示脱敏；自定义 MCP 同步忽略 `connectionId`、始终使用默认连接（T10） | 真实 MCP 客户端、`/v1` 等价与 `test/mcp.test.js` 通过 |
| OAuth 配置 | 配置摘要可列/更新；secret 不回显 | 详情合并 runtime 安全摘要：回显 `clientId` 与非 secret `extra`、`requestedScopes`、`redirectUri`、`customClientAvailable`、`missingFields`；secret 任何字段不回显；表单预填并合并已有 extra，只改 clientId/其他字段不丢配置 | `test/onboarding.test.js`、UI OAuth 组通过 |
| 自定义 MCP 更新 | 仅显示名/启停可更新，端点/传输/鉴权创建后固定 | 与上游一致；同步失败保留工具快照；禁用保留连接/工具；删除清理连接 | `test/onboarding.test.js`、UI 组 12–14 通过 |

结论：除目标适配（4 工具、23 路径、单 Token/单连接、无审计/resources/transit/触发器/市场/代理/入站 OAuth AS/PostgreSQL、guide 完整 schema、`/openapi.json` 公开发现、OAuth 配置安全回显与保留、自定义 MCP 更新范围）外，未发现意外偏差；Provider 文件与上游逐字节一致；T09 修复未改变原生基线 fixture。

## 4. 接入 7 环节、Provider 包、控制台与安全范围核对

### 4.1 接入 7 环节

逐项目标/实现/证据/状态见 [core-chain-checklist.md](core-chain-checklist.md) 第 1 节。自动化可覆盖部分**全部通过**：

1. 选择连接器（目录/详情/官网/分类/动作数）— 通过；
2. 获取接入信息（setup 字段/帮助/回调/缺失配置/OAuth 表单与回显/含 `&` 链接）— 通过；
3. 完成接入（凭据校验成功/失败保留旧连接、OAuth 配置与授权、自定义 MCP、扫码、no-auth）— 通过（假服务）；
4. 确认连接与动作（状态/已校验/未验证/启停/删除/调试/指南；含 `-`/`.` 的合法 Action ID）— 通过；
5. Agent 接入（MCP 地址+Token、4 工具、端点/配置片段/Token 轮换、设置页按需复制）— 通过；
6. 找到连接器与工具（`list_apps` → `search_actions`）— 通过；
7. 取说明并调用（guide 完整 schema → execute 成功/失败、无凭据泄露）— 通过。

### 4.2 Provider 包与人工分发

- 内置可选包 `github`、`hackernews`、`wecom_bot`、`wecom_mcp` 与 `zentao` 包；内置/本机目录/zip 安装、重复安装更新、启停、卸载、包自带 `node_modules`、安装/启停/卸载后重建 runtime、未在 KEEP 的 Provider 不可安装、入口加载失败不替换现有包 — `test/package.test.js` 9 项与 `test/provider-list.test.js` 6 项通过。
- 裁剪/清单/校验和一致：`KEEP`、`packages/*`、vendor 目录/catalog/registry、`UPSTREAM.md` SHA-256 双向一致；`scripts/prune-runtime.mjs` 幂等；KEEP Provider 文件与上游逐字节一致；共享契约常量 `scripts/runtime-contract.mjs` 统一 KEEP、OpenAPI 路径/方法、4 工具与禁用词。
- 禅道：只读 10 动作、URL + 账号密码（v1 `/api.php/v1/tokens` 自动换 session Token、401 重登）、校验器先登录再执行 `projects_list`、假 REST 凭据/重登/302 脱敏、校验失败保留旧连接 — `test/zentao.test.js` 3 项通过。
- 企业微信扫码：本地二维码、5 分钟有效、一次性读取、服务端保存走 runtime 校验器、Secret 不出服务端/日志、失败/过期手动回退、`wecom_bot` 与 `wecom_mcp` 不混用 — `test/wecom-scan.test.js` 7 项通过；UI 组 10/11 通过。
- 自定义远端 MCP：no-auth/headers/手动 OAuth、新增/改名/同步失败保留工具/启停/删除、更新仅显示名/启停、自动发现失败脱敏、同步忽略 `connectionId` 并始终使用默认连接 — `test/mcp.test.js`、`test/onboarding.test.js`、UI 组 12–14 通过（假 MCP；SSE/真实公网为人工项）。
- 错误映射：自定义 MCP 同步的 `ConnectionError` 映射为 404 `connection_not_found` 或 400 `invalid_input`，不返回 500 `internal_error`，响应不回显内部连接标识。

### 4.3 控制台

- 三页（连接器、Agent 接入、设置）与入口白名单；hash 路由/深链/刷新/返回；错误/空态/加载态；Provider 包管理；接入表单；动作调试与指南（含 `get-item`/`sum.v1`）；Agent 页 4 工具/配置片段/Token；设置页遮蔽 Token/备份恢复/重置/日志脱敏 — `node scripts/ui-check.mjs` **19 组通过**；脱敏截图 8 张 + README 已入档（[acceptance/ui/](acceptance/ui/README.md)）。
- OAuth 表单：预填 `clientId` 与非 secret `extra`（`workspace`），secret/secretExtra 不回显；仅改 workspace 保存后 secret 不回显；改 `clientId` 并重填 secret、不重填 workspace 保存后 workspace 仍保留；`&` 字段说明与帮助链接 `href` 精确、无 `&amp;amp;`、可点。
- 设置页 Token 最小披露：渲染不请求 `GET /api/agent/token`，页面/DOM 无完整 Token；复制时按需请求一次并写入剪贴板、不展开；轮换与恢复重渲染不再次请求完整 Token；完整 Token 仅在 Agent 页（默认 password）与配置片段按需展示。
- 页面对接的接口全部真实存在：`/api/actions/:id/agent.md`、`POST /v1/actions/:id`、`/api/packages*`、`/api/custom-mcp*`、`/mcp/tools`、`/openapi.json` 等；无死链/空入口（`checkLinks`）。

### 4.4 安全与范围核对

- **单 Token**：管理面与 Agent 共用；无/错 Token 401 与形状断言；轮换/恢复/重置后旧 Token 对 `/api/*`、`/mcp/tools`、`/v1/health` 立即 401（`test/lifecycle.test.js`、UI 组 15–17/19）。
- **单连接**：T10 起 `PUT /api/connectors/:service/connection`、删除连接、`/v1/actions/:id`、`/api/actions/:id/agent.md`、OAuth 授权发起与自定义 MCP 同步中携带的连接名/别名/连接 ID 等上游选择器一律被忽略，始终作用于唯一默认连接；不会创建或选中第二份连接；连接摘要与 MCP `capability.connection` 无 `connectionName`/`default`；不再出现 `unsupported_connection_name`（`test/runtime-composition.test.js`、`test/mcp-client.test.js`、`test/mcp.test.js`、`test/agent.test.js`）。
- **OAuth 配置**：`GET /api/oauth/configs` 摘要永不含 secret 字段；`ConnectorService.detail()` 仅合并安全字段并二次过滤 non-secret extra；保存响应、详情、日志、UI 均不含 client secret / secretExtra。
- **Action ID 与路径**：合法 `<service>.<tool>`（含 `-`/`.`/`_` 开头 service）可查详情、指南与执行；无效/编码斜杠/点段穿越在边缘 404；控制面 service 段先解码再按 runtime 语法校验。
- **方法白名单**：`/api/oauth/configs` 仅 `GET`；`/api/oauth/configs/:service` 仅 `PUT`/`DELETE`；其余控制面方法与 OpenAPI 一致（`OPENAPI_PATH_METHODS` 测试断言）；未列入的方法在边缘 404。
- **无审计/无 runs**：`meta` 无 `executionId`/`auditPersisted`；`/api/runs` 404；SQLite schema 不含 `runs` 表（`sqlite_master` 表集合恰为 5 张当前表；`test/runtime-composition.test.js`、`test/mcp-client.test.js`、`test/mcp.test.js`、`scripts/acceptance.mjs`）。
- **策略治理**：无策略路由/字段/规则；内部 `ActionPolicySnapshot` 默认放行（`core/action-policy.js` 已裁剪 trigger/proxy/scope/token 规则），MCP/OpenAPI 不含 `policy` 措辞（`test/runtime-composition.test.js`、`test/agent.test.js`）。
- **凭据与日志**：凭据不回显/不写日志/不进入备份文件名；错误与验收输出脱敏（`test/lifecycle.test.js`、`test/onboarding.test.js`、`test/zentao.test.js`、UI 脱敏断言）。
- **越界与旧接口**：`/docs`、`/.well-known/oauth-*`、`/oauth/mcp*`、`/oauth/jwks`、`/v1/proxy/*`、`/v1/apps*`、`/v1/connections*`、`/v1/providers/*/trigger-*`、`/api/runs*`、`/api/files*`、`/api/trigger-*`、`/api/marketplace*`、`/api/oauth-clients*`、`/api/runtime-tokens*`、`/api/runtime-policy*`、`/api/scopes*`、`/api/actions/:id/execute`、`/v1/actions/:id/guide` 等带 Token 404、未授权 401；静态资源路径穿越/非法文件名拒绝（`test/agent.test.js`、`test/runtime-composition.test.js`）。
- **范围 grep（T09 核对）**：`vendor/open-connector/README.md` 已收敛为目标 runtime 说明，不含目标外能力；目标文档无 `/v1/actions/:id/guide`、`/api/actions/:id/execute` 等旧路由（仅测试负向断言保留）；`/v1`、`/mcp`、`/openapi.json` 只由 runtime 原生实现提供。
- **仓库与许可**：`LICENSE`、`vendor/open-connector/{LICENSE.txt,LICENSE-APACHE-2.0.txt,NOTICE.md}` 保留；`UPSTREAM.md` 含 T09–T12 修改记录、清理结论（12 个保留且不加载的兼容/类型模块）、校验和完整；无 `tmp/`、`data/`、凭据或调试文件入库（`.gitignore` + `git status` 核对）；T01–T12 tickets 均 `Status: resolved`。
- **Provider 校验和**：KEEP Provider 44 个文件（40 源码 + 4 catalog）与上游 1.12.1 逐字节一致；`test/provider-list.test.js` 校验通过；T09 未改写任何 Provider 文件。

## 5. 体积与依赖

实测：Node v24.22.1、npm 11.19.1，2026-12-18；`node scripts/measure-runtime.mjs`。完整复现与清理结论见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)。

| 项 | T12 实测 | 对比 |
| --- | --- | --- |
| `vendor/open-connector/` | 1,664,148 bytes（1.59 MiB）、321 文件（154 `.js` + 155 `.d.ts` + 6 JSON + `schema.sql` + 5 许可证/README/UPSTREAM）、`du -sh` 约 2.8M | 完整上游 175M / 9,949 文件；T02 裁剪后 568 文件 / 3.10M；T08 清理移除 207 文件；T09 再移除 10 文件并替换 README（361 → 351）；T10 移除连接请求 store 并新增 `request-transaction.d.ts`（350）；T11 移除 24 个迁移 + 迁移框架/旧 store/类型模块，新增 `schema.sql`（322）；T12 精简策略残留代码与 `core/scope.d.ts`：322 → 321 文件、1,674,173 → 1,664,148 bytes |
| KEEP Provider / catalog / schema | 源码 40 文件、catalog 4 文件、`schema.sql` 1 文件（5 张表） | Provider 与上游逐字节一致；无迁移框架/历史表（无 `runs`/`runtime_tokens`/`connection_requests` 等）；旧数据目录不支持（重置数据目录） |
| 保留且不加载的兼容/类型模块 | 12 个 | T08 为 17 个；T09 删除 4 个无调用方类型模块；T11 删除 `core/scope`（并由 `saas-project-store`/连接请求清理） |
| `packages/` | 18,223 bytes（0.02 MiB）、7 文件 | 5 个 `connector.json` + 禅道入口/Provider |
| 根直接依赖 | 3 个：`@oomol-lab/open-connector`（`file:vendor`）、`fflate`、`qrcode-svg`；devDependencies 含 `@modelcontextprotocol/client` | 未新增运行时依赖 |
| vendor 直接依赖 | 11 个 | T03 12 个（含 `pg`）；T08 移除 PostgreSQL 可选后端与 `pg` |
| `node_modules` | 92 包（含传递依赖）、29,639,067 bytes（28.3 MiB）、`du -sh` 40M | 366 包 / 78.0 MiB → 106 包 / 28.7 MiB → 92 包 / 28.3 MiB |
| 启动（默认 4 Provider） | `startMs` 10；RSS 77.9 → 83.0 → 88.7MB；4 Provider；217 动作（GitHub 147、Hacker News 14、企业微信机器人 54、企业微信 MCP 2） | 单次实测，随负载波动 |
| 原生基线隔离依赖 | 位于 `tmp/baseline/native/package/node_modules`（约 131M，首次需网络） | 被忽略的临时目录，不属于交付运行时 |

T08–T12 清理要点：删除未引用目标外路由/能力模块（路由、OAuth AS、proxy、files、event-verification、cloudflare、marketplace、saas、mail、triggers 实现、未用 core/providers 模块等）；移除 `action-contracts.generated`（552KB 全量 Provider 动作名声明）、PostgreSQL 后端/`pg`、T09 的 5 个无调用方 store/类型模块、T10 的连接请求 store / 命名连接分支、T11 的 24 个上游迁移/旧 schema/迁移框架与 T12 的触发器/代理/scope/token 策略规则代码；移除 Cloudflare 缓存响应头与 no-op auth 导出；保留 KEEP Provider、`triggers/common/*` 与签名依赖、当前最小 `schema.sql`（5 张表）、目标 store 与 12 个类型/兼容模块；`npm test`、Provider 校验和、裁剪幂等与基线 fixture 均未受影响。详见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md) 的修改记录与清理结论。

## 6. 证据链接

- 逐项清单与人工验证步骤：[core-chain-checklist.md](core-chain-checklist.md)
- vendored 来源/校验和/修改记录/清理结论/体积复测：[UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)
- 原生基线与 5→4 工具/23 路径对照：[baseline-comparison.md](../.scratch/minimal-runtime/baseline-comparison.md)、fixture [native-baseline-1.12.1.json](../test/fixtures/native-baseline-1.12.1.json)、脚本 [baseline.mjs](../scripts/baseline.mjs)
- UI 检查与脱敏截图：[acceptance/ui/README.md](acceptance/ui/README.md)（当前 10 张 PNG；T09 时点 8 张）
- 上游事实与目标适配：[reference/openconnector.md](reference/openconnector.md)
- 共享契约：[runtime-contract.mjs](../scripts/runtime-contract.mjs)
- 任务记录：[T01](../.scratch/minimal-runtime/issues/01-baseline-comparison.md) … [T08](../.scratch/minimal-runtime/issues/08-acceptance-docs.md)、[T09](../.scratch/minimal-runtime/issues/09-code-review-fixes.md)
- 验收脚本：[acceptance.mjs](../scripts/acceptance.mjs)、[ui-check.mjs](../scripts/ui-check.mjs)、[verify.mjs](../scripts/verify.mjs)、[measure-runtime.mjs](../scripts/measure-runtime.mjs)、[check-docs.mjs](../scripts/check-docs.mjs)

## 7. 人工验证项（真实环境）

以下项需真实外部环境与凭据；自动化仅用假服务/假配置，不冒充真实结果。状态如实记录，步骤与通过标准同 [core-chain-checklist.md](core-chain-checklist.md) 第 4 节。

| 项 | 验证步骤 | 通过标准 | 状态 |
| --- | --- | --- | --- |
| 真实 GitHub OAuth | 创建 GitHub OAuth App 并登记 `${publicOrigin}/oauth/callback`；控制台保存 clientId/clientSecret（可勾选授权选项）→ 发起授权 → 在 GitHub 完成授权 → 回到控制台刷新状态 → 执行 `github.get_current_user` | 授权页可打开、回调完成、连接显示“OAuth 已授权”、动作执行成功；clientSecret 不回显 | 未验证（需外网与真实 GitHub OAuth App） |
| 真实企业微信机器人扫码 | `wecom_bot` 详情“生成二维码”→ 企业微信扫码创建/绑定 API 模式智能机器人 → 验证过期/失败时手动填写 Bot ID+Secret | 本地二维码 5 分钟内有效；扫码成功自动保存连接；浏览器/日志无 Secret；失败/过期可切手动填写 | 未验证（需真实企业微信与企业） |
| 真实企业微信 MCP URL | `wecom_mcp` 详情粘贴真实 `qyapi.weixin.qq.com` 私密 MCP URL 保存 → 调试 `list_tools`/`call_tool` | 校验器通过、工具发现与调用成功；URL 不回显；与 `wecom_bot` 扫码不混用 | 未验证（需真实企业微信权限与 MCP URL） |
| 真实禅道 21.7.9 | `zentao` 详情填写真实 URL、账号与密码，保存并逐个调试 10 个只读动作；验证错误账号密码/401 自动重登与旧连接保留 | 校验通过、只读动作返回真实数据、密码/Token 不泄露、校验失败不覆盖旧连接 | 已验证（选定只读接口与 v1 `/tokens` 登录；Token TTL、字段完整类型/分页边界、独立只读账号 ACL 等待补充，证据见 §13） |
| 真实外部 MCP（Streamable HTTP/SSE/Headers/OAuth 自动发现） | 添加真实外部 MCP 服务，验证 headers 连接、SSE 传输与 OAuth 自动发现/授权 | 工具同步、调用与错误提示符合预期 | 未验证（自动化仅 LAN 假服务 + 手动 OAuth 端点） |

## 8. 独立复核与 T09 修复结果

### 8.1 复核结论

- **复核范围**：lead 在集成分支 `feature/minimal-runtime-v2` 上执行 `code-review`（Standards / Spec 两轴），固定点 `main`=`2adb56e`，审查 HEAD `e9e99a7`（T08 收口后）；发现的问题整理为 [T09 ticket](../.scratch/minimal-runtime/issues/09-code-review-fixes.md) 1–15 项。
- **复核发现（修复前）**：
  1. 硬性/功能：Action ID 边缘校验过严（`get-item`/`sum.v1` 等合法动作 404）；OAuth 配置详情缺少安全摘要回显、表单未预填/保留 extra、仅传 clientId 会清空 extra；自定义 MCP sync 非法 `connectionId` 返回 500；`linkify` 对含 `&` 链接双重转义；设置页渲染即读取完整 Token；使用说明与基线脚本硬编码用户主目录。
  2. 标准/清理：`auth.js` 无调用 no-op 导出；`connect-server.js` Cloudflare 头与恒等路径包装；`sqlite/runtime-store.js` 无调用 store 类与 `rotateSecretCodec`/`resetRuntimeData` 及无引用 helper/模块；`vendor/open-connector/README.md` 仍为上游原样且“README 已更新”表述失实；`/api/oauth/configs*` 边缘方法白名单与 OpenAPI 不一致；连接 ID 拒绝断言/文档措辞不一致；自定义 MCP“更新”范围未澄清；KEEP/OpenAPI/MCP 常量重复。
- **修复结果**：T09 逐项修复 1–15；实现提交 `5c91b34`、`a959d46`，验收记录/checklist 更新与 ticket 关闭提交及集成分支合并结果见 [T09 ticket Resolution](../.scratch/minimal-runtime/issues/09-code-review-fixes.md)。修复后复跑结果见第 2 节（58/58、check-docs 27、acceptance、UI 19 组、verify、baseline、measure）；结果均为修复后实际运行。

### 8.2 保留的判断项

1. **内部默认放行 policy 检查**：最小运行时保留默认放行的内部策略检查（`policy-snapshot.js`），不暴露策略配置/路由；属上游执行路径的稳定语义，未为删除而破坏执行器契约。
2. **单连接校验（已由 T10 取代）**：T09 时边缘适配器与 runtime `readConnectionName` 各做一次 400 拒绝；T10 按用户要求彻底移除命名连接/连接选择器分支，改为忽略选择器并只读写默认连接（见 §9）。
3. **`detail()` 聚合规模**：控制台详情把 setup、Provider 原始 auth 与 OAuth 安全摘要合并为一次响应；当前 Provider 规模下可控，未拆成多次前端请求。
4. **测试文件按功能命名**：保留 `onboarding`、`mcp-client`、`runtime-composition`、`agent` 等按能力组织的测试文件，未按实现模块拆分。
5. **边缘统一安全头**：移除 `forwardedResponses` WeakSet，改为所有响应统一附加 `x-content-type-options`/`referrer-policy` 两个安全头；runtime 状态、正文与其他响应头保持不变。
6. **OAuth `extra` 合并位置**：API 保持 runtime 原生 upsert 语义（提交的 `extra` 整体替换）；由控制台表单先合并已存非 secret extra 再提交，从而“只改 clientId/其他字段不丢配置”。`customClientAvailable` 沿用 runtime 的自定义 OAuth 应用放行语义，未扩大允许范围。
7. **SQLite schema（T11 已取代）**：T09 时保留上游完整迁移与 `runs` 等历史表；T11 已移除迁移框架/历史表，改为 5 张表的最小当前 schema（见 §10）。
8. **自定义 MCP 更新范围**：保持与 OpenConnector 上游一致，更新仅显示名/启停；端点、传输与鉴权创建后固定。
9. **设置页 Token 复制按需读取**：设置页渲染不请求完整 Token；复制按钮按需请求一次写入剪贴板、不展开/不缓存完整 Token；完整 Token 仅 Agent 页与配置片段按需展示。
10. **截图隔离环境**：脱敏截图最终由主工作区集成环境生成（`data/acceptance-ui`，设置页数据目录显示主工作区路径）；T09 隔离环境版本已由 lead 复拍确认，不替代人工验收环境。

### 8.3 已知偏差/边界（未验证项）

1. 真实外部环境（第 7 节）与真实浏览器人工交互、非 Chromium/移动端未验证；UI 仅有 Playwright 无头检查与截图人工目检。
2. transit files 移除后，依赖文件转存的 Provider 动作不可用（Provider 代码未改写；调用返回明确“transit file storage is not enabled”类错误）。
3. 原生基线首次运行需要网络安装完整上游依赖（隔离在 `tmp/baseline/native/package/`，不属于运行时）；T09 首次安装后已可复用。
4. 自动化对真实外部 MCP 的 SSE/OAuth 自动发现仅覆盖 LAN 假服务与手动 OAuth 端点；真实公网验证列为第 7 节人工项。
5. 截图来自自动化隔离环境，展示 `data/acceptance-ui` 与假服务地址（已脱敏）；不包含真实外部环境数据。

### 8.4 交付状态

- 分支 `ticket/T09-review-fixes` 已通过合并提交 `2bd2fca` 合入 `feature/minimal-runtime-v2`；T09 实现 worktree 与 T01–T09 ticket 分支已清理，主工作区保持在集成分支。
- T01–T12 tickets 均 `Status: resolved`；主工作区 `git status` 干净；`tmp/acceptance` 未触碰（本段为 T09 时点记录）；无 `tmp/`、凭据或调试文件入库。
- 最终收口验证（T09 时点）：主工作区 `npm run verify` 通过（58 项测试、Markdown 文档/ticket 检查、独立验收环境、UI 19 组）；`node scripts/baseline.mjs` 与 `node scripts/measure-runtime.mjs` 结果与第 2 节一致。

## 9. T10 单连接化收尾

### 9.1 变更

- **移除选择器与命名连接分支**：删除 `readConnectionName` 与 `unsupported_connection_name`；`/api/connections*`、`/v1/actions/*`、`/api/actions/:id/agent.md`、`/api/oauth/authorizations`、`/api/custom-mcp/:service/sync` 与边缘 `ConnectorService` 不再读取连接名/别名/连接 ID；请求中携带这些字段时被忽略，始终作用于唯一的默认连接。
- **ConnectionService/存储**：公共方法不再接受连接名/连接 ID；只读写内部固定 `default` 键；连接摘要与 MCP `capability.connection` 移除 `connectionName`/`default`（保留 `id`/`service`/`authType`/`configured`/`virtual`/`profile`/`status` 等必要字段）；SQLite schema 保留但不再读取命名行（T11 已进一步改为 service 主键最小 schema，见 §10）。
- **OAuth/自定义 MCP**：OAuth 流改为 state-only（`startConnectionRequest`/`getConnectionRequest`/`cancelPendingRequests`/`rejectAuthorization` 与 `connection-request-store` 移除）；自定义 MCP 移除 `syncConnectionId` 与同步 `connectionId`，同步始终使用默认连接；OpenAPI 移除连接选择器与 `syncConnectionId` 字段。
- **文档**：functional-design、technical-design、runbook、reference/openconnector、core-chain-checklist、UPSTREAM、本记录同步。

### 9.2 验证

- `npm test`（T10 时点）：58/58 通过（含重写的单连接测试：选择器被忽略、始终仅一份默认连接、无 `unsupported_connection_name`、响应无命名连接字段、同步忽略 `connectionId`）；`ANY_CONNECTORS_NETWORK_TESTS=1 npm test` 58/58 通过（真实 Hacker News 动作执行）。
- `node scripts/check-docs.mjs`（28 个 Markdown）、`node scripts/acceptance.mjs`、`node scripts/ui-check.mjs`（19 组）、`npm run verify`、`node scripts/baseline.mjs`（exit 0，fixture 未变，SHA-256 `ac20e99e…`）、`node scripts/measure-runtime.mjs` 均通过；KEEP Provider 校验和与 `prune-runtime.mjs` 幂等通过。
- 人工验收环境从新提交重新部署（`tmp/acceptance`，端口 4320）；健康检查、4 工具、公开 `/openapi.json`、401/200 鉴权与新鲜数据状态验证通过。

### 9.3 边界

- 真实 GitHub OAuth、真实企业微信（扫码/MCP URL）、真实外部 MCP 仍为人工验证项（第 7 节）；真实禅道 21.7.9 选定只读接口已验证（§13）。
- SQLite 使用 T11 的当前最小 schema（5 张表，无迁移框架/历史表）；旧数据目录不支持，重置数据目录即可重建（服务端口 4320，数据目录 `tmp/acceptance/data`）。
- 自定义 MCP 仍保持与 OpenConnector 上游一致：更新仅显示名/启停，端点/传输/鉴权创建后固定。

### 9.4 交付状态

- T10 直接在集成分支 `feature/minimal-runtime-v2` 完成（无独立 worktree），提交 `04e3838`，见 [T10 ticket](../.scratch/minimal-runtime/issues/10-single-connection-cleanup.md) Resolution；T01–T12 tickets 均 `Status: resolved`。
- 人工验收环境已按 T10 新提交重新部署（`tmp/acceptance`，端口 4320，快照更新）；部署快照不随开发提交自动更新，除非再次明确部署。
- 主工作区 `git status` 干净；`tmp/acceptance` 部署时按用户明确要求重置/更新；无 `tmp/`、凭据或调试文件入库。

## 10. T11 存储与 schema 清理

### 10.1 变更

- **最小当前 schema**：删除上游 24 个迁移文件与迁移框架（`migration-source`、`runtime_migrations`、迁移目录传递/复制），改为 `assets/open-connector/schema.sql`；启动时创建 5 张表：
  - `connections`（`service` 主键、`id` 唯一、`revision`、`value`、`updated_at`）——每个 Provider 一份连接，无 `connection_name`/`scope`/saas/trigger 列；
  - `connection_retirements`（`service` 主键、`generation`）；
  - `oauth_client_configs`（`service` 主键、`value`、`updated_at`）；
  - `oauth_states`（`state` 主键、`value`、`created_at`、`service`）；
  - `custom_mcp`（`service` 主键、`name_key`、`display_name`、`endpoint`、`transport`、`auth_json`、`enabled`、`actions_json`、`last_synced_at`、`sync_error`、`revision`）。
- **存储层**：`connection-store`/`connection-service`/`credential-resolver`/`oauth-state-store`/`connection-retirement` 改为 service-keyed（无 `connection_name`、`default` 键、scope/saas/trigger SQL）；删除无引用的 `saas-project-store`、`core/scope`；`runtime-sql` 只保留实际使用函数；`cache-policy` 清理 connection-requests/saas 路径；`connector-runtime`/`connector-build`/`runtime-manager`/`measure-runtime` 改用 `schemaFile`。
- **旧数据策略**：不提供旧 schema/旧数据目录兼容；升级或切换后删除/重置数据目录即可重建（开发 `data/default`、自动验收 `data/acceptance*`、人工验收 `tmp/acceptance/data`）。
- **基线区分**：`scripts/baseline.mjs` 仍启动完整上游 1.12.1（含其 24 个迁移）用于原生对照；交付运行时使用最小 `schema.sql`。

### 10.2 验证

- `npm test`（T11 时点）：58/58 通过；新增断言：`sqlite_master` 表集合恰为上述 5 表、无 `runs` 表；单连接选择器、OAuth 配置回显/合并、凭据刷新/断开/备份恢复/重置、自定义 MCP 同步均在最小 schema 下通过。
- `ANY_CONNECTORS_NETWORK_TESTS=1 npm test`（T11 时点）：58/58 通过（真实 Hacker News 动作执行）。
- `node scripts/check-docs.mjs`（29 个 Markdown）、`node scripts/acceptance.mjs`、`node scripts/ui-check.mjs`（19 组）、`npm run verify`、`node scripts/baseline.mjs`（exit 0，fixture 未变）、`node scripts/measure-runtime.mjs` 均通过。
- `test/provider-list.test.js` 6/6（KEEP 校验和不变、裁剪幂等）；`scripts/measure-runtime.mjs`：vendor 1,674,173 bytes（1.60 MiB）/ 322 文件 / 11 直接依赖；`node_modules` 92 包 / 28.3 MiB；启动 `startMs` 10、RSS 78.8→83.4→89.3MB、4 Provider / 217 动作。
- 人工验收环境按最新提交重新部署（`tmp/acceptance`，端口 4320，快照 `feature/minimal-runtime-v2@a8bfe5f3`，数据重置为当前 schema）：部署后实测 `sqlite_master` 恰为 5 张当前表、`connections` 列为 `service/id/revision/value/updated_at`、无迁移/历史表；健康检查、4 工具、公开 `/openapi.json`（23 路径、无连接选择器/迁移/runs）与鉴权通过。
- **重部署重置修复**：部署时发现 `deploy` 未按文档清除旧数据目录，导致旧 schema 残留；已在 `scripts/acceptance-env.sh`（`a8bfe5f`）修复为部署时重置 `data/`，文档与行为一致。
- T11 直接在集成分支完成（无独立 worktree），提交 `3bc4a1e`（+ 部署修复 `a8bfe5f`），见 [T11 ticket](../.scratch/minimal-runtime/issues/11-schema-cleanup.md) Resolution；T01–T12 tickets 均 `Status: resolved`。

### 10.3 边界

- 真实 GitHub OAuth、真实企业微信（扫码/MCP URL）、真实外部 MCP 仍为人工验证项（第 7 节）；真实禅道 21.7.9 选定只读接口已验证（§13）。
- 旧版本数据目录/备份不兼容当前 schema；升级需重置数据目录并重新接入（凭据不迁移）。

## 11. T12 深度复核清理

### 11.1 复核发现与修复

- **OAuth 回调链路覆盖缺口**：T10/T11 重写 OAuth state-only 流、retirement fence 与 connection-store 后，已有测试只覆盖配置/授权 URL；新增 `test/oauth-callback.test.js`（假 provider `oauth.exchangeCode`）覆盖：配置→授权→公开 `/oauth/callback` 换取并保存唯一连接→真实动作执行→state 重放/缺失/未知/换取失败/拒绝回调→删除连接；断言 SQLite 原文与日志/响应均不含 token/secret、`oauth_states` 消费后清空、连接摘要无命名连接字段。
- **策略残留**：`core/action-policy.js` 仍含上游 trigger/proxy/scope/token 规则与 `core/scope.d.ts`；已裁剪为默认放行的内部执行边界（`evaluate`/`evaluateConnection` 始终允许），删除 `core/scope.d.ts` 与 `policy-snapshot` 规则构造；MCP/执行/鉴权行为不变，策略不暴露任何路由/字段。
- **文档/注释核对**：修正 vendor 文件分类重复计数、测试计数（59 项）、`connect-app.d.ts` connection-request 注释、`mcp-client.test.js` runs 表注释、checklist 第 6 节标题与最终状态；补录 T12。

### 11.2 最终验证（Node v24.22.1，主工作区）

- `npm test`：59/59 通过；`ANY_CONNECTORS_NETWORK_TESTS=1 npm test`：59/59 通过（真实 Hacker News 动作执行）。
- `node scripts/check-docs.mjs`：30 个 Markdown 通过；`node scripts/acceptance.mjs`、`node scripts/ui-check.mjs`（19 组）、`npm run verify`、`node scripts/baseline.mjs`（fixture SHA-256 `ac20e99e…` 未变）、`node scripts/measure-runtime.mjs` 通过。
- `test/provider-list.test.js`：KEEP Provider 校验和不变、裁剪幂等通过。
- 最终体积/依赖（T12 时点）：vendor 1,664,148 bytes（1.59 MiB）/ 321 文件 / 11 直接依赖；`node_modules` 92 包 / 28.3 MiB；启动 `startMs` 10、RSS 77.9→83.0→88.7MB、4 Provider / 217 动作。
- 人工验收环境按最终提交重新部署（`tmp/acceptance`，端口 4320，快照 `feature/minimal-runtime-v2@03228a4b`，数据重置为当前 5 表 schema）；健康检查、4 工具、公开 `/openapi.json`（23 路径、无 connectionName/migration/policy/runs）、鉴权与 `sqlite_master` 5 表（`connections` 列为 `service,id,revision,value,updated_at`）实测通过。

### 11.3 边界

- 真实 GitHub OAuth、真实企业微信（扫码/MCP URL）、真实外部 MCP 仍为人工验证项（第 7 节）；真实禅道 21.7.9 选定只读接口已验证（§13）；OAuth 回调自动化使用假 provider 的 `exchangeCode` 钩子，不访问真实授权服务器。
- 旧版本数据目录/备份不兼容当前 schema（升级需重置数据目录并重新接入；凭据不迁移）。

### 11.4 真实 MCP 客户端现场验证（人工验收环境）

在人工验收环境上做了一次独立的真实 MCP 客户端验证（不依赖自动化测试夹具）：

- **环境**：`tmp/acceptance`（端口 4320，快照 `feature/minimal-runtime-v2@03228a4b`，当前 5 表 schema，初始 0 连接器）。
- **客户端**：`@modelcontextprotocol/client` 的 `Client` + `StreamableHTTPClientTransport`，经 `http://127.0.0.1:4320/mcp` 携带本地 Bearer Token 连接（Token 不落盘、不写入记录）。
- **Provider**：通过控制面安装仓库内置真实 Provider `hackernews`（no-auth，未修改上游代码）；验证后已卸载，环境恢复 0 连接器。
- **流程与结果**：
  1. `initialize`：协商 `2025-11-25`，`serverInfo {oomol-connect, 0.1.0}`，capabilities 仅 `tools`；instructions 提及 4 工具。
  2. `tools/list`：恰 4 工具；参数分别为 `list_apps(cursor,limit,query)`、`search_actions(query,service,limit)`、`get_action_guide(actionId)`、`execute_action(actionId,input)`，无连接/审计参数。
  3. `list_apps`：返回 `hackernews`；`search_actions(query="item")`：返回紧凑摘要（无 schema），`hackernews.get_item` 可用。
  4. `get_action_guide(hackernews.get_item)`：含 `## Input Schema`/`## Output Schema` 与完整 `capability`（`inputSchema`/`outputSchema` 为 object），`connection` 无 `connectionName`/`default`。
  5. `execute_action(hackernews.get_item, {id:8863})`：真实调用 Hacker News 外网 API，返回 item 8863（标题 `My YC app: Dropbox - Throw away your USB drive`）；结果无 `executionId`/`auditPersisted`/`connection`，不含 Token。
  6. 错误语义：未知动作 → `isError:true` + `unknown_action`；缺少必填输入 → `isError:true` + `invalid_input` + schema details。
  7. `/v1` 等价：`/v1/providers` provider 集合一致；`/v1/actions/search` 命中相同动作（HTTP 含 schema）；`/api/actions/hackernews.get_item/agent.md` 同源含 schema、无选择器/策略措辞；`POST /v1/actions/hackernews.get_item` 返回同一 item，`meta:{}`；`/api/runs` 404。
  8. 清理：`DELETE /api/packages/hackernews` 成功，`/api/connectors` 恢复 0，`/health` 正常。
- **结论**：真实 MCP 客户端经部署后的边缘/运行时链路完成 发现 → 搜索 → 指南 → 真实执行 全流程，结果与 `/v1`、原生对照一致；该验证只覆盖真实 Hacker News 外网动作，真实 GitHub OAuth、真实企业微信仍为人工验证项；真实禅道 21.7.9 选定只读接口已验证（见 §12），剩余边界待补充。

## 12. 发布验收进展（2026-12-22）

- **Windows 10/11 x64**：Windows 版本已完成发布包安装与运行验收（用户确认）。
- **Linux 企业微信机器人**：已通过 `wecom_bot` 连接器包完成消息通知与文档相关接口测试（用户确认）。
- **真实禅道 21.7.9**：选定只读接口与账号密码自动登录已验证；Token TTL、字段完整类型/分页边界、独立只读账号 ACL、多人任务 `team[]`、经典项目 `executionID` 等待补充。证据见 §13。
- 说明：本节记录当前发布验收进展；§7 保留历史真实环境人工验证项记录。

## 13. 真实禅道 21.7.9 只读与 MCP 验证（2026-12-23）

- **环境**：真实禅道开源版 21.7.9（Nginx/PHP 8.1，内网），使用测试账号（Developer 角色）；未修改密码、未调用写接口、未记录实例地址/账号/项目数据/Token/响应正文。
- **认证核对**：v1 `/api.php/v1/tokens` 返回 HTTP 201；token 为 PHP session（`session_id()`，与 `zentaosid` 一致），v1/v2 共用、每次登录变化、无 refresh；过期后由 Provider 自动重登。v2 `/users/login` 也可换 token，但该测试账号后续 v2 请求会 302 到改密页（站点密码强度策略）；Provider 采用 v1 `/tokens`。
- **验证方式**：在临时数据目录/端口安装 `packages/zentao`，填写真实 URL、账号、密码保存；完成凭据校验、10 个只读动作、MCP `list_apps`/`search_actions`/`execute_action`；结束后清理，不触碰 `data/default` 与 `tmp/acceptance`。
- **结果**：凭据校验通过；10 个动作均成功（项目/执行/任务/用户、v1 成员与工时日志）；MCP `list_apps` 返回 `zentao`，`search_actions(project, zentao)` 返回动作，`execute_action(zentao.projects_list)` 成功；密码未出现在响应/日志，Token 未暴露；错误状态与旧连接保留由 `test/zentao.test.js` 假服务覆盖。
- **未覆盖**：Token TTL 到期、字段完整类型/分页边界/筛选参数、真实 404/500/403、独立只读账号 ACL、多人任务 `team[]`、经典项目 `executionID`、站点安全策略差异。

## 14. Windows Provider 包安装修复（2026-12-23）

- **现象**：Windows 发布包在控制台安装未自带 `node_modules` 的自定义 Provider（禅道）时，提示“无法为 Provider 包连接宿主 node_modules”。安装器尝试在包目录创建指向宿主 `node_modules` 的目录符号链接，而 Windows 普通用户没有该权限。
- **不能改为复制运行库**：从安装包复制 `@oomol-lab/open-connector` 后，ZenTao 凭据校验与错误映射出现 400/403（Provider 与宿主不再是同一模块实例，`ProviderRequestError` 等类身份不一致）；该方案已回退。
- **修复**：Windows 使用目录 junction（普通用户可创建、无需管理员权限），Linux/macOS 保持符号链接；未自带依赖的包仍与宿主共用同一 OpenConnector runtime 模块实例；包自带的 `node_modules` 不变。
- **验证**：`test/package.test.js` 的未自带依赖用例验证包内 `node_modules` 解析到宿主 runtime；Linux `npm test` 59/59、文档检查通过。Windows 真机需用重新构建的安装包复测禅道包安装。

## 15. Provider 资源包界面导出与加载失败降级（2026-12-23）

### 15.1 环境

| 项 | 值 |
| --- | --- |
| 日期 | 2026-12-23（Asia/Shanghai） |
| 系统 / Node | Linux 6.6.114.1-microsoft-standard-WSL2 x86_64（WSL2）；Node v24.22.1 / npm 11.19.1（`.tools/node24`，`./scripts/run.sh`） |
| 集成分支 / 基线 | `feature/provider-package-export`；基线 `b9abee5`（含 T01–T05 合并：T01 `ee21dca`、T02 `449a33b`、T03 `e793494`、T05 `f73b6a1`、T04 `e5e7a48`） |
| T06 分支 / worktree | `ticket/ppe-t06-acceptance` / `.worktrees/ppe-t06`；提交 `2953421`（10 张截图、UI 数据目录遮罩与 UI README）、`2af94f3`（文档、错误措辞、计数与清单同步）、本验收记录提交见 `git log` |
| 自动化环境 | `data/acceptance`（4515）、`data/acceptance-ui`（4516）、`tmp/t06-roundtrip-*` 临时数据目录与临时端口 4525/4526；不触碰 `data/default` 与 `tmp/acceptance` |
| 假服务 | 假禅道 REST（LAN、假 Token）、假远端 MCP、浏览器层模拟企业微信扫码、假 GitHub OAuth 配置；隔离往返不写真实凭据、不访问真实外部服务 |
| 未触碰人工验收环境 | `tmp/acceptance`（4320）未创建/启动/更新/重置；未执行 `acceptance-env.sh` 的 `deploy`/`start`/`stop`/`reset` |

### 15.2 变更概要

- **T01 契约文档**：`functional-design`、`technical-design`、`connector-packages`、`runbook` 写入导出 API、zip 内容、文件名/SHA-256、无 `.sha256`、构建可选与加载失败降级契约；T06 按 T02/T03/T05 实现精确化错误措辞（已安装目录或清单不存在、随包目录不存在 → 404 `package_not_found`；清单存在但损坏/非法/`service` 不一致、或随包目录存在但清单缺失 → 400 `invalid_package`）。
- **T02 导出核心**：`src/package-manager.js` 共享包遍历与 `exportPackage(service, source)`；不跟随符号链接/junction、排除 `.installed.json`、保留包自带真实 `node_modules`；固定排序/时间戳/压缩参数，内存生成 zip 并实算 SHA-256；文件名 `<service>-<version>.zip`。
- **T03 导出 API**：`src/app.js` 与 `src/connector-service.js` 新增 `GET /api/packages/:service/export`、`GET /api/packages/bundled/:service/export`，返回二进制 zip 与 `Content-Disposition`/`Content-Length`/`X-Package-SHA256`；错误映射 404/400；不提供 `.sha256` 路由；不进入 OpenAPI 或转发白名单。
- **T04 控制台**：详情（正常/禁用/失败）「导出资源包」、安装弹窗未安装 custom entry 行「导出」；下载后显示文件名与完整 SHA-256 对话框（复制/关闭），不下载 `.sha256`；`builtinService` 无导出、已安装行不重复导出；`scripts/ui-check.mjs` 新增第 19 组导出检查。
- **T05 加载失败降级**：`loadEnabled()` 按包记录失败并继续加载其他包；失败 Provider 不注册动作、不进入目录/`/v1`/MCP；`/api/connectors` 返回 `load_failed` + `loadError`，详情返回 `loadFailedPackage`；包文件与 `.installed.json` 不变；修复/重装/禁用后重新启用可恢复。
- **未改 Provider 业务代码**（`packages/**`、`vendor/**` 相对基线未变）、未新增依赖（复用 `fflate` 与 Node `crypto`）、未改 `scripts/release.*`（构建不强制 Provider zip/`.sha256`）。
- **T06** 仅改 `scripts/ui-check.mjs` 截图数据目录遮罩（`dataDir` → `data/acceptance-ui`）与文档/截图；未改 `src/**`、`public/**`、`test/**`、`vendor/**`、`packages/**`。

### 15.3 命令与结果（Node v24.22.1，`.worktrees/ppe-t06`，`./scripts/run.sh`）

| 命令 | 实际结果 |
| --- | --- |
| `npm test` | **89/89 通过**（fail 0、cancelled 0、skipped 0，约 17.7s）；新增 `test/package-export-api.test.js`（12 项）与 `test/package-load-failure.test.js`（6 项），`test/package.test.js` 21 项 |
| `node scripts/check-docs.mjs` | 通过：扫描 **38** 个 Markdown 文件，无断链 |
| `node scripts/acceptance.mjs` | 通过：独立端口 4515 / `data/acceptance`；健康检查、公开发现文档、管理/Agent 鉴权、Provider 包、`/v1` 搜索、OpenAPI 控制面路径、MCP 4 工具与 `list_apps`/`search_actions` |
| `node scripts/ui-check.mjs` | **20 组通过**；无 pageerror / JS console 错误；忽略 14 条预期失败请求的浏览器资源日志；`data/acceptance-ui` 隔离并清理 |
| `UI_SCREENSHOT_DIR=docs/acceptance/ui node scripts/ui-check.mjs` | 20 组通过并重新生成 **10 张**脱敏 PNG（68–214KB，单张 < 500KB）；逐张检查；T06 在 `.worktrees/ppe-t06` 重拍 |
| `npm run verify` | 通过：89 项测试 + 文档/ticket 检查 + 独立验收环境 `data/acceptance` + UI 20 组无头检查 |
| `node scripts/measure-runtime.mjs` | 通过：vendor 1,665,698 bytes（1.59 MiB）/ 321 文件 / 11 直接依赖；`packages/` 21,520 bytes / 7 文件；`node_modules` 92 包 / 29,639,067 bytes（28.3 MiB）；启动 `startMs` 13、RSS 79.4 → 84.4 → 90.1MB、4 Provider / 217 动作。无依赖变化；与 §5/T12 历史值的差异来自主干既有提交（`330b96e` 更新 UPSTREAM 记录、`83c6a31` 移植禅道账号密码自动登录），本特性未改 `vendor/`、`packages/` |
| 仓库核对 | 提交后无跟踪文件变更（worktree 中 `.tools` 为本地工具链符号链接，未跟踪、未入库；主工作区 `.tools/` 被忽略）；无 `data/`、`tmp/`、凭据或临时脚本入库；`tmp/acceptance`、`data/default` 未触碰 |

### 15.4 隔离往返验证（脱敏）

在 `.worktrees/ppe-t06` 用临时脚本（位于被忽略的 `tmp/`，验证后删除）与临时目录启动两个隔离实例（数据目录 `tmp/t06-roundtrip-*/instance-{a,b}`，端口 4525/4526，随机临时 Token 不落盘、不写入记录）；不写真实凭据、不访问真实外部服务、不触碰 `data/default` 与 `tmp/acceptance`。

1. 实例 A 未安装禅道，调用 `GET /api/packages/bundled/zentao/export` → 200 `application/zip`，`Content-Disposition: attachment; filename="zentao-1.0.0.zip"`，5020 bytes，`X-Package-SHA256` 与下载内容实算一致：`0033978e8db3070e83fba3e31854f24c1847e17dc3279303df9cc45024acd5fb`。
2. zip 条目（解压核对）：`zentao/connector.json`、`zentao/index.js`、`zentao/provider.js`；无 `.installed.json`、无 `.sha256`、无宿主 `node_modules` 链接、无凭据/数据目录/运行数据。
3. 将 zip 通过 `POST /api/packages/install`（multipart）安装到实例 A，再调用 `GET /api/packages/zentao/export`：文件名与大小相同，SHA-256 仍为 `0033978e8db3070e83fba3e31854f24c1847e17dc3279303df9cc45024acd5fb`（已安装导出排除 `.installed.json` 与宿主链接，与随包导出一致）。
4. 将导出 zip 上传安装到实例 B：`POST /api/packages/install` 返回 `service=zentao`、`enabled=true`。
5. 实例 B 列表：`/api/connectors` 出现 `zentao`（`status=not_configured`、`actionCount=10`）；`/v1/providers` 出现 `zentao`。
6. 动作加载：`/api/connectors/zentao` 与 `/v1/actions?service=zentao` 均返回 10 个只读动作：`zentao.projects_list`、`zentao.project_get`、`zentao.project_executions_list`、`zentao.execution_tasks_list`、`zentao.task_get`、`zentao.users_list`、`zentao.project_team_workhour`、`zentao.execution_get`、`zentao.task_detail`、`zentao.task_effort_list`。
7. MCP：`/mcp/tools` 与 `tools/list` 均恰 4 工具（`list_apps`、`search_actions`、`get_action_guide`、`execute_action`）；`list_apps` 返回 `zentao`；`search_actions(service=zentao, query=project)` 命中 `zentao.projects_list`（4 条）。
8. `.sha256` 路由：`GET /api/packages/zentao/export.sha256` 与 `GET /api/packages/bundled/zentao/export.sha256` 均返回 404。
9. 清理：终止两个实例进程，删除全部临时数据目录与脚本；不残留端口占用与临时文件。

结论：导出 zip（随包与已安装版本同哈希）可安装到另一隔离 any-connectors 并加载 10 个只读动作与 4 个 MCP 工具；本次未验证真实禅道凭据/上游调用（仍为人工验证项）。

### 15.5 截图逐张检查

10 张截图（`docs/acceptance/ui/`，68–214KB，均 < 500KB）逐张查看，内容与 `docs/acceptance/ui/README.md` 一致，无 Token、凭据、真实数据、请求/响应正文或本机绝对路径：

- `01-connectors-list.png`（100KB）：4 个内置 Provider、状态/筛选与入口；同前，无凭据。
- `02-packages-modal.png`（125KB）：4 个已安装内置行仅「已安装」，未安装禅道行新增「导出」；目录/上传为空；无凭据。
- `03-connector-detail-zentao.png`（198KB）：新增右上「导出资源包」；假禅道地址脱敏为 `http://zentao.example.test`，账号为假值、密码为空。
- `04-github-oauth-onboarding.png`（207KB）：`builtinService` 仅「禁用包」「卸载包」、无导出；截图在填写配置前，无 clientId/clientSecret。
- `05-action-debug.png`（93KB）：背景含导出按钮；执行前截图，无响应正文。
- `06-action-guide.png`（109KB）：背景含导出按钮；无响应正文/凭据。
- `07-agent-access.png`（193KB）：Token 遮蔽、配置片段 `<RUNTIME_TOKEN>`；同前。
- `08-settings.png`（214KB）：数据目录在存档中显示为 `data/acceptance-ui`（T06 遮罩，不再显示本机绝对路径）；Token 遮蔽、日志脱敏。
- `09-package-export.png`（141KB）：导出结果对话框；文件名 `zentao-1.0.0.zip`、完整 64 位 SHA-256、复制/关闭；无 `.sha256` 下载；SHA-256 为公开校验值、非凭据。
- `10-package-load-failed.png`（68KB）：加载失败详情；错误码 `package_load_failed` 与脱敏消息，不含数据目录/绝对路径/堆栈/凭据；含导出/禁用/卸载入口，无动作/接入表单。

T06 对 `scripts/ui-check.mjs` 的截图遮罩补充：设置页数据目录（本机绝对路径）在截图前替换为 `data/acceptance-ui`，截图后恢复 DOM；其余脱敏机制（假服务地址替换、Token/凭据扫描、单张 > 500KB 中止、清空 toast）沿用。截图模式未写入 `docs/acceptance/ui/` 之外的跟踪文件。

### 15.6 安全与最小披露核对

- 导出响应只含 zip、`Content-Disposition` 文件名、`Content-Length` 与 `X-Package-SHA256`；错误为管理面 `{error:{code,message}}` JSON 信封，不含包内容、包外绝对路径、凭据或数据目录。
- 导出 zip 仅含包自身文件：无 `.installed.json`、安装临时目录、宿主 `node_modules` 链接/junction、凭据、数据或运行日志；不读取包目录之外路径，不跟随符号链接。
- 导出不加载 Provider 入口、不访问 runtime、不改写包文件或启用状态；禁用包、加载失败包、入口损坏包仍可导出；`builtinService` 拒绝导出。
- 加载失败消息脱敏（丢弃堆栈、替换包根与绝对路径、截断）；失败 Provider 不进入目录/`/v1`/MCP；日志 `package_load_failed` 仅含 `service` 与错误码。
- 截图与验收记录不含 Token、真实凭据、请求/响应正文或本机绝对路径；隔离往返使用随机临时 Token、不落盘、不写入记录。
- 未触碰 `tmp/acceptance` 与 `data/default`；未新增依赖；未改 `vendor/**`、`packages/**`、`provider.js` 与 KEEP 校验和。
- 与 T01 文档的偏差：无功能偏差；仅按实现精确化导出错误措辞（见 §15.2），并同步四份目标文档、runbook 与清单/验收记录。

### 15.7 未验证项

- 真实外部环境：真实 GitHub OAuth、真实企业微信（扫码、MCP URL）、真实禅道凭据与上游调用、真实外部 MCP 仍为人工验证项（见 §7 与 [core-chain-checklist.md](core-chain-checklist.md) 第 4 节）；本次隔离往返只验证“导出包可安装并加载 10 个只读动作”，不访问真实禅道。
- Windows 真机：导出与加载失败行为仅在 Linux 自动化验证（WSL2）；Windows 真机导出/失败降级未复测（既有 Windows 安装修复的真机复测仍待完成，见 §14）。
- 真实浏览器人工交互与非 Chromium 内核未验证；UI 证据为 Playwright 无头检查与截图人工目检。
- 本次未重跑 `ANY_CONNECTORS_NETWORK_TESTS=1 npm test`（真实 Hacker News 外网动作）与 `node scripts/baseline.mjs`；本特性未改 Provider/Agent 行为、无依赖变化，离线门禁与既有历史结果覆盖。
- 导出不验证跨版本兼容（设计明确不支持旧版本 any-connectors）；同一 service 覆盖更新与版本号递增仍为分发纪律。

### 15.8 结论与提交

- 结论：Provider 资源包界面导出与加载失败降级（T01–T06）达到验收标准：已安装/随包导出、`builtinService` 无导出、zip exclusions、文件名/SHA-256、无 `.sha256`、禁用/失败包可导出、导出 zip 安装往返、加载失败不阻断启动与恢复均通过自动化与隔离往返验证；文档、清单、截图与验收记录已同步；未改 Provider 代码、未新增依赖、未触碰人工验收环境。
- 提交：T01 `ee21dca`（合并；实现 `f8dd1ed`）、T02 `449a33b`（合并；实现 `3bd3616`）、T03 `e793494`（合并；实现 `4acbc69`）、T05 `f73b6a1`（合并；实现 `d76dd1d`、`36288be`）、T04 `e5e7a48`（合并；实现 `22ffda5`）、T06 截图与 UI README `2953421`、T06 文档与清单同步 `2af94f3`、T06 验收记录（本提交，见 `git log`）。
- Ticket 关闭与合并由 merger 执行；本记录不修改 T06 ticket 的 `Status`/`Resolution`。

## 16. 独立复核与修复（2026-12-23）

### 16.1 环境

| 项 | 值 |
| --- | --- |
| 日期 | 2026-12-23（Asia/Shanghai） |
| 系统 / Node | Linux 6.6.114.1-microsoft-standard-WSL2 x86_64（WSL2）；Node v24.22.1 / npm 11.19.1（`.tools/node24`，`./scripts/run.sh`） |
| 集成分支 / 基线 | `feature/provider-package-export`；基线 `689ae08`（T01–T06 已合并并关闭，含 T07 ticket） |
| T07 分支 / worktree | `ticket/ppe-t07-review-fixes` / `.worktrees/ppe-t07`；提交 `fb594cc`（硬性修复与回归测试）、`9e71686`（判断项清理）、本记录与文档同步提交见 `git log` |
| 自动化环境 | `data/acceptance`（4515）、`data/acceptance-ui`（4516）、`mkdtemp` 临时目录；不触碰 `data/default` 与 `tmp/acceptance` |
| 未触碰人工验收环境 | `tmp/acceptance`（4320）未创建/启动/更新/重置；未执行 `acceptance-env.sh` 的 `deploy`/`start`/`stop`/`reset` |
| 假服务 | 假禅道 REST、假远端 MCP、浏览器层模拟企业微信扫码、假 GitHub OAuth 配置；T07 回归测试只用本地临时目录与测试 Provider，不联网、不读真实凭据 |

### 16.2 两轴复核发现

由 lead 在集成分支执行 `code-review`（Standards / Spec 两轴，固定点 `main`=`b078e6e`，审查 HEAD `cc4eeab`，diff `git diff main...HEAD`），T07 fresh implementer 复核事实后修复；完整清单见 [T07 ticket](../.scratch/provider-package-export/issues/07-code-review-fixes.md)。

- **Standards（7 项：硬性 1 / 判断 6）**：
  - **硬性**：`loadFailureMessage()` 路径正则 `[^\s"'`<>|]+` 遇空格截断，含空格绝对路径（如 `/home/John Doe/...`）残留片段（如 ` Doe/...`）。
  - **判断**：`ConnectorService.loadFailure()` 直读 `RuntimeManager.loadFailures` Map；service/source 校验在 app/connector-service/package-manager 三层重复且错误码不一致；`listConnectors()` 失败/禁用条目构造重复；`public/app.js` 导出按钮与监听三分支重复；结果对话框未使用 `data-export-source`/`data-export-service` 与未用参数；测试 helper（递归列举、zip 上传、requester）重复；`assertExportResult` 名为通用却硬编码 `zentao`。
- **Spec（3 项：硬性 1 / 观察 2）**：
  - **硬性**：自定义 Provider 定义未在安装期完整校验——action 归属错误、重复 action、保留 service 名（如 `constructor`）等通过 `prepareImport`、替换旧包后在 `createConnectorRuntime` 抛错，导致安装 500、旧包被替换、`restart()` 与冷启动失败（lead 已实测复现）。
  - **观察**：`connector.json` 缺失/损坏的包不进入 `load_failed` 列表；`scripts/release.*` 未实跑；Windows junction 排除未在原生 Windows 实跑。
- **范围蔓延**：未发现。

### 16.3 修复与处理

| 项 | 处理 | 实现与证据 |
| --- | --- | --- |
| 硬性 1：自定义 Provider 定义校验与启动/安装一致性 | 已修 | `src/package-manager.js`：`prepareImport()` 对齐 runtime `assertCustomProviderDefinition`/`registerCustomProviders` 契约——拒绝保留名 `__proto__`/`constructor`/`prototype`；`definition` 为对象、`actions` 为数组且每项为对象，`action.service === service`、`action.id` 以 `<service>.` 开头且包内唯一；`triggers`/`triggerPermissions` 若存在必须为数组且每项归属当前 service；自定义入口不得占用运行时内置 Provider service（`github`、`hackernews`、`wecom_bot`、`wecom_mcp`）。违反返回 400 `invalid_package` 与具体中文原因（不含绝对路径/凭据/堆栈）；校验在替换现有包之前完成，失败不替换、不重启 runtime、无残留 staging；未追加 runtime 未要求的约束（如 action id 全量正则）。`loadEnabled()` 对既有/外部改坏定义按包降级并保留 `code: "invalid_package"`；对启用 custom 包的 service 与已启用内置 Provider、运行期内置 Provider 或先前已加载 custom 包重复时，按包记录 `invalid_package` 并跳过。测试：`test/package.test.js`「安装期校验自定义 Provider 定义契约：归属/重复/保留名/内置冲突被拒绝且不替换现有包」；`test/package-load-failure.test.js`「外部改坏 Provider 定义为 action 归属错误后重启/冷启动按包降级，失败包可导出，修复后恢复」「service 冲突保护：重复自定义 Provider 按包降级并跳过，不阻断启动」。 |
| 硬性 2：含空格路径脱敏 | 已修 | `loadFailureMessage()` 先替换包根，再整段替换含空格的 POSIX `/...`、Windows 盘符 `C:\...`/`C:/...` 与 `file:///...` 路径（终止于引号、反引号、换行或消息结尾）；负向条件避免破坏 URL 与已插入的 `<package>`/`<path>`；保留堆栈剥离、空白归一、≤300 字符截断与空消息回退。测试：`test/package-load-failure.test.js`「失败错误信息脱敏：含空格路径的外部缺失模块不泄露路径片段」（构造 `John Doe` 外部目录缺失模块静态 import，断言不含 `John`/`Doe`/`/tmp`/工作区路径/堆栈，含 `<path>` 与可操作中文提示；原脱敏用例保持通过）。 |
| 判断 1：`RuntimeManager` 暴露失败查询 | 已修 | `RuntimeManager.loadFailure(service)` 返回 `{code, message}` 或 `undefined`；`ConnectorService.loadFailure()` 改为调用 `this.runtime?.loadFailure?.(service)`，不再直读 `loadFailures`；`loadFailures` 保持内部，`open()`/`close()` 重置与 `runtime_started` 日志不变。 |
| 判断 2：去掉重复导出校验 | 已修 | `ConnectorService.exportPackage()` 不再重复校验 service/source（由 `PackageManager.exportPackage` 校验；非法路径边缘已 404）；保留导出调用与脱敏日志；错误行为与测试不变（`test/package-export-api.test.js`）。 |
| 判断 3：`listConnectors()` 条目构造去重 | 已修 | 抽出 `packageSummary(service, packageEntry, kind)` 复用失败与禁用/缺目录条目的公共包摘要字段；输出字段与契约一致。 |
| 判断 4：控制台导出按钮去重 | 已修 | `public/app.js` 抽出 `exportButtonHtml(packageInfo)` 与 `bindExportButton(service)`，正常/禁用/加载失败三分支复用；`detail.package` 与 `packageInfo` 读取一致；选择器、文案与 UI 行为不变。 |
| 判断 5：删除死属性/参数 | 已修 | 移除结果对话框未使用的 `data-export-source`/`data-export-service` 与 `openExportResultModal({filename, sha256})` 未用参数；UI 检查通过。 |
| 判断 6：UI 断言参数化 | 已修 | `scripts/ui-check.mjs` 的 `assertExportResult` 与 `runExport` 改为显式参数 `expectedService`/`expectedFilename`/`requiredFiles`（不再在通用断言内硬编码 `zentao`）；断言强度不变，导出组 20 组全部通过。 |
| 判断 7：测试 helper 去重 | 已修 | 上移 `createRequester`、`listFilesRecursive`、`zipBuffer`、`installZipFiles`、`installZipBuffer` 到 `test/helpers.js`；`makeApp` 与 `package.test.js`、`package-export-api.test.js`、`package-load-failure.test.js` 复用；无保留项。 |
| 观察：损坏清单边界 | 已文档化 | `docs/connector-packages.md` §2/§3、`docs/technical-design.md` §4.4 与本记录 §16.4 明确：`connector.json` 缺失/损坏的目录不参与加载与已安装列表，不属于 `load_failed`；导出返回 404 `package_not_found`（目录/清单不存在）或 400 `invalid_package`（清单存在但损坏）；恢复方式为重新安装有效包或删除该目录；不声称可查看/禁用/卸载。 |
| 观察：release 未实跑 | 如实记录 | 未实跑 `scripts/release.*`（需 Docker/npm ci/网络）；静态确认 `scripts/release.*`、`packages/**`、`vendor/**` 与依赖未改，未新增 Provider zip/`.sha256` 强制产物。 |
| 观察：Windows junction 边界 | 如实记录 | junction/符号链接排除仅在 Linux（WSL2）自动化验证；未在原生 Windows 实跑。证据为 Linux 符号链接测试、Node/libuv junction 语义与既有 Windows 包安装测试；T07 未改 junction 逻辑。 |

### 16.4 保留判断项与已知边界

- **自定义 MCP 记录与 custom provider 同 service 的冲突**：仍由 runtime 启动时的 `assertNoCustomMcpOverlap` 按上游既有语义报错；不在本次复核要求内，T07 未改变该行为。属已知边界：同一 service 的 custom MCP 记录与自定义 Provider 同时存在时需先删除该 custom MCP 记录或改用其他 service。
- **测试 helper 去重**：已上移复用，无保留项。
- **`scripts/release.*` 未实跑**：需 Docker/npm ci/网络；静态确认 release 脚本未改、未新增 Provider zip/`.sha256` 强制产物，`packages/` 仍为源目录。
- **Windows junction 未真机验证**：见 §16.3；不改变既有 Windows 边界说明（§14、§15.7）。
- **损坏 `connector.json` 边界**：不进入加载与已安装列表、不属于 `load_failed`，导出按 404/400 契约，恢复方式为重新安装或删除目录（见 §16.3）。

### 16.5 复跑结果（Node v24.22.1，`.worktrees/ppe-t07`，`./scripts/run.sh`）

| 命令 | 实际结果 |
| --- | --- |
| `npm test` | **93/93 通过**（fail 0、cancelled 0、skipped 0，约 17.9s）；`test/package.test.js` 22 项、`test/package-export-api.test.js` 12 项、`test/package-load-failure.test.js` 9 项；T07 新增 4 项 |
| `node scripts/check-docs.mjs` | 通过：扫描 **39** 个 Markdown 文件，无断链（T06 时点 38；新增 T07 ticket） |
| `node scripts/acceptance.mjs` | 通过：独立端口 4515 / `data/acceptance`；健康检查、公开发现文档、管理/Agent 鉴权、Provider 包、`/v1` 搜索、OpenAPI 控制面路径、MCP 4 工具与 `list_apps`/`search_actions` |
| `node scripts/ui-check.mjs` | **20 组通过**；无 pageerror / JS console 错误；忽略 14 条预期失败请求的浏览器资源日志；`data/acceptance-ui` 隔离并清理；普通模式不写 `docs/acceptance/ui/` |
| `npm run verify` | 通过：93 项测试 + 文档/ticket 检查 + 独立验收环境 `data/acceptance` + UI 20 组无头检查 |
| `node scripts/measure-runtime.mjs` / `node scripts/baseline.mjs` / `ANY_CONNECTORS_NETWORK_TESTS=1 npm test` | T07 未重跑：未改 `vendor/**`、`packages/**`、依赖与 Provider/Agent 行为；沿用 T06/历史结果（§15.3、§15.7） |
| 截图 | 未重拍；沿用 T06 存档 10 张（68–214KB）；T07 未改截图相关界面显示 |
| 仓库核对 | 提交后无跟踪文件变更（`.tools` 为 worktree 本地工具链符号链接，未跟踪、未入库）；无 `data/`、`tmp/`、凭据或临时产物入库；`tmp/acceptance`、`data/default` 未触碰；`vendor/**`、`packages/**`、`scripts/release.*`、依赖未改 |

### 16.6 结论与提交

- 结论：T07 两项硬性复核发现均已修复并有自动化回归测试（安装期定义契约拒绝且不替换现有包；含空格路径脱敏）；启动/重建期坏定义与 service 冲突按包降级为 `invalid_package` 且不阻断启动；判断项按 ticket 处理（测试 helper 已上移复用，无保留项）；观察项已文档化；范围、安全与最小披露约束满足。未改 `vendor/**`、`packages/**`、`scripts/release.*`，未新增依赖，未触碰 `tmp/acceptance`、`data/default`。
- 计数同步：当前基线 `npm test` 93 项、`ui-check` 20 组、脱敏截图 10 张、`check-docs` 39 个 Markdown，已同步到 `README.md`、`AGENTS.md`、`docs/runbook.md`、`docs/technical-design.md`、`docs/core-chain-checklist.md` 与本记录 §1/§2.2；T06 时点 89/89、38、20 组、10 张保留在 §15 与 T06 小节，不篡改历史。
- 提交：`fb594cc`（硬性修复与回归测试）、`9e71686`（判断项清理）、本记录与文档同步提交见 `git log`；由 merger 合并并关闭 T07 ticket；本记录不修改 ticket 的 `Status`/`Resolution`。
- 合并后收口：T07 合并后由 lead 在主工作区集成分支（`feature/provider-package-export`，HEAD `251b85a`）复跑 `npm run verify`：**93/93 测试、39 个 Markdown、独立验收环境、UI 20 组全部通过**（Linux 6.6.114.1-microsoft-standard-WSL2 x86_64，Node v24.22.1）；随后清理 T01–T07 的 worktree 与 ticket 分支，工作区干净。
