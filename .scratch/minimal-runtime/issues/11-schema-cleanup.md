# T11 存储与 schema 清理：移除上游迁移与多连接残留

> Status: in_progress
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
