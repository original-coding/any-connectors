# T07 控制台收尾

> Status: ready-for-agent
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

（完成后填写：提交号、命令、结果、UI 覆盖清单、截图位置、偏差/未验证项。）
