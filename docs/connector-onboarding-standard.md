# 连接器接入实施标准

> 连接器接入的实施与验收标准；实现、评审和人工验收以本文件为准。

## 适用范围

适用于所有内置 Provider、自定义 Provider 包、OpenConnector MCP Provider 和自定义远端 MCP 服务，覆盖从 Provider 选择到动作可调用的完整链路。

## 接入体验基线

Provider 或官方客户端实际提供的以下接入信息，属于产品的接入体验基线：

- Provider 的当前语言名称与描述（使用 OpenConnector `locale` 本地化）；
- 官网链接（`homepageUrl`）；
- 所有鉴权方式及其选择入口；
- 每个凭据字段的标签、必填/可选、占位符、说明和 secret 提示；
- 字段说明或帮助元数据中的官方文档链接；
- 官方 Provider 或官方客户端已提供、且技术上可行的扫码 / OAuth / 授权引导；
- 手动填写 / 粘贴回退；
- 连接测试、保存、启用/禁用、删除，以及动作发现和执行；
- 失败、过期、保存失败时明确且脱敏的用户提示。

界面将 URL 渲染为可点击链接。Provider 自身元数据是行为事实源，包装清单不覆盖 Provider 行为。

## 适用边界

标准按 Provider/官方实际提供的信息与流程执行：

- 官网、帮助链接、扫码或 OAuth 在 Provider/官方实际存在时呈现；
- 引导信息只来自 Provider 或官方来源，不补造；
- 通用检查由 Provider 级测试与 UI 检查覆盖实际存在的引导。

## 引导信息摆放

- Provider 详情页右上角显示 **官网 ↗**。
- Provider 描述、鉴权方式描述、字段说明中的 URL 自动链接化。
- Provider 级官方文档入口通过 `connector.json` 的 `help.description` / `help.docsUrl` 提供，作为字段定义之外的补充引导。
- 详情页展示 Provider 实际提供的官网、鉴权方式和字段说明；有官网或官方文档链接时呈现为可点击入口，同时保留字段说明与输入引导。

## 扫码 / 授权流程

官方 Provider 或官方客户端已有、且控制面可承载的扫码 / 授权流程按以下方式保留：

- 控制面直接调用官方远端服务完成扫码 / 授权，不启动本地 CLI 或 MCP 子进程。
- 扫码结果由服务端一次性读取并保存；Secret 只留在服务端，不返回浏览器、不写日志。
- 二维码在本地生成，不发送到第三方二维码图片服务。
- 二维码有明确有效期；过期、失败、保存失败提供明确提示与手动回退。
- 读取与保存在同一控制面请求内完成，读取后清空会话码。
- 服务端保存走 OpenConnector 连接流程，经过 Provider 凭据校验。

当前实现参考：`wecom_bot` 的本地扫码（`src/wecom-scan-service.js`），协议与官方 `wecom-cli` 同源；`wecom_mcp` 的凭据是 MCP URL，扫码返回 Bot ID + Secret，对应 `wecom_bot`，两者不混用。

## Provider 清单一致性

支持的可选 Provider 同时存在于：

1. `packages/<package>/connector.json`（`builtinService` 或 `entry`）；
2. `scripts/prune-runtime.mjs` 的 `KEEP`（内置 Provider）；
3. OpenConnector runtime 的 catalog 与 provider 执行器；
4. 自动化测试和 UI 无头检查。

新增或调整 Provider 时同步更新以上位置；`test/provider-list.test.js` 是清单一致性的自动化 guard。

## 验收要求

自动化：

- `npm test`：包含 `provider-list`、`wecom-scan`、各 Provider 安装/动作/引导测试；
- `npm run test:ui`：覆盖官网、帮助链接、字段链接和扫码入口；
- `npm run verify`：运行测试、文档检查、独立验收环境和无头 UI 检查（缺少本机 Chrome/Playwright 时明确跳过）。

人工验证项（真实环境）：

- 真实企业微信 MCP URL/权限（机器人扫码与消息/文档接口已验证）；
- 真实禅道 21.7.9 字段/权限/账号密码登录（首轮选定只读接口已验证；补齐的读接口待真实验证，剩余边界见验收记录）；
- 真实 GitHub OAuth 授权；
- 真实 GitLab 本地实例的实例 URL + Personal access token，以及 OAuth 授权；
- 真实外部 MCP 的 SSE、Headers 与 OAuth 自动发现。

自动化假服务与真实环境验证分开记录；人工验证项在具备环境时执行并写明结果。

## 实施要求

- 接入体验包含 Provider/官方提供的官网、帮助链接、字段说明、扫码/OAuth 入口与接入路径。
- 界面中的 URL 呈现为可点击链接，字段与官方引导一并展示。
- 扫码 / 授权由控制面直接调用官方远端服务完成。
- 扫码 Secret 只保存在服务端。
- Provider 包、裁剪列表、runtime 目录、测试与 UI 检查保持同步。
