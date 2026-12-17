# Provider 包规范

> **首要原则：以 OpenConnector 现有 Provider 实现为基础参考。** 已有 Provider 直接复用；自定义 Provider 以其 REST/MCP Provider 包为模板，不建立不兼容的 Provider 框架。
>
> 当前实现标准：**不再使用旧的 JSON manifest / E1 执行器格式**。Provider 包以 OpenConnector 兼容 Provider 模块为主体，直接复用其 Provider-facing API 与执行器；本项目只增加最小的本地包装元数据与加载规则。

## 1. 包形态

一个 Provider 包是人工分发的目录或 zip，包含：

- **OpenConnector 兼容 Provider 模块**：definition/actions/executors 与必要的 runtime helper；沿用 OpenConnector Provider 的代码与依赖。
- **最小包装清单**（当前字段，Phase 0 最后确认字段命名与入口规则）：
  - `service`：Provider 唯一标识，等于 Provider definition 的 service；
  - `displayName`：展示名；
  - `version`：包版本；
  - `entry`：加载入口，返回 OpenConnector 的 Provider 定义/执行器（或 `CustomProvider`）；
  - `source`：来源说明（人工分发时填写）；
  - `providerReference`：参考的 OpenConnector Provider/版本/commit/文件，以及任何偏差；禅道记录参考的 REST Provider 模板；
  - `license`：许可证标识与 NOTICE（如适用）。
- 包不包含：旧的 JSON actions/executor、E1 规则、本地 stdio 命令、触发器运行代码（当前范围不支持触发器）、运行时 Token scope/策略。

Provider definition 中的认证方式、字段、action schema、读写提示是行为事实源；包装清单不得重复定义或覆盖 Provider 行为。

## 2. 加载与存储

- 包从本地目录/zip 安装到本地 Provider 存储目录；安装、更新、禁用、卸载由最小控制面执行。
- 加载方式优先使用 OpenConnector 的 `customProviders` 或等价的最小注册接口；不使用远程下载。
- 默认构建不包含 Provider；安装哪个 Provider，才带入其执行器与依赖。
- 支持两种投递形态：运行时加载人工安装的 Provider 包；或在构建时按选定 Provider 生成裁剪运行时。二者都必须保持 Provider 代码不迁移。
- Provider 的连接/凭据由 OpenConnector Provider 运行时能力管理；本地控制面只暴露单一连接配置，不开放命名连接/多账号。

## 3. 内置与复用

- OpenConnector 内置的 REST Provider（如 GitHub）和 MCP Provider（如 `wecom_mcp`）优先直接复用；不作为我们自写的 Provider 包。
- 通用远端 MCP 使用 OpenConnector 自定义 MCP 服务或对应 MCP Provider。
- 企业微信使用 OpenConnector `wecom_mcp` 或自定义 MCP 服务；其 MCP 执行不重写。
- 禅道是本项目唯一自写的 OpenConnector REST Provider 包：`service: zentao`，自定义凭据（禅道 URL + 手动 token），只读动作见 [functional-design.md](functional-design.md)。

## 4. 禅道 Provider 包的最小实现约定

- 文件结构参考 OpenConnector 现有 REST Provider：`definition.ts`、`actions.ts`、`executors.ts`，必要时加 `runtime*.ts` helper。
- 定义：service `zentao`；`authTypes: ["custom_credential"]`；字段 `baseUrl`、`token`（token 为 secret）。
- 执行：直接调用禅道 21.7.9 REST API；沿用选定只读接口集合；使用 OpenConnector fetcher/signal/错误语义；不依赖外部 MCP 服务、本地进程或 `zentao-mcp`。
- 输出：按动作 schema 返回原始数据，不做业务汇总/指标计算；真实禅道字段与权限未验证前在文档中标记。
- 测试：假禅道 REST API；凭据失败、404/500、鉴权过期、动作参数与输出 schema；真实禅道人工门另行记录。

## 5. 信任与安全

- 人工安装的 Provider 包可执行代码，安装即表示信任；包来源、版本与校验和需可见。当前不承诺沙箱隔离。
- 不引入权限策略/Token scope/动作 allow-block；Provider 执行所需的 OAuth scope 属于 Provider 协议，不等同于运行时授权分层。
- 包不得输出凭据或完整敏感请求/响应；日志与错误保持最小披露。
- 复用 OpenConnector 代码与 Provider 时保留其 LICENSE/NOTICE；本地自用不得扩展为其托管服务。

## 6. 当前不做的内容

- Provider 图形编辑器、OpenAPI 模板、在线获取/自动更新、自定义接入 UI；
- 本地 stdio Provider、`zentao-mcp`、外部 ZenTao MCP 服务；
- 触发器、Webhook、CLI、SDK、多连接/多账号、策略/审计。

## 7. Phase 0 需要锁定的细节

- 包装清单的最终文件名/字段与校验规则；
- Provider 入口的导出形状（definition + executors / CustomProvider）与动态加载 API；
- 包依赖是随包携带、安装时解析，还是由裁剪构建设置；
- 运行时加载与构建时选定的边界，以及默认构建的 Provider 排除方式。
