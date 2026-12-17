# 路线图

> 当前从 Phase 0 重新开始；任务卡、依赖与验收要求见 [.scratch/minimal-runtime/spec.md](../.scratch/minimal-runtime/spec.md)。

## Phase 0：Provider 运行时与打包验证

目标：证明“尽量不迁移地复用 OpenConnector Provider”，并确定最小依赖/体积方案。

- 安装并运行 OpenConnector headless runtime（Node/Bun）；
- 用未修改的 Provider（GitHub 或 Hacker News 等）验证发现/连接/执行；
- 验证自定义 Provider / 自定义 MCP / 企业微信复用路径；
- 评估官方 headless runtime 按需构建、抽取 Provider 核心或二者混合；
- 验证 Provider 包加载入口与 `customProviders`；确认默认构建不含全部 Provider；
- 记录空载体与加载目标 Provider 后的依赖、磁盘、启动内存；
- 记录运行时选择（Node/Bun）与发行形态建议。

退出条件：有一份可复现的最小运行实验、体积/内存数据、Provider 包加载结论，以及是否需要进一步裁剪的明确决定。

## Phase 1：最小控制面

- 本地回环 HTTP 服务、单一运行时 Token、管理访问保护；
- 单连接配置/凭据生命周期、Provider 包安装/启用/禁用/卸载；
- 存储、主密钥、设置、最小脱敏日志与备份/恢复骨架；
- Agent 4 元工具 facade、`/v1` 与 OpenAPI；
- 不引入策略、多用户、市场、审计、命名连接、本地 stdio。

## Phase 2：禅道 REST Provider

- 以 OpenConnector Provider 格式实现 `zentao` 包（只读动作、URL + token 自定义凭据）；
- 假禅道 REST API 测试；真实禅道人工门留待环境；
- 不带本地进程、MCP 服务或 `zentao-mcp`。

## Phase 3：三页原生控制台

- 连接器中心/详情、Agent 接入、设置；
- OpenConnector 风格卡片、状态筛选、动作调试、最小日志；
- 不展示/实现策略、市场、审计、runs、命名连接或完整 OpenConnector 页面。

## Phase 4：打包、隐私与隔离验收

- 固化构建/运行命令与发行形态；
- 独立本地验收环境（独立端口/数据/项目名）；
- 依赖审计与体积/内存基线；
- 无凭据/正文泄露的日志与验收证据；
- 更新验收记录。

## Phase 5：验收与发布准备

- 完整自动化验收、无头浏览器检查（如适用）、Provider 包安装/移除、备份恢复与重置；
- 真实环境（禅道实例等）验证或明确未验证；
- 删除所有旧实现残留，只保留当前版本。
