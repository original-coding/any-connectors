# 核心链路实施与验收清单

> 目标文档：[功能设计](functional-design.md)、[技术设计](technical-design.md)、[连接器接入实施标准](connector-onboarding-standard.md)。
> 本清单按 7 个核心链路环节与接入标准逐项记录目标行为、实现位置、验证证据与当前状态。自动化使用假服务与隔离数据目录；真实外部环境单独记录，不冒充真实结果。结果汇总见 [acceptance-record.md](acceptance-record.md)。

## 0. 验证环境与门禁

| 项 | 值 |
| --- | --- |
| Node | v24.22.1（`.tools/node24`） |
| 自动化数据目录 / 端口 | `data/acceptance`（4515）、`data/acceptance-ui`（4516）、临时目录；不触碰 `tmp/acceptance` |
| 假服务 | 假禅道 REST、假 GitLab REST、假远端 MCP、浏览器层模拟企业微信扫码、假 GitHub OAuth 配置 |
| 自动化测试 | `npm test`：通过；`ANY_CONNECTORS_NETWORK_TESTS=1 npm test`：通过（真实 Hacker News 动作） |
| 文档 / 验收 / UI | `check-docs` 通过；`scripts/acceptance.mjs` 通过；`ui-check` 通过；`npm run verify` 通过 |
| Provider 包与体积 | `measure-runtime` 通过；vendor 328 文件 / 1,853,004 bytes；`packages/` 8 文件；5 Provider / 237 动作 |
| 脱敏截图 | [docs/acceptance/ui/](acceptance/ui/README.md)：脱敏 PNG；由 `UI_SCREENSHOT_DIR=docs/acceptance/ui` 显式生成；数量见验收记录 |
| 真实环境 | Windows 10/11 与 Linux 部署通过；企业微信机器人扫码与消息/文档通过；禅道 21.7.9 首轮选定只读接口通过（补齐读接口待真实验证）；真实 GitLab 本地实例、真实 GitHub OAuth、企业微信 MCP URL、外部公网 MCP 未验证（第 4 节） |

## 1. 七环节逐项清单

### 环节 1：选择连接器

| 项 | 内容 |
| --- | --- |
| 目标行为 | 目录与详情展示 Provider 元数据：名称、描述、官网、分类、鉴权方式、动作数与动作列表；禁用、无 catalog、加载失败状态正确。 |
| 实现 | `src/connector-service.js` 的 `listConnectors()`/`detail()`；`public/app.js` 的 `renderConnectors()`/`renderDetail()`。 |
| 验证证据 | `test/onboarding.test.js`（目标 Provider 的 setup、官网/帮助、动作）；`test/agent.test.js`（控制面列表/详情）；`test/package.test.js`（内置包与元数据）；UI 检查（连接器列表、详情、官网链接、加载失败）；截图 01–03。 |
| 状态 | 通过。GitHub / Hacker News catalog 无 `description` 时界面不补造；其余信息来自运行时目录。 |

### 环节 2：获取接入信息

| 项 | 内容 |
| --- | --- |
| 目标行为 | setup 展示全部鉴权方式与字段（标签、必填/可选、占位、说明、secret、inputType）；官网/帮助/注册/客户字段链接可点；OAuth 回调地址、授权选项、缺失配置提示；OAuth 已保存配置回显且 secret 不回显。 |
| 实现 | `detail()` 使用 `?locale=zh-CN` 获取 provider 与 setup，合并 raw `auth.description` 和 OAuth 安全摘要；`public/app.js` 的 `credentialFormHtml()`/`oauthFormHtml()`/`bindOAuthForm()`/`linkify()`/`safeHttpUrl()`。 |
| 验证证据 | `test/onboarding.test.js` 逐字段断言 GitHub 3 种鉴权、企业微信机器人/MCP、禅道、Hacker News、OAuth 配置回显与 secret 隐藏；UI 检查鉴权切换、字段标签/说明/secret、含 `&` 链接、注册步骤、授权选项、缺失配置；截图 03、04。 |
| 状态 | 通过（自动化）。OAuth `clientSetup` 模板由测试 fixture `oauth_probe` 覆盖；真实 Provider 以 Provider 元数据为准。 |

### 环节 3：完成接入

#### 3.1 凭据校验、no-auth 与连接保存/删除

| 项 | 内容 |
| --- | --- |
| 目标行为 | 保存前执行 Provider 校验器；失败不覆盖旧连接、提示脱敏可操作；无校验器允许保存并标记“未验证”；no-auth 使用虚拟连接；凭据不回显、不写日志；已保存凭据定期重校验，失败显示连接异常，恢复后清除。 |
| 实现 | `saveConnection()`/`deleteConnection()`；校验状态由 `connector.json` 的 `credentialValidation` 显式声明；`upstreamError()` 只透出运行时结构化错误消息；后台定期调用运行时内部连接检查并保存 `healthCheckedAt`/`healthErrorCode`。 |
| 验证证据 | `test/onboarding.test.js`（校验成功/失败、旧连接保留、未验证 Provider、no-auth、日志脱敏）；`test/gitlab.test.js`（保存凭据定期检查、失效/恢复与连接异常状态）；`test/zentao.test.js`；`test/lifecycle.test.js`（凭据不进入日志、错误或备份文件名）；UI 检查（禅道校验成功/失败、删除/重建、禁用/卸载保留规则）。 |
| 状态 | 通过（自动化）；真实禅道校验见第 4 节。 |

#### 3.2 OAuth（配置 → 授权 → 回调）

| 项 | 内容 |
| --- | --- |
| 目标行为 | 保存客户端配置、错误提示、secret 不回显；已存配置预填 `clientId` 与非 secret extra，仅改其他字段不丢 extra；生成授权 URL；授权选项进入 URL；回调完成并保存连接，state 重放/缺失/未知/失败被拒绝且脱敏。 |
| 实现 | `saveOAuthConfig()`/`startOAuth()`；`/oauth/callback` 由 runtime 原生提供，边缘公开转发；`public/app.js` 的 OAuth 表单与授权模态。 |
| 验证证据 | `test/onboarding.test.js`（配置回显/合并、授权 URL、缺失配置）；`test/oauth-callback.test.js`（假 provider 完成配置→授权→回调→连接→执行，重放/缺失/未知/换取失败/拒绝回调，加密与脱敏）；UI 检查（GitHub 与 OAuth fixture 表单、授权选项、刷新指引）。 |
| 状态 | 通过（自动化）；真实 GitHub OAuth 为第 4 节未验证项。 |

#### 3.3 自定义远端 MCP

| 项 | 内容 |
| --- | --- |
| 目标行为 | 添加 Streamable HTTP / SSE 与 no-auth/headers/oauth2；粘贴 JSON 解析字段并填充手动表单（不支持 stdio）；按服务手动许可回环访问（仅 no-auth/headers，OAuth2 不支持）；测试并同步工具；定期连接检查并刷新工具，失败显示连接异常且恢复后清除；同步失败保留工具与连接并显示错误；启停、改名、删除；端点/传输/鉴权创建后固定；错误脱敏。 |
| 实现 | `addMcpService()`/`updateMcpService()`/`syncMcpService()`/`deleteMcpService()`/`enableConnector()`/`disableConnector()`；`public/app.js` 的 MCP 添加、JSON 解析填充、回环许可、同步、重命名与空态；runtime 按记录透传 `allowLoopback`。 |
| 验证证据 | `test/onboarding.test.js`（headers 连接、同步失败保留工具、改名冲突、禁用保留连接、删除、Action ID 含 `-`/`.`、OAuth 自动发现失败提示与手动端点）；`test/mcp.test.js`（同步失败、未连接错误、回环默认拒绝/显式许可/OAuth2 与保留地址拒绝/撤销后同步失败、后台定期检查与连接异常状态）；UI 检查（自定义 MCP、JSON 解析填充、回环许可与撤销、连接异常筛选与状态）；截图 05、06。 |
| 状态 | 通过（自动化，LAN 假服务）；SSE 真实端点与公网 OAuth 自动发现未验证。 |

#### 3.4 企业微信机器人扫码

| 项 | 内容 |
| --- | --- |
| 目标行为 | 本地生成二维码、5 分钟有效；等待/成功/失败/过期状态；Secret 仅留服务端；失败或过期可手动填写；`wecom_bot` 与 `wecom_mcp` 不混用。 |
| 实现 | `src/wecom-scan-service.js`（官方 `work.weixin.qq.com` 端点、本地二维码、一次性读取、服务端保存）；`public/app.js` 的扫码入口、状态与手动回退。 |
| 验证证据 | `test/wecom-scan.test.js`（等待/成功/一次性读取/失败回退/拒绝不可信地址/过期/API 流程/无子进程）；`test/onboarding.test.js`（字段与帮助）；UI 检查（本地二维码、过期/失败回退、重新生成、成功提示、无 Secret）；截图 03。 |
| 状态 | 通过（自动化）；真实企业微信机器人扫码、消息与文档接口通过（用户确认），见第 4 节。 |

### 环节 4：确认连接与动作

| 项 | 内容 |
| --- | --- |
| 目标行为 | 连接状态、已校验/未验证/无需凭据/OAuth 已授权与运行时一致；启停/删除/卸载规则正确；动作列表/搜索、指南、真实调试、成功/失败/未知动作/无效输入提示脱敏；不展示审计字段。 |
| 实现 | `publicConnection()`/`listConnectors()`；`public/app.js` 的动作页签、调试弹窗、指南弹窗与错误展示。 |
| 验证证据 | `test/onboarding.test.js`（指南与 MCP 同源、动作详情提供完整 schema、调试执行、Action ID 边缘、`/api/runs` 404）；`test/zentao.test.js`（54 动作与错误）；`test/package.test.js`（启停/卸载/重新安装/版本与更新状态/嵌套模块缓存）；UI 检查（状态徽章、动作搜索空态、调试成功/失败、无审计 ID）；截图 05、06、10。 |
| 状态 | 通过（自动化）；真实 Provider 执行见第 4 节。 |

### 环节 5：Agent 接入

| 项 | 内容 |
| --- | --- |
| 目标行为 | 只配置 MCP 地址 + Token；`initialize`、`tools/list` 成功；5 工具；MCP/HTTP/OpenAPI 地址正确；Token 查看/复制/轮换；配置片段与实际参数一致；发现顺序说明；空态/失败态。 |
| 实现 | `/mcp`、`/mcp/tools`、`/v1`、`/openapi.json` 由 runtime 原生提供；`public/app.js` 的 Agent 页与配置片段。 |
| 验证证据 | `test/onboarding.test.js`（5 工具与 `/mcp/tools` 一致、端点/Token/OpenAPI、轮换后旧 Token 失效）；`test/mcp-client.test.js`（真实客户端端到端、`/v1` 等价）；`test/agent.test.js`（23 路径、鉴权、转发）；`test/lifecycle.test.js`（Token 轮换）；UI 检查（端点、配置片段、5 工具、空态/重试、Token 复制/轮换、OpenAPI 新窗口）；截图 07。 |
| 状态 | 通过（自动化与真实 MCP 客户端）；真实外部环境依赖第 2 节 Provider 验证。 |

### 环节 6：找到连接器与工具

| 项 | 内容 |
| --- | --- |
| 目标行为 | `list_apps` → `search_actions` 返回摘要与可用性；真实 MCP 客户端找到目标连接器与工具；结果与原生基线对照；命名连接可用 `connectionName` 选择。 |
| 实现 | runtime 原生实现，5 工具、保留 `list_connections` 与 `connectionName`、去策略/审计；边缘转发与鉴权。 |
| 验证证据 | `test/mcp-client.test.js`（真实客户端 `list_apps`/`search_actions`/guide/execute）；`test/runtime-composition.test.js`（5 工具、无 resources、无策略措辞、多命名连接）；`test/agent.test.js`（OpenAPI 与 `/mcp/tools`）。 |
| 状态 | 通过。 |

### 环节 7：取说明并调用

| 项 | 内容 |
| --- | --- |
| 目标行为 | `get_action_guide` 返回上游形态指南与参数说明；动作详情提供完整输入/输出 schema；HTTP `agent.md` 与 MCP 同源；`execute_action` / `/v1/actions/:id` 返回结果或脱敏错误；无凭据泄露；无审计元数据。 |
| 实现 | runtime 原生 guide/execute；`public/app.js` 调试与指南弹窗走真实执行路径。 |
| 验证证据 | `test/mcp-client.test.js`（guide 上游形态、HTTP 同源、成功/未知动作/无效输入/未连接、无审计/凭据）；`test/onboarding.test.js`（`agent.md` 与 MCP 同源、`/api/runs` 404）；UI 检查（指南、真实执行、错误 details、无审计 ID）。 |
| 状态 | 通过（自动化）；真实 Provider 上游调用见第 4 节。 |

## 2. 连接器接入实施标准对照

| 标准条目 | 实现与验证 | 状态 |
| --- | --- | --- |
| 当前语言名称与描述 | `?locale=zh-CN`；Provider 无描述时不补造；`test/onboarding.test.js` | 通过 |
| 官网 `homepageUrl` | 详情右上“官网 ↗”新窗口；UI 检查链接可达 | 通过 |
| 所有鉴权方式与选择入口 | GitHub 3 种、企业微信机器人 2 种、禅道/企业微信 MCP 1 种、Hacker News no-auth、自定义 MCP 3 种 | 通过 |
| 字段属性与 secret 提示 | 标签、必填/可选、占位、说明、secret、inputType；`credentialFormHtml()`/`oauthFormHtml()`；字段断言与 UI 检查 | 通过 |
| 官方文档/帮助链接 | `auth.description`、字段说明、`help`、`clientSetup`、`connector.json` help；`linkify()`/`externalLink()`；含 `&` 不双重转义 | 通过 |
| 官方扫码 / OAuth / 授权引导 | 官方远端扫码、本地二维码、OAuth 配置/授权/回调、授权选项；`test/wecom-scan.test.js`、`test/oauth-callback.test.js`、UI 检查 | 通过（自动化）；真实环境见第 4 节 |
| 手动填写 / 粘贴回退 | 扫码失败/过期切手动；OAuth 手动登记回调与客户端配置；自定义 MCP 手动 OAuth 端点 | 通过 |
| 连接测试、保存、启停、删除、动作发现与执行 | Provider 包与自定义 MCP 全覆盖；失败保留旧连接/工具；`test/onboarding.test.js`、`test/package.test.js`、`test/mcp.test.js` | 通过 |
| 失败/过期/保存失败提示明确且脱敏 | 结构化错误消息透出、凭据与上游正文不出现；测试断言错误/日志/页面；UI 检查失败提示 | 通过 |
| 界面 URL 可点击 | 描述、鉴权说明、字段说明、帮助与官网均为 `http(s)` 链接；含 `&` 链接精确；UI 检查死链扫描 | 通过 |
| 扫码 Secret 只留服务端 | 一次性读取、不返回浏览器、不写日志；`test/wecom-scan.test.js` 与 UI 检查 | 通过 |
| Provider 清单一致性 | 包清单、KEEP、runtime catalog 与测试同步；`test/provider-list.test.js` | 通过 |
| 引导来源真实 | setup/help/catalog 直接映射；fixture 仅测试模板；实现说明见第 3 节 | 通过 |

## 3. 实现说明与当前边界

1. **凭据校验声明**：控制台“已校验/未验证”以 `connector.json` 的 `credentialValidation === true` 为唯一依据，不按 `auth.testAction` 推断；未声明时保存连接并标记“未验证”。
2. **OAuth 描述与配置回显**：`detail()` 从 provider 原始 `auth` 合并 OAuth 描述；配置详情回显 `clientId` 与非 secret extra，secret 不回显；控制台按已有 extra 合并后提交，仅改其他字段不会丢失配置。
3. **错误透传**：`upstreamError()` 只透出结构化错误信封中的消息（限长、无换行），网络错误使用本地中文兜底；凭据、Token 与上游正文不进入错误、日志或页面。
4. **自定义 MCP 更新范围**：仅显示名/启停可更新；端点、传输与鉴权创建后固定，与 OpenConnector 一致；同步使用默认连接，执行/指南可由 `connectionName` 选择命名连接。
5. **OAuth 自动发现**：手动 OAuth 端点可创建并生成授权 URL；公网 MCP 的自动发现/令牌交换尚未验证。
6. **扫码自动化方式**：服务层模拟官方远端接口，UI 层在浏览器模拟扫码响应；自动化不访问真实企业微信、不产生 Secret。真实企业微信机器人已单独验证。
7. **Action ID**：`<service>.<tool>`；service `[a-z0-9_-]{1,100}`，tool `[A-Za-z0-9_.-]{1,128}`；含 `-`/`.` 的合法动作在详情、指南、`/v1` 与调试中可用；编码斜杠/点段穿越拒绝。
8. **多命名连接与启停**：同一连接器可有多份连接；连接名称可独立修改；第一个连接自动成为默认，可指定任意已接入连接为默认；未指定 `connectionName` 使用默认连接，默认停用/删除后不自动回退；连接可单独停用/启用，停用保留凭据但不出现在 MCP `list_connections`、动作可用性、指南与执行中；`connectionName` 选择命名连接；连接摘要与 MCP `capability.connection` 含 `connectionName`/`enabled`/`default`；旧单连接数据需重置数据目录，旧多连接数据回填默认指针。
9. **设置页 Token 最小披露**：渲染不请求完整 Token；复制时按需读取并写入剪贴板、不展开；完整 Token 仅在 Agent 页与配置片段按需展示。
10. **测试 fixture**：`test/fixtures/oauth_probe`、`unverified_probe` 仅用于模板与状态验证，不进入 `packages/` 生产清单。
11. **文件类动作**：transit files 已移除，依赖文件转存的 Provider 动作不可用；Provider 代码不改，调用返回明确错误。
12. **数据兼容**：只支持当前最小 SQLite schema，升级或切换后重置数据目录并重新接入，不迁移旧数据或备份。

## 4. 人工验证项（真实环境）

| 项 | 验证步骤 | 通过标准 | 状态 |
| --- | --- | --- | --- |
| 真实 GitLab 本地实例 | `gitlab` 详情填写真实实例 URL 与 Personal access token → 保存校验 → 动作 → MCP 发现与执行 | 校验通过、本地实例动作返回真实数据、Token 不回显、失败不覆盖旧连接 | 未验证（自动化使用假 GitLab REST；OAuth 授权亦未验证） |
| 真实 GitHub OAuth | 创建 GitHub OAuth App，登记 `${publicOrigin}/oauth/callback`；保存 clientId/clientSecret → 发起授权 → 完成授权 → 刷新连接 → 执行 `github.get_current_user` | 授权页可打开、回调完成、连接显示已授权、动作成功、clientSecret 不回显 | 未验证（需外网与真实 GitHub OAuth App） |
| 真实企业微信机器人 | `wecom_bot` 详情生成二维码 → 企业微信扫码创建/绑定机器人 → 验证过期/失败手动填写 → 消息与文档接口 | 本地二维码有效；扫码后自动保存连接；Secret 不出服务端；消息/文档接口可用 | 已验证（用户确认扫码、消息通知与文档相关接口） |
| 真实企业微信 MCP | `wecom_mcp` 详情粘贴真实 `qyapi.weixin.qq.com` 私密 MCP URL → 保存 → 调试 `list_tools`/`call_tool` | 校验通过、工具发现与调用成功、URL 不回显、与机器人扫码不混用 | 未验证（需真实企业微信权限与 MCP URL） |
| 真实禅道 21.7.9 | `zentao` 详情填写真实 URL、账号与密码 → 保存校验 → 54 个只读动作 → MCP 发现与执行 | 校验通过、只读动作返回真实数据、密码/Token 不泄露、401 自动重登、失败不覆盖旧连接 | 首轮主流程已验证（内网真实实例，v1 `/tokens` 登录、10 个只读接口与 MCP）；补齐 44 个读接口按源码核对、待真实实例验证；Token TTL、分页/字段边界、权限差异待补充 |
| 真实外部 MCP | 添加公网 Streamable HTTP / SSE 服务，验证 Headers 与 OAuth 自动发现/授权 | 工具同步、调用与错误提示符合预期、错误脱敏 | 未验证（自动化仅 LAN 假服务与手动 OAuth 端点） |
| Windows / Linux 部署 | Windows 10/11 安装/卸载/托盘/开机自启；Linux Docker Compose 安装与升级 | 安装入口可用、服务运行、数据目录与端口符合发布文档 | 通过（用户真机确认） |

## 5. 控制台与 UI 证据

- 页面：连接器、Agent 接入、设置；连接器页包含列表、搜索/筛选、详情、接入表单、连接与动作调试、Provider 包管理。
- 无头检查覆盖导航/hash、列表与筛选、各接入表单、GitLab 自建 URL + PAT、OAuth、扫码回退、自定义 MCP（含 JSON 导入与回环许可）、动作调试/指南、Provider 安装/重新安装/启停/卸载/导出/加载失败、Agent 页、设置页、备份恢复与重置、错误重试。
- 截图：脱敏 PNG，覆盖连接器列表、安装弹窗、禅道详情、GitHub OAuth、动作调试、动作指南、Agent 页、设置页、导出结果与加载失败详情；说明与重生成命令见 [acceptance/ui/README.md](acceptance/ui/README.md)。

## 6. 状态汇总

| 范围 | 状态 |
| --- | --- |
| 7 个核心链路环节（自动化可覆盖部分） | 全部通过 |
| 连接器接入实施标准（自动化可覆盖部分） | 全部通过 |
| Provider：GitHub / GitLab / Hacker News / 企业微信机器人 / 企业微信 MCP（假服务） | 通过 |
| 自定义 Provider：禅道（假服务与真实 21.7.9 只读主流程） | 通过；边界项见第 4 节 |
| 自定义远端 MCP（LAN 假服务；no-auth / headers / 手动 OAuth） | 通过；公网服务未验证 |
| Provider 包安装/重新安装/版本与更新提示/导出/加载失败降级/往返安装/本地模块缓存刷新 | 通过 |
| Windows 与 Linux 部署、企业微信机器人、真实禅道主流程 | 通过（用户确认） |
| 真实 GitLab 本地实例、真实 GitHub OAuth、真实企业微信 MCP、真实外部 MCP | 待验证（第 4 节） |
| `npm test` / `npm run verify` / UI 检查 / 截图 | 通过（数量见验收记录） |
