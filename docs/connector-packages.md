# Provider 包规范

> **首要原则：以 OpenConnector 现有 Provider 实现为基础参考。** 已有 Provider 直接复用；自定义 Provider 以其 REST/MCP Provider 包为模板，不建立不兼容的 Provider 框架。
>
> 当前实现标准：**Provider 包只使用 OpenConnector 兼容的 Provider 模块与执行器**；直接复用其 Provider-facing API；本项目只增加最小包装元数据与加载规则，不定义第二套 Provider 格式。当前参考版本固定为 `@oomol-lab/open-connector@1.12.1`。

## 1. 包形态

一个 Provider 包是人工分发的目录或 zip，包含：

- **OpenConnector 兼容 Provider 模块**：definition/actions/executors 与必要的 runtime helper；自定义 Provider 使用 `@oomol-lab/open-connector/provider` 的 authoring helpers。
- **包装清单** `connector.json`（根目录，必需）：
  - `service`：Provider 唯一标识，等于 Provider definition 的 service；
  - `displayName`：展示名；
  - `version`：包版本；
  - `source`：来源说明；
  - `providerReference`：参考的 OpenConnector Provider/版本/commit/文件，以及任何偏差；
  - `license`：许可证标识与 NOTICE（如适用）；
  - `credentialValidation`：可选布尔值，声明 Provider 是否提供凭据校验器；控制台据此在连接保存后显示“已校验”或“未验证”。未声明时按 auth 定义的 `testAction` 推断，内置可选包已显式声明；
  - 二选一：
    - `entry`：加载入口的包内相对路径，模块导出 `CustomProvider`（命名导出 `provider` 或 default），返回 `{ provider: { definition, load } }`；
    - `builtinService`：选择一个 OpenConnector 内置 Provider 的 service，包不携带 Provider 代码；本项目随附的 GitHub、Hacker News、企业微信机器人、企业微信 MCP 包使用此方式。
- **安装元数据** `.installed.json`：由安装器写入，包含 `enabled`、包文件 SHA-256 校验和、安装时间与来源。
- 可选 `help`：Provider 级接入引导，`description` 与 `docsUrl` 会在控制台展示为帮助链接；不覆盖 Provider 自身字段说明。
- 包可以包含自带 `node_modules`；安装/备份/恢复都会保留自带依赖。未包含时安装器在包目录创建指向宿主 `node_modules` 的符号链接，以便解析 `@oomol-lab/open-connector/provider`。当前禅道包依赖宿主运行时。
- 包不包含：本地 stdio 命令、触发器运行代码（当前范围不支持触发器）、运行时 Token scope/策略、在线更新配置。

Provider definition 中的认证方式、字段、action schema、读写提示是行为事实源；包装清单不重复定义或覆盖 Provider 行为。

### 当前内置可选包

| 包目录 | service | 方式 | 说明 |
| --- | --- | --- | --- |
| `packages/github` | `github` | `builtinService` | 复用 GitHub REST Provider（OAuth/API key/自定义凭据） |
| `packages/hackernews` | `hackernews` | `builtinService` | 复用公开 Hacker News Provider |
| `packages/wecom_bot` | `wecom_bot` | `builtinService` | 复用企业微信机器人（群 webhook + API 模式智能机器人；控制面提供本地扫码创建） |
| `packages/wecom_mcp` | `wecom_mcp` | `builtinService` | 复用企业微信单 MCP URL Provider |
| `packages/zentao` | `zentao` | `entry` | 本项目 REST Provider 包，URL + 手动 Token，10 个只读动作 |

## 2. 加载、安装与存储

- 包安装到 `dataDir/packages/<service>/`；来源可以是本机目录或上传 zip。zip 必须包含根目录或唯一顶层目录下的 `connector.json`，拒绝绝对路径与 `..` 路径。
- 安装后包被启用，runtime 重建并注册 Provider；同时保留 `.installed.json` 校验和。重复安装同一 service 视为更新。
- 禁用包只修改 `.installed.json` 并重建 runtime，保留包文件和连接；卸载删除包目录并删除对应本地连接。
- 安装/加载前验证清单字段、service 格式、入口不得逃出包目录；内置选择必须在当前裁剪后的 OpenConnector 目录中存在。自定义 Provider 入口加载失败则不替换现有包。
- 默认构建不注册全部 1,783 个 Provider：`scripts/prune-runtime.mjs` 只保留可选包对应的内置 Provider 代码与目录，运行时通过 `getConnectorBuildOptions({ providers })` 只为启用包生成目录资产。对不在裁剪集合中的内置 Provider，安装 `builtinService` 包会被拒绝。
- 不做远程下载或自动更新；人工分发、人工安装。

## 3. 入口与加载契约

自定义入口最小形状：

```js
import { defineProviderAction, defineProviderExecutors, s } from "@oomol-lab/open-connector/provider";

const action = defineProviderAction("demo", { /* ... */ });

export const provider = {
  definition: {
    service: "demo",
    displayName: "Demo",
    categories: ["Demo"],
    authTypes: ["custom_credential"],
    auth: [{ type: "custom_credential", fields: [/* ... */] }],
    actions: [action],
  },
  load: async () => ({
    executors: defineProviderExecutors({ service: "demo", handlers: { /* ... */ }, createContext: async () => ({}) }),
    credentialValidators: { customCredential: async (input, context) => ({}) }, // 可选；保存连接前校验
  }),
};
```

- 定义中的 action id 必须以 `<service>.` 开头；运行时负责执行器与 action 的匹配。
- 执行器必须通过传入的 `fetcher`/`signal` 发起请求，使用 `ProviderRequestError` 表达上游错误；私有网络访问使用 `isPrivateNetworkAccessAllowed`。
- 凭据校验器（`credentialValidators.customCredential` 等）用于保存前测试；没有校验器时 OpenConnector 仍保存连接，控制面必须显示“未验证”，不能假设已测试。
- 自定义 Provider 包不修改 OpenConnector Provider-facing API；需要适配时放在入口（薄包装）与控制面。

## 4. 禅道 Provider 包

- `service: zentao`；`authTypes: ["custom_credential"]`；字段 `baseUrl`（非 secret）与 `token`（secret）；校验器调用 `projects_list`。
- 只读动作（10 个）：`projects_list`、`project_get`、`project_executions_list`、`execution_tasks_list`、`task_get`、`users_list`、`project_team_workhour`、`execution_get`、`task_detail`、`task_effort_list`。
- 直接调用禅道 21.7.9 REST（v2 主路径 + v1 成员/工时），不依赖外部 MCP 服务、本地进程或 `zentao-mcp`。
- 输出为原始字段/对象；不做汇总、指标或成本计算。真实环境字段/权限/Token TTL 尚未验证，见 [禅道接口参考](reference/zentao/api/zentao-21.7.9-read-only.md) 与验收记录。

## 5. 信任与安全

- 人工安装的 Provider 包可执行代码，安装即表示信任；包来源、版本与校验和可见。当前不承诺沙箱隔离。
- 不引入权限策略/Token scope/动作 allow-block；Provider 执行所需的 OAuth scope 属于 Provider 协议。
- 包不得输出凭据或完整敏感请求/响应；日志与错误保持最小披露。
- 复用 OpenConnector 代码与 Provider 时保留其 `LICENSE.txt`、`LICENSE-APACHE-2.0.txt`、`NOTICE.md`；本地自用不得扩展为其托管服务。

## 6. 当前不做

- Provider 图形编辑器、OpenAPI 模板、在线获取/自动更新、自定义接入 UI；
- 本地 stdio Provider、`zentao-mcp`、外部 ZenTao MCP 服务；
- 触发器、Webhook、CLI、SDK、多连接/多账号、策略/审计。
