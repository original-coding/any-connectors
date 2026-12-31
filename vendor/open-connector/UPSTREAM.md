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
| `gitlab` | `src/providers/gitlab/**` | `assets/open-connector/catalog/apps/gitlab.json` | 6 |

裁剪方式（由 `scripts/prune-runtime.mjs` 执行，幂等，可重复运行）：

1. 从完整 tarball 解包并整体复制到 `vendor/open-connector/`。
2. 删除非 KEEP 的 `src/providers/<service>/` 目录（1,783 个）与 `assets/open-connector/catalog/apps/<service>.json`（1,783 个）。
3. 重建 `src/providers/registry.generated.js`：只保留 KEEP 的 executor 懒加载导入。
4. 用上游 `src/catalog-index.js` 的 `createCatalogIndex` 重建 `assets/open-connector/catalog/apps-index.json`，只索引 KEEP 的 5 个 catalog 文件；保留 `apps/empty`（若存在）。
5. 目标运行时模块按 [技术设计](../../docs/technical-design.md) 第 3 节收敛：非 KEEP Provider、目标外路由/能力目录、未引用模块、上游迁移框架与历史表删除；当前 SQLite 只保留 `assets/open-connector/schema.sql` 的 5 表最小 schema 与最小运行时实际构造的 store；`package.json`、exports 与许可证文件随依赖收敛更新；`README.md` 已替换为目标 runtime 说明（逐项登记在“修改记录”）。

除 `src/providers/registry.generated.js` 与 `assets/open-connector/catalog/apps-index.json` 两个生成文件及“修改记录”登记的运行时文件外，`vendor/open-connector/` 中其余文件与上游 1.12.1 解包内容逐字节一致；KEEP Provider 源码与 catalog 文件始终与上游逐字节一致（见第 4 节校验和）。目标外模块的删除与保留清单见“修改记录”。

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

实测环境：Node v24.22.1、npm 11.19.1。

| 项 | 实测值 |
| --- | --- |
| 裁剪后 `du -sh vendor/open-connector` | 2.8M（随文件系统块分配浮动；以文件内容合计为准） |
| 裁剪后文件数 | 328 个文件：157 个 `.js`、158 个 `.d.ts`、7 个 JSON（5 个 catalog、`apps-index.json`、`package.json`）、`schema.sql`、5 个许可证/README/本文件 |
| 上游保留文件内容合计 | 约 1.77M（实测 1,853,004 bytes / 1.77 MiB，含本文件；以 `measure-runtime` 为准） |
| KEEP Provider 源码文件 / catalog 文件 | 46 / 5 |
| 数据库 schema | 1 个 `assets/open-connector/schema.sql`（5 张表：connections、connection_retirements、oauth_client_configs、oauth_states、custom_mcp）；无迁移框架、无 PostgreSQL/`runs` 等历史表 |
| vendor `package.json` 声明的直接依赖 | 11 个 |
| 安装后 `node_modules` | 92 个包（含嵌套 `package.json`）、`du -sh node_modules` 40M、内容合计 29,639,067 bytes（28.3 MiB） |
| 启动（`node scripts/measure-runtime.mjs`，默认 KEEP 5 个 Provider） | `startMs` 10；RSS 79 → 84.3 → 89.9 MB；`providerCount` 5；`actionCount` 237 |

说明：

- 体积对比基线：完整 1.12.1 解包 175M / 9,949 文件；当前裁剪后 `du -sh` 约 2.8M / 328 文件（KEEP Provider 源码 46 个、catalog 5 个、`schema.sql` 1 个、`UPSTREAM.md` 与其他许可证/README 文件）。
- 依赖：vendor `package.json` 声明 11 个直接依赖；安装后 `node_modules` 92 个包 / 28.3 MiB。运行时只用 SQLite（`dataDir/runtime/connect.sqlite`），不包含 PostgreSQL 后端、`pg` 或 `postgresql/*.sql`。
- 启动耗时与 RSS 为单次实测，会随机型负载波动；依赖树与 `node_modules` 大小由锁文件决定。
- 运行 `node scripts/measure-runtime.mjs` 可重放上述数据；`--providers=a,b` 可测指定 Provider 子集，`--providers=` 测空 Provider 集。

## 4. 保留文件校验和

路径相对 `vendor/open-connector/`；SHA-256 为文件内容摘要。清单覆盖全部 KEEP Provider 源码（`src/providers/<keep>/**`）与 KEEP catalog 文件（`assets/open-connector/catalog/apps/<keep>.json`），与上游 1.12.1 tarball 逐字节一致。这些文件不得修改；`test/provider-list.test.js` 校验本表与文件一一对应。

| 文件 | SHA-256 |
| --- | --- |
| `assets/open-connector/catalog/apps/github.json` | `23b8966d839da6ff21907ed6d34e6024efff209d763b5063be679d1a94c797d7` |
| `assets/open-connector/catalog/apps/gitlab.json` | `266d23fdb9c6c3dca5115e5a6c799ad6e3f7bd890adaf3c35951e4467528b980` |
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
| `src/providers/gitlab/executors.d.ts` | `34bb2af650461141123888d088e5a6ad802278e33444cd0abc2916015de9f9b8` |
| `src/providers/gitlab/executors.js` | `8809a1877bac56fa2b6cd2ce7c5a3f6dfbc4468416cce30ec4cc0a1e0bd12972` |
| `src/providers/gitlab/trigger-on-project-event.d.ts` | `2834909a2d06b9b3110b1a5ee0fb739368e5dacd9c6c01c054c458f478f497c0` |
| `src/providers/gitlab/trigger-on-project-event.definition.d.ts` | `88d5c1a350d73656268faaf9fd8f80ff3ce86d69e8561682980299f5aeed0371` |
| `src/providers/gitlab/trigger-on-project-event.definition.js` | `de888aa5089131a3165994df5ec59691bdcd4483fc248b92b68a7cebd6baf093` |
| `src/providers/gitlab/trigger-on-project-event.js` | `dee67c9eb828e6e04486ff40a3865f8e01d9b2f86f86de8be07797ce39de9d50` |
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

## 5. 修改记录

> 本节记录当前 vendor 与上游 1.12.1 的差异，不记录迭代过程。修改运行时模块或清理文件时直接更新本节。

### 5.1 当前差异

| 范围 | 文件 | 当前行为 |
| --- | --- | --- |
| MCP 工具 | `src/mcp.js`、`src/mcp.d.ts` | 恰 5 工具（保留 `list_connections`）；`list_connections` 仅返回已启用连接并返回 `connectionName/accountLabel/default/available` 安全摘要；`get_action_guide`/`execute_action` 支持可选 `connectionName`（缺省使用服务默认连接）；`capability.connection` 含 `connectionName`/`enabled`/`default`，剥离控制台 `publicValues`；`capability` 去 `policy`，不增加 `inputSchema`/`outputSchema`；`execute_action` 结果无 execution/audit/connection 元数据；无 resources/prompts；instructions 描述 5 工具与连接选择；`initialize` 的 `serverInfo.version` 可由宿主通过 `mcpServerVersion` 传入（默认保持 `oomol-connect@0.1.0`） |
| 网络策略 | `src/core/request.js`、`src/core/request.d.ts`、`src/core/guarded-fetch.js`、`src/core/guarded-fetch.d.ts`、`src/providers/provider-runtime.js`、`src/providers/provider-runtime.d.ts` | 新增按调用的 `allowLoopback` 选项：仅显式许可时可访问 127.0.0.0/8、::1、localhost 与解析到回环的地址；link-local、云元数据、multicast、其他保留地址仍阻止；默认不放开，DNS 解析与重定向同样受控 |
| 动作指南 | `src/server/api/action-markdown.js`、`src/server/api/action-markdown.d.ts` | 保持上游指南形态（Execute 示例、参数表、scopes/permissions/connection/notes、MCP connectionName 提示），不增加原始输入/输出 Schema；去 `Execution Policy`；MCP 与 HTTP 指南除 Execute 传输示例外同源 |
| 鉴权与公开面 | `src/server/api/auth.js`、`src/server/api/auth.d.ts` | 单一本地 Bearer Token（常量时间比较）；公开路径仅 `/health`、`/oauth/callback*` 与由边缘提供的静态资源/发现文档；无 cookie 会话、tenant/scoped token、JWT、入站 OAuth AS、事件的 admin/runtime 分支 |
| 执行与路由 | `src/server/actions/action-runner.js`、`src/server/api/runtime-api.js`、`src/server/api/runtime-execution-routes.js`、`src/server/api/runtime-catalog-routes.js`、`src/server/api/console-catalog-routes.js`、`src/server/api/console-oauth-routes.js`、`src/server/api/mcp-routes.js`、`src/server/api/docs-routes.js`、`src/server/api/openapi.js`、`src/server/api/policy-snapshot.js`、`src/server/connect-server.js`、`src/server/connect-app.js`、`src/server/connector-runtime.js` | 仅保留目标路由与 23 条 OpenAPI 路径；移除 proxy、trigger、event verify、runs、files、scopes、runtime tokens、OAuth AS、SaaS、marketplace、auth session、`/docs`、MCP resources 与连接请求流；连接路径支持 `PATCH` 启停/改名/设为默认；`/v1/actions/:id` 支持 `connectionName` 并成功 `meta:{}`、失败 `meta:{actionId}`；执行无审计与连接元数据；内部策略边界默认放行；透传宿主 `mcpServerVersion` 到 MCP `initialize` 的 `serverInfo` |
| 连接与 OAuth | `src/connection-service.js`、`src/connection-service.d.ts`、`src/connection-store.d.ts`、`src/execution-target.js`、`src/execution-target.d.ts`、`src/oauth/oauth-flow-service.js`、`src/oauth/oauth-flow-service.d.ts`、`src/oauth/oauth-client-config-service.js`、`src/server/storage/connection-store.js`、`src/server/storage/connection-store.d.ts`、`src/server/storage/connection-retirement.js`、`src/server/storage/connection-retirement.d.ts`、`src/server/storage/oauth-state-store.js`、`src/credential-resolver.js`、`src/server/storage/oauth-client-config-store.js`、`src/server/api/http-utils.js`、`src/server/api/console-oauth-routes.js` | 同一 service 多个命名连接，连接名称可独立修改；服务级默认连接指针（第一个连接自动成为默认，可指定任意已接入连接），`connectionName` 选择，未提供时使用默认连接；控制台连接摘要含 `publicValues`（仅 Provider 声明的非敏感字段，供编辑凭据预填），Agent 面剥离；连接可单独停用/启用，停用保留凭据并从 MCP 列表/动作可用性/指南/执行中移除；OAuth 授权 state 绑定 `connectionName`，回调写入对应连接；OAuth 配置摘要不回显 secret，`extra` 中声明的 secret 被省略；无连接请求流/`connectionId`/appId/SaaS 分支；已保存凭据健康检查：内部 `POST /api/connections/:service/check` 支持 `connectionName`，调用 `credentialValidators`，结果持久化为该连接的 `healthCheckedAt`/`healthErrorCode`，保存连接时同步记录成功状态；旧单连接数据不迁移 |
| 存储与 schema | `src/server/storage/sqlite/runtime-store.js`、`src/server/storage/node-runtime-database.js`、`src/server/connector-runtime.js`、`src/server/connector-build.js`、`src/server/storage/runtime-sql.js`、`assets/open-connector/schema.sql` | 仅 SQLite；启动执行 5 表最小 schema；`connections` 以 `(service, connection_name)` 唯一并含 `enabled`/`is_default`（部分唯一索引保证每服务最多一个默认）与 `health_checked_at`/`health_error`；`connection_retirements` 以 `(service, connection_name)` 为主键；`oauth_states` 含 `connection_name`；`custom_mcp` 含 `allow_loopback`；检测到旧单连接 schema 时拒绝启动；旧多连接数据按名为 `default` 的连接优先、否则最早连接回填默认指针；无迁移框架、`runs`/`runtime_tokens`/`connection_requests` 等表与 PostgreSQL 分支 |
| 自定义 MCP | `src/custom-mcp/service.js`、`src/custom-mcp/service.d.ts`、`src/custom-mcp/definition.d.ts`、`src/custom-mcp/registration.js`、`src/custom-mcp/runtime.js`、`src/server/api/custom-mcp-input.js`、`src/server/api/custom-mcp-routes.js`、`src/server/storage/custom-mcp-store.js`、`src/server/connect-app.js` | 移除 `syncConnectionId`/`connectionId` 分支，同步始终使用默认连接；同步结果写入所用连接的 `healthCheckedAt`/`healthErrorCode`（失败码 `mcp_sync_failed`）；同步时 `ConnectionError` 映射为 404 `connection_not_found` 或 400 `invalid_input`；无资源处理器；新增按服务的 `allowLoopback`（默认 false），仅 none/headers 可用，OAuth2 回环拒绝，创建/更新与同步执行均按记录权限放行回环；同一服务的同步请求串行化并在刷新后的最新快照上执行，避免后台检查与创建/手动同步竞争导致 `custom_mcp_conflict` |
| Provider 元数据 | `src/catalog-store.js` | 序列化 Provider 时移除 `triggers`/`triggerPermissions`；catalog 文件不改 |
| 依赖与类型 | `src/providers/provider-executors.d.ts`、`package.json`、根 `package-lock.json` | 移除全量 Provider 动作名生成文件与目标外能力依赖；直接依赖 11 个；不支持 PostgreSQL/`pg` |
| 运行文档 | `README.md` | 目标 runtime 的简明说明（来源、5 工具、23 路径、维护约定、许可） |
| 类型兼容 | `src/core/action-policy.js`、`src/core/action-policy.d.ts` | 策略规则裁剪为默认放行执行边界，不暴露策略路由/字段/规则 |

> 仓库测试与脚本（`test/**`、`scripts/**`）不属于上游文件，不在 vendor 修改记录内；共享契约见 `scripts/runtime-contract.mjs`。

### 5.2 已删除的上游模块与资产

- 路由与服务：`src/server/api/{connection-routes,runtime-app-routes,event-verification-routes,policy-routes,run-log-routes,scope-routes,transit-file-routes,trigger-routes,oauth-client-routes,marketplace-routes,saas-project-routes,saas-oauth-routes}.js`、`src/server/api/{runtime-jwt,policy-input,connection-input,console-paths,saas-completion-page}.js`、`src/server/oauth/**`、`src/server/proxy/**`、`src/server/files/**`、`src/server/event-verification/**`、`src/server/cloudflare/**`、`src/server/actions/{action-idempotency,run-log-summary}.js`。
- 能力目录：`src/marketplace/**`、`src/saas/**`、`src/mail/**`、`src/triggers/**` 中除 KEEP Provider 及类型声明实际依赖外的模块（`maintenance`、`managed-webhook`、`request`、`resources`、`store`、`subscriptions`、`trigger-runner`，`sources/*` 除 `configuration`/`definition` 类型存根，`common/config.js`）。
- 其他：`src/core/{custom-ca-fetch,guarded-socket,guarded-websocket,remote-http,sm3,streaming-json,teams-bot-connector,uuid-v7}.js`、`src/custom-mcp/resources.js`、`src/providers/{action-contracts.generated,http-json-runtime,provider-files}.js`、`src/server/storage/{postgres/**,trigger-store}.js`、`src/server/storage/{runtime-store,runtime-token-service,oauth-as-stores,runtime-policy-store,idempotency-store}.{js,d.ts}`、`src/server/storage/connection-request-store.{js,d.ts}`、`src/server/storage/migration-source.{js,d.ts}`、`src/server/storage/saas-project-store.{js,d.ts}`、`src/core/scope.{js,d.ts}`。
- 迁移资产：`assets/open-connector/migrations/*.sql`（24 个 SQLite 迁移）与 `assets/open-connector/migrations/postgresql/*.sql`（15 个 PostgreSQL 迁移）。
- 生成文件替换：`src/providers/registry.generated.js` 仅保留 KEEP Provider 的懒加载导入；`assets/open-connector/catalog/apps-index.json` 仅索引 KEEP catalog；根 `node_modules` 依据 `package.json` 安装后不再包含 `pg` 及 PostgreSQL 相关包。

### 5.3 保留且不加载的上游模块

- 类型存根与类型模块：`src/core/types.js`、`src/catalog-localization/types.js`、`src/connection-store.js`、`src/server/storage/runtime-database.js`、`src/triggers/common/{types,configOptions,proxy}.js`、`src/triggers/metadata.js`、`src/triggers/sources/{configuration,definition}.js`、`src/core/provider-error-codes.js`、`src/triggers/common/poll.js`。原因：保留模块的 `.d.ts` 引用其类型；运行时入口不加载这些模块，也不暴露对应路由/工具/能力。
- KEEP Provider 依赖：`src/triggers/common/{encoding,integration,json}.js` 与 `src/triggers/signature.js` 被 GitHub Provider 的 trigger 定义引用，必须保留；对应触发器路由与执行能力不暴露。
- 数据库与 store：`assets/open-connector/schema.sql` 创建 5 张目标表；`sqlite/runtime-store.js` 只保留 `SqliteRuntimeDatabase`（connections、oauth client config/state、custom MCP store）与 `SqliteOAuthClientConfigStore`；`connections` 无多连接/scope/SaaS/trigger 列；旧数据目录不兼容，重置数据目录即可重建。
- 其他目标核心依赖：`src/providers/{mcp-client,mcp-tools,provider-credentials,provider-executors,provider-loader,provider-proxy,provider-runtime}.js`、`src/core/guarded-fetch.js`；`src/catalog-localization/zh-CN/**` 为上游静态本地化数据，用于支持 `locale=zh-CN`。

### 5.4 约束与核对

- 不修改 KEEP Provider 源码与 catalog；`test/provider-list.test.js` 校验 SHA-256 清单、裁剪幂等与 Provider 清单。
- 修改运行时模块、删除文件或调整依赖时，同步更新本节、`scripts/runtime-contract.mjs` 与相关测试。
- 目标外能力不进入运行时；旧数据目录与旧备份不支持，升级需重置数据目录并重新接入。
