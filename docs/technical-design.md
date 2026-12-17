# 技术设计

> 当前架构目标。Phase 0 验证前，标注“待验证”的条目不是已实现事实；验证结果回写本文件。

## 0. 实施基础原则

**OpenConnector 的 Provider 实现是当前架构与实现的基础参考。** 所有 Provider/鉴权/MCP/动作/执行器相关工作先检查 OpenConnector 现有实现；有则直接复用，无则以其现有 REST/MCP Provider 包为模板。不得建立不兼容的第二套 Provider 框架；Provider/包需记录参考的 OpenConnector 版本、来源与偏差（见 M01）。

## 1. 架构目标

- 使用一个 Node.js/Bun 应用作为唯一进程；Provider 使用 OpenConnector 兼容格式与执行器。
- 以 OpenConnector 的 Provider 运行时为执行基础，直接复用其 Provider 定义、执行器、凭据/OAuth 与 MCP 能力。
- 只实现最小控制面：本地单用户、单运行时 Token、单连接、Provider 包管理、UI、设置/备份/日志、Agent 接口。
- 默认不打包全部 1,783 个 Provider；按需构建/加载 Provider 及其依赖，控制依赖与体积。

## 2. 运行时选型

- 候选：Node.js 22.23.4+/24.22.1+/26.12.1+，或 Bun 1.4.4+。
- 使用 OpenConnector headless runtime 的 Provider 能力；如果官方按需构建仍带入不需要的功能/依赖，则抽取其 Provider 运行时核心，但必须保持 provider-facing API 兼容。
- 运行时不使用 Go、本地 stdio 或其他非 OpenConnector Provider 格式。
- 最终选择、发行形态（运行时 + 依赖 / 单文件）以及裁剪方式在 Phase 0 以体积、启动内存、动态加载能力和跨平台可行性为证据确定。

## 3. 组件

```text
Agent
  ├─ /mcp（4 个发现式元工具）
  └─ /v1 + /openapi.json
          │
          ▼
最小控制面（本地单用户）
  ├─ 本地运行时 Token / 管理访问
  ├─ Provider 包管理（安装/启用/禁用/卸载）
  ├─ 单连接配置与凭据生命周期
  ├─ 设置、备份/恢复、最小运行日志
  ├─ 三页原生控制台
  └─ Provider / MCP 能力适配
          │
          ▼
OpenConnector Provider 运行时（provider-facing API）
  ├─ Provider 定义/动作/执行器
  ├─ 授权、凭据、连接存储
  ├─ 内置 Provider（复用）与自定义 Provider
  └─ MCP Provider / 自定义远端 MCP 服务
```

### 3.1 最小控制面

- 本地回环 HTTP 服务；MCP 与 `/v1` 使用一个运行时 Token；控制面另有本地管理访问保护。
- 只暴露一个连接器配置/凭据；OpenConnector 运行时的多连接/多账号能力不对 UI/API 开放。
- 管理 Provider 包、连接、启停、动作调试、备份/恢复/重置、最小日志。
- 不实现策略、Token scope、动作授权、触发器、审计、runs、JWT、PostgreSQL 或完整 OpenConnector 控制台。

### 3.2 Provider 运行时适配

- 复用 OpenConnector Provider 的 definition/actions/executors、凭据/OAuth 解析、ExecutionContext、fetcher 与错误语义。
- 内置 Provider 直接使用；通用远端 MCP 使用 OpenConnector 自定义 MCP 服务或 MCP Provider；企业微信使用 `wecom_mcp` 或自定义 MCP 服务。
- 自定义 Provider 通过 OpenConnector `customProviders` 或等价的最小注册接口加载。
- 不修改 Provider 执行语义来适配控制面；若 OpenConnector 提供的能力无法满足需求，优先通过包入口薄包装解决；改动 Provider-facing API 需要新的架构决策。

### 3.3 Provider 包与加载

- Provider 包使用 OpenConnector 兼容 Provider 模块；入口与包装元数据见 [connector-packages.md](connector-packages.md)。
- 包由本地目录/zip 人工安装，进入本地数据目录；不使用远程下载或在线市场。
- 基准构建不包含任何 Provider；安装哪个 Provider，只带入它的执行器与依赖。
- 支持两种候选构建路径（Phase 0 验证）：OpenConnector 选定 Provider 构建；或基础 Provider 运行时核心 + 运行时加载安装包。
- Provider 的 MCP/OAuth/凭据描述由 Provider 自身定义和控制面配置共同完成，不重写 Provider 业务逻辑。

### 3.4 禅道 Provider

- `zentao` 是 OpenConnector REST Provider 包：definition/actions/executors，自定义凭据（禅道 URL + 手动 token），只读动作。
- 直接调用禅道 REST API；不引入 `zentao-mcp`、本地进程或外部 ZenTao MCP 服务。
- Provider 执行器使用 OpenConnector fetcher/signal/ProviderRequestError；不复刻 OpenConnector 以外的新执行引擎。
- 以假禅道 REST API 做自动化测试；真实禅道 21.7.9 的字段/权限/Token TTL 验证在人工门执行。

### 3.5 Agent 接口

- 保留原产品契约的 4 个发现式元工具；由最小控制面适配 OpenConnector 运行时能力，不直接暴露其完整管理/多连接工具面。
- 提供等价本地 HTTP `/v1` 和运行时 OpenAPI。
- 搜索只返回摘要；schema/guide 按需获取；执行走同一运行时路径；不拦截写动作。
- Provider 凭据不进入 Agent 上下文；运行时 Token 是 Agent 唯一需要持有的认证信息。

### 3.6 存储、设置与备份

- 预选本地 SQLite（由 OpenConnector 运行时或最小存储层提供）；不引入 PostgreSQL/JWT。
- 本地密钥与数据目录需可备份/恢复/重置；备份必须覆盖 Provider 连接/凭据数据和本地设置。
- 只保留最小运行日志，脱敏且不含凭据/正文；不做审计库。
- 管理 Token/运行时 Token 的生成、轮换与显示遵循最小披露；不提供多 Token/多 scope。

## 4. 安全边界

- 默认只监听 `127.0.0.1`；非回环访问不在当前范围。
- 凭据只保存在本地加密存储；日志、错误、测试证据和 UI 不回显秘密。
- Provider 包执行第三方代码：人工安装即视为信任；包来源与版本需记录，安装前提示风险。不引入沙箱作为当前承诺。
- 复用 OpenConnector 代码/Provider 保留其 LICENSE/NOTICE；本地自用不做托管服务。
- 不引入策略引擎/授权分层作为安全替代；安全边界由本地单用户、单 Token 和凭据不出本机组成。

## 5. 控制台

- 三页原生 UI（连接器 / Agent 接入 / 设置），无 React/Vite 构建链。
- 采用 OpenConnector 的布局语言：侧栏、卡片、状态徽章、计数筛选、Underline tabs、模态、代码块/复制。
- 动作调试走真实执行路径；默认只展示最小调试/日志信息。
- 不展示策略、市场、审计/runs、多连接、完整 OpenConnector 页面。

## 6. 依赖与体积

- 基础依赖只保留：HTTP/MCP 服务、OpenConnector Provider 运行时核心、本地存储、最小 UI 资源。
- 不为单一 Provider 引入整套 Provider 生态；不默认安装/打包 postgres、邮件、云 SDK、触发器、审计等依赖，除非某个已选 Provider 确实需要并经过记录。
- 每次新增依赖记录用途、替代方案、安装体积与运行内存影响；Phase 0/1 建立可复现的体积/内存基线。
- 体积与依赖的验收必须包含“空载体”和“加载目标 Provider”的对比，防止全量 Provider 悄悄进入默认构建。

## 7. 部署与验收环境

- 开发与验收必须有独立端口、数据目录/卷、项目名；验收默认从干净状态开始，不删除开发数据。
- 产品运行不依赖 Go、Python、外部数据库；Node/Bun 运行时由发行形态决定是外部依赖还是随包提供。
- 具体启动、构建、测试、隔离验收命令在 Phase 1 固化到 [runbook.md](runbook.md)。
- 验收记录只记录当前架构阶段的结果。

## 8. 测试策略

- Provider 兼容：使用 OpenConnector 已有 Provider（如 GitHub/Hacker News）验证“不迁移即可加载执行”。
- 自己实现的 Provider（禅道）：假 REST API、凭据失败、只读动作、分页/错误/字段兼容。
- 控制面：单连接、单 Token、包加载/卸载、测试门禁、备份/恢复、日志脱敏、MCP 4 元工具。
- 体积：默认构建不含 Provider；加载 Provider 后依赖与二进制增量有记录。
- UI/接口：本地 HTTP、MCP、三页控制台和关键无头浏览器路径。

## 9. 待 Phase 0 验证项

1. Node.js 与 Bun 哪个更适合最小发行与 Provider 动态加载；
2. 官方 headless runtime 按需构建后的体积、内存和依赖；是否需要抽取 Provider 运行时核心；
3. `customProviders` / 自定义 Provider 包的最小入口与加载契约；
4. 在不暴露多连接/多用户/策略/审计的前提下，运行时能力如何被最小控制面约束；
5. 4 元工具 facade 与 OpenConnector 运行时 MCP 的映射；
6. 禅道 REST Provider 能否原样使用 OpenConnector Provider 定义/执行器 helpers，以及所需依赖。
