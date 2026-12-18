# T07 控制台收尾

> Status: resolved
> Slice: 控制台
> Blocked by: T04、T05、T06
> Write scope: `public/**`、`scripts/ui-check.mjs`、`docs/acceptance/ui/**`（脱敏截图存档；不出现 Token/凭据）、`docs/core-chain-checklist.md`（UI 证据补充）、`.scratch` 记录。不修改 `vendor/**`、`src/app.js` 访问路由契约；如需小改控制面适配须说明。

## 目标

按功能清单收敛控制台页面与入口，完成 Agent 接入页、页面/入口白名单、无死链与无头 UI 检查，并对关键页面留存脱敏截图；保证 UI 与 runtime 原生 4 工具、接入体验与包管理一致。

## 输入与上下文

- [功能设计](../../../docs/functional-design.md) 2.4、5；[技术设计](../../../docs/technical-design.md) 4.5；[实施计划](../../../docs/implementation-plan.md) T7；[连接器接入标准](../../../docs/connector-onboarding-standard.md)；[T05 checklist](../../../docs/core-chain-checklist.md)；[T05 ticket](05-onboarding-usability.md)、[T06 ticket](06-packages-manual-distribution.md)。
- T05 已修复接入表单/校验/OAuth/扫码/自定义 MCP/动作调试的大部分可用性缺口，并扩展 `scripts/ui-check.mjs`。T07 做最终收口、Agent 页与页面/入口一致性、截图与 UI 回归。
- UI 检查环境：`node scripts/ui-check.mjs`（`data/acceptance-ui`、端口 4516，假禅道/假 MCP；不触碰 `tmp/acceptance` 人工验收环境）。Node 用 `.tools/node24/bin/node`。

## 必须交付

1. **页面与入口收敛**：
   - 仅保留三页：连接器（列表/搜索/状态筛选 → 详情/接入/动作调试/Provider 包管理）、Agent 接入、设置（本地极简：版本/数据目录/公开地址/Token/备份恢复/重置/最小日志）；不引入超范围入口或空入口。
   - 连接器页入口：添加远端 MCP、安装 Provider 包、详情接入、动作调试、包启停/卸载；Provider 包管理与包状态（已安装/内置可选/已禁用/版本/来源）可达且清晰。
   - 核对所有按钮/链接/导航/hash 路由可到达、返回/刷新不丢状态；无死链；坏数据/404/401/500 显示合理错误态而非白屏。
2. **Agent 接入页**：
   - MCP/HTTP/OpenAPI 地址显示正确且与 edge 实际暴露一致；OpenAPI 链接可打开（新标签页）。
   - Token 查看/复制/轮换（轮换后当前会话更新并可继续使用；旧 Token 失效提示）。
   - 客户端配置片段（MCP 配置）与实际参数一致：仅需 MCP URL + `Authorization: Bearer <token>`；不包含不存在参数。
   - 4 工具说明与 `/mcp/tools`/`tools/list` 一致：`list_apps`、`search_actions`、`get_action_guide`、`execute_action`；说明发现顺序与单连接默认行为；空态/加载失败态清晰。
   - 不泄露 Token 到非预期位置（输入框默认 password；截图不暴露 Token）。
3. **UI 无头检查与截图**：
   - 扩展/稳定 `scripts/ui-check.mjs`：覆盖三页主路径；安装内置包（hackernews）、详情/官网/帮助/字段链接、凭据校验成功与失败（假禅道）、OAuth 表单/授权入口（github 假 client）、自定义 MCP 添加/同步/失败保留/删除（假 MCP 服务）、企业微信扫码入口与回退提示、动作指南（`/api/actions/:id/agent.md`）与真实调试（`/v1/actions/:id`）、包启停/卸载、连接启停/删除、Agent 页配置片段与 4 工具、Token 轮换、设置/备份/重置、无 console/pageerror、无死链/空入口。保留隔离数据目录与清理；Chrome/Playwright 缺失时明确跳过。
   - 失败时输出可诊断摘要（不打印 Token/凭据/响应正文）。
   - 截图存档：对关键页面（连接器列表、Provider 详情/接入、Agent 接入页隐藏 Token 或脱敏、动作调试、设置）生成脱敏 PNG 到 `docs/acceptance/ui/`（或说明存放位置并在 checklist/验收记录引用）；不得包含 Token、凭据、真实请求响应正文。若截图不宜入库，改为存 `tmp/` 并在最终验收记录中说明取舍——默认入库 `docs/acceptance/ui/`。
4. **回归与文档**：
   - `node scripts/ui-check.mjs`、`npm test`、`npm run verify` 在 Node 24 下通过；更新 `docs/core-chain-checklist.md` 的 UI 证据；`.scratch` ticket 记录结果。
   - 不改动目标文档中的产品行为；如 UI 行为与目标文档不一致，以文档为准修复。

## 验收

- 页面/入口与功能清单一致；Agent 接入页配置片段/工具说明与实际 `tools/list`、`/mcp/tools` 一致；无死链或空入口。
- 无头 UI 检查覆盖主路径并稳定通过；截图脱敏存档；无 console/pageerror。
- `npm run verify` 通过（或明确记录未运行原因）；checklist 更新。

## Resolution

- 状态：已实现并验证（2026-12-18，Asia/Shanghai；Node v24.22.1、npm 11.19.1）。
- 提交：实现与截图、checklist `011a98c`（`T07：收敛控制台路由与设置 Token，补齐 19 组 UI 检查与脱敏截图`）；本 ticket 关闭记录单独提交；未 push。
- 分支/worktree：`ticket/T07-console` / `.worktrees/T07`（基于 `feature/minimal-runtime-v2` 的 `d67e12e`）。
- 集成分支：`git merge feature/minimal-runtime-v2 --no-edit` 为 `Already up to date`（集成分支仍为 `d67e12e`，无新提交/冲突）；`feature/minimal-runtime-v2` 是 HEAD 祖先，`ticket/T07-console` 已包含集成分支最新提交，待 lead 合并。
- 写作用域：`public/app.js`、`scripts/ui-check.mjs`、`docs/acceptance/ui/**`、`docs/core-chain-checklist.md`、本 ticket。未修改 `src/app.js`、`src/connector-service.js`、`src/backup-service.js`、`src/settings.js`、`vendor/**`、`packages/**`、其它目标文档；未触碰 `tmp/acceptance`。

### 门禁命令与结果

- `npm install --no-audit --no-fund`：通过（未新增依赖）。
- `npm test`：**57/57 通过**（Node 24，`--test-concurrency=1`；T07 为控制台/UI 收尾，未新增后端测试）。
- `node scripts/ui-check.mjs`：**19 组通过**；无 pageerror / JS console 错误；仅 14 条预期失败请求的浏览器资源日志被过滤；`data/acceptance-ui` 隔离并清理。
- `UI_SCREENSHOT_DIR=docs/acceptance/ui node scripts/ui-check.mjs`：19 组通过并生成 8 张脱敏 PNG（约 91–221KB，单张 < 500KB）；入档前逐张 `read_image` 人工复核。
- `npm run verify`：通过（57 项测试 + 文档/ticket 检查 25 个 Markdown + 独立验收环境 `data/acceptance` + 19 组 UI 无头检查）；`011a98c` 提交前执行，`Already up to date` 合并后与 ticket 关闭记录提交后复跑保持通过。
- `node scripts/check-docs.mjs`：通过（25 个 Markdown，含本 ticket 与截图 README 链接）。

### 改动概览

- **`public/app.js`（控制台收敛）**：
  - hash 路由：`#/connectors?q=&status=`、`#/connectors/:service?tab=actions|logs`、`#/agent`、`#/settings`；列表搜索/筛选写回 hash，详情页签与 active 状态同步；刷新/深链/详情返回/浏览器前进后退保留状态；未知路由与未知详情回退列表；畸形 percent-encoding 安全回退。
  - 错误/加载态：路由切换显示“加载中…”；整页 500/坏数据展示 `#page-error` + 重试；详情页签加载失败在内容区展示 `#detail-error` + 重试（不再产生未处理记录）；日志页签错误隔离；Agent 核心信息/工具清单失败与空态、重试。
  - 设置页：补齐“运行时 Token”面板（仅遮蔽值 `ac_••••…` + 复制 + 轮换 + Agent 接入页入口），对齐功能设计 2.4 / 技术设计 4.5；轮换后旧 Token 立即失效；备份/恢复与重置后清理相关前端状态；重置清空包/连接/日志并生成新 Token。
  - Agent 页：OpenAPI 链接改为 `publicOrigin` 绝对地址；配置片段严格为 `url` + `Authorization: Bearer <token>`；`/api/status`、`/api/agent/token` 形状校验；Token 默认 password；登录成功后清空登录 Token 输入框，避免隐藏 DOM 残留 Token。
  - 包管理：列表卡片/详情/安装弹窗的包状态、版本、来源、启停、卸载入口复核；卸载/删除后回到列表并清理筛选状态。
- **`scripts/ui-check.mjs`**：由 17 组扩展为 19 组，并在原组内补强断言；支持 `UI_SCREENSHOT_DIR` 显式截图、脱敏扫描与单张 500KB 上限；`checkLinks` 校验站内绝对/相对/hash 链接；失败摘要不打印 Token/凭据/响应正文。
- **`docs/acceptance/ui/`**：8 张脱敏 PNG + README（内容、脱敏、重新生成命令、边界说明）；`docs/core-chain-checklist.md` 新增第 5 节（页面/入口、19 组 UI 清单、截图、偏差），保留 T05 内容与第 4 节人工验证项，T07/T08 收尾拆分为第 6 节。

### UI 覆盖清单（19 组）

1. 登录、错误 Token 提示、三页导航白名单、登录 password、连接器空态/入口
2. 未知详情/未知路由的 404 回退
3. Hacker News 安装、官网、no-auth 免凭据、动作搜索空态、包启停保留连接、链接可点、包版本/来源断言
4. 禅道字段引导、凭据校验成功与已校验标记、包版本/来源可见
5. 凭据校验失败提示脱敏且保留旧连接
6. 动作真实执行成功/无效输入/上游失败/未知动作提示脱敏、输入示例与 schema、指南、无审计 ID、搜索空态、执行前调试弹窗截图
7. 连接删除/重建、禁用包保留连接、卸载包删除连接
8. OAuth 表单展示描述/帮助/注册步骤/回调/缺失配置/授权选项，保存与授权入口可达
9. GitHub 鉴权方式切换、字段引导、OAuth 缺失配置/配置保存/授权入口与选项、OAuth 引导截图
10. 企业微信扫码入口、本地二维码、有效期/过期/失败回退与成功提示、Secret 不出现、字段链接可点
11. 企业微信 MCP 帮助与单 MCP URL 字段，且不混用扫码入口
12. 自定义 MCP（no-auth）添加、改名、同步失败保留工具、启停与删除入口
13. 自定义 MCP（headers）保存/未验证标记/同步带 Header/禁用保留连接/删除清理
14. 自定义 MCP（OAuth2）自动发现失败提示、手动端点创建、配置回显与授权入口
15. Agent 页端点/OpenAPI 新窗口实际打开、配置片段仅 URL+Token（JSON 结构断言）、4 工具与 `/mcp/tools` 及真实 `tools/list` 的 title/description/顺序一致、`initialize` 默认连接、发现顺序、失败/空态/重试、Token 查看/复制/轮换与旧 Token 失效（控制面/Agent 入口均 401）、地址栏无 Token
16. 设置页版本/数据目录/公开地址、运行时 Token 遮蔽/复制/轮换与旧 Token 失效、设置页 HTML/日志无完整 Token、备份→删除测试包→恢复状态还原、重置入口、日志脱敏与无死链
17. 401 后回到登录页并可用当前 Token 继续使用
18. **新增**：三页导航/刷新、hash 深链（详情/页签/筛选）、详情页签 active 与 `?tab=`、列表搜索/筛选刷新与详情返回/浏览器前进后退恢复、畸形 hash、坏数据与 500 错误态/重试、日志页签错误与重试、列表加载态
19. **新增**：重置全部本地状态——确认文本 `RESET` 禁用/启用/取消、旧 Token 对控制面/`/mcp/tools`/`/v1/health` 均 401、新 Token 生效、连接器空态与筛选计数归零、Agent 页新 Token/新配置、刷新后保持新 Token 登录、日志不含旧 Token/凭据/旧事件

### 截图位置与脱敏说明

- 位置：[docs/acceptance/ui/](../../../docs/acceptance/ui/README.md)（8 张：`01-connectors-list.png`、`02-packages-modal.png`、`03-connector-detail-zentao.png`、`04-github-oauth-onboarding.png`、`05-action-debug.png`、`06-action-guide.png`、`07-agent-access.png`、`08-settings.png`；每张内容、脱敏、重新生成命令见 README）。
- 生成方式：`UI_SCREENSHOT_DIR=docs/acceptance/ui node scripts/ui-check.mjs`；普通 `node scripts/ui-check.mjs` / `npm run verify` 不写本目录（只生成被忽略的 `data/acceptance-ui-result.png`）。
- 脱敏处理：截图前清空 toast；假禅道/假 MCP LAN 地址替换为 `http://zentao.example.test` / `http://mcp.example.test/mcp`；动作调试/指南在执行前截图，结果区若存在替换为 `[响应正文已脱敏]`；Agent 页 Token 输入切为密码+占位点、配置片段 Token 替换为 `<RUNTIME_TOKEN>`；扫描可见/隐藏文本、输入值、地址栏与标题中的全部运行时 Token、旧 Token 与假凭据（命中即中止）；单张 > 500KB 中止。
- 人工复核：8 张均 < 300KB；已逐张 `read_image` 查看，未发现 Token、凭据、假 Token/密钥、假服务地址（已替换）、请求/响应正文；设置页最小日志为脱敏元数据（含 OAuth fixture Provider 名，属自动化环境事实）；截图中的 `http://127.0.0.1:4516` 与 `data/acceptance-ui` 仅为验收环境证据。

### 偏差与未验证项

- **未改后端/Provider**：T07 仅改控制台与 UI 检查、截图/文档；`src/app.js`、`src/connector-service.js`、`vendor/**`、`packages/**` 未改；`npm test` 保持 57/57（未新增后端测试）。
- **设置页 Token 形态**：为兼顾“设置页含 Token”（功能设计 2.4、技术设计 4.5）与最小披露，设置页只展示遮蔽值并提供复制/轮换/跳转 Agent 页；完整 Token 仍在 Agent 页输入框（默认 password）与 MCP 配置片段中展示。该取舍记录于 checklist 第 5.4 节，T08 同步文档时保持目标描述一致即可。
- **OpenAPI 链接**：由相对 `/openapi.json` 改为 `publicOrigin` 绝对地址，使显示文本、公开地址与打开目标一致；`/openapi.json` 仍为公开文档，新标签页实际打开验证通过。
- **截图环境**：自动化隔离环境（假禅道 REST、假远端 MCP、浏览器层模拟扫码、`data/acceptance-ui`）；设置页日志含 `oauth_probe` fixture 名；不冒充真实环境。真实 GitHub OAuth、真实企业微信（扫码、MCP URL）、真实禅道 21.7.9、真实外部 MCP 仍为人工验证项（checklist 第 4 节，未验证）。
- **T05 遗留**：`credentialValidation` 文档表述同步仍由 T08 处理；checklist 中 T05 证据与第 4 节人工验证项保持未变。
- **未验证/未覆盖**：未做真实浏览器人工交互验收（仅有 Playwright 无头检查与截图人工目检）；未验证非 Chromium 浏览器、移动端窄屏布局与真实外网 OAuth/扫码。
