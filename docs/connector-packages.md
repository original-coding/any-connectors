# Provider 包规范

> OpenConnector Provider 是实现与分发的基础：已有 Provider 包直接复用，自定义 Provider 以同一格式编写。当前参考版本为 `@oomol-lab/open-connector@1.12.1`；本项目由 vendored runtime（`vendor/open-connector/`）提供 Provider-facing API 与运行时，来源与校验和见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)。

## 1. 包形态

一个 Provider 包是人工分发的目录或 zip，包含：

- **OpenConnector 兼容 Provider 模块**：definition / actions / executors 与必要的 runtime helper；自定义 Provider 使用 `@oomol-lab/open-connector/provider` 的 authoring helpers。
- **包装清单** `connector.json`（根目录，必需）：
  - `service`：Provider 唯一标识，等于 Provider definition 的 service；
  - `displayName`：展示名；
  - `version`：包版本；
  - `source`：来源说明；
  - `providerReference`：参考的 OpenConnector Provider/版本/commit/文件与偏差；
  - `license`：许可证标识与 NOTICE（如适用）；
  - `credentialValidation`：可选布尔值，声明 Provider 是否提供凭据校验器；控制台据此显示“已校验”或“未验证”。未声明时按 auth 定义的 `testAction` 推断；内置可选包显式声明；
  - 二选一：
    - `entry`：入口的包内相对路径，模块导出 `CustomProvider`（命名导出 `provider` 或 default），返回 `{ provider: { definition, load } }`；
    - `builtinService`：选择一个 OpenConnector 内置 Provider 的 service，包不携带 Provider 代码；本项目随附的 GitHub、Hacker News、企业微信机器人、企业微信 MCP 包使用此方式。
- **安装元数据** `.installed.json`：由安装器写入，包含 `enabled`、包文件 SHA-256 校验和、安装时间与来源。
- **可选接入引导** `help`：`description` 与 `docsUrl` 在控制台展示为帮助链接，不覆盖 Provider 自身字段说明。

Provider definition 中的认证方式、字段、action schema、读写提示是行为事实源；包装清单不重复定义或覆盖 Provider 行为。

### 内置可选包

| 包目录 | service | 方式 | 说明 |
| --- | --- | --- | --- |
| `packages/github` | `github` | `builtinService` | 复用 GitHub REST Provider（OAuth / API key / 自定义凭据） |
| `packages/hackernews` | `hackernews` | `builtinService` | 复用公开 Hacker News Provider |
| `packages/wecom_bot` | `wecom_bot` | `builtinService` | 复用企业微信机器人（群 webhook + API 模式智能机器人；控制面提供本地扫码创建） |
| `packages/wecom_mcp` | `wecom_mcp` | `builtinService` | 复用企业微信单 MCP URL Provider |
| `packages/zentao` | `zentao` | `entry` | 本项目 REST Provider 包，URL + 手动 Token，10 个只读动作 |

## 2. 人工分发、安装与存储

- **分发方式**：人工分发——仓库内置可选包、本机目录、上传 zip；由用户在本机安装与更新。
- 包安装到 `dataDir/packages/<service>/`；zip 需包含根目录或唯一顶层目录下的 `connector.json`，拒绝绝对路径与 `..` 路径。
- 安装后包被启用，runtime 重建并注册 Provider，同时写入 `.installed.json` 校验和；重复安装同一 service 即更新。
- 禁用包修改 `.installed.json` 并重建 runtime，保留包文件与连接；卸载删除包目录并删除对应本地连接。
- 安装/加载前验证清单字段、service 格式、入口不得逃出包目录；内置选择须在当前裁剪后的 OpenConnector 目录中存在；自定义 Provider 入口加载失败不替换现有包。
- 包可以自带 `node_modules`；安装、启用与运行都保留自带依赖。未自带时，安装器在包目录创建指向宿主 `node_modules` 的符号链接，以解析 `@oomol-lab/open-connector/provider`；宿主通过根 `package.json` 的 `file:vendor/open-connector` 把 `@oomol-lab/open-connector` 解析到 vendored runtime，包依赖解析仍走宿主 `node_modules`；禅道包依赖宿主运行时。
- 内置可选 Provider 由 `vendor/open-connector/` 裁剪与 `scripts/prune-runtime.mjs` 限定：只保留可选包对应的内置 Provider 代码与目录；运行时通过 `getConnectorBuildOptions({ providers })` 为已启用包生成目录资产；不在裁剪集合中的内置 Provider 安装会被拒绝。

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

- 定义中的 action id 以 `<service>.` 开头；运行时负责执行器与 action 的匹配。
- 执行器通过传入的 `fetcher` / `signal` 发起请求，使用 `ProviderRequestError` 表达上游错误；私有网络访问使用 `isPrivateNetworkAccessAllowed`。
- 凭据校验器（`credentialValidators.customCredential` 等）用于保存前测试；没有校验器时 OpenConnector 仍保存连接，控制面显示“未验证”。
- 自定义 Provider 包保持 OpenConnector provider-facing API 不变；该 API 由 vendored runtime 的 `@oomol-lab/open-connector/provider` 导出提供；接入适配放在入口（薄包装）与控制面。

## 4. 禅道 Provider 包

- `service: zentao`；`authTypes: ["custom_credential"]`；字段 `baseUrl`（非 secret）与 `token`（secret）；校验器调用 `projects_list`。
- 只读动作（10 个）：`projects_list`、`project_get`、`project_executions_list`、`execution_tasks_list`、`task_get`、`users_list`、`project_team_workhour`、`execution_get`、`task_detail`、`task_effort_list`。
- 直接调用禅道 21.7.9 REST（v2 主路径 + v1 成员/工时），不依赖外部 MCP 服务、本地进程或 `zentao-mcp`。
- 输出为原始字段/对象；不做汇总、指标或成本计算。真实环境字段/权限/Token TTL 为人工验证项，见 [禅道接口参考](reference/zentao/api/zentao-21.7.9-read-only.md)。

## 5. 信任与安全

- 人工安装的 Provider 包可执行代码，安装即表示信任其来源；包来源、版本与校验和可见。
- Provider 必需的 OAuth scope 属于 Provider 协议；访问权限由本地单 Token 与网络策略约束。
- 包输出保持最小披露：不输出凭据或完整敏感请求/响应；日志与错误脱敏。
- 复用 OpenConnector 代码与 Provider 时在 `vendor/open-connector/` 保留其 `LICENSE.txt`、`LICENSE-APACHE-2.0.txt`、`NOTICE.md`；本地自用，不提供托管服务。
