# OpenConnector vendored runtime

> 本目录是本项目维护的 OpenConnector runtime 核心，来源固定为 `@oomol-lab/open-connector@1.12.1`。
> 维护规则：Provider 文件与上游逐字节一致；运行时模块的修改必须记录在“修改记录”章节，并同步更新“保留文件校验和”章节之外的影响范围。目标组成见 [技术设计](../../docs/technical-design.md)，参考事实见 [OpenConnector 参考](../../docs/reference/openconnector.md)。

## 1. 上游来源

| 项 | 值 |
| --- | --- |
| 包 | `@oomol-lab/open-connector@1.12.1`（npm，完整发行包） |
| 来源 tarball | `oomol-lab-open-connector-1.12.1.tgz`（14,663,299 bytes；完整 1.12.1，含全部 Provider 与目录资产） |
| Tarball SHA-256 | `265c43d2e97914cbc717bbbbd41dce9af1f28a2ec691eb9d32b1f045d6232e44` |
| 引入日期 | 2026-12-18（Asia/Shanghai） |
| 上游许可 | Modified Apache-2.0；保留 `LICENSE.txt`、`LICENSE-APACHE-2.0.txt`、`NOTICE.md` |
| 引入前完整包规模 | 解包 175M、9,949 个文件（tarball 14M） |
| 仓库内位置 | `vendor/open-connector/`；根 `package.json` 以 `file:vendor/open-connector` 引用 |

## 2. 裁剪范围与方式

内置可选 Provider 集合固定为 `KEEP`，与 `packages/*/connector.json` 的 `builtinService` 一致：

| service | Provider 源码 | catalog 资产 | 源码文件数 |
| --- | --- | --- | --- |
| `github` | `src/providers/github/**` | `assets/open-connector/catalog/apps/github.json` | 28 |
| `hackernews` | `src/providers/hackernews/**` | `assets/open-connector/catalog/apps/hackernews.json` | 2 |
| `wecom_bot` | `src/providers/wecom_bot/**` | `assets/open-connector/catalog/apps/wecom_bot.json` | 6 |
| `wecom_mcp` | `src/providers/wecom_mcp/**` | `assets/open-connector/catalog/apps/wecom_mcp.json` | 4 |

裁剪方式（由 `scripts/prune-runtime.mjs` 执行，幂等，可重复运行）：

1. 从完整 tarball 解包并整体复制到 `vendor/open-connector/`。
2. 删除非 KEEP 的 `src/providers/<service>/` 目录（1,784 个）与 `assets/open-connector/catalog/apps/<service>.json`（1,784 个）。
3. 重建 `src/providers/registry.generated.js`：只保留 KEEP 的 executor 懒加载导入。
4. 用上游 `src/catalog-index.js` 的 `createCatalogIndex` 重建 `assets/open-connector/catalog/apps-index.json`，只索引 KEEP 的 4 个 catalog 文件；保留 `apps/empty`（若存在）。
5. 其余非 Provider 模块、迁移脚本、`package.json`、exports、README 与许可证文件保持上游原样（T02 不做目标组成裁剪；T03 起在修改记录中逐项登记）。

T02 除 `src/providers/registry.generated.js` 与 `assets/open-connector/catalog/apps-index.json` 两个生成文件外，`vendor/open-connector/` 中每个文件均与上游 1.12.1 解包内容逐字节一致；裁掉的文件全部属于非 KEEP Provider 的源码或 catalog 资产。T03 起按目标组成收敛运行时模块与依赖（见“修改记录”）：KEEP Provider 源码与 catalog 文件仍与上游逐字节一致；未修改的目标外模块不再被最小运行时挂载或加载，其清理登记在 T08 清理清单。

`scripts/prune-runtime.mjs` 通过 `node_modules/@oomol-lab/open-connector`（npm `file:` 依赖创建的符号链接 → `vendor/open-connector`）定位目标；脚本先校验真实路径必须等于 `vendor/open-connector`，并确认 KEEP 的源码与 catalog 齐全后才删除非 KEEP 内容，避免误删或误改 npm registry 副本。`npm install` 的 `postinstall` 会运行该脚本。

### 复现/重放

在仓库根（或 worktree 根）执行；需要能访问完整 tarball（主工作区 `tmp/phase0/`）并已安装 Node 24：

```sh
export PATH=/home/lightning/work/any-connectors/.tools/node24/bin:$PATH
sha256sum tmp/phase0/oomol-lab-open-connector-1.12.1.tgz
# 期望：265c43d2e97914cbc717bbbbd41dce9af1f28a2ec691eb9d32b1f045d6232e44
rm -rf tmp/upstream vendor/open-connector
mkdir -p tmp/upstream vendor
tar -xzf tmp/phase0/oomol-lab-open-connector-1.12.1.tgz -C tmp/upstream
cp -a tmp/upstream/package vendor/open-connector
git checkout -- vendor/open-connector/UPSTREAM.md   # 恢复仓库维护的来源、校验和与修改记录
npm install --no-audit --no-fund     # 链接 node_modules 到 vendor，并运行 scripts/prune-runtime.mjs
npm test                             # 校验 KEEP、UPSTREAM 校验和清单、链接与裁剪幂等
node scripts/measure-runtime.mjs     # 复测体积、依赖与启动数据
```

说明：`git checkout -- vendor/open-connector/UPSTREAM.md` 恢复已提交版本；若正在编辑本文件，先保存再重放。

`npm test` 中的 `test/provider-list.test.js` 会核对“保留文件校验和”章节与 `vendor/open-connector/` 实际文件，任何 Provider 文件被改写都会失败；`scripts/prune-runtime.mjs` 连续执行两次后 vendor 内容不得变化。

## 3. 体积与依赖记录

实测环境：Node v24.22.1、npm 11.19.1；日期 2026-12-18（Asia/Shanghai）。

| 项 | 实测值 |
| --- | --- |
| 裁剪后 `du -sh vendor/open-connector` | 4.7M（随文件系统块分配浮动；以文件内容合计为准） |
| 裁剪后文件数 | 568 个文件（上游保留 567 个 + 本文件 `UPSTREAM.md`） |
| 上游保留文件内容合计 | 约 3.10M（实测 3,100,936 bytes / 2.96 MiB，含本文件；以 `measure-runtime` 为准）；`du -sb` 含目录项约 3.25M |
| KEEP Provider 源码文件 / catalog 文件 | 40 / 4 |
| vendor `package.json` 声明的直接依赖 | 12 个（T03 按目标组成收敛；原 33 个） |
| 安装后 `node_modules` | 106 个包（含嵌套 `package.json`）、`du -sh node_modules` 41M、内容合计 30,114,168 bytes（28.7 MiB） |
| 启动（`node scripts/measure-runtime.mjs`，默认 KEEP 4 个 Provider） | `startMs` 15；RSS 77.9 → 82.8 → 88.5 MB；`providerCount` 4；`actionCount` 217 |

说明：

- 体积对比基线：完整 1.12.1 解包 175M / 9,949 文件；裁剪后 `du -sh` 约 4.7M / 568 文件（上游保留 567 个 + `UPSTREAM.md`；移除 1,784 个 Provider 目录与 1,784 个 catalog 文件）。
- T03 依赖裁剪：保留目标运行时实际使用的 12 个直接依赖（`@cfworker/json-schema`、`@modelcontextprotocol/client`、`@modelcontextprotocol/server`、`hono`、`jose`、`mdast-util-from-markdown`、`mdast-util-gfm`、`mdast-util-to-markdown`、`micromark-extension-gfm`、`minisearch`、`pg`、`zod`）；移除 21 个目标外依赖（S3/OSS 文件、邮件/IMAP、MQTT、RSS、SFTP、FastXML、图片/编码、Pino、Scalar 文档、Node 适配、Cloudflare OAuth、`@noble/hashes`、`undici`、`yaml` 等），`npm install` 后 `node_modules` 从 366 包 / 78.0 MiB 降至 106 包 / 28.7 MiB；`package-lock.json` 同步更新。`pg` 保留用于上游的可选 PostgreSQL 后端（默认仍为 SQLite）。
- 启动耗时与 RSS 为单次实测，会随机型负载波动；依赖树与 `node_modules` 大小由锁文件决定。
- 运行 `node scripts/measure-runtime.mjs` 可重放上述数据；`--providers=a,b` 可测指定 Provider 子集，`--providers=` 测空 Provider 集。

## 4. 保留文件校验和

路径相对 `vendor/open-connector/`；SHA-256 为文件内容摘要。清单覆盖全部 KEEP Provider 源码（`src/providers/<keep>/**`）与 KEEP catalog 文件（`assets/open-connector/catalog/apps/<keep>.json`），必须与上游 1.12.1 tarball 逐字节一致。T03 及后续任务不得修改这些文件；`test/provider-list.test.js` 校验本表与文件一一对应。

| 文件 | SHA-256 |
| --- | --- |
| `assets/open-connector/catalog/apps/github.json` | `23b8966d839da6ff21907ed6d34e6024efff209d763b5063be679d1a94c797d7` |
| `assets/open-connector/catalog/apps/hackernews.json` | `bdc6753fd7be1b083d3c036a67ba87e229abc15d1b3c462b261095ab928df6e9` |
| `assets/open-connector/catalog/apps/wecom_bot.json` | `fd2fac5944f017cf2022e49f7f1b55554a70825ab700fa921235f04f1de26acf` |
| `assets/open-connector/catalog/apps/wecom_mcp.json` | `c738f5cbe879b64d5ea9413dbe7cf426706317e0664404c612c1272b3791c4d9` |
| `src/providers/github/app-installation.d.ts` | `07e2332d6328c2e431a942193f04306210141f4dfa798b9b972d140ed9f62bbf` |
| `src/providers/github/app-installation.js` | `eefd31f99aee1ea35ec1a8d32e55017936d8db7a3ddcd2860cf4c61714420f64` |
| `src/providers/github/executors.d.ts` | `7639822efd84882c9ce6aa14e8798d6350cd81b1588b6104a5273d6080ba7bf8` |
| `src/providers/github/executors.js` | `dd00f5fe53c2018c02f0aa9852f1066ea90bc98044f1d3c499f99c1040dfe892` |
| `src/providers/github/oauth.d.ts` | `6e4817fbba0359010e2937d9bcd5c2084cc55e8f4e55d698a9de47893478aedb` |
| `src/providers/github/oauth.js` | `327860c17d6179e21a077fb02ccbe997d484d47083bf6889a7f75a0bd54c05e5` |
| `src/providers/github/runtime-activity.d.ts` | `f4e5f36f8e3d27d92c0a7b1fc526c07e76a9b73e5d8e4e026abe4a2230fe1331` |
| `src/providers/github/runtime-activity.js` | `7aadce35187396952defa56785ee3a20670d17a0df11518799d2ee99c063830e` |
| `src/providers/github/runtime-issue.d.ts` | `a3772000208002e81d8026841aa1b0c101716172445b254e4e4603cf9b53b5a4` |
| `src/providers/github/runtime-issue.js` | `1f63a3856dc3ee3f5a33c107dbd02c706514c9db5c67dbe521a9be7d7ef0173e` |
| `src/providers/github/runtime-pull-request.d.ts` | `4be5d619f75724d69a3594ed2cb58c7c6c7a85a6adc5c8168acc3923f27b13bd` |
| `src/providers/github/runtime-pull-request.js` | `3ef5543b05fe2ecfdc6a224ed689e55945b8473d5407d13ed124f4550e405c74` |
| `src/providers/github/runtime-release.d.ts` | `84bed8cf4db6bfca79c001dbc0e2ca4d379f880f22db6908950c068830a5d1a4` |
| `src/providers/github/runtime-release.js` | `02c49930d39eff26b56560f3e88370b7df0e24b933103d527f90e3a9a3a7b84e` |
| `src/providers/github/runtime-repository.d.ts` | `773c55e8e7f4f864abd2111c2e32b863aa792144be1614f92acba2aa574a1ecb` |
| `src/providers/github/runtime-repository.js` | `7e5f8271a6bd08fffe8198952e7416d2607ea26e250716e94f25577766ab1204` |
| `src/providers/github/runtime-search.d.ts` | `f1bfe6a654456087cad2e662b56006b3a3afbfb34c44dc266d263242ae592c3f` |
| `src/providers/github/runtime-search.js` | `5b2faa9c76f936c622064faba2f9c459ce3a9da9c0f2f7c75043b069214996e0` |
| `src/providers/github/runtime-shared.d.ts` | `e12d63d961bdc0a2bf1e8c633c4d166757136e17335bfc27d12b26d2269ad406` |
| `src/providers/github/runtime-shared.js` | `e03ca2512d67fe50fe93bac6fb040d103d6ddad5d83d718964a8e4908ca013f9` |
| `src/providers/github/trigger-on-repo-event.d.ts` | `b7977649f6dce84ba70212deb50811bb3b2e873f4aa61a9d02f120a3f3e67b61` |
| `src/providers/github/trigger-on-repo-event.definition.d.ts` | `7124795649cd88e86dce21946b2b616ae239eb4f7e4aadba6ea5620bf667b1a4` |
| `src/providers/github/trigger-on-repo-event.definition.js` | `22a5eb30927dc4497fa9e49c6beaa41206e54fe83fdbf2318bfd342e2c292533` |
| `src/providers/github/trigger-on-repo-event.js` | `045d28a23d94a0a6838ed9259b2786a8c126f728f865a78885b80e41805d821e` |
| `src/providers/github/trigger-watch-pull-request.d.ts` | `e44eb777b64b43e827e2fabb36020617fa8e480edc50dabbf0cdee4775652e61` |
| `src/providers/github/trigger-watch-pull-request.definition.d.ts` | `7124795649cd88e86dce21946b2b616ae239eb4f7e4aadba6ea5620bf667b1a4` |
| `src/providers/github/trigger-watch-pull-request.definition.js` | `24fd561bc7f082008fd888d224473655731526987b6cd81db32522c3134729f1` |
| `src/providers/github/trigger-watch-pull-request.js` | `e2ef3037cd5ab24548eb5b45da0128488cffccb14e00f8024a3c08ceccde4c11` |
| `src/providers/hackernews/executors.d.ts` | `b400489e47e60a63b457c7eb38026282eab73c2b48933d5bb5202f07db997478` |
| `src/providers/hackernews/executors.js` | `0eb325a9c14943acea22f4d37d9b2307b2bc80ddbc9d705116d087e915a842b9` |
| `src/providers/wecom_bot/executors.d.ts` | `af0db59a35bedb681feb521cf20bd902045ec1f0a5be36c1fd3acf4426c3f6f9` |
| `src/providers/wecom_bot/executors.js` | `74d96981ff516c6dbd249fcca38b2209b4b18e48234c2a58d90abe5804e2d737` |
| `src/providers/wecom_bot/runtime.d.ts` | `aef9b7c025cbf54e8c65665bade92e85cb4bd323285f5ef3bb39e606866f52f0` |
| `src/providers/wecom_bot/runtime.js` | `39797fc5f66567617aa5a625bf83e5677d73a5038bae917e33f8c51e50c57165` |
| `src/providers/wecom_bot/smart-runtime.d.ts` | `12396bfbf709c56246ebb2706f34ba55f4f3147ea168ae1cffd556a24795c0b5` |
| `src/providers/wecom_bot/smart-runtime.js` | `f330c8ac01c7d72f36eb4405d1194c0862401b85068ef7a4ccd09abc720eeadd` |
| `src/providers/wecom_mcp/executors.d.ts` | `771348951fd45729c9da1731cd56d04964dc9a4f43e1cea4ab5336a3807ddc25` |
| `src/providers/wecom_mcp/executors.js` | `434ed0c7d878b2a8e219d9649128bbe447575fb2fd86be7daf898dea6acde6b9` |
| `src/providers/wecom_mcp/runtime.d.ts` | `c73d63efa3aec2fb96edb367536839d96568c0eb38cc9aa66d3c2b9a7f643ecb` |
| `src/providers/wecom_mcp/runtime.js` | `b363d9a707914b9e93a1f1e58efe0fd666fc5c70d7f0ba829d41271f4d061189` |

## 修改记录

除上表 Provider 文件与“裁剪范围与方式”中说明的两个生成文件外，任何对上游文件的修改都记录在此；T02 无源码修改。

| 任务 | 日期 | 文件 | 原因 | 基线对照 |
| --- | --- | --- | --- | --- |
| T02 | 2026-12-18 | 无 | 仅 Provider 子集裁剪与生成文件重建；Provider 文件与其余运行时模块保持 1.12.1 原样 | — |
| T03 | 2026-12-18 | `src/mcp.js`、`src/mcp.d.ts` | MCP 收敛为恰 4 工具（删除 `list_connections`）；`get_action_guide` 仅 `actionId`、`capability` 去 `policy` 并补 `inputSchema`/`outputSchema`；`execute_action` 仅 `actionId`/`input`，结果去 execution/audit/connection 元数据；移除 MCP resources/prompts 与自定义 MCP resource handlers；instructions 改写为 4 工具、默认单连接 | 基线 §2.1–2.3、§3、§4.4；T03 §1 |
| T03 | 2026-12-18 | `src/server/api/action-markdown.js`、`src/server/api/action-markdown.d.ts` | 指南新增 `## Input Schema` / `## Output Schema`（完整 JSON Schema）；去 `Execution Policy` 段与 `connectionName` 提示；Notes 改为传输无关，使 MCP 与 HTTP 指南除 Execute 传输示例外同源；移除 policy 入参 | 基线 §2.3、§5.1；T03 §1 |
| T03 | 2026-12-18 | `src/server/api/auth.js`、`src/server/api/auth.d.ts` | 简化为纯 Bearer 常量时间比较；单一本地 Token；公开路径仅 `/health` 与 `/oauth/callback*`；移除 cookie 会话、tenant/scoped token、JWT/OAuth AS、transit file、事件验证、admin/runtime 范围分支 | 基线 §2.5、§4.3；T03 §2 |
| T03 | 2026-12-18 | `src/server/api/http-utils.js`、`src/server/api/http-utils.d.ts` | `readConnectionName` 仅接受 `default`；非默认名称/别名/查询参数与 `x-oo-connector-app-id` 返回 400 `unsupported_connection_name` | 基线 §4.4；T03 §2 |
| T03 | 2026-12-18 | `src/connection-service.js` | 单连接默认连接约束：读取/保存/删除/执行与连接 ID 仅允许默认连接；连接列表与已认证服务只统计默认连接 | 基线 §4.4；T03 §2 |
| T03 | 2026-12-18 | `src/server/actions/action-runner.js`、`src/server/actions/action-runner.d.ts` | 移除 runs 审计写入及 `executionId`/`auditPersisted`/`remoteExecutionId`/connection 元数据；移除 idempotency、SaaS、marketplace、transit file、runtime token/scope 执行分支；保留默认放行的内部策略检查与错误映射 | 基线 §2.3–2.4、§4.4；T03 §2 |
| T03 | 2026-12-18 | `src/server/api/runtime-api.js`、`src/server/api/runtime-api.d.ts` | `/v1/actions/:id` 成功 `meta:{}`、失败 `meta:{actionId}`；移除执行/审计元数据序列化 | 基线 §2.3–2.4；T03 §2 |
| T03 | 2026-12-18 | `src/server/api/runtime-execution-routes.js`、`src/server/api/runtime-execution-routes.d.ts` | 仅保留 `POST /v1/actions/:id`；移除 `/v1/proxy/*`、Idempotency-Key、`redactInputPaths`、`x-oo-connector-app-id` 与连接 ID 选择；单默认连接与无审计错误信封 | 基线 §4.2、§4.4；T03 §2 |
| T03 | 2026-12-18 | `src/server/api/runtime-catalog-routes.js`、`src/server/api/runtime-catalog-routes.d.ts` | 移除 SaaS OAuth 来源与 scoped token 分支；保留 providers/setup/actions/search/detail 原生结构 | 基线 §4.1–4.2、§5.2；T03 §2 |
| T03 | 2026-12-18 | `src/server/api/console-catalog-routes.js`、`src/server/api/console-catalog-routes.d.ts` | `agent.md` 改用同一 `renderActionMarkdown` 且无 policy/connectionName；默认连接校验 | 基线 §5.1；T03 §1 |
| T03 | 2026-12-18 | `src/server/api/console-oauth-routes.js`、`src/server/api/console-oauth-routes.d.ts` | 移除 `/api/oauth/connection-requests`、SaaS 来源、scope、命名连接；`/api/connections` 仅暴露默认连接；保留 OAuth 配置/授权/回调、自定义 MCP 与单连接保存 | 基线 §4.1–4.3、§5.3–5.4；T03 §2 |
| T03 | 2026-12-18 | `src/server/api/mcp-routes.js`、`src/server/api/mcp-routes.d.ts` | 移除自定义 MCP resource 记录与 runtime grant 传递；保留 `/mcp`、`/mcp/tools`、`GET/DELETE /mcp` 405 | 基线 §2.1、§4.4；T03 §1 |
| T03 | 2026-12-18 | `src/server/api/docs-routes.js`、`src/server/api/docs-routes.d.ts` | 仅保留 `/openapi.json`；移除 `/docs` Scalar 文档页与 `serveDocumentation` | 基线 §4.3；T03 §2 |
| T03 | 2026-12-18 | `src/server/api/openapi.js`、`src/server/api/openapi.d.ts` | OpenAPI 从 58 条路径裁剪为目标 23 条；移除 runs/files/triggers/proxy/scopes/runtime tokens/OAuth AS/多连接路径与描述；`/mcp` 描述 4 工具；`/v1/actions/{actionId}` 响应 schema 与无审计 meta 一致；`/v1/health` 显式 Bearer；schema 引用保持有效 | 基线 §4、§4.1–4.3；T03 §2 |
| T03 | 2026-12-18 | `src/catalog-store.js` | 序列化 Provider 时移除 `triggers`、`triggerPermissions`；Provider catalog 文件不改；`/api/providers*` 与 `/v1/providers*` 不暴露触发器元数据 | 基线 §4.4、§5.1；T03 §2 |
| T03 | 2026-12-18 | `src/server/api/policy-snapshot.js`、`src/server/api/policy-snapshot.d.ts` | 仅保留默认放行的内部部署策略；不再读取 runtime policy 存储或 token grants | 基线 §4.4；T03 §2 |
| T03 | 2026-12-18 | `src/server/connect-server.js`、`src/server/connect-server.d.ts` | 仅挂载目标路由（health、/v1 providers/actions/health、/api providers/actions/connections/oauth/custom-mcp、/mcp、/openapi.json、/oauth/callback）；移除 proxy/triggers/event verify/runs/files/scopes/policy/runtime tokens/OAuth AS/SaaS/marketplace/auth session；移除 `preloadOptionalServerModules` 与 Scalar | 基线 §4.1–4.3；T03 §2 |
| T03 | 2026-12-18 | `src/server/connect-app.js`、`src/server/connect-app.d.ts` | 仅构造 catalog/connections/oauth configs+flow/custom MCP/actions/provider loader/network/secret codec/本地鉴权；不再构造或启动 marketplace、SaaS、triggers、runtime tokens、OAuth AS、runs、idempotency、policy 存储 | 基线 §4.4；T03 §2 |
| T03 | 2026-12-18 | `src/server/connector-runtime.js`、`src/server/connector-runtime.d.ts` | 移除 transit files（含 S3/清理/上传）、runtime JWT、OAuth AS、SaaS cleanup、trigger maintenance、event verify、runLimit 等 wiring；同一本地 Token（`adminToken`/`runtimeToken` 等价接受）；仅保留 SQLite/数据库、catalog、secret codec、网络与目标能力 | 基线 §4.3–4.4；T03 §2 |
| T03 | 2026-12-18 | `src/server/storage/sqlite/runtime-store.js`、`src/server/storage/sqlite/runtime-store.d.ts`、`src/server/storage/node-runtime-database.d.ts` | SQLite 数据库仅实例化 connection/custom-mcp/oauth config+state/connection-request 存储；迁移仍创建完整 schema（`runs` 等表保留但不写入）；目标外 store 类保留导出供直接组装；Postgres 可选后端保留 | 基线 §4.4；T03 §2 |
| T03 | 2026-12-18 | `package.json`（vendor）、根 `package-lock.json` | 直接依赖 33 → 12：移除目标外能力依赖（S3/OSS、busboy、邮件/IMAP、MQTT、RSS、SFTP、FastXML、iconv-lite、Pino、Scalar、`@hono/node-server`、`@cloudflare/workers-oauth-provider`、`@noble/hashes`、`fflate`、`undici`、`yaml`）；保留目标运行时与 Provider 实际使用的依赖；`pg` 用于可选 PostgreSQL 后端；`npm install` 后 `node_modules` 366 → 106 包 | 基线 §4.2–4.3、T02 §3；T03 §2–3 |
| T03 | 2026-12-18 | `test/runtime-composition.test.js`（仓库测试，非上游文件） | 新增直接启动 vendored runtime 的组成契约测试：4 工具/指南/执行、路由 404/401、单连接、Provider/setup/OAuth、自定义 MCP、Provider 校验和；覆盖基线 §2–§4 与 T03 验收 | 基线 §2–§4；T03 §3 |

T03 未删除、但已不再被最小运行时挂载或加载的目标外模块（记入 T08 清理清单）：

- 路由/服务模块：`src/server/api/{connection-routes,runtime-app-routes,event-verification-routes,policy-routes,run-log-routes,scope-routes,transit-file-routes,trigger-routes,oauth-client-routes,marketplace-routes,saas-project-routes,saas-oauth-routes}.js`、`src/server/oauth/**`、`src/server/proxy/**`、`src/server/files/**`、`src/server/event-verification/**`、`src/server/api/runtime-jwt.js`、`src/cloudflare/**`。
- 能力目录：`src/marketplace/**`、`src/saas/**`、`src/triggers/**`（注意：KEEP `github` Provider 的 executors 仍导入 `src/triggers/common/*` 与签名模块，清理时不得删除其依赖）、`src/mail/**`、`src/server/storage/postgres/**`（若 T08 决定移除可选 PostgreSQL 后端及 `pg` 依赖）。
- 数据库 store 类与迁移表：`SqliteRuntimeTokenStore`、`SqliteRuntimePolicyStore`、`SqliteRunLogStore`、`SqliteIdempotencyStore`、`SqliteMarketplaceStore`、`SqliteOAuthClientStore`/`Code`/`Token`/`SigningKey` 等类与完整 SQL 迁移保留（直接组装宿主或旧数据目录兼容）；最小运行时不再构造它们，`runs` 表保持 0 行。
- 目标外模块未改写 Provider 执行路径；KEEP Provider 文件与 catalog 校验和不变。
