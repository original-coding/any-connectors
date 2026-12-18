# T09 独立复核修复（code-review）

> Status: resolved
> Slice: 复核修复
> Blocked by: T08
> Write scope: `src/**`、`public/**`、`scripts/**`、`test/**`、`vendor/open-connector/**`（仅复核修复与清理，Provider 文件/ catalog 不得改）、`README.md`、`AGENTS.md`、`docs/**`、`vendor/open-connector/UPSTREAM.md`、`.scratch/minimal-runtime/**`、ticket 文件。不引入新功能；不改 Provider 行为；不触碰 `tmp/acceptance`。

## 背景

T08 完成后，lead 在集成分支 `feature/minimal-runtime-v2` 上执行了 `code-review`（Standards / Spec 两轴，固定点 `main`=`2adb56e`，HEAD `e9e99a7`）。本 ticket 集中修复复核发现的问题；修复后由 lead 复跑验证并更新验收记录/关闭。

## 必须修复

### 硬性/功能缺陷

1. **Action ID 边缘校验过严（Spec）**：`src/app.js` 的 `ACTION_ID` 仅允许 `service. [A-Za-z0-9_]+`，`src/connector-service.js` 的 service 正则拒绝 `_`/`-` 开头；runtime 实际允许 service `[a-z0-9_-]{1,100}`（`core/provider-id.js`）与自定义 MCP 工具名 `[A-Za-z0-9_.-]{1,128}`（`custom-mcp/runtime.js`）。结果：`/api/actions/<service>.<tool>` 与 `/agent.md` 对 `get-item`、`sum.v1` 等合法动作 404，UI 无法调试/看指南。
   - 对齐边缘/控制面校验到 runtime 语法（service `[a-z0-9_-]{1,100}`，action `[A-Za-z0-9_.-]{1,128}`；注意保留路径穿越防护与编码段解码）；补测试（假 MCP 工具名含 `-`/`.` 时 `/api/actions/:id`、`/api/actions/:id/agent.md`、`/v1/actions/:id`、UI 调试可用）。
2. **OAuth 配置回显与安全更新（Spec）**：
   - `ConnectorService.detail()` 的 `oauthClient` 仅来自 setup（`configured/missingFields/expectedRedirectUri`），缺 `clientId`/`extra`/`requestedScopes`/`redirectUri`/`customClientAvailable`，导致 UI `clientId` 回退不生效、`extra`（如 `oauth_probe` 的 workspace）无法回显。
   - `public/app.js` OAuth 表单：`clientConfigFields` 的 `extra`/`secretExtra` 值未预填/未保留；保存仅传 `clientId` 时 runtime 按原生语义清空 `extra`（实测 `oauth_probe` workspace 丢失）；未重填 `clientId` 时 400。
   - 修复：`ConnectorService.detail()` 对 OAuth Provider 读取 runtime `GET /api/oauth/configs` 的安全摘要并合并进 `oauthClient`（不得含 secret）；OAuth 表单预填 `clientId` 与非 secret `extra` 字段（保留 `field.location`/`field.secret` 语义），保存时合并已有 `extra` 并只提交变更/非空 secret，支持只改其它字段不丢原配置；补 API 与 UI 测试（`oauth_probe` 保存 workspace → 重载回显 → 仅改 clientId/其他字段保存后 workspace 仍保留；缺失配置、secret 不回显保持）。
3. **自定义 MCP sync 非法 `connectionId` 返回 500（Spec）**：`vendor/open-connector/src/server/api/custom-mcp-routes.js` 调 `connections.resolveConnection`，`ConnectionError` 未被映射，传 `ghost-id` 或 `hackernews:default` 得 500 `internal_error`。修复为 404 `connection_not_found`（或 400 `invalid_input`，与 OpenAPI 一致）；补测试（非法/非本地 connectionId 不 500、不泄露内部信息）。
4. **`linkify` 双重转义（Standards）**：`public/app.js` 先 `esc` 再对已转义 URL 调 `safeHttpUrl` + `esc`，含 `&` 的链接变成 `&amp;amp;`。修复为先按原文匹配 URL、再分别转义文本与 `href`；补 UI 检查（含 `&` 的字段说明/帮助链接 `href` 正确、可点）。
5. **设置页 Token 最小披露（Standards/文档不一致）**：`renderSettings()` 渲染即 `GET /api/agent/token` 获取完整 Token 并存入 `state.tokenValue`，与文档“完整 Token 仅在 Agent 页/配置片段”不符。修复：设置页渲染不请求完整 Token，用 `state.token` 生成遮蔽值；复制按钮按需请求并写剪贴板（不展开）；同步更新 checklist/acceptance-record/AGENTS/runbook 中的表述（设置页仅遮蔽展示；完整 Token 仅在 Agent 页 password 输入/配置片段按需显示，复制时按需读取）。
6. **可移植性（Standards）**：`scripts/baseline.mjs:146`、`README.md:35`、`AGENTS.md:73`、`docs/runbook.md:7` 等硬编码 `/home/lightning/work/any-connectors/.tools/node24`。改为通用说明（Node 24；如 `export PATH="$PWD/.tools/node24/bin:$PATH"` 或 nvm/系统 Node），`scripts/baseline.mjs` 报错文案不硬编码用户路径、泄漏扫描改为通用 home 路径模式；`docs/core-chain-checklist.md`/`acceptance-record.md`/`acceptance/ui/README.md` 中的环境记录可保留为实测证据但避免作为使用说明。

### 标准/清理项（vendor 与去重）

7. **`vendor/open-connector/src/server/api/auth.js`**：删除无调用方的 no-op `readRuntimeGrant`/`hasAdminBearer`/`hasAdminAuth` 及其 `.d.ts` 导出（先 grep 确认无引用；如保留模块 d.ts 引用则同步清理）。
8. **`vendor/open-connector/src/server/connect-server.js`**：移除 `Cloudflare-CDN-Cache-Control` 响应头及相关无用字段（`cache-policy.js` 若仅为此保留则一并清理）；删除恒等 `loggableRequestPath` 包装，直接记录 path。
9. **`vendor/open-connector/src/server/storage/sqlite/runtime-store.js`**：删除无调用方的 store 类（`SqliteRuntimeTokenStore`、`SqliteOAuthClientStore`/`Code`/`Token`/`SigningKey`、`SqliteRuntimePolicyStore`、`SqliteIdempotencyStore`、`SqliteRunLogStore`）与 `rotateSecretCodec`/`resetRuntimeData` 及仅为其服务的 helper/import；保留 `SqliteRuntimeDatabase`（connections/oauth client config/oauth state/connection requests/custom MCP）与 `SqliteOAuthClientConfigStore`、SQLite 迁移与 schema（`runs` 表仍存在且 0 行）。导入图核对后同步清理 `.d.ts` 与 `runtime-sql.js`/`server/storage/runtime-store.js` 等变为无引用的导出/模块；UPSTREAM 修改记录更新。可参考 `UPSTREAM.md` T08 清理结论，但不要误删被保留模块依赖的导入；全部测试必须通过。
10. **`vendor/open-connector/README.md`**：当前仍是上游原样（含 postgres/transitFiles/jwt/docs/triggers/proxy 等已移除能力）。替换为目标 runtime 的简明 README（vendored 来源/版本、目标组成、4 工具、目标路由、与目标文档/UPSTREAM 的链接、许可证与 NOTICE），不含目标外能力；在 UPSTREAM 修改记录登记，并修正“README 已随收敛更新”的失实表述。
11. **边缘控制面方法白名单与 OpenAPI 对齐**：`/api/oauth/configs` 仅允许 `GET`，`/api/oauth/configs/:service` 仅允许 `PUT`/`DELETE`（与 runtime/OpenAPI 一致；当前多放行 GET/PUT/DELETE 但 runtime 404）；补测试/确认 23 条路径方法与 OpenAPI 一致。
12. **连接 ID 断言与文档**：补 `x-oo-connector-app-id` 被拒绝（400 `unsupported_connection_name`）的测试；`docs/technical-design.md` 与测试标题中“连接 ID”措辞与实际一致（连接 ID 经 `x-oo-connector-app-id`/`connectionId` 均不被接受，仅默认连接）。
13. **实际契约澄清**：`functional-design.md`/`technical-design.md`/checklist 中自定义 MCP“更新”明确为显示名/启停（端点/传输/鉴权创建后固定，与 OpenConnector 上游一致）；避免读者误以为可改 endpoint/auth。
14. **去重/小清理（判断项，至少处理低风险项）**：
    - 抽出共享常量模块（如 `scripts/runtime-contract.mjs`：KEEP、目标 OpenAPI 路径、MCP 工具名/禁用词正则等），供 `scripts/prune-runtime.mjs`、`scripts/measure-runtime.mjs`、`scripts/acceptance.mjs`、`test/provider-list.test.js`、`test/runtime-composition.test.js`、`test/agent.test.js`、`test/mcp-client.test.js` 复用，消除 KEEP 正则反解析、两份 23 路径清单、重复 `MCP_BANNED`。
    - `public/app.js` 合并 `api`/`apiText` 的共同请求/错误解析逻辑；删除空的 OAuth `else if` 分支；`src/app.js` 简化 `forwardedResponses` WeakSet（如直接统一添加边缘安全头或明确注释），`src/package-manager.js` 抽出路径逃逸判断 helper。
    - 可在 Resolution 中说明保留的判断项（如内部默认放行的 policy 检查、边缘与 runtime 各做一次单连接校验作为纵深防御、`detail()` 规模、测试文件命名等），不强行破坏稳定性。
15. **文档与记录**：更新 `docs/acceptance-record.md`（§8 独立复核结果、修复提交、复跑结果、已知判断项）、`docs/core-chain-checklist.md`（若行为/证据变化）、`UPSTREAM.md`（修改记录 + 清理结论/体积数字）、`docs/reference/openconnector.md`/`technical-design` 中受影响数字与说明；`scripts/measure-runtime.mjs` 复测并同步记录。

## 验收

- 上述硬性/功能缺陷 1–6 均有自动化验证（含测试/UI 检查），行为与目标文档一致。
- vendor 清理后 `npm test`、`node scripts/acceptance.mjs`、`node scripts/ui-check.mjs`、`node scripts/check-docs.mjs`、`npm run verify` 全部通过；`test/provider-list.test.js` Provider 校验和不变；`prune-runtime.mjs` 幂等；baseline fixture 不变（`node scripts/baseline.mjs` 可用）。
- `docs/acceptance-record.md` 记录复核结论与复跑结果；无 Token/凭据/请求正文；`tmp/acceptance` 未触碰。
- 提交中文；ticket `Status: resolved` + `## Resolution`（提交号、命令、结果、修复清单、保留判断项、未验证项）。

## Resolution

### 提交与合并

- 分支 `ticket/T09-review-fixes` / worktree `.worktrees/T09`；修复提交：
  - `5c91b34`：修复复核缺陷与测试（Action ID 校验、OAuth 配置回显与合并、自定义 MCP 同步错误、最小披露与端口性、UI/边缘检查）；
  - `a959d46`：vendor 清理、目标 runtime README、目标文档、可移植性说明与脱敏截图重拍；
  - `c106089`：验收记录与核心链路清单（复核结果、复跑记录与保留判断项）；
  - 本 ticket 关闭提交（当前分支 HEAD；并同步最终复测数字到 `UPSTREAM.md`、验收记录与相关文档）记录 Resolution。
- 集成分支 `feature/minimal-runtime-v2` 在 T09 期间仍为 `00b2580`（无新提交）；`git merge feature/minimal-runtime-v2 --no-edit` → `Already up to date`；无冲突、无合并提交；未 push。
- 未改 `packages/**` 与 KEEP Provider 文件（44 个文件 SHA-256 不变）；未改主工作区 `/home/lightning/work/any-connectors`；未触碰 `tmp/acceptance`（其顶层/二级 mtime 保持会话前的 10:26/10:27）。

### 逐项修复（1–15）

1. **Action ID 边缘校验**：新增 `src/identifiers.js` 统一 service `[a-z0-9_-]{1,100}` 与 action `<service>.<tool>`（tool `[A-Za-z0-9_.-]{1,128}`）；`src/app.js` 对 `/api/actions/:id`、`/agent.md`、`/v1/actions/:id`、`/v1/providers/:service/setup` 及控制面 service 段先解码再校验，保留编码斜杠/点段穿越 404；`src/connector-service.js` detail 与 `src/package-manager.js` 同步语法。新增 `test/onboarding.test.js`「Action ID 边缘校验与 runtime 对齐…」（假 MCP 服务 `_edge-mcp` 的工具 `get-item`/`sum.v1` 的详情、`agent.md`、`/v1` 执行、非法/穿越 ID 404）；UI 自定义 MCP 组补充 `ui_fake_mcp.get-item`/`sum.v1` 的指南与真实调试执行。
2. **OAuth 配置回显与安全更新**：`ConnectorService.detail()` 对 OAuth Provider 读取 `GET /api/oauth/configs` 安全摘要并合并 `configured`、`customClientAvailable`、`expectedRedirectUri`、`redirectUri`、`missingFields`、`clientId`、`requestedScopes` 与仅声明非 secret 的 `extra`（`safeOAuthExtra` 二次过滤）；vendor `oauth-client-config-service.js` 摘要始终省略 secret 字段。`public/app.js` `oauthFormHtml()` 预填 `clientId` 与非 secret extra，secret/secretExtra 不回显；`bindOAuthForm()` 合并已有 extra、只提交变更/非空 secret，未重填 `clientId` 时回退已存值，仅改其他字段不丢配置。`test/fixtures/oauth_probe` 增加含 `&` 链接与 `signingSecret`（`location: secretExtra`）；API/UI 测试覆盖保存 workspace → 重载回显 → 仅改 workspace / 改 clientId 保存后 workspace 保留、secret 不泄露。
3. **自定义 MCP sync 非法 connectionId**：vendor `custom-mcp-routes.js` 捕获 `ConnectionError`，`connection_not_found`/`unknown_service` → 404 `connection_not_found`，其余 → 400 `invalid_input`，不再 500 `internal_error`；`test/mcp.test.js` 覆盖 `ghost-id` 与 `hackernews:default`（不 500、不泄露内部连接标识、保留工具快照）。
4. **`linkify` 双重转义**：`public/app.js` 改为在原文上匹配 URL，再分别转义文本与 `href`；含 `&` 链接不再出现 `&amp;amp;`。fixture 的 workspace/帮助链接加入 `&` 查询参数，UI 检查组断言 `href` 精确、文本无 `&amp;`、可点击且新窗口打开。
5. **设置页 Token 最小披露**：`renderSettings()` 不再请求 `/api/agent/token`，用当前会话 `state.token` 生成遮蔽值；复制按钮按需请求一次并写剪贴板，不展开/不缓存完整 Token；移除 `state.tokenValue`。更新 `AGENTS.md`、`docs/runbook.md`、功能/技术设计、checklist、验收记录与 UI README 的表述；UI 检查组通过请求监听断言渲染/轮换/恢复不请求完整 Token、复制仅请求一次、DOM/HTML 无完整 Token。
6. **可移植性**：`scripts/baseline.mjs` 报错文案改为通用 Node 24 指引，泄漏自检改为通用 home 路径模式（POSIX `/home`、`/Users` 与 Windows `C:\Users`）；`README.md`、`AGENTS.md`、`docs/runbook.md`、`UPSTREAM.md` 复现命令、`docs/acceptance/ui/README.md`、`.scratch/minimal-runtime/baseline-comparison.md` 的使用说明改为 `$PWD/.tools/node24/bin` 或 nvm/系统 Node；环境证据保留在验收记录/清单。
7. **`auth.js` 清理**：grep 确认无调用方后删除 `readRuntimeGrant`/`hasAdminBearer`/`hasAdminAuth` 及 `.d.ts` 导出与无用类型引用。
8. **`connect-server.js` 清理**：移除 `Cloudflare-CDN-Cache-Control` 头、`cache-policy` 对应字段/未用参数与 `loggableRequestPath` 恒等包装，直接记录 `path`；保留 `Cache-Control`/`Vary` 行为。
9. **SQLite store 清理**：删除无调用方 store 类（token/OAuth AS/policy/idempotency/run log）与 `rotateSecretCodec`/`resetRuntimeData` 及仅为其服务的 helper/import；删除 `storage/{runtime-store,runtime-token-service,oauth-as-stores,runtime-policy-store,idempotency-store}.{js,d.ts}` 共 5 模块 10 文件；保留 `SqliteRuntimeDatabase`（五 store）与 `SqliteOAuthClientConfigStore`、完整 SQLite 迁移/schema（`runs` 表保留且 0 行）；导入图核对后保留 13 个不被最小运行时到达的兼容/类型模块；同步 `.d.ts`、`runtime-sql`、`node-runtime-database`；UPSTREAM 修改记录与清理结论更新。
10. **`vendor/open-connector/README.md`**：替换为目标 runtime 简明 README（来源/版本、目标组成、4 工具、23 条路径、维护约定、许可与 NOTICE、目标文档链接），不含目标外能力；UPSTREAM 登记并修正“README 已随依赖收敛更新”的失实表述。
11. **控制面方法白名单**：`/api/oauth/configs` 仅 `GET`，`/api/oauth/configs/:service` 仅 `PUT`/`DELETE`，与 runtime/OpenAPI 一致；共享 `OPENAPI_PATH_METHODS` 并在 `test/agent.test.js` 断言 23 条路径方法与 OpenAPI 一致、多余方法边缘 404。
12. **连接 ID 断言与文档**：`ConnectorService.assertDefaultConnection` 与 runtime `readConnectionName` 均拒绝 `x-oo-connector-app-id` 与 body/query `connectionId`（400 `unsupported_connection_name`，仅默认连接）；`test/mcp-client.test.js`、`test/runtime-composition.test.js` 覆盖保存、执行、`agent.md` 的 header/字段/查询拒绝；`technical-design`、`functional-design`、`runbook`、`reference/openconnector` 与测试标题措辞统一。
13. **自定义 MCP“更新”范围**：`functional-design`、`technical-design`、`core-chain-checklist`、`runbook`、`reference/openconnector` 明确更新仅显示名/启停；端点、传输、鉴权创建后固定，与 OpenConnector 上游一致。
14. **去重/小清理**：新增 `scripts/runtime-contract.mjs` 统一 KEEP、23 条 OpenAPI 路径/方法、4 工具与 `MCP_BANNED`，供 `prune-runtime`、`measure-runtime`、`acceptance`、`provider-list`、`runtime-composition`、`agent`、`mcp-client` 复用，移除 KEEP 正则反解析与重复清单；`public/app.js` 合并 `api`/`apiText` 为统一 `request`；`src/app.js` 移除 `forwardedResponses` WeakSet，统一给所有响应附加两个安全头（runtime 其余响应头/正文/状态不变）；`src/package-manager.js` 抽出 `isWithin()` 路径逃逸 helper；未在当前 `public/app.js` 发现“空的 OAuth else if 分支”，无对应改动。保留判断项见下。
15. **文档与记录**：更新 `docs/acceptance-record.md`（§1 环境、§2 命令与结果、§3/§4 对照与安全范围、§5 数字、§8 复核结果/修复提交/复跑/保留判断项/未验证项）、`docs/core-chain-checklist.md`（T09 证据、测试与 UI 组补充、T08/T09 收口）、`docs/technical-design.md`、`docs/functional-design.md`、`docs/reference/openconnector.md`、`docs/connector-packages.md`、`docs/runbook.md`、`README.md`、`AGENTS.md`、`docs/implementation-plan.md`、`UPSTREAM.md`、`docs/acceptance/ui/README.md`；`scripts/measure-runtime.mjs` 复测并同步数字（vendor 1,769,505 bytes / 351 文件）。

### 命令与结果（Node v24.22.1，均在 `.worktrees/T09` 执行）

| 命令 | 结果 |
| --- | --- |
| `npm install --no-audit --no-fund` | 通过；`postinstall` 裁剪幂等（0 Provider / 0 catalog） |
| `npm test` | **58/58 通过**，0 失败、0 跳过（约 8.8s） |
| `ANY_CONNECTORS_NETWORK_TESTS=1 npm test` | **58/58 通过**（真实 Hacker News 外网动作执行，无跳过） |
| `node scripts/check-docs.mjs` | 通过（扫描 27 个 Markdown） |
| `node scripts/acceptance.mjs` | 通过（4515 / `data/acceptance`） |
| `node scripts/ui-check.mjs` | **19 组通过**；无 pageerror/JS console 错误；14 条预期失败请求日志被过滤 |
| `UI_SCREENSHOT_DIR=docs/acceptance/ui node scripts/ui-check.mjs` | 19 组通过；重新生成 8 张脱敏 PNG（91–222KB），已逐张人工查看；来自 `.worktrees/T09` 隔离自动化环境 |
| `npm run verify` | 通过（58 项测试 + 文档/ticket 检查 + 独立验收 + UI 19 组） |
| `node scripts/baseline.mjs` | exit 0；首次在 `tmp/baseline/native/package` 安装隔离依赖；58 路径/5 工具/94 调用；fixture SHA-256 `ac20e99e8e9ec3347b56d65edac464853d2bc4e4d41b29c64f4b57d216ce21e4` 未变 |
| `node scripts/measure-runtime.mjs` | vendor 1,769,505 bytes（1.69 MiB）/ 351 文件 / 11 直接依赖；`node_modules` 92 包 / 29,639,067 bytes（28.3 MiB）；`startMs` 17、RSS 78.3 → 84.4 → 91.0MB、4 Provider / 217 动作 |
| `node scripts/prune-runtime.mjs` | 幂等（连续执行移除 0 Provider / 0 catalog；vendor 文件集合与 SHA-256 不变） |
| `test/provider-list.test.js` | 通过：KEEP Provider 44 文件（40 源码 + 4 catalog）校验和与上游逐字节一致；`UPSTREAM.md` 清单/链接/裁剪幂等通过 |
| 仓库与隔离核对 | `git status` 干净（提交后）；无 `tmp/`、`data/`、凭据或调试文件入库；`tmp/acceptance` 未触碰；`docs` 无断链 |

### 保留的判断项

1. 内部默认放行 policy 检查保留（上游执行器稳定语义；不暴露策略配置/路由）。
2. 边缘与 runtime 各做一次单连接校验（纵深防御；同一 400 `unsupported_connection_name` 语义）。
3. 控制台 `detail()` 聚合 setup、raw auth 与 OAuth 安全摘要（当前 Provider 规模可控，未拆多次前端请求）。
4. 测试文件按能力命名（onboarding/mcp-client/runtime-composition/agent 等）保留，未按实现模块拆分。
5. 边缘统一附加两个安全头（`x-content-type-options`、`referrer-policy`）替代 WeakSet 白名单。
6. OAuth `extra` 合并放在控制台表单；API 保持 runtime 原生 upsert 语义（提交的 extra 整体替换）；`customClientAvailable` 沿用 runtime 放行语义（未扩大自定义 OAuth 应用范围）。
7. SQLite 完整迁移与 `runs` 表保留（0 行）；最小运行时只构造目标五个 store。
8. 自定义 MCP 更新范围与上游一致（仅显示名/启停）。
9. 设置页复制按需请求 `/api/agent/token`（最小披露与复制可用性的折中；不展开/不缓存）。
10. 上层调用（`src/runtime-manager.js`、测试、baseline）保留 `runLimit: 0` 传参：最小运行时已不读取该选项，baseline 原生包仍需其禁用 runs 保留。
11. 截图来自 `.worktrees/T09` 隔离自动化环境（设置页数据目录显示 worktree 下 `data/acceptance-ui`）；lead 收尾时可从主工作区复拍确认，不替代人工验收环境。

### 未验证项 / 说明

- 真实 GitHub OAuth、真实企业微信（扫码、MCP URL）、真实禅道 21.7.9、真实外部 MCP（含 SSE/OAuth 自动发现）仍为人工验证项（见 `docs/core-chain-checklist.md` 第 4 节与 `docs/acceptance-record.md` 第 7 节，未验证）；自动化仅使用假服务，不冒充真实结果。
- T09 期间 `feature/minimal-runtime-v2` 无新提交，因此未产生合并提交；若后续集成分支新增提交，需先合并再复跑关键门禁。
- 截图数据目录路径包含 worktree 位置，属隔离自动化环境事实；已写入验收记录与 UI README。
