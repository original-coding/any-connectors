# T01 原生基线对照与目标清单

> Status: resolved
> Slice: 基线
> Blocked by: none
> Write scope: `scripts/baseline.mjs`、`test/fixtures/native-baseline-1.12.1.json`、`.scratch/minimal-runtime/baseline-comparison.md`；临时产物放被忽略的 `tmp/baseline/**`。不修改产品代码（`src/`、`public/`、`vendor/`、`packages/`）。

## 目标

用 OpenConnector 1.12.1 原生 runtime 记录脱敏基线与目标对照，为 T03/T04 的契约与测试锚点提供事实依据。

## 输入与上下文

- [实施计划](../../../docs/implementation-plan.md) T1；[功能设计](../../../docs/functional-design.md)；[技术设计](../../../docs/technical-design.md)；[OpenConnector 参考](../../../docs/reference/openconnector.md)。
- 原生 1.12.1 tarball：`tmp/phase0/oomol-lab-open-connector-1.12.1.tgz`（SHA-256 记录到对照清单）；`tmp/phase0/{runtime-api,configuration,custom-mcp}.md` 与 `openapi.json` 是已有参考，可复用但不要当作唯一证据。
- 当前 `node_modules/@oomol-lab/open-connector` 已被 `scripts/prune-runtime.mjs` 裁剪过，**不可**用来代表原生态。基线脚本必须从 tarball 解出的完整包启动（解到 `tmp/baseline/native/package`，依赖可从仓库根 `node_modules` 解析）。
- Node 用 `/home/lightning/work/any-connectors/.tools/node24/bin/node`（v24.22.1）；真实 MCP 客户端用 `@modelcontextprotocol/client`（已安装，可 `import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"`）。
- 目标 Provider 集：`github`、`hackernews`、`wecom_bot`、`wecom_mcp` + 自定义 `zentao`（可加载 `packages/zentao`）。测试用假服务，不使用真实凭据/外网。

## 必须交付

1. **`scripts/baseline.mjs`**（可复现，`node scripts/baseline.mjs` 即可运行；默认用 `tmp/phase0` tarball，也可通过参数/环境变量指定原生包目录）：
   - 解压原生 1.12.1 包到 `tmp/baseline/native/`，用 `createConnectorRuntime` + `getConnectorBuildOptions({ providers: ["github","hackernews","wecom_bot","wecom_mcp"] })`（或等价）启动；注册一个本地假自定义 Provider（no-auth echo，带对象输入/输出 schema）并加载 `packages/zentao`（如可行）；使用临时数据目录与临时 Token，结束后清理。
   - 起一个本地回环 HTTP 端口把 `runtime.fetch` 暴露给**真实 MCP 客户端**；调用并记录：`initialize`（protocolVersion/capabilities/instructions/serverInfo）、`tools/list`（完整 5 工具：名称、title、description、inputSchema）、`GET /mcp/tools`、`list_apps`、`list_connections`、`search_actions`、`get_action_guide`（成功 + unknown action）、`execute_action`（成功、未知动作、无效输入如非法 JSON/非对象 input、未连接 Provider 需要凭据时）。
   - 记录 HTTP 基线：`GET /v1/health`、`/v1/providers`、`/v1/providers/github/setup?locale=zh-CN`（及 `hackernews`/`wecom_bot`/`wecom_mcp` setup 字段结构摘要）、`GET /api/providers/github?locale=zh-CN`、`PUT /api/connections/:service`（成功；校验失败不覆盖旧连接，例如 zentao 假 REST 或 github 假凭据）、`GET /api/actions/:id`、`GET /api/actions/:id/agent.md`、`POST /v1/actions/:id`、`/openapi.json` 路径集合、`/api/custom-mcp` 增/同步/删、OAuth 配置保存与授权 URL 形状。
   - 脱敏：不记录 token、凭据、真实请求/响应敏感正文；样例用假值。
   - 输出：
     - `test/fixtures/native-baseline-1.12.1.json`：稳定、可断言的基线（工具清单与 schema、/mcp/tools、关键结果形状与错误码、原生命令集与 openapi 路径集、setup 字段 keys 摘要、行为说明；不要放易变的时间戳/随机 ID/绝对路径）；T03/T04 测试以它为锚点。
     - `tmp/baseline/`：完整脱敏样例（含各调用响应，便于对照）。
   - 脚本退出码非 0 表示基线捕获失败。
2. **`.scratch/minimal-runtime/baseline-comparison.md`**：
   - 环境（Node、包版本、tarball SHA-256、日期）与复现命令。
   - 原生 5 工具逐项对照目标 4 工具：保留/删减/调整（`list_connections` 删除；`get_action_guide`/`execute_action` 去掉 `connectionName`、`redactInputPaths`；无审计执行面去掉 execution/audit 元数据；`get_action_guide` 目标需含完整输入/输出 schema —— 记录为相对原生的目标适配）；参数、结果、错误码差异明确。
   - 原生路由/OpenAPI 与目标组成对照（列出 T03 应移除的路径：多连接/apps、connections v1、policies/runtime-tokens/scopes、runs、files、triggers、marketplace、proxy、oauth AS、resources 等）。
   - 接入流程基线：`/api/providers` 与 `/v1/providers/:service/setup` 返回结构（字段 keys、oauthClient、auth 字段属性），供 T05 审计。
   - 目标 7 环节与 Provider 包/控制台/运行时组成清单（可引用目标文档并标记待 T03–T08 验收项）。
   - 未验证项（真实 GitHub OAuth、真实企业微信、真实禅道 21.7.9）如实列出。
3. 运行 `node scripts/baseline.mjs` 验证可复现；跑 `npm test` 确认未破坏现有测试；`node scripts/check-docs.mjs` 通过（文档链接有效）。

## 验收

- 基线脚本可复现运行，产出 fixture 与脱敏样例；fixture 不含秘密/绝对路径/时间戳。
- 对照清单能直接指导 T03/T04：工具差异、路由删减、结果/错误语义、guide schema 目标都写清楚。
- 不修改产品代码；不改 `vendor/`（T02 才创建）。

## Resolution

- **提交**：实现提交 `f868881`（`scripts/baseline.mjs`、`test/fixtures/native-baseline-1.12.1.json`、`.scratch/minimal-runtime/baseline-comparison.md`）；本 ticket 的 `Status`/`Resolution` 由紧随其后的关闭提交记录。
- **分支 / worktree**：`ticket/T01-baseline` @ `/home/lightning/work/any-connectors/.worktrees/T01`；未改动主工作区与产品代码（`src/`、`public/`、`vendor/`、`packages/`），未 push。
- **集成分支合入**：`git merge feature/minimal-runtime-v2 --no-edit` → `Already up to date.`（集成分支最新为 `1506529`，无新增提交）；合并后重跑下列关键验证均通过。
- **命令与结果**（Node v24.22.1，`PATH=/home/lightning/work/any-connectors/.tools/node24/bin:$PATH`）：
  - `node scripts/baseline.mjs` → exit 0；解压原生 1.12.1 tarball 到 `tmp/baseline/native/package`，写出 `test/fixtures/native-baseline-1.12.1.json`（58 OpenAPI 路径、5 个 MCP 工具）与 `tmp/baseline/samples.json`（94 次脱敏调用）；两次运行 fixture 与 samples 字节一致；临时数据目录与假服务已清理；tarball SHA-256 `265c43d2e97914cbc717bbbbd41dce9af1f28a2ec691eb9d32b1f045d6232e44`。
  - `node --test tmp/baseline/baseline-contract.test.mjs` → 5/5 通过（TDD 临时契约测试，位于被忽略的 `tmp/baseline/`；因本 ticket Write scope 不含 `test/*.test.js`）。
  - `npm test` → 26/26 通过；`node scripts/check-docs.mjs` → 通过（扫描 24 个 Markdown 文件）。
- **fixture 摘要**：
  - `capturedFrom`：`@oomol-lab/open-connector@1.12.1`、tarball SHA-256；`MCP client @modelcontextprotocol/client@2.5.0`。
  - `mcp`：`initialize`（protocol 2025-11-25、capabilities tools+resources、serverInfo `oomol-connect@0.1.0`、instructions）；5 工具完整 schema 与 `/mcp/tools` 预览；`list_apps`/`list_connections`/`search_actions`/`get_action_guide`（原生含 policy、无输出 schema）/`execute_action`（成功、未知动作、schema/非对象无效输入、未连接凭据、未连接自定义 Provider）；错误样例（畸形 JSON -32700、401 未授权、`invalid_input`/`authorization_failed` 等）；`GET/DELETE /mcp` 405。
  - `http`：`/v1/health`、`/v1/providers`、4 个内置 Provider 的 `/v1/providers/:service/setup` 字段 keys/属性与 `oauthClient`；`/api/providers`、`/api/providers/:service`、`/api/actions/:id`、`agent.md`；zentao 连接保存成功、校验失败（`credential_verification_failed`）且旧连接保留可用；OAuth 配置保存与授权 URL 形状、缺失/内联/非 OAuth 错误；自定义 MCP 增/同步/同步失败保留/执行/删除；58 条 OpenAPI 路径与 25 行鉴权矩阵。
  - `behaviorNotes` 16 条，覆盖 MCP 传输/错误/输入校验、setup/auth 范围、OAuth、guide、自定义 MCP、连接校验、审计、Provider 元数据、网络策略与 zentao。
- **偏差 / 未验证项**：
  - `baseline_echo` 仅基线夹具使用，不属于目标 Provider 集；目标 `list_apps`/`search_actions` 断言需排除它。
  - 目标 `get_action_guide` 需含完整输入/输出 schema，属相对原生的目标适配（原生 capability 无 schema、markdown 无输出 schema）；已写入对照清单 §3。
  - 假服务需绑定非回环 LAN IPv4（OpenConnector 网络策略始终阻止回环/链路本地）；捕获用固定 `publicOrigin` 与临时端口均脱敏为占位符。
  - 未验证：真实 GitHub OAuth、真实企业微信（扫码/MCP URL/webhook）、真实禅道 21.7.9、真实外部远端 MCP、真实内置 Provider 上游动作、包安装/启停/卸载/重建、控制台无头 UI、网络策略变体、Token 轮换/重置（详见 `baseline-comparison.md` §7）。
  - `@modelcontextprotocol/client` 当前为传递依赖（2.5.0），T04 按 ticket 加入根 `devDependencies`；脚本会自动读取其版本。
  - T03 待确认项：原生 `/api/providers*` 暴露 `triggers`/`triggerPermissions` 元数据（github 2/2），在保持结构兼容与 catalog 文件不改前提下如何裁剪已记录在对照清单 §4.4。
