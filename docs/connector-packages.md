# Provider 包规范

> OpenConnector Provider 是实现与分发的基础：已有 Provider 包直接复用，自定义 Provider 以同一格式编写。当前参考版本为 `@oomol-lab/open-connector@1.12.1`；本项目由 vendored runtime（`vendor/open-connector/`）提供 Provider-facing API 与运行时，来源、裁剪范围与保留文件校验和见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)。

## 1. 包形态

一个 Provider 包是人工分发的目录或 zip，包含：

- **OpenConnector 兼容 Provider 模块**：definition / actions / executors 与必要的 runtime helper；自定义 Provider 使用 `@oomol-lab/open-connector/provider` 的 authoring helpers。
- **包装清单** `connector.json`（根目录，必需）：
  - `service`：Provider 唯一标识，等于 Provider definition 的 service；
  - `displayName`：展示名；
  - `version`：包的独立版本号（与 any-connectors 应用版本无关）；包文件内容变化时递增，控制台显示已安装版本与随包版本并据此提示可更新；
  - `source`：来源说明；
  - `providerReference`：参考的 OpenConnector 版本/来源（vendored 路径与上游版本）及任何偏差；
  - `license`：许可证标识与 NOTICE 引用（复用 OpenConnector Provider 时指向 `vendor/open-connector/NOTICE.md`）；
  - `credentialValidation`：可选布尔值，显式声明 Provider 是否提供凭据校验器，控制台据此显示“已校验”或“未验证”；未声明即“未验证”，不按 `testAction` 或 auth 定义推断（runtime setup 不暴露 `testAction`）。实际保存前校验由 Provider 的 `credentialValidators` 执行；内置可选包与禅道包的声明须与 Provider 实际校验器一致，由 `test/provider-list.test.js` 守护；
  - 二选一：
    - `entry`：入口的包内相对路径，模块导出 `CustomProvider`（命名导出 `provider` 或 default），返回 `{ provider: { definition, load } }`；
    - `builtinService`：选择一个 OpenConnector 内置 Provider 的 service，包不携带 Provider 代码；内置包装的 `builtinService` 必须等于 `service`。本项目随附的 GitHub、GitLab、Hacker News、企业微信机器人、企业微信 MCP 包使用此方式。
- **安装元数据** `.installed.json`：由安装器写入，包含 `enabled`、包文件 SHA-256 校验和、安装时间与来源；权限为 `0600`。
- **可选接入引导** `help`：`description` 与 `docsUrl` 在控制台展示为帮助链接，不覆盖 Provider 自身字段说明。

Provider definition 中的认证方式、字段、action schema、读写提示是行为事实源；包装清单不重复定义或覆盖 Provider 行为。

### 内置可选包

| 包目录 | service | 方式 | 来源（上游 1.12.1，Provider 文件未改写） | 凭据校验 | 说明与偏差 |
| --- | --- | --- | --- | --- | --- |
| `packages/github` | `github` | `builtinService` | `vendor/open-connector/src/providers/github/**` + `assets/open-connector/catalog/apps/github.json` | 是 | 复用 GitHub REST Provider（OAuth / API key / 自定义凭据）；包装仅提供 `credentialValidation` 与 NOTICE 引用 |
| `packages/gitlab` | `gitlab` | `builtinService` | `vendor/open-connector/src/providers/gitlab/**` + `assets/open-connector/catalog/apps/gitlab.json` | 是 | 复用 GitLab REST Provider（OAuth / Personal access token）；`baseUrl`/`instanceUrl` 支持自建实例；包装仅提供 `credentialValidation` 与 NOTICE 引用；不支持账号密码 |
| `packages/hackernews` | `hackernews` | `builtinService` | `vendor/open-connector/src/providers/hackernews/**` + `assets/open-connector/catalog/apps/hackernews.json` | 否 | 复用公开 Hacker News Provider（no-auth） |
| `packages/wecom_bot` | `wecom_bot` | `builtinService` | `vendor/open-connector/src/providers/wecom_bot/**` + `assets/open-connector/catalog/apps/wecom_bot.json` | 是 | 复用企业微信机器人（群 webhook + API 模式智能机器人）；包装提供 `help` 官方文档入口；本地扫码创建（`src/wecom-scan-service.js`）为控制面薄包装，保存走 runtime 连接流程 |
| `packages/wecom_mcp` | `wecom_mcp` | `builtinService` | `vendor/open-connector/src/providers/wecom_mcp/**` + `assets/open-connector/catalog/apps/wecom_mcp.json` | 是 | 复用企业微信单 MCP URL Provider；包装提供 `help` 官方文档入口；扫码创建仅属于 `wecom_bot`，两者不混用 |
| `packages/zentao` | `zentao` | `entry` | 本项目 OpenConnector 兼容自定义包（`packages/zentao/{index.js,provider.js}`），使用 vendored `@oomol-lab/open-connector/provider` | 是 | 无上游 zentao Provider；URL + 账号密码自动登录、只读 54 个动作、v2 全量读接口 + v1 成员/工时补充、校验器先登录再调用 `projects_list`；详见第 5 节 |

上游 Provider 文件保持逐字节一致，SHA-256 清单记录在 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)；每个包的 `providerReference` 记录具体来源与偏差。除 `vendor/open-connector/` 的许可证文件外，内置包装沿用其 NOTICE 与 Modified Apache-2.0 约定。

## 2. 人工分发、安装与存储

- **分发方式**：人工分发——仓库内置可选包、本机目录（相对或绝对路径）、上传 zip；由用户在本机安装与更新；已安装或随包的 custom entry 包还可从控制台导出为 zip 再分发。安装第三方 Provider 代码即表示信任其来源。
- **存储**：包安装到 `dataDir/packages/<service>/`；`.installed.json` 记录 `enabled`、包文件校验和、安装时间与来源。校验和覆盖包内文件（不含 `.installed.json`、不含宿主 `node_modules` 符号链接），并在 `/api/packages` 与连接器详情的包信息中可见（含 `source`、`version`、`providerReference`、`installedAt`）。
- **界面导出**：已安装的 custom entry Provider 包（正常、已禁用、加载失败）从连接器详情页导出当前安装版本；未安装且随包附带的 custom entry Provider 包从「安装 Provider 包」弹窗对应行导出随包版本；已安装的包不在弹窗重复提供导出；`builtinService` 包（GitHub、GitLab、Hacker News、企业微信机器人、企业微信 MCP）不提供导出。导出由 `GET /api/packages/:service/export`（已安装）与 `GET /api/packages/bundled/:service/export`（随包）提供，响应头 `X-Package-SHA256` 给出整份 zip 的 SHA-256；导出不加载 Provider 入口、不访问 runtime、不读取凭据或数据，不依赖启用状态或加载是否成功；禁用包、加载失败包以及清单合法但入口不可加载或缺失的包都可导出；已安装目录或清单不存在返回 404 `package_not_found`，已安装清单存在但损坏/非法或 `service` 不一致返回 400 `invalid_package`；随包目录不存在返回 404 `package_not_found`，随包目录存在但清单缺失/损坏/非法返回 400 `invalid_package`。
- **导出 zip 布局**：唯一顶层目录 `<service>/`，包含 `<service>/connector.json` 与包内全部常规文件：入口/Provider 代码、资源文件与包自带真实 `node_modules`；不含 `.installed.json`、安装临时目录、宿主 `node_modules` 链接/junction（不跟随符号链接）、凭据与数据；路径以 `/` 分隔，稳定排序、固定时间戳与压缩参数，同一内容重复导出逐字节一致且 SHA-256 稳定；zip 在内存生成。文件名为 `<service>-<version>.zip`（`version` 经安全字符处理，不含路径分隔符/控制字符）；不生成 `.sha256` 文件，控制台展示 zip 的完整 SHA-256 供核对。
- **导出与安装往返**：导出 zip 可直接作为上传 zip 再安装（兼容根目录/唯一顶层目录规则，导出包为唯一顶层 `<service>/`）；安装、启用、加载流程与普通 zip 相同。分发仍以人工 zip/本机目录为主，不建 registry 或自动更新；构建期不强制生成 Provider zip 或 `.sha256`，手工 `dist/packages/` 不作为实现依赖，界面导出是必需的产出通道。
- **加载失败降级**：启用包加载失败按包记录（`service`、错误码与脱敏消息）并继续加载其他包，不阻断应用启动；失败 Provider 不注册动作、不进入目录/MCP/`/v1`；包文件与 `.installed.json` 不变；失败包可导出、禁用、卸载；修复入口后重新启用/重启、重装有效包或禁用后重新启用可恢复；安装期入口校验失败仍不替换现有包，也不改变现有包状态。加载期除入口不可加载、导出形状不符与 `definition.service` 不一致外，也包含 Provider 定义注册契约违反（见下文「清单与入口校验」与 §3）与 service 冲突：启用 custom 包的 service 与已启用内置 Provider、运行时内置 Provider 或先前已加载 custom 包重复时，按包记录 `invalid_package` 并跳过该包，不让注册冲突中断启动。
- **损坏清单边界**：`connector.json` 缺失或损坏的目录不参与加载，也不出现在已安装包或连接器列表，不属于 `load_failed` 降级记录，控制台不提供查看详情、禁用或卸载入口。导出按契约处理：已安装目录或清单不存在返回 404 `package_not_found`；清单存在但损坏/非法返回 400 `invalid_package`。恢复方式为修复/重新安装有效包或删除该包目录（`dataDir/packages/<service>/`）后重启。
- **zip 布局**：zip 必须在根目录、或在唯一顶层目录下直接包含 `connector.json`；拒绝绝对路径、`..` 路径、盘符路径、反斜杠路径与非法 zip；多个顶层目录、嵌套过深或缺少 `connector.json` 的归档会被拒绝。
- **清单与入口校验**：安装前验证必填字段、`service` 格式、`entry`/`builtinService` 互斥、`help` 与 `credentialValidation` 类型；内置选择须存在于当前裁剪后的 OpenConnector catalog（`getConnectorAssetDirectory()` 指向 `vendor/open-connector/assets/open-connector/`）；自定义入口必须位于包内（路径与真实路径均不得逃出包目录）且为文件；入口模块须成功加载并导出有效 `CustomProvider`，其 `definition.service` 必须与 `service` 一致。同时校验与 runtime 注册一致的 Provider 定义契约：`service` 不得为保留名（`__proto__`、`constructor`、`prototype`）；`definition` 必须为对象、`actions` 必须为数组，每个 action 为对象且 `action.service === service`、`action.id` 为字符串并以 `<service>.` 开头、action id 在包内唯一；`triggers` 若存在必须为数组且每项为对象（`trigger.provider === service`、`trigger.key` 为字符串并以 `<service>.` 开头）；`triggerPermissions` 若存在必须为数组且每项为对象（`permission.id` 为字符串并以 `<service>.` 开头）；自定义入口不得占用运行时内置 Provider（`github`、`gitlab`、`hackernews`、`wecom_bot`、`wecom_mcp`）的 service。定义契约违反返回 400 `invalid_package`（含具体中文原因，不泄露绝对路径、凭据或堆栈）；校验在替换现有包之前完成，拒绝时现有包文件、校验和与动作保持不变，且不触发 runtime 重启。失败返回 400 并带错误码（`invalid_package`、`unsafe_zip`、`invalid_zip`、`unknown_bundled_provider`、`package_load_failed`），不触碰现有包。
- **导出错误**：`package_not_exportable`（400，`builtinService` 包不可导出）；`package_not_found`（404，已安装目录或清单不存在，或随包目录不存在）；`invalid_package`（400，清单存在但损坏/非法或 `service` 与导出目标不一致，随包目录存在但清单缺失也按此返回）；非法 `service` 路径返回 404；错误沿用管理面 `{error:{code,message}}` JSON 信封，不返回包内容、包外路径或凭据；不提供 `.sha256` 下载路由。
- **重复安装即更新**：安装先在 `dataDir/packages/.install-*` 中暂存、校验并在需要时预加载入口，成功后原子替换目标目录；更新后旧文件不再保留，版本、校验和、来源与动作立即生效；入口加载失败时现有包保持不变。
- **版本、重新安装与同步**：`/api/packages` 对已安装包返回 `version`、`checksum`、`bundledVersion`、`bundledChecksum` 与 `updateAvailable`；随包行返回 `checksum`。包内容变化而未递增 `connector.json` 的 `version` 会被 `scripts/check-package-versions.mjs`（`npm run verify` 前置检查）拒绝。控制台在「安装 Provider 包」弹窗显示已安装版本与随包版本，可更新时提示；已安装且有随包来源（同 `service` 存在于随包目录）的包显示「重新安装」，调用 `POST /api/packages/install` 并传 `{service}` 用随包版本覆盖本机包文件，本地连接与凭据保留；详情页同样提供重新安装入口（含禁用与加载失败状态）。重新安装不要求用户重新输入凭据。
- **启停**：禁用包修改 `.installed.json` 的 `enabled` 并重建 runtime，包文件与全部命名连接保留；启用后重建 runtime，动作立即可用。`/api/packages/:service/{enable,disable}` 与 `/api/connectors/:service/{enable,disable}` 等效。
- **卸载**：删除 `dataDir/packages/<service>/`，删除该服务的全部本地连接，并重建 runtime；卸载后动作不可用。卸载不触碰远端账号。
- **依赖解析**：包可以自带 `node_modules`；安装、启用、更新与运行都保留自带依赖，不替换为宿主链接。未自带时，安装器在包目录创建指向宿主 `node_modules` 的链接（Windows 使用目录 junction，其他平台使用符号链接），以解析 `@oomol-lab/open-connector/provider`；宿主通过根 `package.json` 的 `file:vendor/open-connector` 把 `@oomol-lab/open-connector` 解析到 vendored runtime（Provider API 落点为 `vendor/open-connector/src/provider.js`）。必须与宿主共用同一 runtime 模块实例，不能把运行库复制进包内；复制会让 `ProviderRequestError` 等类身份不一致，导致错误映射和网络策略失效。部署布局中 `src/`、`packages/` 与 `node_modules/` 位于应用根目录即可。
- **运行时重建与加载**：安装、更新、启用、禁用与卸载都通过 `RuntimeManager.restart()` 重建 runtime；内置包以 `getConnectorBuildOptions({ providers })` 生成当前启用包的目录资产并由 runtime 加载，自定义包通过 `customProviders` 注册；变更即时生效。Node ESM 按解析后的模块 URL 缓存；为避免只替换入口却继续命中旧的本地子模块，自定义入口在每次 runtime 重建时导入位于 `dataDir/runtime/provider-imports/` 的独立加载副本（包内常规文件链接/复制，`node_modules` 仍指向包自身或宿主依赖），上一代副本在下次加载前清理。因此重新安装或重新启用嵌套多文件的 Provider 包后无需重启进程即可切换到新代码。
- **内置裁剪一致性**：内置可选 Provider 由 `vendor/open-connector/` 裁剪与 `scripts/prune-runtime.mjs` 的 `KEEP` 限定：只保留可选包对应的内置 Provider 源码与 catalog，并重建 executor registry 与 catalog index；脚本幂等，可由 `npm install` 的 `postinstall` 重复执行。`test/provider-list.test.js` 守护 `KEEP`、`packages/*`、vendor 目录/catalog/registry 与 `UPSTREAM.md` 校验和的双向一致；不在裁剪集合中的内置 Provider 安装会被拒绝。
- **信任提示**：控制台安装入口明确提示“安装第三方 Provider 代码即表示信任其来源”；安装前可查看包来源、版本与安装后校验和。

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

- **定义注册契约**：`service` 不得为保留名（`__proto__`、`constructor`、`prototype`）；每个 action 为对象且 `action.service === service`、`action.id` 以 `<service>.` 开头并在包内唯一；`triggers` 若存在必须为数组且每项为对象（`provider === service`、`key` 以 `<service>.` 开头）；`triggerPermissions` 若存在必须为数组且每项为对象（`id` 以 `<service>.` 开头）；自定义入口不得占用运行时内置 Provider 的 service，启用包之间 service 不得重复。该契约与 runtime 注册校验一致：安装期违反直接拒绝安装并保留现有包；启动/重建期违反按包记录 `invalid_package` 失败并跳过，其他包继续加载。除上述契约外不追加额外约束（如不校验 action tool 段全量正则）。
- 执行器通过传入的 `fetcher` / `signal` 发起请求，使用 `ProviderRequestError` 表达上游错误；私有网络访问使用 `isPrivateNetworkAccessAllowed`。
- 凭据校验器（`credentialValidators.customCredential` 等）用于保存前测试；没有校验器时 OpenConnector 仍保存连接，控制面显示“未验证”。`connector.json` 的 `credentialValidation` 是控制台“已校验/未验证”的唯一依据（显式 `true` 才显示已校验；未声明即未验证），且应与 Provider 实际提供的校验器一致；setup 不暴露 `testAction`。
- 安装器在替换现有包之前验证入口可加载、导出形状、`definition.service` 与上述定义注册契约（含保留 service 名、action 归属与唯一性、trigger/triggerPermission 归属、内置 service 冲突）；`load()` 返回的执行器与校验器由 runtime 在注册后按需加载。
- 加载失败的判定（入口模块不可加载、导出形状不符、`definition.service` 不一致、定义注册契约违反、service 冲突等）在安装期直接拒绝安装且不替换现有包；在启动/重建期则降级为按包记录失败（定义契约违反与 service 冲突保留 `invalid_package`）并继续加载其他包，失败包保持可导出、可禁用、可卸载，修复入口/定义或调整冲突后重新启用/重启、重装可恢复。
- 自定义 Provider 包保持 OpenConnector provider-facing API 不变；该 API 由 vendored runtime 的 `@oomol-lab/open-connector/provider` 导出提供；接入适配放在入口（薄包装）与控制面。
- 构建/目录资产 API：`getConnectorAssetDirectory()` 返回 `vendor/open-connector/assets/open-connector/`；`getConnectorBuildOptions({ providers })` 按选定 Provider 生成 `catalog/apps`、`apps-index.json` 与 `schema.sql`，供 runtime 启动使用。

## 4. GitLab Provider 包

- `service: gitlab`；`builtinService: gitlab`；上游 Provider 文件与 catalog 未改写；`authTypes: ["oauth2", "api_key"]`。
- 自建实例：`api_key` 方式下 `apiKey` 为 Personal access token（secret），`baseUrl` 为非 secret 的可选实例根地址（例如 `http://gitlab.example.test`），Provider 自动补全 `/api/v4`；`oauth2` 方式在客户端扩展字段中保存 `instanceUrl`，默认 `https://gitlab.com`。
- 动作（20 个）：当前用户、项目/Issue/MR 的列表、详情与写入、Issue/MR 备注等；动作定义和字段以 vendor catalog 为准。
- 认证与校验：`api_key` 使用 `Authorization: Bearer <token>` 请求 `/api/v4/user` 校验；`oauth2` 使用授权得到的 access token 校验；实例 host 参与 `accountId`，避免不同自建实例的用户 ID 冲突。
- 本地部署：Provider 按运行时网络策略允许私有网络；`OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK=false` 时内网实例会被拒绝；回环/链路本地地址始终阻止。
- 不支持账号密码：GitLab 官方 REST API 不提供账号密码登录；ROPC 密码授权在 GitLab.com 18.1 起禁用、19.0 起移除，当前官方文档只保留 OAuth、Personal/Project/Group access token 与 session cookie（且 session cookie 不能通过 API 生成）。因此本包只提供 token 与 OAuth；该偏差记录在 `packages/gitlab/connector.json` 的 `providerReference`。
- 测试：`test/gitlab.test.js` 用假 GitLab REST 覆盖本地实例 URL + PAT 保存校验、20 个动作目录、动作执行、MCP `get_action_guide`/`execute_action`、凭据不回显与卸载；`test/onboarding.test.js` 覆盖 setup 字段；`test/package.test.js` 覆盖包装元数据。

## 5. 禅道 Provider 包

- `service: zentao`；`entry: index.js`；`authTypes: ["custom_credential"]`；字段 `baseUrl`（非 secret）、`account`（非 secret）与 `password`（secret）；校验器先登录再调用 `projects_list`。
- 只读动作（54 个）：v2 全量读接口覆盖项目集、产品、需求/业务需求/用户需求、产品计划、发布、项目、执行、任务、版本、Bug、测试用例、测试单、测试报告、应用与部门/用户，以及其父子资源关联列表与详情；v1 补充项目成员/工时、执行成员、任务逐人 `team[]` 与任务工时日志。完整动作与接口对照见 [禅道接口参考](reference/zentao/api/zentao-21.7.9-read-only.md) §1.2。
- 直接调用禅道 21.7.9 REST（v2 主路径 + v1 成员/工时），不依赖外部 MCP 服务、本地进程或 `zentao-mcp`。
- 认证：用账号密码调用 v1 `/api.php/v1/tokens` 换取 session Token，内存缓存并在 401 时自动重登；Token 不持久化、不回显，密码不写日志；不采用页面 Cookie/UID、HTTP Basic 或第三方应用凭据。
- 偏差原因：OpenConnector 没有现成 zentao Provider；禅道接入采用官方 REST 与账号密码自动登录，不提供写入动作，成员/工时等字段落在 v1 接口；这些偏差记录在 `packages/zentao/connector.json` 的 `providerReference`。
- 输出为原始字段/对象；不做汇总、指标或成本计算。首轮 10 个只读动作已在真实 21.7.9 验证；补齐的 44 个动作按 21.7.9 源码路由/控制方法核对，真实实例验证、Token 到期、字段类型/分页边界与独立只读账号权限仍为人工验证项，见 [禅道接口参考](reference/zentao/api/zentao-21.7.9-read-only.md)。

## 6. 依赖与体积

- 运行时直接依赖固定为 3 个：`@oomol-lab/open-connector`（`file:vendor/open-connector`）、`fflate`（zip 安装/备份导入与资源包导出）、`qrcode-svg`（本地生成扫码二维码）；Provider 包与人工分发不新增运行时依赖；资源包 SHA-256 使用 Node 内置 `crypto`；构建期不强制生成 Provider zip 或 `.sha256`。
- vendored runtime 的 `package.json` 声明 11 个直接依赖（目标运行时与 Provider 实际使用；PostgreSQL 可选后端与 `pg` 已移除）；运行时按选定 Provider 裁剪，不加载全量 Provider 目录；目标外路由/能力模块已清理（见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)）。
- 实测记录（Node v24.22.1，`node scripts/measure-runtime.mjs` 可复测；完整数据见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md) 与 [OpenConnector 参考](reference/openconnector.md)）：
  - `vendor/open-connector/`：1,853,004 bytes（1.77 MiB，含 `UPSTREAM.md`）、328 个文件（157 个 `.js`、158 个 `.d.ts`、7 个 JSON、`schema.sql` 与 5 个许可证/README/`UPSTREAM.md`）；KEEP Provider 源码 46 个、catalog 5 个、`schema.sql` 1 个；完整上游 1.12.1 解包 175M、9,949 个文件。
  - `packages/`：44,387 bytes（0.04 MiB）、8 个文件（6 个包装清单 + 禅道入口/Provider）。
  - 安装后 `node_modules`：92 个包、29,639,067 bytes（28.3 MiB，含传递依赖）、`du -sh` 40M。
  - 默认 5 个内置 Provider 启动：约 10ms、RSS 约 79 → 84.3 → 89.9MB、237 个动作（GitHub 147、GitLab 20、Hacker News 14、企业微信机器人 54、企业微信 MCP 2）。
- 新增依赖须说明用途、替代方案与体积代价。

## 7. 信任与安全

- 人工安装的 Provider 包可执行代码，安装即表示信任其来源；包来源、版本与校验和可见。
- 安装、启停、卸载与加载失败的响应只包含错误码与可操作提示；不得包含凭据值或完整敏感请求/响应。
- 资源包导出只含包自身文件与整份 zip 的 SHA-256：不含 `.installed.json`、宿主链接、凭据、数据目录或 runtime；不读取包目录之外路径；导出响应只返回 zip 与文件名/SHA-256 响应头，错误信息脱敏。
- Provider 必需的 OAuth scope 属于 Provider 协议；访问权限由本地单 Token 与网络策略约束。
- 包输出保持最小披露：不输出凭据或完整敏感请求/响应；日志与错误脱敏。
- 复用 OpenConnector 代码与 Provider 时在 `vendor/open-connector/` 保留其 `LICENSE.txt`、`LICENSE-APACHE-2.0.txt`、`NOTICE.md`；本地自用，不提供托管服务。
