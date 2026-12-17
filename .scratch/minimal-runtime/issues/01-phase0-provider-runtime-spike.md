# M01 Phase 0：Provider 运行时与打包验证

> Status: resolved
> Slice: Phase 0
> Blocked by: none
> Write scope: `.scratch/minimal-runtime/**`、`docs/reports/phase0-provider-runtime.md`、`docs/README.md`、`docs/technical-design.md`、`docs/decisions.md`、`docs/connector-packages.md`、`docs/reference/openconnector.md`、`docs/roadmap.md`、`docs/runbook.md`；临时实验放在被忽略的 `tmp/phase0/**`，不提交依赖或密钥。

## 目标

通过最小实验确定新架构的运行时、Provider 复用和包加载方式，为后续实现消除关键未知数。**本 ticket 不实现产品功能**。

## 必须验证

0. 固定并记录本次参考的 OpenConnector 版本/来源（npm 包版本、GitHub commit/tag 或镜像 digest）以及所检查的 Provider 源文件；后续实现不得静默偏离该参考。
1. 安装/确认满足 OpenConnector headless runtime 要求的 Node.js 或 Bun（记录版本、来源）。
2. 运行 OpenConnector headless runtime，使用**未修改**的内置 Provider（优先 no-auth 的 Hacker News）完成发现、动作执行；保留 Provider 文件未改动的证据。
3. 验证 `customProviders` 或等价的 Provider 注册入口，至少加载一个外部/自定义 Provider 并执行动作；验证默认构建不包含全部 1,783 个 Provider。
4. 抽样验证 MCP 路径：OpenConnector 自定义远端 MCP 服务和/或 `wecom_mcp` 的加载/工具发现/调用最小链路（不要求 UI；使用假远端 MCP 或测试 URL，禁止写入真实凭据）。
5. 使用 `getConnectorBuildOptions` / 等价裁剪方式构建选定 Provider，测量并记录：
   - 空 Provider 基线；
   - 一个普通 Provider（如 Hacker News）；
   - 一个 OAuth/复杂 Provider（如 GitHub，只验证加载/动作目录，不要求真实 OAuth）。
   记录磁盘体积、依赖数量、启动内存和关键依赖。
6. 判断：Node 还是 Bun；官方 headless runtime 裁剪是否足够小；是否必须抽取 Provider 运行时核心；Provider 包入口/动态加载与构建时裁剪的边界。
7. 复核移除策略/多用户/市场/审计/触发器/多连接等能力后，Provider-facing API 是否仍保持兼容。

## 交付物

- 新报告 `docs/reports/phase0-provider-runtime.md`：环境、命令、版本、Provider 源文件未改动证据、体积/内存/依赖数据、限制与结论；不得包含凭据或请求/响应正文。
- 报告中记录 Provider 参考版本/来源、模板与偏差；在 `docs/README.md` 中加入报告入口；
- 更新 [技术设计](../../../docs/technical-design.md)、[决策记录](../../../docs/decisions.md)、[Provider 包规范](../../../docs/connector-packages.md)、[OpenConnector 参考](../../../docs/reference/openconnector.md)（以及必要时的 runbook/roadmap）中由实测决定的内容。
- 给出明确的后续实现建议：运行时、Provider 包入口与加载方式、裁剪方案、默认构建排除策略、待解决问题。
- 复核 M02–M09 中依赖 Phase 0 结论的假设；若结论推翻现有计划，先更新 spec/ticket 再进入下个任务。

## 验收

- 至少一个未修改的 OpenConnector Provider 能被执行（附可复现命令/结果）；
- 至少一个自定义/外部 Provider 能通过选定加载路径运行；
- 有可比对的体积与启动内存数据（空载体 vs 目标 Provider）；
- 文档/决策已更新，且不残留被实测推翻的假设；后续任务假设已复核/更新；
- 未引入产品功能、Go 代码、本地 stdio 或非 OpenConnector Provider 格式。

## 备注

- 复用 OpenConnector 代码/Provider 时记录其许可证/NOTICE 要求。
- 如果网络/运行时版本不满足，记录阻塞原因和已尝试验证，不用假结果替代。

## Resolution

- 运行环境：Linux x86_64、Node.js 24.22.1、npm 11.19.1；参考版本固定 `@oomol-lab/open-connector@1.12.1`。
- 已验证：未修改 Hacker News 执行、GitHub 147 个动作目录、`customProviders` 禅道包、OpenConnector 自定义 MCP 服务、按 Provider 选择目录资产。
- 默认构建：`scripts/prune-runtime.mjs` 只保留 GitHub/Hacker News/企业微信代码与目录；空载 Provider 0 个。
- 实测：空载体启动 RSS 84.2MB；Hacker News 14 动作 86.7MB；GitHub 147 动作 87.5MB；OpenConnector 包裁剪后约 4.7MB；npm 依赖树 701 节点约 128MB（未抽取核心）。
- 报告：[docs/reports/phase0-provider-runtime.md](../../../docs/reports/phase0-provider-runtime.md)。源文件 SHA-256 证据见报告；GitHub OAuth、真实企业微信/禅道未验证。
- 实现提交 `cf8fc1f`，复核修复 `08589fe`。
