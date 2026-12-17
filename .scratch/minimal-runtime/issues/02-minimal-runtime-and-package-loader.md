# M02 最小运行时与 Provider 包加载

> Status: resolved
> Slice: Phase 1
> Blocked by: M01
> Write scope: 按 M01 确定的源码目录、测试目录与包/构建清单；`docs/technical-design.md`、`docs/runbook.md`、`docs/roadmap.md`、`README.md`、`AGENTS.md`、`docs/acceptance-record.md` 中由实现改变的命令/当前状态；不写 UI（M07）。

## 目标

实现无 Provider 可启动的最小运行时：本地单 Token、单连接、单配置/凭据，以及从本地安装/启用 OpenConnector 兼容 Provider 包的能力。**不引入完整目录、不做 UI、不做 Agent 接口**。

## 交付物

1. 服务进程：只监听本地回环；健康检查；运行时 Token（单一）；配置/数据目录；密钥与敏感数据保护；最小脱敏错误/日志。
2. Provider 包管理：
   - 本地目录/zip 的人工安装、更新、启用、禁用、卸载；
   - 使用 M01 确定的加载路径（`customProviders`/选定 Provider 构建/等价机制）；
   - 默认构建不包含全部 Provider；安装一个包只加载/带入其 Provider 与依赖；
   - 包入口/包装字段遵循 [Provider 包规范](../../../docs/connector-packages.md)，并回写 M01 最终锁定的细节。
3. 单连接：每个 Provider 仅一份配置/凭据；测试/保存/启用/禁用/删除；**不提供命名连接、多账号、多实例切换**。
4. 每个复用/自定义 Provider 按首要原则记录 OpenConnector 参考版本/来源与偏差；不得建立不兼容 Provider 格式。
5. 动作发现与执行的基础运行时路径：能够列出 Provider 动作、读取/执行动作；具体 Agent/HTTP 契约由 M04 实现。
6. 测试：
   - 无 Provider 基线可启动；
   - 未修改的 OpenConnector 内置 Provider（如 Hacker News）可通过包/选定方式加载并执行动作；
   - 包安装/启用/禁用/卸载与失败保留；
   - 单连接约束、凭据不回显、错误脱敏；
   - 默认构建不包含全量 Provider；
   - 明确不存在：策略/Token scope/命名连接/多用户/审计/本地 stdio。
7. 回写技术设计/运行手册中的实际实现结构、构建与开发命令（只需覆盖本阶段已有命令），并同步入口文档的当前状态。

## 验收

- 全新数据目录启动成功，健康检查通过；
- 能安装一个 Provider 包并执行其动作；移除后不再可用；
- 一个 Provider 只有一份连接配置；失败的候选测试不覆盖已保存配置；
- 凭据不出现在日志/错误/测试输出；
- 默认构建不包含全部 Provider，且有体积/依赖记录；
- 测试与文档同步；入口文档的当前状态与命令已更新，无过期占位描述。

## 备注

- 不实现 Agent 的 4 元工具（M04）、MCP/WeCom 专用接入（M03）、禅道 Provider（M05）、设置页面（M06/M07）。
- Provider 代码不迁移、不修改；需要的适配在包入口/控制面完成。

## Resolution

- 已实现：回环 Node 服务、单一运行时 Token、单连接、SQLite/主密钥、本地目录/zip 包安装/更新/启用/禁用/卸载、按需 Provider 目录资产。
- 包装契约为 `connector.json`；内置选择 `builtinService`，自定义入口 `entry`；安装元数据 `.installed.json` 记录校验和。默认构建不注册全量 Provider。
- 动作发现/执行基础路径可用；Provider 凭据校验失败保留旧连接。
- 测试：`test/agent.test.js`、`test/lifecycle.test.js`；共 19 个自动化用例通过（离线），`ANY_CONNECTORS_NETWORK_TESTS=1` 另通过 Hacker News 外网执行。
- 实现提交 `cf8fc1f`，复核修复 `08589fe`。

## 代码审查后补充

- Provider 包自带 `node_modules` 在安装、备份、恢复中保留；补 `test/package.test.js`。
- 管理 API 的 `q`/`status` 过滤修复。
