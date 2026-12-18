# 连接器接入实施标准

> 本文件是连接器接入的实施与验收标准。AGENTS.md 只保留指向本文件的 context pointer；实现、评审和人工验收都以本文件为准。

## 适用范围

适用于所有内置 Provider、自定义 Provider 包、OpenConnector MCP Provider 和自定义远端 MCP 服务，包括从 Provider 选择到动作可调用的完整链路。

## 接入体验基线

对于 Provider 或官方客户端**实际提供**的以下接入信息，必须保留；它们是产品基础体验，不因“最小版本”删减：

- Provider 的当前语言名称与描述（使用 OpenConnector `locale` 本地化）；
- 官网链接（`homepageUrl`）；
- 所有鉴权方式及其选择入口；
- 每个凭据字段的标签、必填/可选、占位符、说明和 secret 提示；
- 字段说明或帮助元数据中的官方文档链接；
- 官方 Provider 或官方客户端已提供、且技术上可行的扫码/OAuth/授权引导；
- 手动填写/粘贴回退；
- 连接测试、保存、启用/禁用、删除，以及动作发现和执行；
- 失败、过期、保存失败时明确且脱敏的用户提示。

界面不得只把描述渲染成不可点击的纯文本；URL 必须成为可点击链接。Provider 自身元数据是行为事实源，包装清单不得改写 Provider 行为。

## 适用边界

不是所有连接器都有官网、帮助链接、扫码或 OAuth。标准只约束“已经存在且应当呈现”的信息和流程：

- Provider 或官方客户端实际提供的信息/流程，不能因最小版本删掉；
- 没有这些信息的连接器，不伪造链接、不补造扫码/OAuth、不把它记为缺陷；
- 不要求做“所有连接器都必须具备官网/帮助/扫码”的通用检查；由 Provider 级测试与 UI 检查覆盖实际存在的引导。

## 引导信息摆放

- Provider 详情页右上角显示 **官网 ↗**。
- Provider 描述、鉴权方式描述、字段说明中的 URL 自动链接化。
- Provider 级官方文档入口通过 `connector.json` 的 `help.description` / `help.docsUrl` 提供；它补充引导，不覆盖 Provider 字段定义。
- 详情页展示 Provider 实际提供的官网、鉴权方式和字段说明；没有官网或官方文档链接时保留已有说明，不补造，也不能退化为只有输入框。

## 扫码/授权流程

官方 Provider 或官方客户端已有、且控制面可承载的扫码/授权流程必须尽量保留，不能直接写成“不支持”；没有对应流程的连接器不要求补造。

- 不得为扫码/授权启动本地 CLI 或 MCP 子进程。
- 控制面直接调用官方远端服务；扫码结果由服务端一次性读取并保存，Secret 不返回浏览器、不写日志。
- 二维码在本地生成，不发送到第三方二维码图片服务。
- 二维码有明确有效期；过期、失败、保存失败要有提示和手动回退。
- 扫码结果只读取一次；保存与读取在同一控制面请求内完成，读取后清空会话码。
- 服务端保存必须走 OpenConnector 连接流程，不能绕过 Provider 凭据校验。

当前实现参考：`wecom_bot` 的本地扫码（`src/wecom-scan-service.js`），协议与官方 `wecom-cli` 同源；`wecom_mcp` 的凭据是 MCP URL，扫码返回的是 Bot ID + Secret，因此扫码对应 `wecom_bot`，两者不混用。

## Provider 清单一致性

- 支持的可选 Provider 必须同时存在于：
  1. `packages/<package>/connector.json`（`builtinService` 或 `entry`）；
  2. `scripts/prune-runtime.mjs` 的 `KEEP`（内置 Provider）；
  3. OpenConnector 依赖包中的 catalog 与 provider 执行器；
  4. 自动化测试和 UI 无头检查。
- 新增/删除 Provider 时必须同步修改以上位置，禁止只改其中一处。
- `test/provider-list.test.js` 是清单一致性的自动化 guard。

## 验收要求

自动化：

- `npm test`：包含 `provider-list`、`wecom-scan`、各 Provider 安装/动作/引导测试；
- `npm run test:ui`：覆盖官网、帮助链接、字段链接和扫码入口；
- `npm run verify`：运行测试、文档检查、独立验收环境和无头 UI 检查（若本机无 Chrome/Playwright 则明确跳过）。

人工门（真实环境）：

- 真实企业微信机器人扫码与真实连接；
- 真实企业微信 MCP URL/权限；
- 真实禅道 21.7.9 字段/权限/Token；
- 真实 GitHub OAuth 授权。

自动化假服务不能替代这些人工门；验收记录必须标注未验证项。

## 不允许的做法

- 因“最小版本”直接删掉 Provider/官方客户端实际提供的官网、帮助链接、字段说明、扫码/OAuth 入口或整个 Provider 接入路径。
- 在 UI 中把已存在的 URL 转义成不可点击文本，或只展示字段而不展示 Provider 已提供的官方引导。
- 启动本地 CLI/MCP 子进程来换取扫码或授权结果。
- 把扫码 Secret 返回浏览器或写入日志。
- 只改 `packages/` 而不同步裁剪列表/测试，或只改裁剪列表而不提供安装包。
