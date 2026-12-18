# T05 接入流程与可用性对齐

> Status: ready-for-agent
> Slice: 接入体验
> Blocked by: T04
> Write scope: `docs/core-chain-checklist.md`、`public/**`、`src/connector-service.js`、`src/wecom-scan-service.js`、`scripts/ui-check.mjs`、新增/调整测试（如 `test/onboarding.test.js`）、`.scratch` 记录。不修改 `vendor/**`；如发现 runtime 契约缺陷，记录并交由 T08/后续修复。

## 目标

按 [连接器接入实施标准](../../../docs/connector-onboarding-standard.md) 与功能设计第 3 节 7 环节，审计并修复控制台与控制面的接入体验，产出 `docs/core-chain-checklist.md`；让每个目标 Provider 的引导、字段、错误、状态、动作调试与 Agent 接入都对齐 OpenConnector 已验证流程与官方来源。

## 输入与上下文

- [功能设计](../../../docs/functional-design.md) 2.1–2.4、3、5；[技术设计](../../../docs/technical-design.md) 4.3–4.5；[实施计划](../../../docs/implementation-plan.md) T5；[T01 基线对照](../baseline-comparison.md)（setup/字段/接入响应结构）；[T04 ticket](04-edge-access-switch.md)。
- 目标 Provider：`github`、`hackernews`、`wecom_bot`、`wecom_mcp`、`zentao` + 自定义远端 MCP。
- 运行 UI 检查：`node scripts/ui-check.mjs`（需 Chrome/Playwright，本机已有：`/opt/google/chrome/chrome`、`/opt/dsh-e2e` 的 playwright-core）；Node 用 `.tools/node24/bin/node`；只使用自动化隔离数据目录（`data/acceptance*`）与假服务，不触碰 `tmp/acceptance` 人工验收环境。
- 现有 UI 功能较全，重点是审计缺口并修复，不重写。

## 7 环节审计清单（逐项检查并修复）

1. **Provider 列表/详情**：名称、描述（URL 可点）、官网入口、分类、鉴权方式、动作数与动作列表；数据来自 runtime 目录；禁用包/无 catalog 时状态正确。
2. **setup 字段**：所有鉴权方式与选择入口；每个字段标签/必填/可选/占位/说明/secret 提示/inputType；`registration`/`help` 帮助文案与链接；`oauthClient.expectedRedirectUri` 回调地址；`missingFields` 缺失 OAuth 配置提示；`auth.description` 与字段说明中的 URL 自动链接化（可点击、新窗口）；`connector.json` 的 `help.description`/`help.docsUrl` 作为补充引导；OAuth 表单也应展示 Provider 描述/帮助/字段说明/注册步骤，而不是仅在非 OAuth 分支展示。
3. **接入执行**：
   - 凭据校验成功/失败：失败提示脱敏、不覆盖旧连接；校验中按钮状态；“已校验/未验证”标识与 `credentialValidation` 一致；no-auth 连接。
   - OAuth：保存客户端配置（含错误提示）、发起授权、授权链接打开、回调完成态与连接刷新/轮询（或明确刷新指引）；缺失配置时提示。
   - 自定义远端 MCP：添加（no-auth/headers/oauth2、transport、service）、测试并同步、同步失败保留上次工具集合并显示 `syncError`、启用/禁用、更新（至少显示名/启停；`PATCH /api/custom-mcp/:service` 的“改”在 UI 可达）、删除；错误脱敏。
   - 企业微信机器人扫码：入口、二维码本地生成、5 分钟有效、轮询等待/成功/失败/过期、Secret 不出现、手动回退指引；失败/过期后仍可手动填写。
   - 连接保存/删除失败提示明确、脱敏、可操作。
4. **连接确认**：已连接/待配置/已禁用；已校验/未验证；启停/删除（Provider 包与 MCP 服务均覆盖）；连接信息不回显凭据；禁用保留连接、卸载删除连接。
5. **动作**：列表/搜索；指南（`/api/actions/:actionId/agent.md`，markdown 展示）；调试执行走 `POST /v1/actions/:actionId` 真实执行；输入示例/schema 加载（`GET /api/actions/:actionId`）；成功/失败/未知动作/无效输入提示脱敏可诊断；执行结果不展示执行审计 ID。
6. **Agent 接入**：MCP/HTTP/OpenAPI 地址正确；Token 查看/复制/轮换；客户端配置片段与实际参数一致（4 工具 `list_apps`、`search_actions`、`get_action_guide`、`execute_action`）；工具说明与 `/mcp/tools` 一致；空态/失败态清晰；链接在新标签页可达（OpenAPI）。
7. **状态与错误**：全站错误/空态/加载态明确；错误不含凭据、token、原始上游正文；404/400/401/502 映射合理；可操作提示（重试/回退/刷新）；无死链。

## 必须交付

1. **`docs/core-chain-checklist.md`**：按 7 环节 + 接入标准条目逐项列出：目标行为、实现位置（文件/接口）、验证方式/证据（测试名/UI 检查/人工步骤）、状态（通过 / 人工验证项 / 未验证及原因）。引用目标文档；不写变更历史；从 `docs/README.md` 或相关文档加入口由 T08 完成（可先在 T05 添加并告知 T08）。人工验证项如实标注：真实 GitHub OAuth、真实企业微信扫码/MCP URL、真实禅道 21.7.9。
2. **修复审计发现的所有自动化可覆盖缺口**（上述 7 项）；保持最小运行时与既有视觉语言；不引入新依赖（若确需新增，先说明用途/替代/体积并记录）。
3. **自动化覆盖**：
   - 更新 `scripts/ui-check.mjs` 覆盖：首页/详情官网与帮助链接、字段说明链接可点、鉴权方式切换、凭据校验成功/失败（假禅道 REST）、OAuth 表单与授权入口（GitHub 假配置）、自定义 MCP 添加/同步/失败保留/删除（假 MCP 服务）、企业微信扫码入口（模拟官方端点或至少入口/回退提示）、动作指南与真实调试、连接启停/删除、Agent 页 4 工具与配置片段与 `/mcp/tools` 一致、设置/备份/重置入口、无死链/无控制台错误。保持 `data/acceptance-ui` 隔离与清理。
   - 新增/扩展 API 测试覆盖 7 环节中可由假服务验证的部分（如 setup 字段完整性、OAuth 配置/授权入口、校验失败保留旧连接、MCP 失败保留工具、扫码失败回退、动作指南同源、Agent 工具清单一致性）。
   - 运行 `npm test`、`node scripts/ui-check.mjs`、`npm run verify`（Node 24）；记录结果。
4. 如发现 T03/T04 契约缺口（例如 runtime 返回字段缺失/错误形状），在 ticket 中记录证据并最小修复；跨写作用域改动交回 lead/T08 处理。

## 验收

- `docs/core-chain-checklist.md` 覆盖 7 环节与接入标准，每项有实现/证据/状态；人工项如实标注。
- 审计发现的问题已修复或有明确阻塞记录；官网页/帮助链接/字段链接可点；失败/过期/保存失败提示明确且脱敏；扫码 Secret 不出服务端；动作调试走真实执行。
- `npm test`、`node scripts/ui-check.mjs` 通过；`npm run verify` 通过或明确记录未运行原因。

## Resolution

（完成后填写：提交号、命令、结果、checklist 摘要、修复项、人工验证项。）
