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
5. 目标运行时模块按 [技术设计](../../docs/technical-design.md) 第 3 节收敛：非 KEEP Provider、目标外路由/能力目录、未引用模块、上游迁移框架与历史表删除；当前 SQLite 只保留 `assets/open-connector/schema.sql` 的 5 表最小 schema 与最小运行时实际构造的 store；`package.json`、exports 与许可证文件随依赖收敛更新；`README.md` 已替换为目标 runtime 说明（T09，逐项登记在“修改记录”）。

T02 除 `src/providers/registry.generated.js` 与 `assets/open-connector/catalog/apps-index.json` 两个生成文件外，`vendor/open-connector/` 中每个文件均与上游 1.12.1 解包内容逐字节一致；T03 按目标组成收敛运行时模块与依赖；T08 完成目标外模块清理与 PostgreSQL 可选项移除；T09 按独立复核删除无调用方的 store/类型模块并收敛 README、OAuth 摘要与自定义 MCP 错误映射。KEEP Provider 源码与 catalog 文件始终与上游逐字节一致（见第 4 节校验和）；目标外模块的删除与保留清单见“修改记录”的清理结论。

`scripts/prune-runtime.mjs` 通过 `node_modules/@oomol-lab/open-connector`（npm `file:` 依赖创建的符号链接 → `vendor/open-connector`）定位目标；脚本先校验真实路径必须等于 `vendor/open-connector`，并确认 KEEP 的源码与 catalog 齐全后才删除非 KEEP 内容，避免误删或误改 npm registry 副本。`npm install` 的 `postinstall` 会运行该脚本。

### 复现/重放

在仓库根（或 worktree 根）执行；需要能访问完整 tarball（主工作区 `tmp/phase0/`）。项目 Node 由 `bash scripts/setup-env.sh` 准备：

```sh
bash scripts/setup-env.sh
sha256sum tmp/phase0/oomol-lab-open-connector-1.12.1.tgz
# 期望：265c43d2e97914cbc717bbbbd41dce9af1f28a2ec691eb9d32b1f045d6232e44
rm -rf tmp/upstream vendor/open-connector
mkdir -p tmp/upstream vendor
tar -xzf tmp/phase0/oomol-lab-open-connector-1.12.1.tgz -C tmp/upstream
cp -a tmp/upstream/package vendor/open-connector
git checkout -- vendor/open-connector/UPSTREAM.md   # 恢复仓库维护的来源、校验和与修改记录
./scripts/run.sh npm install --no-audit --no-fund     # 链接 node_modules 到 vendor，并运行 scripts/prune-runtime.mjs
./scripts/run.sh npm test                             # 校验 KEEP、UPSTREAM 校验和清单、链接与裁剪幂等
./scripts/run.sh node scripts/measure-runtime.mjs     # 复测体积、依赖与启动数据
```

说明：`git checkout -- vendor/open-connector/UPSTREAM.md` 恢复已提交版本；若正在编辑本文件，先保存再重放。

`npm test` 中的 `test/provider-list.test.js` 会核对“保留文件校验和”章节与 `vendor/open-connector/` 实际文件，任何 Provider 文件被改写都会失败；`scripts/prune-runtime.mjs` 连续执行两次后 vendor 内容不得变化。

## 3. 体积与依赖记录

实测环境：Node v24.22.1、npm 11.19.1；日期 2026-12-18（Asia/Shanghai）。

| 项 | 实测值 |
| --- | --- |
| 裁剪后 `du -sh vendor/open-connector` | 2.8M（随文件系统块分配浮动；以文件内容合计为准） |
| 裁剪后文件数 | 321 个文件：154 个 `.js`、155 个 `.d.ts`、6 个 JSON（4 个 catalog、`apps-index.json`、`package.json`）、`schema.sql`、5 个许可证/README/本文件 |
| 上游保留文件内容合计 | 约 1.59M（实测 1,664,148 bytes / 1.59 MiB，含本文件；以 `measure-runtime` 为准） |
| KEEP Provider 源码文件 / catalog 文件 | 40 / 4 |
| 数据库 schema | 1 个 `assets/open-connector/schema.sql`（5 张表：connections、connection_retirements、oauth_client_configs、oauth_states、custom_mcp）；无迁移框架、无 PostgreSQL/`runs` 等历史表 |
| vendor `package.json` 声明的直接依赖 | 11 个（T03 收敛；T08 移除 `pg`；原 33 个） |
| 安装后 `node_modules` | 92 个包（含嵌套 `package.json`）、`du -sh node_modules` 40M、内容合计 29,639,067 bytes（28.3 MiB） |
| 启动（`node scripts/measure-runtime.mjs`，默认 KEEP 4 个 Provider） | `startMs` 10；RSS 77.9 → 83.0 → 88.7 MB；`providerCount` 4；`actionCount` 217 |

说明：

- 体积对比基线：完整 1.12.1 解包 175M / 9,949 文件；裁剪后 `du -sh` 约 2.8M / 351 文件（上游保留 350 个 + `UPSTREAM.md`）。相对 T02 Provider 裁剪（568 文件 / 3.10M），T08 清理移除 207 个文件（96 个未引用运行时模块的 192 个 `.js`/`.d.ts` + 15 个 PostgreSQL 迁移），并移除 552KB 的 `action-contracts.generated.d.ts`（全量 Provider 动作名生成声明）与 `pg` 依赖树；T09 再移除 10 个文件（5 个无调用方 store/类型模块的 `.js`/`.d.ts`），vendor 361 → 351 文件、1,826,284 → 1,769,505 bytes，并替换目标 runtime README；T10 移除连接请求 store（-2 文件）并新增 `request-transaction.d.ts`（+1），vendor 351 → 350 文件、1,769,505 → 1,713,940 bytes；T11 移除 24 个迁移文件、迁移框架/旧 store/类型模块（`saas-project-store`、`core/scope` 等）并新增 `schema.sql`（+1），vendor 350 → 322 文件、1,713,940 → 1,674,173 bytes；T12 将 `core/action-policy.js` 252 行策略/触发器/代理/scope/token 规则裁剪为默认放行边界并删除 `core/scope.d.ts`，vendor 322 → 321 文件、1,674,173 → 1,664,148 bytes。
- 依赖：T03 将直接依赖 33 → 12，T08 移除可选 PostgreSQL 后端与 `pg` 后为 11 个（`@cfworker/json-schema`、`@modelcontextprotocol/client`、`@modelcontextprotocol/server`、`hono`、`jose`、`mdast-util-from-markdown`、`mdast-util-gfm`、`mdast-util-to-markdown`、`micromark-extension-gfm`、`minisearch`、`zod`）；`npm install` 后 `node_modules` 从 366 包 / 78.0 MiB → 106 包 / 28.7 MiB → 92 包 / 28.3 MiB，根 `package-lock.json` 同步更新。运行时只用 SQLite（`dataDir/runtime/connect.sqlite`），不再包含 PostgreSQL 后端、`pg` 或 `postgresql/*.sql`。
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
| T08 | 2026-12-18 | `src/server/connector-runtime.js`、`src/server/connector-runtime.d.ts`、`src/server/storage/node-runtime-database.js`、`src/server/storage/node-runtime-database.d.ts`、`src/server/storage/migration-source.js`、`src/server/storage/migration-source.d.ts`、`src/server/storage/runtime-database.d.ts` | 移除可选 PostgreSQL 后端与 `pg` 依赖：`createConnectorRuntime` 只创建 SQLite 数据库；`createNodeRuntimeDatabase` 只接受 `sqlite`；迁移源只读 SQLite `*.sql`；`RuntimeDatabase` 接口收敛为最小运行时实际构造的 5 个 store（connections、oauth client config/state、connection requests、custom MCP）；`postgres/**` 与 `migrations/postgresql/*.sql` 删除 | T03 修改记录（PostgreSQL 可选项）；T08 §C |
| T08 | 2026-12-18 | `src/connection-service.js`、`src/connection-service.d.ts`、`src/execution-target.js`、`src/execution-target.d.ts`、`src/oauth/oauth-flow-service.js`、`src/oauth/oauth-flow-service.d.ts` | 移除注入式 marketplace 与 SaaS OAuth 分支（`MarketplaceService`/`SaasOAuthService` 从未注入且对应路由/服务已删除）；连接、SaaS 连接摘要与执行目标保留本地/SaaS 路径，单连接与 OAuth 行为不变；`MarketplaceResolvedConnection` 与相关字段从声明移除 | T03 §2；T08 §C |
| T08 | 2026-12-18 | `src/server/api/runtime-api.js`、`src/server/api/runtime-api.d.ts` | 移除目标外 proxy/trigger 辅助（`serializeProxyFailure`、`serializeRuntimeTriggerPermissions`）及其类型引用；动作与连接序列化、错误映射保持不变 | T03 §2；T08 §C |
| T08 | 2026-12-18 | `src/server/storage/sqlite/runtime-store.js`、`src/server/storage/sqlite/runtime-store.d.ts` | 移除 `SqliteMarketplaceStore` 与 marketplace 配置密钥轮换分支（marketplace 能力与注入已删除）；迁移表与 `resetRuntimeData` 清理语句保留；其余保留 store 类不变 | T03 §2；T08 §C |
| T08 | 2026-12-18 | `src/server/storage/runtime-token-service.js`、`src/server/storage/runtime-token-service.d.ts` | 移除 `RuntimeTokenService` 实现与函数，仅保留 `RuntimeTokenRecord`/`RuntimeTokenSummary`/`IRuntimeTokenStore`/`RuntimeGrant` 类型契约（供保留的 SQLite token store 类与 auth 类型引用）；运行时 token 能力不加载、不挂载 | T03 §2；T08 §C |
| T08 | 2026-12-18 | `src/providers/provider-executors.d.ts` | 移除对 552KB 生成文件 `action-contracts.generated.d.ts` 的依赖与 `action-contracts.generated.{js,d.ts}`（全量 Provider 动作名声明，目标 Provider 集不需要）；`ProviderActionName(s)` 等类型改为字符串/记录泛型，KEEP Provider 的 `.d.ts` 引用保持兼容 | T02 Provider 子集；T08 §C |
| T08 | 2026-12-18 | `package.json`（vendor）、根 `package-lock.json` | 移除 `pg` 依赖并更新 lock；`npm install` 移除 14 个 PostgreSQL 相关包（`pg*`、`postgres-*`、`split2`、`xtend` 等） | T03 修改记录；T08 §C |
| T08 | 2026-12-18 | 无（仓库测试 `test/provider-list.test.js` 未改动） | 清理后复跑：继续校验 KEEP 校验和、`UPSTREAM.md` 清单、裁剪幂等与 Provider 清单；`npm test` 57/57 通过 | T02–T03 校验；T08 §E |
| T09 | 2026-12-18 | `src/server/api/auth.js`、`src/server/api/auth.d.ts` | 删除无调用方的 no-op `readRuntimeGrant`/`hasAdminBearer`/`hasAdminAuth` 及 `RuntimeGrant`/`Context` 类型引用 | T09 §7；grep 确认无调用方 |
| T09 | 2026-12-18 | `src/server/connect-server.js`、`src/server/api/cache-policy.js`、`src/server/api/cache-policy.d.ts` | 移除 `Cloudflare-CDN-Cache-Control` 响应头与字段及未用参数；删除恒等 `loggableRequestPath`，直接记录 path | T09 §8 |
| T09 | 2026-12-18 | `src/server/storage/sqlite/runtime-store.js`、`src/server/storage/sqlite/runtime-store.d.ts`、`src/server/storage/runtime-sql.js`、`src/server/storage/runtime-sql.d.ts`、`src/server/storage/node-runtime-database.d.ts`；删除 `src/server/storage/{runtime-store,runtime-token-service,oauth-as-stores,runtime-policy-store,idempotency-store}.{js,d.ts}` | 删除无调用方 store 类（token/OAuth AS/policy/idempotency/run log）与 `rotateSecretCodec`/`resetRuntimeData` 及仅为其服务的 helper/import；保留 `SqliteRuntimeDatabase`（connections、oauth client config/state、connection requests、custom MCP 五 store）、`SqliteOAuthClientConfigStore`、SQLite 迁移与 schema（`runs` 表保留且 0 行）；导入图核对后保留 13 个不被最小运行时到达的兼容/类型模块 | T09 §9；T08 清理结论更新 |
| T09 | 2026-12-18 | `src/server/api/custom-mcp-routes.js` | 同步时 `ConnectionError` 映射为 404 `connection_not_found` 或 400 `invalid_input`，不再返回 500 `internal_error` | T09 §3；OpenAPI 400/404 |
| T09 | 2026-12-18 | `src/server/api/http-utils.js` | 单连接 `readConnectionName` 同时拒绝 body/query `connectionId`（400 `unsupported_connection_name`），与文档“连接 ID 不接受”一致 | T09 §12 |
| T09 | 2026-12-18 | `src/oauth/oauth-client-config-service.js` | OAuth 配置摘要始终省略 Provider 声明为 secret 的 `clientConfigFields`，避免通过 `extra` 泄露 secret | T09 §2 |
| T09 | 2026-12-18 | `README.md` | 替换为目标 runtime 简明 README（来源/版本、目标组成、4 工具、23 条路径、维护约定、许可）；不含目标外能力 | T09 §10；修正原先把 README 记为已随依赖收敛更新的失实表述 |
| T09 | 2026-12-18 | 无（仓库测试/脚本与文档；`test/provider-list.test.js` 未改） | `scripts/runtime-contract.mjs` 统一 KEEP/OpenAPI 路径与方法/4 工具/禁用词；`npm test` 58/58、裁剪幂等、KEEP 校验和与基线 fixture 不变 | T09 §14–15 |

| T10 | 2026-12-18 | `src/connection-service.js`、`src/connection-service.d.ts`、`src/execution-target.js`、`src/execution-target.d.ts`、`src/server/actions/action-runner.js`、`src/server/actions/action-runner.d.ts`、`src/mcp.js` | 单连接化：移除命名连接/连接 ID 分支与 `unsupported_connection_name`、`normalizeConnectionName`；公共方法只读写内部固定 `default` 键；连接摘要与 MCP `capability.connection` 移除 `connectionName`/`default`；执行目标始终使用默认连接 | T10 §1–3；T03 选择器守卫被取代 |
| T10 | 2026-12-18 | `src/server/api/http-utils.js`、`src/server/api/http-utils.d.ts`、`src/server/api/console-catalog-routes.js`、`src/server/api/console-catalog-routes.d.ts`、`src/server/api/console-oauth-routes.js`、`src/server/api/runtime-execution-routes.js` | 删除 `readConnectionName`；连接保存/删除、OAuth 授权、动作执行与 `agent.md` 不再读取连接名/别名/连接 ID（请求中携带则忽略）；`/api/oauth/configs` 与连接摘要保持目标组成 | T10 §1–2 |
| T10 | 2026-12-18 | `src/oauth/oauth-flow-service.js`、`src/oauth/oauth-flow-service.d.ts`、`src/server/storage/oauth-state-store.js`、`src/server/storage/oauth-state-store.d.ts`、`src/server/connect-app.js`、`src/server/connect-app.d.ts`、`src/server/storage/sqlite/runtime-store.js`、`src/server/storage/sqlite/runtime-store.d.ts`、`src/server/storage/runtime-database.d.ts`、`src/server/storage/node-runtime-database.d.ts`；删除 `src/server/storage/connection-request-store.{js,d.ts}`，新增 `src/server/storage/request-transaction.d.ts` | OAuth 流改为 state-only：移除连接请求（start/get/cancel/reject）与 connection-request store 装配；请求事务类型迁移到 `request-transaction.d.ts`；OAuth state 固定使用 `default` 存储键 | T10 §4 |
| T10 | 2026-12-18 | `src/custom-mcp/service.js`、`src/custom-mcp/service.d.ts`、`src/custom-mcp/definition.d.ts`、`src/server/api/custom-mcp-input.js`、`src/server/api/custom-mcp-input.d.ts`、`src/server/api/custom-mcp-routes.js`、`src/server/storage/custom-mcp-store.js` | 移除自定义 MCP `syncConnectionId` 与同步 `connectionId` 字段/分支；同步始终使用默认连接；`customMcpSyncInput` 移除 | T10 §4；T09 §3 的 404 映射随选择器移除而删除 |
| T10 | 2026-12-18 | `src/server/api/openapi.js`、`src/server/api/runtime-api.js`、`src/server/api/runtime-api.d.ts` | OpenAPI 移除 `syncConnectionId`、连接摘要 `default` 字段与同步 `connectionId` 参数/描述；删除未使用的 `serializeRuntimeConnectedApp`/`serializeManagedConnection` | T10 §3；T09 清理延续 |
| T10 | 2026-12-18 | 无（仓库测试与文档；KEEP Provider 与 `package.json` 依赖未改） | 测试改为断言选择器被忽略、只读写默认连接、无 `unsupported_connection_name`、无命名连接字段；`npm test` 58/58、裁剪幂等、KEEP 校验和与基线 fixture 不变 | T10 验收 |

| T11 | 2026-12-18 | `assets/open-connector/schema.sql`（新增）；删除 `assets/open-connector/migrations/*.sql`（24 个）、`src/server/storage/migration-source.{js,d.ts}`、`src/server/storage/saas-project-store.{js,d.ts}`、`src/core/scope.{js,d.ts}` | 移除上游迁移框架与完整旧 schema，改用 5 张表的当前最小 schema（`connections` 按 service 主键、`connection_retirements`、`oauth_client_configs`、`oauth_states`、`custom_mcp`）；无 `connection_name`/scope/saas/trigger 列与 `runs`/`runtime_tokens`/`connection_requests` 等表；无旧数据兼容 | T11 §1–2；T10 后续 schema 清理 |
| T11 | 2026-12-18 | `src/server/storage/sqlite/runtime-store.js`、`src/server/storage/sqlite/runtime-store.d.ts`、`src/server/storage/node-runtime-database.{js,d.ts}`、`src/server/connector-runtime.{js,d.ts}`、`src/server/connector-build.js`、`src/server/storage/runtime-sql.{js,d.ts}`、`src/server/storage/request-transaction.d.ts`、`src/server/api/cache-policy.js` | 启动时执行 `schema.sql`（替代迁移循环/`runtime_migrations`）；`createConnectorRuntime`/`getConnectorBuildOptions` 改用 `schemaFile`；`runtime-sql` 仅保留 `decodeOAuthClientConfigs`/`readString`/`parseJson`；`cache-policy` 移除 connection-requests/saas 路径；`action-runner` 注释不再提 `runs` 表 | T11 §2；无迁移/旧表 |
| T11 | 2026-12-18 | `src/server/storage/connection-store.{js,d.ts}`、`src/connection-store.d.ts`、`src/server/storage/connection-retirement.{js,d.ts}`、`src/server/storage/oauth-state-store.{js,d.ts}`、`src/connection-service.js`、`src/connection-service.d.ts`、`src/credential-resolver.js`、`src/credential-resolver.d.ts`、`src/execution-target.d.ts`、`src/server/api/runtime-api.d.ts`、`src/server/api/runtime-api.js`、`src/core/action-policy.d.ts`（由 `core/scope` 改为最小 `ScopeFilter` 类型声明） | 连接存储改为按 `service` 读写（无 `connection_name`/`default` 键/`scope`/saas/trigger SQL）；`CredentialResolver`、OAuth state、retirement fence 同步 service-keyed；移除未用类型；`connection-retirement` 仅按 service | T11 §2；T10 单连接存储收敛 |
| T11 | 2026-12-18 | 无（仓库测试/文档/脚本；`scripts/measure-runtime.mjs` 改用 `schemaFile`；`scripts/baseline.mjs` 保持上游原生迁移作为对照） | 测试断言 `sqlite_master` 恰为 5 张表且无 `runs`；`npm test` 58/58、网络测试 58/58、裁剪幂等、KEEP 校验和与基线 fixture 不变 | T11 验收 |

| T12 | 2026-12-18 | `src/core/action-policy.js`、`src/core/action-policy.d.ts`、`src/server/api/policy-snapshot.js`、`src/server/connect-server.js`、`src/server/connect-app.js`、`src/server/connector-runtime.js`、`src/server/connector-runtime.d.ts`、`src/server/connect-server.d.ts`、`src/server/connect-app.d.ts`；删除 `src/core/scope.d.ts` | 删除上游策略治理/触发器/代理/scope/token 规则；`ActionPolicySnapshot` 仅保留默认放行的 `evaluate`/`evaluateConnection` 内部执行边界，`ActionPolicyService` 仅创建该快照；移除 `actionPolicy` 运行时配置项与 `policy-snapshot` 规则构造；协调者/执行器/MCP 行为不变（无策略路由/字段） | T12 §1；T11 目标组成收敛 |
| T12 | 2026-12-18 | 无（仓库测试/文档；`test/oauth-callback.test.js` 新增；`test/mcp-client.test.js` 注释、`connect-app.d.ts` 注释） | 新增 OAuth 回调集成测试（state 一次性、拒绝/重放/非法/换取失败、凭据加密与日志脱敏、删除连接、最小 schema）；`npm test` 59/59、网络测试 59/59、裁剪幂等、KEEP 校验和与基线 fixture 不变 | T12 验收 |

### 清理结论（T08 + T09 + T10 + T11 + T12）

**已删除（T08）**（96 个未引用模块，192 个 `.js`/`.d.ts`；另 15 个 PostgreSQL 迁移）：

- 路由/服务：`src/server/api/{connection-routes,runtime-app-routes,event-verification-routes,policy-routes,run-log-routes,scope-routes,transit-file-routes,trigger-routes,oauth-client-routes,marketplace-routes,saas-project-routes,saas-oauth-routes}.js`、`src/server/api/{runtime-jwt,policy-input,connection-input,console-paths,saas-completion-page}.js`、`src/server/oauth/**`（入站 OAuth AS 12 个模块）、`src/server/proxy/**`、`src/server/files/**`、`src/server/event-verification/**`、`src/server/cloudflare/**`、`src/server/actions/{action-idempotency,run-log-summary}.js`。
- 能力目录：`src/marketplace/**`、`src/saas/**`、`src/mail/**`、`src/triggers/**` 中除 KEEP GitHub Provider 及类型声明实际依赖外的模块（`maintenance`、`managed-webhook`、`request`、`resources`、`store`、`subscriptions`、`trigger-runner`、`sources/*` 除 `configuration`/`definition` 类型存根、`common/config.js`）。
- 其他：`src/core/{custom-ca-fetch,guarded-socket,guarded-websocket,remote-http,sm3,streaming-json,teams-bot-connector,uuid-v7}.js`、`src/custom-mcp/resources.js`、`src/providers/{action-contracts.generated,http-json-runtime,provider-files}.js`、`src/server/storage/{postgres/**,trigger-store}.js`。
- 迁移资产：`assets/open-connector/migrations/postgresql/*.sql`（15 个）。

**已删除（T09）**（5 个无调用方模块，10 个 `.js`/`.d.ts`）：`src/server/storage/{runtime-store,runtime-token-service,oauth-as-stores,runtime-policy-store,idempotency-store}.js` 及其 `.d.ts`；`sqlite/runtime-store.js` 中 token/OAuth AS/policy/idempotency/run log store 类与 `rotateSecretCodec`/`resetRuntimeData` 及其 helper/import 一并移除。

**已删除（T10）**（2 个文件）：`src/server/storage/connection-request-store.{js,d.ts}`（OAuth 连接请求流与多连接选择已移除）；新增 `request-transaction.d.ts` 承载保留 store 的请求事务类型。

**已删除（T11）**：`assets/open-connector/migrations/*.sql`（24 个）、`src/server/storage/migration-source.{js,d.ts}`、`src/server/storage/saas-project-store.{js,d.ts}`、`src/core/scope.{js,d.ts}`；新增 `assets/open-connector/schema.sql`。

**已删除（T12）**：`src/core/scope.d.ts`（策略规则清理后不再需要）；`core/action-policy.js` 中 trigger/proxy/scope/token 策略实现裁剪为默认放行边界。

**保留且不加载的目标外/兼容模块**（T11/T12 清理后导入图核对剩 12 个不被最小运行时到达）：

- 类型存根与类型模块：`src/core/types.js`、`src/catalog-localization/types.js`、`src/connection-store.js`、`src/server/storage/runtime-database.js`、`src/triggers/common/{types,configOptions,proxy}.js`、`src/triggers/metadata.js`、`src/triggers/sources/{configuration,definition}.js`、`src/core/provider-error-codes.js`、`src/triggers/common/poll.js`。原因：保留模块的 `.d.ts`（ConnectionService、ExecutionTarget、RuntimeApi、OAuth flow、GitHub trigger 定义与时间线类型）引用其类型；运行时入口不加载这些模块，也不暴露对应路由/工具/能力。
- KEEP Provider 依赖：`src/triggers/common/{encoding,integration,json}.js` 与 `src/triggers/signature.js` 被 GitHub Provider 的 trigger 定义引用，必须保留（无对应触发器路由/能力暴露）。
- 数据库 schema 与 store（T11）：无迁移框架/历史表；启动时执行 `schema.sql` 创建 5 张表（`connections` 按 service 主键、`connection_retirements`、`oauth_client_configs`、`oauth_states`、`custom_mcp`）；`sqlite/runtime-store.js` 只保留 `SqliteRuntimeDatabase`（构造 connections、oauth client config/state、custom MCP 四个 store）与 `SqliteOAuthClientConfigStore`；`connections` 无 `connection_name`/`scope`/saas/trigger 列；旧数据目录不兼容，重置数据目录即可重建。
- 其他目标核心依赖：`src/providers/{mcp-client,mcp-tools,provider-credentials,provider-executors,provider-loader,provider-proxy,provider-runtime}.js`、`src/core/guarded-fetch.js` 等；`src/catalog-localization/zh-CN/**`（26KB，52 个文件）为上游静态本地化数据，保留以支持 `locale=zh-CN` 的 Provider 字段与分类本地化。

T08 未改写任何 KEEP Provider 文件（校验和不变）、未改变 Provider 执行路径，也未删除最小运行时仍引用的目标模块。T09 同样未改写 KEEP Provider 文件（校验和不变）、未改变 Provider 执行路径；删除与修改均经导入图核对，测试、裁剪幂等与基线 fixture 均通过。T10 同样未改写 KEEP Provider 文件或改变 Provider 执行路径；T10 期间连接存储暂保留上游 schema（`default` 键），T11 已改为 service 主键的最小当前 schema，无迁移框架、历史表与多连接列；旧数据目录不支持（重置数据目录）。

