# 决策记录

> 当前版本决策。历史决策、旧架构与已废弃方案不保留本文件。

| ID | 决策 | 状态 | 说明 |
| --- | --- | --- | --- |
| D1 | 本地单用户、回环访问、单运行时 Token | Accepted | 不做远程访问、多客户端、多用户、多租户、托管服务；Agent 使用一个本地运行时 Token |
| D2 | 以 OpenConnector 兼容 Provider 运行时为后端基础，不保留 Go 网关 | Accepted | 使用 Node.js 22.23.4+/24.22.1+/26.12.1+ 或 Bun 1.4.4+；复用 OpenConnector Provider 运行时/provider-facing API；Go 代码与 Go 构建不再保留 |
| D3 | OpenConnector Provider 代码直接复用，不迁移到旧格式 | Accepted | Provider 的 definition/actions/executors 与 Provider-facing API 保持兼容；不再使用旧 JSON/E1 资源包；迁移只发生在最小控制面和包加载层 |
| D4 | 不支持本地 stdio MCP | Accepted | 不捆绑、不拉起本地 MCP 子进程；不使用 `zentao-mcp`；不实现 stdio transport |
| D5 | Provider 复用范围 | Accepted | OpenConnector 内置 REST/MCP Provider（含 GitHub、`wecom_mcp`）直接复用；通用远端 MCP 使用其自定义 MCP 服务/对应 Provider；二维码/到期/双 upstream/直出工具名等增强默认不做；如保留只做最小控制面/UI 包装；禅道按 D6 自写 Provider |
| D6 | 禅道以 OpenConnector REST Provider 包实现 | Accepted | `service: zentao`；自定义凭据（禅道 URL + 手动 token）；只读动作沿用禅道接口参考；直接调用 REST，不依赖外部 MCP 服务、本地进程或 `zentao-mcp`；真实禅道环境验证另行记录 |
| D7 | 一个连接器一份配置/凭据 | Accepted | 不提供命名连接、多账号、多实例切换；Agent 使用唯一连接 |
| D8 | 不做运行时权限治理 | Accepted | 不做运行时 Token 多 scope/授权分层、动作策略、连接/动作授权、JWT、PostgreSQL；保留 Provider 必需的 OAuth 协议 scope |
| D9 | Provider 包人工分发 | Accepted | 只做本地目录/zip 安装与本地包管理；不做在线市场、远程目录、OOMOL Key、托管 OAuth、远程访问 |
| D10 | 不做审计与额外运行能力 | Accepted | 不存 runs/审计、不做回放/触发器/Webhook/CLI/SDK、不提供完整 OpenConnector 控制台；保留最小脱敏运行日志 |
| D11 | 最小功能、最小依赖、最小体积 | Accepted | 默认构建不含全部 1,783 Provider；按需构建/加载 Provider 与依赖；不引入未使用功能或依赖；具体体积/内存目标由 Phase 0 实测后固化 |
| D12 | 三页原生控制台 | Accepted | 连接器 / Agent 接入 / 设置；原生 HTML/CSS/JS；采用 OpenConnector 的视觉/交互语言；不引入 React 或完整 OpenConnector Web 控制台 |
| D13 | Agent 面保持发现式 4 元工具 | Accepted | MCP 暴露 `list_connectors`、`search_actions`、`get_action_guide`、`execute_action`；另提供本地 HTTP `/v1` 与 OpenAPI；运行时 Token 唯一认证 |
| D14 | 独立本地验收环境 | Accepted | 开发与验收使用独立端口、数据目录/卷、项目名；验收从干净状态开始，不删除开发数据 |
| D15 | 当前版本只保留最新设计与代码 | Accepted | 删除旧 Go 实现、旧契约、旧 ticket 与历史设计；不写兼容层；从新的目标起点重新开始 |
| D16 | Phase 0 先验证 Provider 运行时与打包 | Accepted | Node/Bun 选择、官方 headless runtime 按需构建/抽取 Provider 核心、Provider 包入口/动态加载、体积与内存均在 Phase 0 以实测确定后再固化 |
| D17 | OpenConnector Provider 实现是实施基础参考 | Accepted | 任何 Provider/鉴权/MCP/动作/执行器实现先检查并复用 OpenConnector 现有 Provider；禅道等无现成 Provider 的实现以其 REST/MCP Provider 包为模板；不建立不兼容 Provider 框架；每个 Provider/包记录参考版本、来源与偏差；相关变化需同步设计/测试/文档 |
