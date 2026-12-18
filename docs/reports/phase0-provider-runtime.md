# Phase 0：Provider 运行时与打包验证报告

- 日期：2026-12-17
- 参考版本：`@oomol-lab/open-connector@1.12.1`（npm），来源 `https://www.npmjs.com/package/@oomol-lab/open-connector` / `https://github.com/oomol-lab/open-connector`
- 运行环境：Linux x86_64，Node.js `v24.22.1`，npm `11.19.1`；未使用 Docker、Go、Bun
- 目标：验证 Provider 几乎原样复用、自定义 Provider 注册、远端 MCP 路径、打包裁剪与资源基线

## 1. 结论

1. 选择 **Node.js + 官方 headless runtime**，不抽取 Provider 运行时核心。Node.js 24.22.1 满足 OpenConnector 的引擎要求。
2. 内置 Provider 通过 `getConnectorBuildOptions({ providers })` 选择；运行时只加载选中的 Provider 目录与执行器，Provider 代码无需修改。
3. 默认发行通过 `scripts/prune-runtime.mjs` 将 OpenConnector 的 Provider 代码与目录裁剪到本项目可选包对应的 **GitHub、Hacker News、企业微信机器人 `wecom_bot`、企业微信 `wecom_mcp`**；其他 1,700 余个 Provider 不注册、不可被目录发现。默认空载 0 个 Provider。
4. 自定义 Provider 使用 OpenConnector `customProviders` 与服务端 `CustomProvider` 契约；禅道包按 OpenConnector REST Provider 格式实现，注册成功并执行了只读动作。
5. 通用远端 MCP 使用 OpenConnector 自定义 MCP 服务；企业微信使用内置 `wecom_mcp` 或同一自定义 MCP 服务，不实现第二套 MCP 客户端、不启动 stdio 子进程。
6. 体积/内存实测可接受，但仍有容量限制：OpenConnector npm 依赖树未裁剪（701 个节点、约 128MB `node_modules`），默认发行仍包含 OpenConnector 运行时依赖；后续若需进一步缩小，可抽取核心或做 bundler 裁剪，但不能改变 provider-facing API。

## 2. 验证命令

```sh
npm install
npm run prepare-runtime
node scripts/measure-runtime.mjs
node scripts/measure-runtime.mjs --providers=hackernews
node scripts/measure-runtime.mjs --providers=github
ANY_CONNECTORS_NETWORK_TESTS=1 npm test
```

M01 阶段还通过临时脚本验证：`createConnectorRuntime` + `/v1/actions/hackernews.get_item`、`getConnectorBuildOptions({ providers: ["hackernews"] })`、自定义 Provider `customProviders` 加载，以及自定义 MCP 服务的发现/调用。临时脚本已不保留；可复现路径现在是 `test/agent.test.js`、`test/zentao.test.js`、`test/mcp.test.js`。

## 3. Provider 源文件未改动证据

以下文件与裁剪前完整 npm 包逐字节 SHA-256 相同（对比副本位于本地被忽略的 `tmp/`，未提交）：

| 文件 | SHA-256 |
| --- | --- |
| `src/providers/hackernews/executors.js` | `0eb325a9c14943acea22f4d37d9b2307b2bc80ddbc9d705116d087e915a842b9` |
| `src/providers/github/executors.js` | `dd00f5fe53c2018c02f0aa9852f1066ea90bc98044f1d3c499f99c1040dfe892` |
| `src/providers/wecom_mcp/executors.js` | `434ed0c7d878b2a8e219d9649128bbe447575fb2fd86be7daf898dea6acde6b9` |
| `src/providers/wecom_bot/executors.js` | `74d96981ff516c6dbd249fcca38b2209b4b18e48234c2a58d90abe5804e2d737` |
| `assets/open-connector/catalog/apps/hackernews.json` | `bdc6753fd7be1b083d3c036a67ba87e229abc15d1b3c462b261095ab928df6e9` |

GitHub 的 147 个动作与 Hacker News 的 14 个动作均从原始目录读取；GitHub 仅验证加载/动作目录与鉴权声明，未做真实 OAuth。企业微信仅验证包/动作面；其内置 `credentialValidators` 会拒绝私有/回环测试地址，因此真实 URL/权限留作人工门，通用 MCP 调用链由自定义 MCP 假服务覆盖。

## 4. 资源基线

测量方式：`scripts/measure-runtime.mjs` 在单个 Node 进程中创建 runtime，查询 `/api/providers` 后读取 `process.memoryUsage().rss`；RSS 是进程级读数，包含宿主 Node 基线。

| 配置 | 启动耗时 | 启动后 RSS | 查询目录后 RSS | Provider 数 | 动作数 |
| --- | --- | --- | --- | --- | --- |
| 空 Provider | 12ms | 82.7MB | 87.0MB | 0 | 0 |
| Hacker News | 18ms | 85.6MB | 89.8MB | 1 | 14 |
| GitHub | 17ms | 86.6MB | 92.0MB | 1 | 147 |
| 企业微信机器人 | 17ms | 85.2MB | 89.5MB | 1 | 54 |

体积：

- 原始 `@oomol-lab/open-connector` 解包约 148MB（约 1,788 个目录文件）；
- 裁剪后该依赖包约 **4.9MB**，仅保留 `github`、`hackernews`、`wecom_bot`、`wecom_mcp` 四个 Provider 及运行时核心；
- `node_modules` 约 128MB，npm 依赖树 701 个节点、316 个不同包名；直接依赖只有 `@oomol-lab/open-connector` 与 `fflate`；
- 依赖树未做二次 bundler 裁剪；这是当前明确限制，不是“全量 Provider 被加载”的退化。

## 5. Provider 包入口与加载结论

- 包清单文件名：`connector.json`。
- 自定义包：`entry` 导出 `CustomProvider`（命名导出 `provider` 或 default）；安装器为包创建指向宿主 `node_modules` 的符号链接以解析 provider-facing helpers（也允许包自带依赖）。
- 内置选择：`builtinService` 字段只选择 OpenConnector 内置 Provider，不携带 Provider 代码。
- 安装元数据：`.installed.json` 记录启用状态、SHA-256 与安装时间。
- 包装字段、入口与校验规则已写入 [connector-packages.md](../connector-packages.md)，不再保留 Phase 0 “待定”假设。

## 6. 默认构建排除策略

- 安装后 `postinstall` 运行 `scripts/prune-runtime.mjs`；脚本重写 OpenConnector `registry.generated.js`，只保留四个可选 Provider 的懒加载入口，并删除其他 Provider 目录与目录文件。
- 运行时仍通过 `getConnectorBuildOptions` 按已启用包生成目录资产；默认没有任何已启用包时，传入空 Provider 集合。
- 因此“默认构建不包含全量 Provider”以**可注册/可发现 Provider 集合 + 代码目录**为准：默认 0 个；安装 GitHub/Hacker News/企业微信机器人/企业微信 MCP 包后分别只出现对应 1 个。
- 不在裁剪集合中的 Provider（如其他 `*_mcp`）当前不可通过安装包启用；扩展时需同时更新裁剪列表与可选包，不改变 Provider-facing API。

## 7. 复核与限制

- 移除策略/多用户/市场/审计/触发器/多连接后，Provider-facing API 仍保持兼容：runtime 的 Provider definition/executor、凭据校验与错误语义未改造；应用只在 HTTP 边界限制连接名、管理与 Agent 工具面。
- `runLimit: 0` 确认执行动作后 SQLite `runs` 表计数为 0；UI/API 不暴露 runs。
- 未验证：真实企业微信 MCP URL/权限/授权到期；真实禅道 21.7.9 字段/分页/权限/Token TTL；真实 GitHub OAuth 流程；发行到其他平台。以上均未在自动化中伪造为通过。
- 已知限制：OpenConnector npm 依赖树约 128MB；默认构建不包含全部 Provider 但包含其运行时依赖。代码路径不引入 Go、本地 stdio、`zentao-mcp` 或完整 OpenConnector 控制台。
