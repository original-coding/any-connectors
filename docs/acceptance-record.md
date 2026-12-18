# 验收记录

> T08 验收收口：环境、命令与真实结果、原生基线对照、接入 7 环节/Provider 包/控制台/安全范围核对、体积与依赖、证据链接、人工验证项与独立复核状态。
> 本记录只写环境、端口、数据目录、命令与脱敏结果；**不包含 Token、凭据或请求/响应正文**。逐项实现证据见 [core-chain-checklist.md](core-chain-checklist.md)；原生基线与清理事实见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md) 与 [baseline-comparison.md](../.scratch/minimal-runtime/baseline-comparison.md)。

## 1. 环境

| 项 | 值 |
| --- | --- |
| 日期 | 2026-12-18（Asia/Shanghai） |
| 系统 | Linux 6.6.87.2-microsoft-standard-WSL2 x86_64（WSL2） |
| Node / npm | v24.22.1 / 11.19.1（`/home/lightning/work/any-connectors/.tools/node24/bin`） |
| 集成分支 | `feature/minimal-runtime-v2`；T08 起始提交 `c5f30e2`（含 T01–T07） |
| T08 分支 / worktree | `ticket/T08-acceptance` / `.worktrees/T08`；实现提交 `3fd6954`（基线脚本修复 + vendored runtime 清理 + `UPSTREAM.md`）；文档与验收记录提交及集成分支合并结果见 [T08 ticket Resolution](../.scratch/minimal-runtime/issues/08-acceptance-docs.md) |
| 自动化环境 | `data/acceptance`（端口 4515）、`data/acceptance-ui`（端口 4516）、`mkdtemp` 临时目录；不触碰 `data/default` 与 `tmp/acceptance` |
| 人工验收环境 | `tmp/acceptance`（端口 4320）**未触碰**：T08 前后对其顶层与二级路径的 mtime/size 清单指纹一致（`6caad09b…`）；未 `deploy`/`start`/`stop`/`reset` |
| 假服务 | 假禅道 REST（LAN、假 Token）、假远端 MCP（Streamable HTTP、可切换 `tools/list` 失败）、浏览器层模拟企业微信扫码响应、假 GitHub OAuth 配置与验收 fixture Provider |
| 证据入口 | 本记录、[core-chain-checklist.md](core-chain-checklist.md)、[UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)、[native-baseline-1.12.1.json](../test/fixtures/native-baseline-1.12.1.json)、[acceptance/ui/](acceptance/ui/README.md)、[T01–T08 tickets](../.scratch/minimal-runtime/issues/) |

## 2. 命令与结果

所有命令在 `.worktrees/T08` 根执行，Node v24.22.1；结果均为 T08 收口时实际运行（未伪造）。

| 命令 | 结果 |
| --- | --- |
| `npm install --no-audit --no-fund` | 通过：依赖经 `file:vendor/open-connector` 链接；`postinstall` 裁剪幂等（移除 0 个 Provider/0 个 catalog）；清理移除 `pg` 后卸载 14 个 PostgreSQL 相关包，`node_modules` 92 包（`measure-runtime` 口径） |
| `npm test` | **57/57 通过**，0 失败、0 跳过（`--test-concurrency=1`，约 8.4s）。覆盖真实 MCP 客户端端到端、`/v1` 等价、鉴权/越界/单连接/无审计、OpenAPI 23 路径、Provider 包、禅道假 REST、企业微信扫码、生命周期/备份恢复与组成契约 |
| `ANY_CONNECTORS_NETWORK_TESTS=1 npm test` | **57/57 通过**；`test/agent.test.js` 的真实 Hacker News 外网动作（`hackernews.get_item`）实际执行且通过，输出无“跳过 Hacker News 外网执行”诊断（外网可用，非跳过/非伪造） |
| `node scripts/check-docs.mjs` | 通过：扫描 **26** 个 Markdown（含 `.scratch` 与新增验收记录/文档），无断链 |
| `node scripts/acceptance.mjs` | 通过：独立端口 4515 / `data/acceptance`；覆盖健康检查、公开 `/openapi.json`、管理/Agent 鉴权、Provider 包安装、`/v1` 搜索、OpenAPI 控制面路径、`/mcp/tools`、MCP 4 工具及 `list_apps`/`search_actions`、`/api/runs` 404；输出脱敏，结束后清理 |
| `node scripts/ui-check.mjs` | **19 组通过**；无 pageerror / JS console 错误；忽略 14 条预期失败请求的浏览器资源日志；`data/acceptance-ui` 隔离并清理；普通模式不写 `docs/acceptance/ui/`，运行后无新增未提交差异 |
| `UI_SCREENSHOT_DIR=docs/acceptance/ui node scripts/ui-check.mjs` | T07 已执行并生成 8 张脱敏 PNG（约 91–221KB，单张 < 500KB），逐张人工查看；截图与说明见 [acceptance/ui/](acceptance/ui/README.md)。T08 未重拍，普通复跑不覆盖 |
| `npm run verify` | 通过：57 项测试 + 文档/ticket 链接检查 + 独立验收环境 `data/acceptance` + UI 19 组无头检查全链路 |
| `npm run test:ui` | 与 `node scripts/ui-check.mjs` 相同，**19 组通过** |
| `node scripts/baseline.mjs` | **exit 0**：首次在 `tmp/baseline/native/package/` 安装完整上游依赖（约 131M，需网络）；之后重新解包复用（约 1.6s）。输出 58 条 OpenAPI 路径、5 个 MCP 工具、94 次调用；fixture SHA-256 保持 `ac20e99e8e9ec3347b56d65edac464853d2bc4e4d41b29c64f4b57d216ce21e4` 未变 |
| `node scripts/measure-runtime.mjs` | 通过：vendor 1,826,284 bytes（1.74 MiB）/ 361 文件 / 11 直接依赖；`packages/` 18,223 bytes / 7 文件；`node_modules` 92 包 / 29,639,067 bytes（28.3 MiB）；启动 `startMs` 16、RSS 78.5 → 84.6 → 91.4MB、4 Provider / 217 动作 |
| 仓库核对 | `git status` 干净（提交后）；无 `tmp/`、凭据、调试文件入库；`tmp/acceptance` 未触碰；`docs` 无断链 |

### 2.1 基线脚本复现说明

- 失败现象（T08 起始）：T03 精简根依赖后，`node scripts/baseline.mjs` 解出的原生 1.12.1 包缺少完整上游依赖（如 `@hono/node-server`），报 `Cannot find package '@hono/node-server' imported from .../tmp/baseline/native/package/src/server/oauth/routes.js`。
- 修复：`scripts/baseline.mjs` 在 `tmp/baseline/native/package/` 内按上游 `package.json` 检测并安装缺失依赖（`npm install --omit=dev --ignore-scripts --no-audit --no-fund --prefer-offline`；可写 cache 默认仓库 `tmp/npm-cache`；重新解包时暂存并复用已装 `node_modules`；校验直接依赖与隐藏锁文件；网络不可用/安装失败给出含 npm 退出码、cache 目录与手动命令的清晰错误）。
- 结果：Node 24 下 `node scripts/baseline.mjs` exit 0；重跑复用依赖；fixture 字节未变（见上表与 [baseline-comparison.md](../.scratch/minimal-runtime/baseline-comparison.md) §1）。
- 注意：原生包完整依赖仅存在于 `tmp/baseline/native/package/node_modules`（被忽略、按需安装），**不属于**交付运行时依赖；交付运行时仅 3 个直接依赖 + vendor 11 个声明依赖。

## 3. 原生基线对照摘要

基线锚点：[native-baseline-1.12.1.json](../test/fixtures/native-baseline-1.12.1.json)（上游 `@oomol-lab/open-connector@1.12.1`，tarball SHA-256 `265c43d2…`；58 条 OpenAPI 路径、5 个 MCP 工具、94 次脱敏调用）。完整逐项对照见 [baseline-comparison.md](../.scratch/minimal-runtime/baseline-comparison.md) 与 [openconnector.md](reference/openconnector.md)。

| 对照项 | 原生 1.12.1 | 目标运行时（T01–T08） | 核对结果 |
| --- | --- | --- | --- |
| MCP 工具 | 5 个（含 `list_connections`）；`resources` capability | 恰 4 个：`list_apps`、`search_actions`、`get_action_guide`、`execute_action`；无 `resources`/`prompts`；instructions 改写为 4 工具/单连接/无策略 | `test/runtime-composition.test.js`、`test/mcp-client.test.js`、`test/agent.test.js` 与真实 `initialize`/`tools/list` 对照通过 |
| OpenAPI 路径 | 58 条（含 runs/files/triggers/proxy/多连接/OAuth AS 等） | 23 条目标路径（providers/actions/connections/oauth configs+authorizations/custom-mcp/mcp/tools/health）；`/openapi.json` 公开发现（边缘注入 Token）；`/v1/health` 需 Token | `test/runtime-composition.test.js`、`test/agent.test.js` 与 `scripts/acceptance.mjs` 断言路径集合、禁用词与鉴权 |
| 审计/多连接 | `executionId`/`auditPersisted`/`connection` 元数据；`runs` 写入；命名连接 | 成功 `meta:{}`、失败 `meta:{actionId}`；无 execution/audit/connection 元数据；`runs` 0 行；`/api/runs` 404；只接受默认连接（非默认 400 `unsupported_connection_name`） | `test/mcp-client.test.js`、`test/onboarding.test.js`、`test/agent.test.js` 通过 |
| Guide schema | `capability` 含 `policy`、无 `inputSchema`/`outputSchema`；markdown 无输出 schema | `capability` 去 `policy`、增 `inputSchema`/`outputSchema`；markdown 含 `## Input Schema` / `## Output Schema`；MCP 与 HTTP `agent.md` 除 Execute 传输示例外同源 | `test/mcp-client.test.js`、`test/onboarding.test.js` 通过 |
| 鉴权 | admin/runtime 双 Token；`/v1/health` 401 无 Token；`/openapi.json` 非公开 | 单一本地 Token；公开仅 `/health`、静态控制台、`/oauth/callback*`、`/openapi.json`（边缘注入 Token）；`/v1/health`、`/mcp*`、`/api/*` 需 Token；401 形状对齐原生 | `test/agent.test.js`、`test/mcp-client.test.js`、`test/lifecycle.test.js`、`test/runtime-composition.test.js` 通过 |
| 动作结果/错误 | `ok`/`data`/`nextCursor` 与错误码沿用；执行带审计元数据 | 结果/错误码沿用（`unknown_action`、`invalid_input` + `details`、`authorization_failed` 等）；无审计元数据；提示脱敏 | 真实 MCP 客户端与 `/v1` 等价测试通过 |

结论：除目标适配（4 工具、23 路径、单 Token/单连接、无审计/resources/transit/触发器/市场/代理/入站 OAuth AS/PostgreSQL、guide 完整 schema、`/openapi.json` 公开发现）外，未发现意外偏差；Provider 文件与上游逐字节一致。

## 4. 接入 7 环节、Provider 包、控制台与安全范围核对

### 4.1 接入 7 环节

逐项目标/实现/证据/状态见 [core-chain-checklist.md](core-chain-checklist.md) 第 1 节。自动化可覆盖部分**全部通过**：

1. 选择连接器（目录/详情/官网/分类/动作数）— 通过；
2. 获取接入信息（setup 字段/帮助/回调/缺失配置/OAuth 表单）— 通过；
3. 完成接入（凭据校验成功/失败保留旧连接、OAuth 配置与授权、自定义 MCP、扫码、no-auth）— 通过（假服务）；
4. 确认连接与动作（状态/已校验/未验证/启停/删除/调试/指南）— 通过；
5. Agent 接入（MCP 地址+Token、4 工具、端点/配置片段/Token 轮换）— 通过；
6. 找到连接器与工具（`list_apps` → `search_actions`）— 通过；
7. 取说明并调用（guide 完整 schema → execute 成功/失败、无凭据泄露）— 通过。

### 4.2 Provider 包与人工分发

- 内置可选包 `github`、`hackernews`、`wecom_bot`、`wecom_mcp` 与 `zentao` 包；内置/本机目录/zip 安装、重复安装更新、启停、卸载、包自带 `node_modules`、安装/启停/卸载后重建 runtime、未在 KEEP 的 Provider 不可安装、入口加载失败不替换现有包 — `test/package.test.js` 9 项与 `test/provider-list.test.js` 6 项通过。
- 裁剪/清单/校验和一致：`KEEP`、`packages/*`、vendor 目录/catalog/registry、`UPSTREAM.md` SHA-256 双向一致；`scripts/prune-runtime.mjs` 幂等；KEEP Provider 文件与上游逐字节一致。
- 禅道：只读 10 动作、URL + 手动 Token、校验器、假 REST 执行与错误脱敏、校验失败保留旧连接 — `test/zentao.test.js` 3 项通过。
- 企业微信扫码：本地二维码、5 分钟有效、一次性读取、服务端保存走 runtime 校验器、Secret 不出服务端/日志、失败/过期手动回退、`wecom_bot` 与 `wecom_mcp` 不混用 — `test/wecom-scan.test.js` 7 项通过；UI 组 10/11 通过。
- 自定义远端 MCP：no-auth/headers/手动 OAuth、新增/改名/同步失败保留工具/启停/删除、自动发现失败脱敏 — `test/mcp.test.js`、`test/onboarding.test.js`、UI 组 12–14 通过（假 MCP；SSE/真实公网为人工项）。

### 4.3 控制台

- 三页（连接器、Agent 接入、设置）与入口白名单；hash 路由/深链/刷新/返回；错误/空态/加载态；Provider 包管理；接入表单；动作调试与指南；Agent 页 4 工具/配置片段/Token；设置页遮蔽 Token/备份恢复/重置/日志脱敏 — `node scripts/ui-check.mjs` **19 组通过**；脱敏截图 8 张 + README 已入档（[acceptance/ui/](acceptance/ui/README.md)）。
- 页面对接的接口全部真实存在：`/api/actions/:id/agent.md`、`POST /v1/actions/:id`、`/api/packages*`、`/api/custom-mcp*`、`/mcp/tools`、`/openapi.json` 等；无死链/空入口（`checkLinks`）。

### 4.4 安全与范围核对

- **单 Token**：管理面与 Agent 共用；无/错 Token 401 与形状断言；轮换/恢复/重置后旧 Token 对 `/api/*`、`/mcp/tools`、`/v1/health` 立即 401（`test/lifecycle.test.js`、UI 组 15/16/17/19）。
- **单连接**：`PUT /api/connectors/:service/connection`、`/v1/actions/:id`、`/api/actions/:id/agent.md` 对非默认连接名/别名/查询/头返回 400 `unsupported_connection_name`；默认连接成功（`test/runtime-composition.test.js`、`test/agent.test.js`）。
- **无审计/无 runs**：`meta` 无 `executionId`/`auditPersisted`；`/api/runs` 404；SQLite `runs` 计数 0（`test/runtime-composition.test.js`、`test/mcp-client.test.js`、`scripts/acceptance.mjs`）。
- **凭据与日志**：凭据不回显/不写日志/不进入备份文件名；错误与验收输出脱敏（`test/lifecycle.test.js`、`test/onboarding.test.js`、`test/zentao.test.js`、UI 脱敏断言）。
- **越界与旧接口**：`/docs`、`/.well-known/oauth-*`、`/oauth/mcp*`、`/oauth/jwks`、`/v1/proxy/*`、`/v1/apps*`、`/v1/connections*`、`/v1/providers/*/trigger-*`、`/api/runs*`、`/api/files*`、`/api/trigger-*`、`/api/marketplace*`、`/api/oauth-clients*`、`/api/runtime-tokens*`、`/api/runtime-policy*`、`/api/scopes*`、`/api/actions/:id/execute`、`/v1/actions/:id/guide` 等带 Token 404、未授权 401；静态资源路径穿越/非法文件名拒绝（`test/agent.test.js`、`test/runtime-composition.test.js`）。
- **范围 grep（T08 核对）**：`list_connectors` 仅出现在基线 fixture/参考对照语境（目标源码/产品文档无）；`src/mcp.js`、`src/agent-service.js`、`AGENT_TOOLS` 在 `src/` 不存在，目标文档不再引用；目标文档无 `/v1/actions/:id/guide`、`/api/actions/:id/execute` 等旧路由（仅测试的负向断言保留）；`/v1`、`/mcp`、`/openapi.json` 只由 runtime 原生实现提供。
- **范围 grep（旧接口）**：`git grep -n "list_connectors"` 非基线与参考对照为 0；`src/` 无自写 MCP/Agent 访问层与自写动作执行/指南路由。
- **仓库与许可**：`LICENSE`、`vendor/open-connector/{LICENSE.txt,LICENSE-APACHE-2.0.txt,NOTICE.md}` 保留；`vendor/open-connector/UPSTREAM.md` 修改记录、清理结论、校验和完整；无 `tmp/`、`data/`、凭据或调试文件入库（`.gitignore` + `git status` 核对）；`git status` 干净（提交后）；T01–T08 tickets 均 `Status: resolved`（T08 收口提交后）。
- **Provider 校验和**：KEEP Provider 44 个文件（40 源码 + 4 catalog）与上游 1.12.1 逐字节一致；`test/provider-list.test.js` 校验通过；T08 未改写任何 Provider 文件。

## 5. 体积与依赖

实测：Node v24.22.1、npm 11.19.1，2026-12-18；`node scripts/measure-runtime.mjs`。完整复现与清理结论见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)。

| 项 | T08 实测 | 对比 |
| --- | --- | --- |
| `vendor/open-connector/` | 1,826,284 bytes（1.74 MiB）、361 文件（163 `.js` + 163 `.d.ts` + 29 资产 + 6 JSON）、`du -sh` 约 2.9M | 完整上游 175M / 9,949 文件；T02 裁剪后 568 文件 / 3.10M；T08 清理移除 207 文件（96 个未引用模块的 192 个 `.js`/`.d.ts` + 15 个 PostgreSQL 迁移） |
| KEEP Provider / catalog / 迁移 | 源码 40 文件、catalog 4 文件、SQLite 迁移 24 文件 | Provider 与上游逐字节一致；PostgreSQL 迁移移除 |
| `packages/` | 18,223 bytes（0.02 MiB）、7 文件 | 5 个 `connector.json` + 禅道入口/Provider |
| 根直接依赖 | 3 个：`@oomol-lab/open-connector`（`file:vendor`）、`fflate`、`qrcode-svg`；devDependencies 含 `@modelcontextprotocol/client` | 未新增运行时依赖 |
| vendor 直接依赖 | 11 个 | T03 12 个（含 `pg`）；T08 移除 PostgreSQL 可选后端与 `pg` |
| `node_modules` | 92 包（含传递依赖）、29,639,067 bytes（28.3 MiB）、`du -sh` 40M | 366 包 / 78.0 MiB → 106 包 / 28.7 MiB → 92 包 / 28.3 MiB |
| 启动（默认 4 Provider） | `startMs` 16；RSS 78.5 → 84.6 → 91.4MB；4 Provider；217 动作（GitHub 147、Hacker News 14、企业微信机器人 54、企业微信 MCP 2） | 单次实测，随负载波动 |
| 原生基线隔离依赖 | 位于 `tmp/baseline/native/package/node_modules`（约 131M，首次需网络） | 被忽略的临时目录，不属于交付运行时 |

T08 清理要点：删除未引用目标外路由/能力模块（路由、OAuth AS、proxy、files、event-verification、cloudflare、marketplace、saas、mail、triggers 实现、未用 core/providers 模块等）；移除 `action-contracts.generated`（552KB 全量 Provider 动作名声明）与 PostgreSQL 后端/`pg`；保留 KEEP Provider、`triggers/common/*` 与签名依赖、SQLite 完整迁移与 store 类、17 个类型声明模块（不加载、不挂载）；`npm test`、Provider 校验和、裁剪幂等与基线 fixture 均未受影响。详见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md) 的修改记录与“T08 清理结论”。

## 6. 证据链接

- 逐项清单与人工验证步骤：[core-chain-checklist.md](core-chain-checklist.md)
- vendored 来源/校验和/修改记录/清理结论/体积复测：[UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)
- 原生基线与 5→4 工具/23 路径对照：[baseline-comparison.md](../.scratch/minimal-runtime/baseline-comparison.md)、fixture [native-baseline-1.12.1.json](../test/fixtures/native-baseline-1.12.1.json)、脚本 [baseline.mjs](../scripts/baseline.mjs)
- UI 检查与脱敏截图：[acceptance/ui/README.md](acceptance/ui/README.md)（8 张 PNG）
- 上游事实与目标适配：[reference/openconnector.md](reference/openconnector.md)
- 任务记录：[T01](../.scratch/minimal-runtime/issues/01-baseline-comparison.md) … [T08](../.scratch/minimal-runtime/issues/08-acceptance-docs.md)
- 验收脚本：[acceptance.mjs](../scripts/acceptance.mjs)、[ui-check.mjs](../scripts/ui-check.mjs)、[verify.mjs](../scripts/verify.mjs)、[measure-runtime.mjs](../scripts/measure-runtime.mjs)、[check-docs.mjs](../scripts/check-docs.mjs)

## 7. 人工验证项（真实环境，未验证）

以下项需真实外部环境与凭据，T08 **未执行**，状态均为**未验证**；自动化仅用假服务/假配置，不冒充真实结果。步骤与通过标准同 [core-chain-checklist.md](core-chain-checklist.md) 第 4 节。

| 项 | 验证步骤 | 通过标准 | 状态 |
| --- | --- | --- | --- |
| 真实 GitHub OAuth | 创建 GitHub OAuth App 并登记 `${publicOrigin}/oauth/callback`；控制台保存 clientId/clientSecret（可勾选授权选项）→ 发起授权 → 在 GitHub 完成授权 → 回到控制台刷新状态 → 执行 `github.get_current_user` | 授权页可打开、回调完成、连接显示“OAuth 已授权”、动作执行成功；clientSecret 不回显 | 未验证（需外网与真实 GitHub OAuth App） |
| 真实企业微信机器人扫码 | `wecom_bot` 详情“生成二维码”→ 企业微信扫码创建/绑定 API 模式智能机器人 → 验证过期/失败时手动填写 Bot ID+Secret | 本地二维码 5 分钟内有效；扫码成功自动保存连接；浏览器/日志无 Secret；失败/过期可切手动填写 | 未验证（需真实企业微信与企业） |
| 真实企业微信 MCP URL | `wecom_mcp` 详情粘贴真实 `qyapi.weixin.qq.com` 私密 MCP URL 保存 → 调试 `list_tools`/`call_tool` | 校验器通过、工具发现与调用成功；URL 不回显；与 `wecom_bot` 扫码不混用 | 未验证（需真实企业微信权限与 MCP URL） |
| 真实禅道 21.7.9 | `zentao` 详情填写真实 URL 与手动 Token，保存并逐个调试 10 个只读动作；验证错误/过期 Token 提示与旧连接保留 | 校验通过、只读动作返回真实数据、错误脱敏且不覆盖旧连接 | 未验证（自动化仅假 REST 验证 `projects_list`/`project_get` 与校验器） |
| 真实外部 MCP（Streamable HTTP/SSE/Headers/OAuth 自动发现） | 添加真实外部 MCP 服务，验证 headers 连接、SSE 传输与 OAuth 自动发现/授权 | 工具同步、调用与错误提示符合预期 | 未验证（自动化仅 LAN 假服务 + 手动 OAuth 端点） |

## 8. 独立复核状态与遗留事项

- **独立复核**：T08 不自行宣称完成。由 lead 在 T08 完成后于集成分支触发 `code-review`（Standards/Spec 两轴），发现的问题由后续 fresh implementer 修复，并在本记录/ticket Resolution 补充；结果见后续修复提交。
- **T08 自查已核对**：`git diff` 只含基线脚本、vendor 清理/`UPSTREAM.md`、依赖 lock、文档与 ticket；依赖未新增；Provider 校验和不变；文档与实现一致、无断链；`npm run verify` 通过；`tmp/acceptance` 未触碰；无 `tmp/`/凭据入库。
- **已知偏差/边界（待复核关注）**：
  1. 目标外 17 个类型/接口模块与 SQLite 目标外 store 类按 T03 保留策略保留（不加载、不挂载；供 `.d.ts` 类型与直接组装/旧数据目录兼容）；`runs` 表存在但 0 行；
  2. transit files 移除后，依赖文件转存的 Provider 动作不可用（Provider 代码未改写；调用返回明确“transit file storage is not enabled”类错误）；
  3. 真实外部环境（第 7 节）与真实浏览器人工交互、非 Chromium/移动端未验证；UI 仅有 Playwright 无头检查与截图人工目检；
  4. 原生基线首次运行需要网络安装完整上游依赖（隔离在 `tmp/baseline/native/package/`，不属于运行时）；
  5. T07 记录的设置页 Token 采用“遮蔽展示 + 复制/轮换/跳转 Agent 页”的最小披露取舍；完整 Token 仅 Agent 页（默认 password）与配置片段按需展示。
- **交付状态**：分支 `ticket/T08-acceptance` / `.worktrees/T08`；已合并集成分支最新提交（结果见 ticket Resolution）；未 push。
