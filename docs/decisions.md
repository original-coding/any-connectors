# 决策记录

> 当前版本决策。

| ID | 决策 | 状态 | 说明 |
| --- | --- | --- | --- |
| D1 | 本地单用户、回环访问、单运行时 Token | Accepted | 不做远程访问、多客户端、多用户、多租户、托管服务；Agent 使用一个本地运行时 Token |
| D2 | 以 OpenConnector 兼容 Provider 运行时为后端基础 | Accepted | 使用 Node.js 22.23.4+/24.22.1+/26.12.1+ 或 Bun 1.4.4+；复用 OpenConnector Provider 运行时/provider-facing API；不使用 Go |
| D3 | OpenConnector Provider 代码直接复用 | Accepted | Provider 的 definition/actions/executors 与 Provider-facing API 保持兼容；Provider 包只使用 OpenConnector 兼容格式；适配只发生在最小控制面和包加载层 |
| D4 | 不支持本地 stdio MCP | Accepted | 不捆绑、不拉起本地 MCP 子进程；不使用 `zentao-mcp`；不实现 stdio transport |
| D5 | Provider 复用范围 | Accepted | OpenConnector 内置 REST/MCP Provider（含 GitHub、`wecom_bot`、`wecom_mcp`）直接复用；通用远端 MCP 使用其自定义 MCP 服务/对应 Provider；二维码扫码创建保留为控制面薄包装；双 upstream/直出工具名等剩余增强默认不做；禅道按 D6 自写 Provider |
| D6 | 禅道以 OpenConnector REST Provider 包实现 | Accepted | `service: zentao`；自定义凭据（禅道 URL + 手动 token）；只读动作沿用禅道接口参考；直接调用 REST，不依赖外部 MCP 服务、本地进程或 `zentao-mcp`；真实禅道环境验证另行记录 |
| D7 | 一个连接器一份配置/凭据 | Accepted | 不提供命名连接、多账号、多实例切换；Agent 使用唯一连接 |
| D8 | 不做运行时权限治理 | Accepted | 不做运行时 Token 多 scope/授权分层、动作策略、连接/动作授权、JWT、PostgreSQL；保留 Provider 必需的 OAuth 协议 scope |
| D9 | Provider 包人工分发 | Accepted | 只做本地目录/zip 安装与本地包管理；不做在线市场、远程目录、OOMOL Key、托管 OAuth、远程访问 |
| D10 | 不做审计与额外运行能力 | Accepted | 不存 runs/审计、不做回放/触发器/Webhook/CLI/SDK、不提供完整 OpenConnector 控制台；保留最小脱敏运行日志 |
| D11 | 最小功能、最小依赖、最小体积 | Accepted | 默认构建不含全部 1,783 Provider；按需构建/加载 Provider 与依赖；不引入未使用功能或依赖；具体体积/内存目标由 Phase 0 实测后固化 |
| D12 | 三页原生控制台 | Accepted | 连接器 / Agent 接入 / 设置；原生 HTML/CSS/JS；采用 OpenConnector 的视觉/交互语言；不引入 React 或完整 OpenConnector Web 控制台 |
| D13 | Agent 面保持发现式 4 元工具 | Accepted | MCP 暴露 `list_connectors`、`search_actions`、`get_action_guide`、`execute_action`；另提供本地 HTTP `/v1` 与 OpenAPI；运行时 Token 唯一认证 |
| D14 | 独立本地验收环境 | Accepted | 开发与验收使用独立端口、数据目录/卷、项目名；验收从干净状态开始，不删除开发数据 |
| D15 | 当前版本只保留当前设计与代码 | Accepted | 当前版本只使用当前设计与实现；不写兼容层；变更直接更新/重置 |
| D16 | Phase 0 先验证 Provider 运行时与打包 | Accepted | Node/Bun 选择、官方 headless runtime 按需构建/抽取 Provider 核心、Provider 包入口/动态加载、体积与内存均在 Phase 0 以实测确定后再固化 |
| D17 | OpenConnector Provider 实现是实施基础参考 | Accepted | 任何 Provider/鉴权/MCP/动作/执行器实现先检查并复用 OpenConnector 现有 Provider；禅道等无现成 Provider 的实现以其 REST/MCP Provider 包为模板；不建立不兼容 Provider 框架；每个 Provider/包记录参考版本、来源与偏差；相关变化需同步设计/测试/文档 |
| D18 | 运行时选择 Node.js + OpenConnector 1.12.1 headless runtime | Accepted | Phase 0 实测 Node.js 24.22.1；未选 Bun/Go。运行形态为运行时 + 依赖，不做单文件。 |
| D19 | 默认构建裁剪 Provider 代码与目录 | Accepted | `scripts/prune-runtime.mjs` 只保留 GitHub、Hacker News、企业微信机器人 `wecom_bot`、企业微信 `wecom_mcp` 四个可选 Provider；默认 runtime 不注册其余 Provider。npm 依赖树尚未抽取/裁剪到最小，作为已知容量限制。 |
| D20 | Provider 包清单为 `connector.json`，入口导出 `CustomProvider` | Accepted | 自定义包使用 `entry`，内置选择使用 `builtinService`；安装元数据写 `.installed.json`，包含启用状态与校验和。 |
| D21 | Agent facade 在控制面实现，不代理完整 OpenConnector MCP 工具面 | Accepted | 固定 4 元工具与 `/v1` 由控制面适配 runtime；执行、搜索、guide 走 runtime，但不暴露管理接口、连接名或 runs。 |
| D22 | 不保留 runs/审计记录 | Accepted | runtime 设置 `runLimit: 0`，应用不提供 runs 接口；执行响应移除运行时 executionId/audit 元数据。 |
| D23 | Provider 网络默认允许内网，沿用 OpenConnector 环境变量语义 | Accepted | 本项目本地单用户场景默认允许 RFC1918/内网 Provider 目标；不新增自定义开关，沿用 `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK`（显式非真值可关闭）与 `OOMOL_CONNECT_EGRESS_TRUSTED_HOSTS`。回环、链路本地、云元数据始终阻止；禅道等不能直接使用 `127.0.0.1`。企业微信内置校验器自身不传递内网许可，只接受公网 URL。 |
| D24 | 单一 Token 同时保护管理面与 Agent | Accepted | 当前版本不引入第二个管理凭据或 Token scope；Token 可轮换，旧 Token 立即失效。 |
| D25 | 恢复确认只在 UI，API 由 Token 保护 | Accepted | 不增加服务端二次确认；恢复前校验 backups 与 settings/master key，替换失败时回滚当前数据。 |
| D26 | 凭据校验能力由 Provider 包声明，未声明显示未验证 | Accepted | `connector.json` 可声明 `credentialValidation`；有校验器则保存前测试，没有校验器允许保存但控制台明确显示“未验证”。 |
| D27 | Agent guide 同时返回 markdown 与完整 schema | Accepted | `get_action_guide` 返回 guide、inputSchema、outputSchema；搜索仍只返回摘要。 |
| D28 | 保留 OAuth，GitHub 为人工验收门 | Accepted | OAuth 客户端配置在控制台本地完成；GitHub OAuth 人工走通接入流程；不实现托管 OAuth。 |
| D29 | 回环始终阻止，本机服务走局域网 IP/域名 | Accepted | 沿用 OpenConnector SSRF 边界；`127.0.0.1`/`localhost`/解析到回环的域名不可用；局域网 IP 或解析到局域网 IP 的域名可用；测试使用本机非回环 IP。 |
| D30 | 企业微信人工验证，依赖树限制接受 | Accepted | 内置 `wecom_bot`/`wecom_mcp` 由人工真实接入验证；通用 MCP 自动化；接受 701 节点/约128MB 运行时依赖，聚焦核心功能。 |
| D31 | 开发、自动化验收与人工验收环境隔离 | Accepted | 开发/自动验收使用当前工作区与 data/default、data/acceptance、data/acceptance-ui；人工验收环境为独立提交快照部署，默认 tmp/acceptance、端口 4320，不随开发提交自动更新，未明确要求不得创建/启动/更新/重置。 |
| D32 | 内置企业微信机器人包与接入引导 | Accepted | 新增 `wecom_bot` 可选包（54 个动作），保留 `wecom_mcp`；Provider 详情展示官网、字段说明中的可点击链接、`help` 接入帮助；帮助元数据不覆盖 Provider 行为。 |
| D33 | 企业微信机器人本地扫码连接 | Accepted | 复用企业微信官方 CLI 使用的扫码服务：本地生成二维码、服务端轮询、结果只读取一次并保存到 `wecom_bot` 自定义凭据；Secret 不返回浏览器；不依赖本地 CLI/子进程，不修改 Provider 执行代码；保留手动填写回退。 |
| D34 | 连接器接入引导作为基础要求 | Accepted | 强制实施标准见 [connector-onboarding-standard.md](connector-onboarding-standard.md)：保留 Provider/官方客户端实际提供的名称、描述、官网、鉴权方式、字段说明、官方文档/帮助链接、可用扫码/OAuth 入口、连接测试和动作发现；没有的信息不补造；扫码以控制面薄包装保留，不启动本地 CLI/子进程；测试覆盖引导与 Provider 清单一致性。 |
