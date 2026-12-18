# M07 三页原生控制台

> Status: resolved
> Slice: Phase 3
> Blocked by: M03、M04、M05、M06
> Write scope: 新 UI 源码/静态资源、UI 测试、必要 API 呈现字段与对应测试、`docs/functional-design.md` 与 `docs/technical-design.md` 的必要同步。

## 目标

提供三页原生控制台，复用 OpenConnector 的视觉/交互语言，但不引入其完整 Web 控制台、策略、市场、审计或多连接页面。

## 页面与功能

1. **连接器**：
   - 已安装 Provider 的列表/网格：搜索、带计数状态筛选、状态徽章、主操作随状态变化；
   - Provider 详情：名称/来源/版本/鉴权方式、单连接配置、测试/保存/启用/禁用、动作列表与摘要、动作调试、最小日志；
   - Provider 包管理：本地目录/zip 安装、启用/禁用/卸载；通用远端 MCP 与企业微信入口；禅道 Provider；
   - 不显示多连接/多账号/策略/审计/市场。
2. **Agent 接入**：
   - 本地 MCP / HTTP 地址、单一运行时 Token 的查看/复制/轮换（按 M06）、OpenAPI 入口；
   - MCP 配置片段；不提供多 Token/scope、CLI/SDK、托管/远程接入。
3. **设置**：
   - 数据目录/备份/恢复/重置、最小日志、关于；不提供策略/多用户/审计/云服务。

## 交互与视觉

- 原生 HTML/CSS/JS；不引入 React/Vite 或前端 Node 构建链；
- OpenConnector 风格：侧栏、卡片、状态徽章、计数筛选、Underline tabs、模态框、深色代码块与复制反馈；
- 仅展示当前范围能力；动作调试走真实执行路径；凭据不回显；
- 空态/错误态清晰，不伪造成功。

## 测试

- 关键页面/路由的无头浏览器渲染与关键操作；
- 包安装/启用/禁用；单连接测试/保存；动作列表/调试；Agent 接入 Token 操作；设置备份/恢复确认；
- 不出现超范围按钮/页面；
- 凭据/敏感信息不在 DOM/日志/证据中泄露。

## 验收

- 三页完整可用，关键路径通过；
- 没有完整 OpenConnector 控制台/市场/策略/审计/多连接/多 Token；
- 与 M03–M06 的接口一致；
- 测试与文档同步。

## 备注

- 不重做 Agent/设置/Provider 后端逻辑，只消费已有接口。
- 企业微信二维码/到期/双 upstream 等增强默认不做。

## Resolution

- 三页原生 HTML/CSS/JS：连接器、Agent 接入、设置；无 React/Vite。
- 连接器页：搜索/状态计数筛选/卡片/详情、单连接表单（含 OAuth 客户端配置与授权入口）、包安装（内置包/目录/zip）/启用/禁用/卸载、远端 MCP 添加/测试同步、动作列表与真实调试、最小日志。
- Agent 页：MCP/HTTP/OpenAPI、Token 显示/复制/轮换、MCP 配置片段。设置页：数据目录、备份/恢复确认、重置确认、日志、关于。
- `scripts/ui-check.mjs` 无头验证：登录、安装/禁用/启用包、凭据连接保存/删除、动作调试真实执行、Token 轮换、备份恢复。未展示超范围功能。
- 实现提交 `cf8fc1f`，复核修复 `08589fe`。

## 代码审查后补充

- 无校验器连接显示“未验证”；OAuth 客户端配置与授权入口保留，GitHub OAuth 作为人工验收门；设置页不增加网络开关展示。

## 接入引导补充

- Provider 详情右上角显示官网链接；认证字段说明中的 URL 自动转成可点击链接；`connector.json` 的 `help.description`/`help.docsUrl` 提供官方接入帮助。
