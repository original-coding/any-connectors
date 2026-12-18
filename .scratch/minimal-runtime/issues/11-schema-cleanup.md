# T11 存储与 schema 清理：移除上游迁移与多连接残留

> Status: resolved
> Slice: 运行时/存储
> Blocked by: T10
> Write scope: `vendor/open-connector/**`（storage/schema/相关 store 与类型、`assets/open-connector/schema.sql`）、`src/runtime-manager.js`、`scripts/measure-runtime.mjs`、`test/**`、`docs/**`、`vendor/open-connector/UPSTREAM.md`、`.scratch/minimal-runtime/**`。不改写 KEEP Provider 文件；不触碰 `tmp/acceptance`（重新部署时除外）。

## 背景

T10 已移除 API/服务层的命名连接与选择器，但存储层仍沿用 OpenConnector 上游的 24 个 SQLite 迁移文件与完整 schema（`connections` 以 `(service, connection_name)` 为主键、包含 `runs`/`runtime_tokens`/`connection_requests` 等无用表、`scope`/`saas`/trigger 兼容列），文档里也因此出现“迁移/不迁移旧数据/历史非默认行”等说法。按用户决定彻底清掉上游 schema/迁移，只保留当前单连接运行时需要的最小 schema。

## 目标

1. **最小当前 schema**：以单个 `assets/open-connector/schema.sql` 取代 24 个迁移文件与迁移框架；建表仅为当前能力所需：
   - `connections`（`service` 主键、`id` 唯一、`revision`、`value`、`updated_at`）——每个 Provider 一份连接，无 `connection_name`/`scope`/`saas`/trigger 列；
   - `connection_retirements`（`service` 主键、`generation`）——OAuth/断开栅栏；
   - `oauth_client_configs`（`service` 主键、`value`、`updated_at`）；
   - `oauth_states`（`state` 主键、`value`、`created_at`、`service`）；
   - `custom_mcp`（`service` 主键、`name_key`、`display_name`、`endpoint`、`transport`、`auth_json`、`enabled`、`actions_json`、`last_synced_at`、`sync_error`、`revision`）。
2. **存储层去多连接/迁移残留**：
   - 删除迁移框架（`migration-source`、`runtime_migrations`、迁移目录复制/传递）与 24 个迁移；`SqliteRuntimeDatabase` 启动时执行 `schema.sql`；`getConnectorBuildOptions` 复制 `schema.sql`；`runtime-manager`/`measure-runtime` 使用 `schemaFile`。
   - `connection-store` 改为按 `service` 读写（无 `connection_name`/`scope`/saas/trigger SQL）；`connection-service`、`credential-resolver`、`oauth-state-store`、`connection-retirement` 同步为 service-keyed。
   - 移除不再引用的 `saas-project-store`、`core/scope` 与相关类型/注释/缓存路径（`cache-policy` 中 connection-requests/saas 路径）；清理 `runtime-sql` 仅保留实际使用函数；`action-runner` 注释不再提 `runs` 表。
3. **文档同步**：
   - 移除“迁移/旧数据不迁移/历史非默认行/default 键/完整迁移/`runs` 表 0 行”等表述；写明当前单一 schema 与 5 张表、旧数据目录不支持（直接重置数据目录）、无迁移框架/历史表。
   - 基线脚本仍使用上游原生 1.12.1（含其迁移）作为对照，需在基线/参考文档区分说明：原生基线用上游迁移，本项目运行时用最小 schema。
   - 更新 `UPSTREAM.md`（T11 修改记录、清理结论、体积/文件数/启动数据）、technical-design、reference/openconnector、connector-packages、runbook、functional-design、implementation-plan（数据说明）、acceptance-record、core-chain-checklist、README/AGENTS 如有涉及。
4. **测试与验收**：
   - 更新测试：`sqlite_master` 表集合恰为上述 5 表；无 `runs` 表；连接/断开/OAuth/凭据刷新/备份恢复/重置/自定义 MCP 在最小 schema 下通过；选择器仍被忽略、只读写默认连接；`test/provider-list.test.js` KEEP 校验和与裁剪幂等通过。
   - 运行 `npm test`、`ANY_CONNECTORS_NETWORK_TESTS=1 npm test`、`node scripts/check-docs.mjs`、`node scripts/acceptance.mjs`、`node scripts/ui-check.mjs`、`npm run verify`、`node scripts/baseline.mjs`（fixture 未变）、`node scripts/measure-runtime.mjs`。
   - 重新部署人工验收环境（`tmp/acceptance`，端口 4320）并验证；部署会重置数据（旧 schema 数据不保留，符合当前策略）。

## 验收

- 仓库中无迁移框架/迁移文件/旧 schema 表与多连接存储列；运行时只创建 5 张目标表；schema 初始化失败可明确报错；备份/恢复/重置正常。
- 自动化全绿；文档与实现一致且无“迁移/旧数据/历史行”误导表述；UPSTREAM 记录完整；人工验收环境按新提交运行。

## Resolution

（完成后填写。）

## Resolution

- **提交**：`3bc4a1e`（T11：移除上游迁移与旧 schema，改为最小当前 SQLite schema）；直接在集成分支 `feature/minimal-runtime-v2` 完成。
- **实现**：
  - 删除 24 个上游迁移与迁移框架（`migration-source`、`runtime_migrations`、迁移目录复制/传递），新增 `assets/open-connector/schema.sql`（5 表：`connections` 按 `service` 主键、`connection_retirements`、`oauth_client_configs`、`oauth_states`、`custom_mcp`）；无 `connection_name`/scope/saas/trigger 列与 `runs`/`runtime_tokens`/`connection_requests` 等历史表。
  - `connection-store`/`connection-service`/`credential-resolver`/OAuth state/retirement fence 改为 service-keyed；删除 `saas-project-store`、`core/scope`；`runtime-sql` 仅保留使用函数；`connector-runtime`/`connector-build`/`runtime-manager`/`measure-runtime` 使用 `schemaFile`；`cache-policy` 清理已移除路径。
  - 文档移除“迁移/旧数据不迁移/历史非默认行/default 键/完整迁移/`runs` 表 0 行”等表述，改为当前最小 schema 与“旧数据目录不支持、重置重建”；明确基线脚本仍用原生 1.12.1（含上游迁移）作对照；同步 UPSTREAM/technical-design/reference/connector-packages/runbook/functional-design/implementation-plan/acceptance-record/checklist。
- **验证**（Node v24.22.1）：
  - `npm test`：58/58 通过（`sqlite_master` 恰为 5 张表、无 `runs` 表；连接/断开/OAuth/凭据刷新/备份恢复/重置/自定义 MCP 在最小 schema 下通过）；`ANY_CONNECTORS_NETWORK_TESTS=1 npm test`：58/58 通过。
  - `node scripts/check-docs.mjs`：29 个 Markdown 通过；`node scripts/acceptance.mjs`、`node scripts/ui-check.mjs`（19 组）、`npm run verify` 通过。
  - `node scripts/baseline.mjs`：exit 0，fixture SHA-256 `ac20e99e…` 未变（原生对照仍用上游迁移）；`node scripts/measure-runtime.mjs`：vendor 1,674,173 bytes / 322 文件 / 11 依赖，`node_modules` 92 包 / 28.3 MiB，启动 10ms、RSS 78.8→83.4→89.3MB、4 Provider / 217 动作。
  - `test/provider-list.test.js` 6/6（KEEP 校验和不变、裁剪幂等）。
  - 人工验收环境按最新提交重新部署（`tmp/acceptance`，端口 4320，快照 `a8bfe5f3`，数据重置为当前 schema）；部署后实测仅 5 张当前表、`connections` 无 `connection_name`，健康检查/4 工具/`/openapi.json` 通过。部署时发现 `deploy` 未按文档重置旧数据目录，已在 `a8bfe5f` 修复为部署时删除并重建 `data/`。
- **边界**：旧版本数据目录/备份不兼容当前 schema（升级需重置数据目录并重新接入；凭据不迁移）；真实 GitHub OAuth、真实企业微信、真实禅道 21.7.9、真实外部 MCP 仍为人工验证项。
