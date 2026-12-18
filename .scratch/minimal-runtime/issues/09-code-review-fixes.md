# T09 独立复核修复（code-review）

> Status: ready-for-agent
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

（完成后填写。）
