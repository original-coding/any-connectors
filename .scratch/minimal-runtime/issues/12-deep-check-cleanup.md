# T12 深度复核清理：OAuth 回调覆盖、策略残留与文档核对

> Status: resolved
> Slice: 复核清理
> Blocked by: T11
> Write scope: `vendor/open-connector/**`、`test/**`、`docs/**`、`README.md`、`AGENTS.md`、`vendor/open-connector/UPSTREAM.md`、`.scratch/minimal-runtime/**`。不改写 KEEP Provider 文件；不触碰 `tmp/acceptance`（重新部署时除外）。

## 背景

T11 之后对仓库做深度复核，发现以下问题并修复：

1. **OAuth 回调链路缺少集成覆盖**：T10/T11 重写了 OAuth state-only 流、retirement fence 与 connection-store，但现有测试只覆盖 OAuth 配置/授权 URL，未覆盖 `/oauth/callback` 完整换取、state 一次性、拒绝回调、重放/非法 state、换取失败、凭据加密与日志脱敏。
2. **内部策略仍保留已移除能力的分支**：`core/action-policy.js` 仍含 trigger/proxy/scope/token 规则与 `core/scope` 类型；目标运行时无策略治理/多连接/触发器/代理，只需默认放行的内部执行边界（保留判断项），应删除无用规则代码。
3. **文档数字/计数漂移**：新增 59 项测试后仍写 58；vendor 文件分类在多个文档中重复计数（assets 与 JSON 重叠）；`connect-app.d.ts` 仍注释 connection-request store；`mcp-client.test.js` 注释仍写 runs 表 0 行；core-chain-checklist 第 6 节标题未含 T10/T11/T12；验收记录需补 T12 复核结果与最终部署快照。

## 验收

- 新增 OAuth 回调集成测试（假 provider `oauth.exchangeCode`）覆盖：配置→授权→回调保存连接→动作执行→state 重放/非法/缺失/换取失败/拒绝回调→删除连接→SQLite 加密与日志/响应不泄露凭据；`oauth_states` 消费后清空。
- `core/action-policy.js` 仅保留默认放行边界（`evaluate`/`evaluateConnection` 始终允许），删除 trigger/proxy/scope/token 规则与 `core/scope.d.ts`；调用方保持兼容；相关测试通过。
- 文档计数/文件分类/注释/标题一致；新增 T12 记录；`UPSTREAM.md` 修改记录与清理结论更新。
- 全量验证：`npm test`（59 项）、`ANY_CONNECTORS_NETWORK_TESTS=1 npm test`、`node scripts/check-docs.mjs`、`node scripts/acceptance.mjs`、`node scripts/ui-check.mjs`（19 组）、`npm run verify`、`node scripts/baseline.mjs`（fixture 未变）、`node scripts/measure-runtime.mjs`；人工验收环境按最终提交重新部署并验证（快照 `feature/minimal-runtime-v2@03228a4b`，5 表 schema/4 工具/23 路径/鉴权实测通过）。

## Resolution

（完成后填写。）

## Resolution

- **提交**：`3159aeb`（T12：深度复核清理：OAuth 回调覆盖、策略残留裁剪与文档核对）；直接在集成分支 `feature/minimal-runtime-v2` 完成。
- **OAuth 回调覆盖**：新增 `test/oauth-callback.test.js`（假 provider `oauth.exchangeCode`，不访问真实授权服务器），覆盖配置→授权→公开 `/oauth/callback` 换取并保存唯一连接→真实动作执行→state 重放/缺失/未知/换取失败/拒绝回调→删除连接；断言 SQLite 原文与日志/响应均不含 token/secret、`oauth_states` 消费后清空、连接摘要无命名连接字段。
- **策略残留裁剪**：`core/action-policy.js` 252 行上游策略/触发器/代理/scope/token 规则收敛为默认放行的内部执行边界（`evaluate`/`evaluateConnection` 始终允许），删除 `core/scope.d.ts`，`policy-snapshot` 不再构造规则，移除 `actionPolicy` 运行时配置项；MCP/执行/鉴权行为不变，无策略路由/字段/规则。
- **文档/注释**：修正文件分类重复计数、测试计数（59 项）、`connect-app.d.ts`、`mcp-client.test.js`、checklist 第 6 节标题、T01–T12 范围与最终数字；UPSTREAM 增加 T12 修改记录与清理结论。
- **验证**：`npm test` 59/59；`ANY_CONNECTORS_NETWORK_TESTS=1 npm test` 59/59；`check-docs` 30；`acceptance`；`ui-check` 19 组；`npm run verify`；`baseline.mjs`（fixture 未变）；`measure-runtime.mjs`（vendor 1,664,148 bytes / 321 文件 / 11 依赖、`node_modules` 92 包 / 28.3 MiB、启动 10ms / RSS 77.9→83.0→88.7MB）；`provider-list.test.js` 6/6（KEEP 校验和不变、裁剪幂等）。人工验收环境按最终提交重新部署并验证（快照 `feature/minimal-runtime-v2@03228a4b`，5 表 schema/4 工具/23 路径/鉴权实测通过）。
- **边界**：OAuth 回调自动化使用假 `exchangeCode` 钩子；真实 GitHub OAuth、真实企业微信、真实禅道 21.7.9、真实外部 MCP 仍为人工验证项；旧数据目录/备份不兼容当前 schema。
