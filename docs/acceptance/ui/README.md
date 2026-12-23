# 控制台脱敏截图存档（T07 / T09 / T06 重拍）

> 本目录保存控制台脱敏截图；T07 首次生成，T09 复核修复后重新生成，T06 在 Provider 资源包导出与加载失败降级合并后重拍为 10 张（新增 `09-package-export.png`、`10-package-load-failed.png`，既有 `02`/`03`/`04`/`05`/`06`/`08` 重拍）。截图来自自动化隔离环境（`data/acceptance-ui`、端口 4516、假禅道 REST、假远端 MCP、浏览器层模拟企业微信扫码），**不是真实外部环境验证**；真实 GitHub OAuth、真实企业微信、真实禅道凭据与真实外部 MCP 仍为人工验证项；真实禅道 21.7.9 选定只读接口已验证，剩余边界见 [核心链路实施与验收清单](../../core-chain-checklist.md#4-人工验证项真实环境) 与 [验收记录](../../acceptance-record.md) §15。

## 截图与覆盖

| 文件 | 页面 / 内容 | 覆盖要点 | 脱敏处理 |
| --- | --- | --- | --- |
| [01-connectors-list.png](01-connectors-list.png) | 连接器页列表 | 4 个内置 Provider 卡片（GitHub、Hacker News、企业微信 MCP、企业微信机器人）、状态徽章、搜索/状态筛选、添加远端 MCP 与安装 Provider 包入口 | 截图前清理自动化 OAuth fixture；无凭据值 |
| [02-packages-modal.png](02-packages-modal.png) | 安装 Provider 包弹窗 | 4 个已安装内置包行仅显示「已安装」；未安装的 custom entry 禅道行提供「安装」与「导出」（导出随包版本）；本机目录与 zip 导入入口 | 无凭据；目录/上传输入为空；T06 重拍（新增禅道行「导出」按钮） |
| [03-connector-detail-zentao.png](03-connector-detail-zentao.png) | 禅道详情（已连接 / 已校验） | 右上「导出资源包」按钮；官网、连接状态与校验状态、鉴权字段与引导、Provider 包版本/来源/校验和、鉴权方式 | 假禅道 LAN 地址在账号标识中替换为 `http://zentao.example.test`；账号为假值、密码字段为密码输入且已清空；不含假 Token/假密码；T06 重拍（新增导出按钮，校验和/安装时间随本轮运行变化） |
| [04-github-oauth-onboarding.png](04-github-oauth-onboarding.png) | GitHub OAuth 接入引导 | 右上仅「禁用包」「卸载包」（`builtinService` 不提供导出）；OAuth 缺失客户端配置提示、回调地址、客户端字段、默认/必需 scopes、授权选项、未配置状态 | 截图于填写/保存客户端配置之前，页面不含 clientId/clientSecret；回调地址仅为验收环境 origin `http://127.0.0.1:4516`；T06 重拍 |
| [05-action-debug.png](05-action-debug.png) | 动作调试弹窗（执行前） | 背景详情含「导出资源包」按钮；`zentao.project_get` 输入示例、输入/输出 schema 入口、执行与指南按钮 | 执行前截图，不含请求/响应正文；无凭据；T06 重拍 |
| [06-action-guide.png](06-action-guide.png) | 动作指南弹窗 | 背景详情含「导出资源包」按钮；`/api/actions/zentao.projects_list/agent.md`（与 MCP `get_action_guide` 同源）的 Markdown 指南与输入参数 | 不含响应正文、凭据或 Token；示例调用地址仅为验收环境 origin；T06 重拍 |
| [07-agent-access.png](07-agent-access.png) | Agent 接入页 | MCP / HTTP `/v1` / OpenAPI 地址、Token 区域、MCP 配置片段、4 个工具及发现顺序与默认连接说明 | Token 输入切换为密码并替换为占位点；配置片段中 Token 替换为 `<RUNTIME_TOKEN>`；截图后恢复 DOM |
| [08-settings.png](08-settings.png) | 设置页 | 版本/数据目录/公开地址、运行时 Token（仅遮蔽值，按需复制/轮换与 Agent 页入口）、备份恢复、重置、最小运行日志 | Token 仅显示 `ac_••••…` 遮蔽值（渲染不请求完整 Token，复制时按需读取写入剪贴板、不展开）；日志为脱敏元数据（无凭据、请求/响应正文或 runs）；数据目录在存档中替换为 `data/acceptance-ui`（不显示本机绝对路径）；T06 重拍 |
| [09-package-export.png](09-package-export.png) | 资源包导出结果对话框（已安装禅道导出） | 标题「资源包已导出」、文件名 `zentao-1.0.0.zip`、再安装说明、完整 64 位只读 SHA-256、复制与关闭；明确不再生成或下载 `.sha256` 文件 | 仅含导出文件名与整份 zip 的 SHA-256（公开校验值，不是凭据或 Token）；无 `.sha256` 下载链接；截图前清空 toast；T06 新增 |
| [10-package-load-failed.png](10-package-load-failed.png) | 加载失败详情（禅道入口被写坏后重启） | 「加载失败」徽章、包版本/来源、脱敏错误码 `package_load_failed` 与错误消息、导出资源包/禁用包/卸载包入口；不显示动作与接入表单 | 错误消息为脱敏后可操作提示，不含数据目录/本机绝对路径/堆栈/凭据；T06 新增 |

## 脱敏与安全检查

截图由 `scripts/ui-check.mjs` 在 `UI_SCREENSHOT_DIR` 指定时自动写入，并在每次截图前执行以下处理：

1. 清空 toast 与临时提示，避免把测试过程提示带入截图。
2. 将假禅道 / 假 MCP 的 LAN 服务地址替换为 `http://zentao.example.test`、`http://mcp.example.test/mcp`，截图后恢复页面 DOM。
3. 设置页展示的数据目录（本机绝对路径，含工作区与用户主目录）在截图中替换为 `data/acceptance-ui`，截图后恢复页面 DOM（T06 增加，避免存档暴露本机路径）。
4. 动作调试与指南截图在真实执行前生成；若页面存在结果区域，会替换为 `[响应正文已脱敏]`。
5. Agent 页在截图中把 Token 输入切为密码并替换为占位点，把配置片段中的当前 Token 替换为 `<RUNTIME_TOKEN>`，截图后恢复。
6. 每次截图前扫描页面可见文本、隐藏文本、输入值、地址栏与标题，确认不包含本轮生成的运行时 Token、旧 Token、假禅道 Token/密码、OAuth client secret、MCP Header 凭据、扫码 Secret 等敏感值；命中即中止检查。
7. 单张 PNG 超过 500KB 会中止检查；T06 重新生成后 10 张为 68–214KB。

运行 `./scripts/run.sh node scripts/ui-check.mjs`（`npm run verify` 中的 UI 检查）默认不写入本目录，只生成被忽略的 `data/acceptance-ui-result.png`；只有显式设置 `UI_SCREENSHOT_DIR` 才会重新生成存档截图。

## 重新生成

环境：项目 Node v24.22.1（`.tools/node24`）、Chrome（`/opt/google/chrome/chrome` 或 `/opt/dsh-e2e` 的 Playwright）、Linux x86_64。只使用隔离数据目录 `data/acceptance-ui`（端口 4516）与假服务；不触碰 `tmp/acceptance` 人工验收环境。

```bash
bash scripts/setup-env.sh
UI_SCREENSHOT_DIR=docs/acceptance/ui ./scripts/run.sh node scripts/ui-check.mjs
```

T06 在实现 worktree（`.worktrees/ppe-t06`，基线 `b9abee5`）执行上述命令重新生成 10 张截图并逐张检查。`scripts/ui-check.mjs` 完成 20 组 UI 检查后会清理 `data/acceptance-ui` 与备份临时文件；成功后输出截图文件名与大小。截图与 [核心链路实施与验收清单](../../core-chain-checklist.md) 第 5 节对应。

## 说明与边界

- 自动化环境安装了测试 fixture `test/fixtures/oauth_probe`（用于验证 OAuth 表单模板）；连接器列表截图前已卸载，设置页最小日志中仍可能看到其 Provider 名称，属于自动化验收环境事实，不是产品内置 Provider。
- 截图中的 `http://127.0.0.1:4516`、脱敏后的 `data/acceptance-ui` 路径与假服务地址仅代表验收环境；真实人工验收环境使用独立部署与数据目录。
- 本目录只保存脱敏后的界面截图与说明，不保存 Token、凭据、备份文件、请求/响应正文或运行数据。
- 截图已用图片查看工具逐张人工检查；如 UI 或文案变更，请按上述命令重新生成并复核。
