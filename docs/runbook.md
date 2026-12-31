# 运行手册

> 启动、配置、Provider 包人工分发、Agent 接入与验收环境。产品行为见 [functional-design.md](functional-design.md)，实现路线见 [implementation-plan.md](implementation-plan.md)，验收结果见 [acceptance-record.md](acceptance-record.md)；Linux Docker Compose 与 Windows 托盘发布见 [release.md](release.md)。

## 1. 前置条件

- 项目 Node 固定为 24.22.1，由 `bash scripts/setup-env.sh` 准备到 `.tools/node24`；`./scripts/run.sh <命令>` 与项目脚本自动使用它，不需要手动修改 `PATH`。默认安装列表准备项目 Node 与 UI 检查依赖（`tmp/ui-deps` 的 playwright-core），系统运行依赖（curl/wget、git、Docker 等）需已就绪；干净的 Ubuntu 22.04 可用 `bash scripts/setup-env.sh --full` 将这些可选系统依赖安装到系统。
- npm 可访问 registry（安装依赖、首次运行原生基线脚本时需要；已安装/缓存后可离线）。
- 浏览器使用现代 Chrome/Firefox；控制台不依赖 CDN 或前端构建链。

## 2. 安装与启动

```sh
./scripts/run.sh npm ci            # 安装依赖、链接 vendored runtime 并裁剪可选 Provider（postinstall）
./scripts/run.sh npm start         # 默认 http://127.0.0.1:4310，数据目录 data/default
./scripts/run.sh npm run token     # 在另一个终端查看当前本地运行时 Token
```

浏览器打开 `http://127.0.0.1:4310`，输入 Token 进入控制台。Token 不在标准输出/日志中打印；保存在 `data/default/settings.json`，按本地秘密处理。

### 2.1 vendored runtime 维护

运行时核心位于 `vendor/open-connector/`（来源 `@oomol-lab/open-connector@1.12.1`），根 `package.json` 以 `file:vendor/open-connector` 引用；依赖安装后 `node_modules/@oomol-lab/open-connector` 链接到 vendor，`postinstall` 运行 `scripts/prune-runtime.mjs`（只保留 KEEP Provider 与 catalog，幂等）。来源 tarball、裁剪方式、修改记录、清理结论、Provider 校验和与体积数据见 [UPSTREAM.md](../vendor/open-connector/UPSTREAM.md)；重放/重链步骤（解包 → `git checkout -- vendor/open-connector/UPSTREAM.md` → `npm install` → `npm test`）见其“复现/重放”章节。Provider 文件不得改写；修改运行时模块须登记到 UPSTREAM.md 的修改记录，并保持 `test/provider-list.test.js` 校验和检查通过。

可用环境变量：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `ANY_CONNECTORS_PORT` | `4310` | 监听端口 |
| `ANY_CONNECTORS_HOST` | `127.0.0.1` | 只允许回环地址 |
| `ANY_CONNECTORS_DATA_DIR` | `data/default` | 数据目录 |
| `ANY_CONNECTORS_PUBLIC_ORIGIN` | `http://127.0.0.1:<port>` | OAuth 回调等公开地址 |
| `ANY_CONNECTORS_TOKEN` | 自动生成 | 仅在尚无 `settings.json` 时作为初始运行时 Token；之后以设置文件为准，轮换后重启不会被覆盖 |
| `ANY_CONNECTORS_HEALTH_CHECK_INTERVAL_MS` | `60000` | 已保存凭据与自定义远端 MCP 的定期连接检查间隔（毫秒）；`0` 关闭后台检查，仍可手动测试并同步；`ANY_CONNECTORS_MCP_CHECK_INTERVAL_MS` 作为兼容别名 |
| `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK` | 默认开启 | 允许 Provider 访问 RFC1918/内网地址；显式设为非真值（如 `false`）关闭。回环默认阻止（自定义 MCP 可按服务手动许可），链路本地/云元数据始终阻止 |
| `OOMOL_CONNECT_EGRESS_TRUSTED_HOSTS` | 未设置 | 逗号分隔可信主机名，用于企业 VPN 映射到私有地址的 DNS 解析；不改变回环/元数据阻止 |

开发示例：

```sh
ANY_CONNECTORS_PORT=4410 ANY_CONNECTORS_DATA_DIR=data/dev ./scripts/run.sh npm start
ANY_CONNECTORS_PORT=4410 ANY_CONNECTORS_DATA_DIR=data/dev ./scripts/run.sh npm run token
```

## 3. 数据与安全

数据目录结构：

```text
<dataDir>/
  settings.json      # 单一运行时 Token 与设置（0600）
  master.key         # 本地加密主密钥（0600）
  runtime/           # SQLite 运行时数据（connect.sqlite；当前最小 schema 启动时自动创建）
  packages/          # 已安装 Provider 包
  logs/              # 最小脱敏运行日志
```

- 数据目录包含全部本地凭据，等同敏感数据；不要放入仓库或共享目录。
- 日志只记录事件、服务/动作、错误码与脱敏字段；不记录请求/响应正文、凭据或 runs。
- 服务只监听回环。Provider 网络默认允许内网；如需关闭，设置 `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK=false` 并重启。回环默认被拒绝（仅被手动授予权限的自定义 MCP 服务可访问），链路本地/云元数据始终被拒绝；内置 Provider 与 Provider 包仍不能访问 `127.0.0.1`、`localhost` 或解析到回环的域名。本机 Provider 服务请使用局域网 IP，或解析到局域网 IP 的自定义域名；自定义 MCP 可按服务手动许可回环访问。
- 数据备份：停止服务后复制整个数据目录；恢复：还原数据目录后启动。重置：停止服务后删除数据目录，重新启动会生成新的 Token 与主密钥；控制台「设置」也提供备份/恢复/重置入口。
- Token 轮换：控制台「Agent 接入」或「设置」页，或 `POST /api/agent/token/rotate`；旧 Token 立即失效；轮换后以 `settings.json` 为准，重启不会回退。设置页渲染只显示遮蔽值、不请求完整 Token；点击复制时才按需读取并写入剪贴板，页面不展开完整 Token；完整 Token 可在 Agent 接入页（默认 password 输入）与 MCP 配置片段中查看。
- 数据库仅 SQLite（`runtime/connect.sqlite`），启动时按 `vendor/open-connector/assets/open-connector/schema.sql` 创建当前最小 schema（`connections`、`connection_retirements`、`oauth_client_configs`、`oauth_states`、`custom_mcp` 五张表）；不含迁移框架、`runs` 等历史表、PostgreSQL 可选后端或旧数据兼容。旧数据目录不支持，删除 `runtime/` 或重置数据目录即可重建。

## 4. Provider 包与人工分发

仓库内置可选包：`github`、`gitlab`、`hackernews`、`wecom_bot`、`wecom_mcp`、`zentao`。通过控制台「连接器」→「安装 Provider 包」导入，或调用 API：

```sh
# 安装仓库内置可选包
curl -sS -X POST http://127.0.0.1:4310/api/packages/install \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"service":"hackernews"}'
# 从本机目录或 zip 安装
curl -sS -X POST http://127.0.0.1:4310/api/packages/install \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"path":"/absolute/path/to/package"}'
curl -sS -X POST http://127.0.0.1:4310/api/packages/install \
  -H "Authorization: Bearer $TOKEN" -F file=@provider-package.zip
```

- 安装后在连接器详情配置连接；同一连接器可保存多个命名连接；新连接名称由控制台自动生成并可独立修改（改名不重新输入凭据），连接行支持单独停用/启用、改名、设为默认；编辑凭据复用正常接入表单，预填名称与非敏感字段，Secret 不预填且输入框禁用浏览器自动填充，实际凭据仍通过扫码/OAuth/手动填写并覆盖；`PATCH /api/connectors/:service/connection` 支持停用/启用、改名、设为默认（body 为 `{connectionName, enabled}`、`{connectionName, newConnectionName}` 或 `{connectionName, setDefault:true}`；runtime 为 `PATCH /api/connections/:service`）；第一个连接自动成为默认，之后可指定任意已接入连接为默认；停用保留凭据，但连接不出现在 MCP `list_connections`、动作可用性、指南与执行中；未指定 `connectionName` 的调用使用当前默认连接；默认连接停用或删除后调用失败，不自动改用其他连接；Provider 提供凭据校验器时保存前运行校验，失败不覆盖已有连接且提示脱敏；控制台“已校验/未验证”按 `connector.json` 的 `credentialValidation` 显式声明（未声明即“未验证”，不按 `testAction` 推断；实际校验由 Provider 的 `credentialValidators` 执行）。setup 不暴露 `testAction`。
- 禁用/启用/卸载：控制台连接器详情，或 `/api/connectors/:service/{enable,disable}`、`DELETE /api/packages/:service`。禁用保留全部连接；卸载删除包与对应本地连接；远端账号授权不自动撤销。
- 包可以自带 `node_modules`；未自带时解析宿主 `node_modules`（Windows 目录 junction，其他平台符号链接；`@oomol-lab/open-connector/provider` → `vendor/open-connector/src/provider.js`）。安装/更新/启停/卸载均重建 runtime。
- 重新安装/同步随包版本：控制台「安装 Provider 包」弹窗在已安装行点击「重新安装」，或在连接器详情页点击「重新安装」；也可调用 `POST /api/packages/install` 并传 `{"service":"<service>"}`。该操作覆盖本机包文件与旧代码，保留本地连接与凭据；已安装版本、随包版本与 `updateAvailable` 可在 `/api/packages` 查看。
- 包版本：`connector.json` 的 `version` 是包独立版本，不随应用版本变化；包内容更新后必须递增。运行时每次重建都从独立加载副本导入自定义入口，重新安装后无需重启进程即可加载新的本地模块。
- 安装相关错误码：`invalid_package`、`unsafe_zip`、`invalid_zip`、`unknown_bundled_provider`、`package_load_failed`（400，不触碰现有包）；校验和、来源、版本可见。目录/zip 布局与入口契约详见 [Provider 包规范](connector-packages.md)。

### 4.1 资源包导出

控制台：已安装的 custom entry Provider（正常、已禁用、加载失败）在连接器详情页点击「导出资源包」，导出当前安装版本；未安装且随包附带的 custom entry Provider（如 `zentao`）在「安装 Provider 包」弹窗对应行点击「导出」，导出随包版本；已安装的包不在弹窗重复提供导出，`builtinService` 包不提供导出。导出完成后浏览器下载 `<service>-<version>.zip`，并显示文件名与完整 SHA-256 的结果对话框供复制核对；不生成、不下载 `.sha256` 文件。

API 示例（`-D -` 打印响应头；`-o` 按文件名保存 zip；`X-Package-SHA256` 为整份 zip 的 SHA-256）：

```sh
# 导出已安装版本（已安装 custom entry 包，含已禁用/加载失败）
curl -sS -D - -o zentao-1.1.0.zip \
  http://127.0.0.1:4310/api/packages/zentao/export \
  -H "Authorization: Bearer $TOKEN"
# 导出随包版本（未安装的 custom entry 包，从安装弹窗导出的同一来源）
curl -sS -D - -o zentao-1.1.0.zip \
  http://127.0.0.1:4310/api/packages/bundled/zentao/export \
  -H "Authorization: Bearer $TOKEN"
sha256sum zentao-1.1.0.zip   # 与响应头 X-Package-SHA256 及界面显示的 SHA-256 一致
```

- 导出响应为二进制 zip：`Content-Type: application/zip`、`Content-Disposition: attachment; filename="<service>-<version>.zip"`、`Content-Length`、`X-Package-SHA256`；不提供 `.sha256` 下载路由，也不在数据目录或包目录生成 `.sha256` 文件。
- 导出只含包自身文件（`connector.json`、入口/Provider 代码、资源文件与包自带真实 `node_modules`），不含 `.installed.json`、安装临时目录、宿主 `node_modules` 链接/junction、凭据与数据；不加载 Provider 入口、不访问 runtime，禁用包与加载失败包也可导出；已安装目录或清单不存在返回 404 `package_not_found`，清单存在但损坏/非法返回 400 `invalid_package`；随包目录不存在返回 404 `package_not_found`，随包目录存在但清单缺失/损坏/非法返回 400 `invalid_package`。
- 导出 zip 可直接在另一 any-connectors 实例通过控制台「安装 Provider 包」上传，或 `curl -sS -X POST http://<host>:<port>/api/packages/install -H "Authorization: Bearer $TOKEN" -F file=@zentao-1.1.0.zip` 安装并加载动作。分发仍以人工 zip/本机目录为主，不建 registry 或自动更新；构建期不强制生成 Provider zip 或 `.sha256`。
- 导出错误码：`package_not_exportable`（400，`builtinService` 包不可导出）、`package_not_found`（404，已安装目录或清单不存在，或随包目录不存在）、`invalid_package`（400，清单存在但损坏/非法或 `service` 不一致；随包目录存在但清单缺失亦为 400）；非法 `service` 路径返回 404，错误均为管理面 JSON 信封。

### 4.2 加载失败降级

- 单个启用包加载失败不再阻断应用启动：启动或重建 runtime 时按包记录失败并继续加载其他启用包；失败 Provider 不注册动作、不进入目录/MCP/`/v1`，其他 Provider 与内置 Provider 正常。
- 控制台列表显示「加载失败」；失败详情显示脱敏错误，并可导出资源包、禁用包或卸载包。包文件与 `.installed.json`（`enabled: true`）保持不变；禁用失败包后连接保留，重新启用或修复后恢复。
- 修复入口后重新启用/重启、重装有效包，或禁用后重新启用可恢复；查看 `<dataDir>/logs/app.log` 中的 `package_load_failed` 事件（含 `service` 与错误码，不含凭据或正文）。

### 4.3 连接器接入

- **凭据类**：详情页选择鉴权方式，填写字段并保存；字段说明、官网与帮助链接按 Provider 实际提供展示。
- **OAuth**：在详情页填写 OAuth 客户端配置（`clientId`/`clientSecret` 等）并保存；按页面提示在 Provider 侧登记回调地址（默认 `<publicOrigin>/oauth/callback`）；点击“开始 OAuth 授权”打开授权页，完成后回到控制台刷新连接状态。已保存配置会回显 `clientId` 与 Provider 声明的非 secret 扩展字段（如 `workspace`），secret 不回显；只改 `clientId`/其他字段并保存时表单会合并已有 extra，不重填 secret 则保留同 clientId 的已存 secret。GitHub OAuth 为人工验证项。
- **企业微信机器人**：详情页可扫码创建并绑定 API 模式智能机器人（二维码 5 分钟有效，扫码结果只读取一次，Secret 不返回浏览器）；也可按官网/字段链接手动填写 webhook 密钥，或选择自定义凭据填写 Bot ID 与 Secret。扫码失败/过期时可回退手动填写。
- **企业微信 MCP**：按详情页的官网/接入帮助链接填写 MCP URL；内置路径使用真实 URL 验证；内网/本地测试可使用「添加远端 MCP」。
- **自定义远端 MCP**：控制台「添加远端 MCP」或 `POST /api/mcp-services`；支持 Streamable HTTP / SSE 与 no-auth/headers/OAuth；保存后自动发现工具，后续可“测试并同步工具”、重命名或启停（`PATCH /api/custom-mcp/:service` 更新显示名、启停与回环访问许可；端点、传输与鉴权创建后固定，与 OpenConnector 上游一致）。弹窗内「粘贴 JSON」支持 `{"mcpServers": {...}}`、`{"servers": {...}}` 或单个服务器对象，识别 `url`/`serverUrl`/`endpoint`、`headers` 与 `type`/`transport`（含 `sse`）；解析后跳转到手动填写表单，用户确认提交即可。`Authorization: Bearer <token>` 等请求头值会按前缀/值拆分并填入表单，值作为本地连接凭据保存并触发工具同步；不支持本地 stdio。JSON 中含多个服务器时可在解析页选择。
- **定期连接检查与凭据状态**：系统默认每 60 秒自动检查已启用的已保存凭据（停用连接跳过后台检查）：API Key、自定义凭据、OAuth 等有 Provider 校验器的连接通过校验器检查，失败时列表与详情显示「连接异常」；自定义远端 MCP 通过同步检查工具并刷新列表，同步结果也写入所用连接的 `healthCheckedAt`/`healthErrorCode`（失败码 `mcp_sync_failed`）；恢复成功后自动清除异常。连接详情显示最近检查时间和失败提示，无校验器的凭据仍显示「未验证」。可用 `ANY_CONNECTORS_HEALTH_CHECK_INTERVAL_MS` 调整间隔，设为 `0` 关闭后台检查；"测试并同步工具"仍可手动立即检查。
- **自定义 MCP 回环访问**：默认不允许访问 `127.0.0.1`、`localhost`、`::1` 等回环地址。确需连接受控本机 MCP 服务时，在添加表单中手动勾选「允许访问本机回环网络（仅此服务）」，或在连接器详情中按服务授予；仅 no-auth/headers 支持，OAuth2 不支持回环；JSON 解析不会自动授予权限。授权后仍阻止 link-local、云元数据、multicast 与其他保留地址；撤销后下一次同步或调用即受现有策略拒绝。
### 4.4 运行实例验证与重启

- 只读查看与变更授权：用户只要求访问或查看实例时，只做只读检查，不重装包、不重启进程、不更新部署或修改实例数据；这些变更需用户明确要求。
- 仓库代码与部署实例分离：`npm test`、`npm run verify` 或包文件在仓库中更新，不代表某个已部署实例已经生效。以实例的 `/api/connectors/:service`（动作数量、包版本/校验和）或实际 MCP `search_actions` 结果为准。检查时不要把运行时 Token 写进命令输出或文档；实例 Token 来自该实例数据目录的 `settings.json`（开发环境可用 `./scripts/run.sh npm run token`）。
- Provider 包更新：先在实例的「安装 Provider 包」弹窗或连接器详情点击「重新安装」，或调用 `POST /api/packages/install` 并传 `{"service":"<service>"}`；当前实现会在重建 runtime 时从独立加载副本导入自定义入口，无需重启应用进程。若实例仍运行旧构建（包安装后动作仍不更新），再重启应用进程。
- 应用代码更新（`src/`、`public/`、`scripts/` 等）：必须重新构建并部署到实例，或重启实例应用进程；仅重新安装 Provider 包不会更新应用代码。
- Linux Docker Compose：在部署目录执行 `docker compose restart any-connectors`；容器名为 `<compose-project>-any-connectors-1`，数据目录由 `compose.yaml` 挂载。
- Windows 托盘安装：数据目录为 `%LOCALAPPDATA%\AnyConnectors`，程序目录为 `%LOCALAPPDATA%\Programs\AnyConnectors`；重启时退出托盘后重新运行 `Any Connectors.vbs` 或 `start.cmd`，等待 `/health` 返回 200。运行实例的包安装在数据目录的 `packages/<service>/` 下。
- 包版本检查：`npm run check:packages`（也在 `npm run verify` 中）会阻止 `packages/<service>/` 内容变化但未递增 `connector.json` 独立版本号的改动；包版本写入导入导出文件名，验收与排障时优先比对包版本与校验和。

## 5. Agent 接入

- **MCP**：`http://127.0.0.1:4310/mcp`，无状态 POST JSON-RPC（Streamable HTTP 兼容；`Accept: application/json, text/event-stream`）；5 个工具：`list_apps`、`list_connections`、`search_actions`、`get_action_guide`、`execute_action`；`list_connections` 只返回已启用连接；`GET /mcp/tools` 可查看工具摘要；`GET/DELETE /mcp` 返回 405；无 `resources`/`prompts`。
- **HTTP**：`http://127.0.0.1:4310/v1`；包含 `/v1/health`、`/v1/providers`、`/v1/providers/:service/setup`、`/v1/actions`、`/v1/actions/search`、`/v1/actions/:actionId`（GET 详情 / POST 执行）；`/v1/health` 需要 Token；动作指南见 `/api/actions/:actionId/agent.md`（与 MCP guide 同源，上游形态，不含原始 schema；动作详情 `/v1/actions/:actionId` GET 提供完整输入/输出 schema）；执行响应 `meta:{}`，无审计字段。动作 ID 为 `<service>.<tool>`（service `[a-z0-9_-]{1,100}`，tool `[A-Za-z0-9_.-]{1,128}`）；含 `-`/`.` 的合法工具名可用。
- **OpenAPI**：`http://127.0.0.1:4310/openapi.json` 是公开发现文档（浏览器可直接打开；边缘注入本地 Token 后转发 runtime，Token 不在 URL/响应中）；内容恰为 23 条目标路径，`/v1/health` 等需 Token。
- **鉴权**：Agent 与 `/api/*` 请求使用同一个 `Authorization: Bearer <token>`；公开路径仅 `/health`、控制台静态资源、`/oauth/callback*`、`/openapi.json`。`/v1/*` 401 用 `{success:false,message,data:null,errorCode:"unauthorized",meta:{}}`；`/mcp*`、`/api/*` 401 用 `{error:{code:"unauthorized",message}}`，均带 `www-authenticate: Bearer`。
- **边界**：`/api/*` 控制面包含控制台适配器（`/api/status`、`/api/connectors*`、`/api/packages*`、`/api/mcp-services*`、`/api/agent/token*`、`/api/settings`、`/api/backup`、`/api/restore`、`/api/reset`、`/api/logs*`）与 OpenAPI 列出的 runtime 控制面路径（providers/actions/connections/oauth configs+authorizations/custom-mcp，鉴权后原样转发）。目标外路径（`/api/runs*`、`/api/files*`、触发器/marketplace/OAuth 客户端/runtime tokens/policy/scopes 类路径、`/v1/proxy/*`、`/v1/apps*`、`/v1/connections*`、`/docs`、`/oauth/mcp*`、`/oauth/jwks`、`/.well-known/oauth-*` 与旧自写动作执行/指南路由等）带 Token 返回 404、未授权 401。
- 发现顺序：`list_apps` 找连接器 → `list_connections` 查看该连接器的命名连接 → `search_actions` 找工具 → `get_action_guide` 取说明与参数要求 → `execute_action` 调用；完整 schema 可通过动作详情按需获取；`connectionName` 选择命名连接，未提供时使用当前默认连接；停用的连接不会出现在 `list_connections`，显式选择它返回 `connection_not_found`；默认连接停用或删除后未指定连接的调用失败；`connectionId` 未恢复。
- 动作调试：控制台动作调试直接 `POST /v1/actions/:actionId`（`{input}`）；指南按钮请求 `/api/actions/:actionId/agent.md`。

示例：

```sh
curl -sS http://127.0.0.1:4310/v1/providers -H "Authorization: Bearer $TOKEN"
curl -sS "http://127.0.0.1:4310/v1/actions/search?query=item&limit=2" -H "Authorization: Bearer $TOKEN"
curl -sS -X POST http://127.0.0.1:4310/v1/actions/hackernews.get_item \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"input":{"id":8863}}'
curl -sS http://127.0.0.1:4310/api/actions/hackernews.get_item/agent.md -H "Authorization: Bearer $TOKEN"
```

MCP 工具调用示例（`curl` 直接调用 `/mcp`）：

```sh
curl -sS -X POST http://127.0.0.1:4310/mcp \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

## 6. 测试与验收环境

### 6.1 开发、自动化验收、人工验收与生产部署环境

| 环境 | 代码来源 | 数据目录 | 端口 | 更新方式 |
| --- | --- | --- | --- | --- |
| 开发 | 当前工作区 | `data/default` | 4310 | `npm start` / 手动开发 |
| 自动化验收 | 当前工作区 | `data/acceptance` | 4515 | `npm run verify`（结束后清理） |
| UI 自动化检查 | 当前工作区 | `data/acceptance-ui` | 4516 | `npm run test:ui`（结束后清理） |
| 人工验收 | 提交快照 `<target>/app` | `<target>/data`（默认 `tmp/acceptance/data`） | 4320 | 仅明确要求时 `scripts/acceptance-env.sh deploy` |
| 生产部署（Linux） | 发布包预构建镜像 | `~/any-connectors/data` | 4330 | `install.sh` / Docker Compose |
| 生产部署（Windows） | 发布包托盘应用 | `%LOCALAPPDATA%\AnyConnectors` | 4331 | Windows 托盘 |

人工验收环境默认位于 `tmp/acceptance`，不随开发提交自动更新；开发提交、自动测试与浏览器检查不会触碰它。完整规则见 [acceptance-env.md](acceptance-env.md)。

开发、人工验收、Linux 生产、Windows 生产默认端口分别为 `4310`、`4320`、`4330`、`4331`；自动化验收使用 `4515`、`4516`，均不冲突。

```sh
bash scripts/acceptance-env.sh deploy --ref main      # 人工验收环境部署/更新（从提交快照）
cd tmp/acceptance && ./acceptance-env.sh token         # 该环境 Token
./acceptance-env.sh status
./acceptance-env.sh stop
./acceptance-env.sh reset                              # 只清理该环境的数据
```

### 6.2 自动化测试与验收

```sh
./scripts/run.sh npm test                                  # 离线自动化测试
ANY_CONNECTORS_NETWORK_TESTS=1 ./scripts/run.sh npm test   # 额外执行未修改 Hacker News 外网动作
./scripts/run.sh npm run check:release-version            # 当前提交的发布 tag 必须与 package.json version 一致
./scripts/run.sh npm run check:packages                    # 包内容变化必须递增独立版本号
./scripts/run.sh node scripts/check-docs.mjs               # 文档相对链接检查
./scripts/run.sh node scripts/acceptance.mjs               # 独立端口/数据目录验收（data/acceptance、4515）
./scripts/run.sh node scripts/ui-check.mjs                 # 无头 Chrome UI 检查（data/acceptance-ui、4516；需 Chrome + setup-env 准备的 tmp/ui-deps）
UI_SCREENSHOT_DIR=docs/acceptance/ui ./scripts/run.sh node scripts/ui-check.mjs   # 重新生成脱敏截图到 docs/acceptance/ui/
./scripts/run.sh npm run verify                            # 测试 + 文档检查 + 独立验收 + UI 检查
./scripts/run.sh node scripts/measure-runtime.mjs          # 复测 vendor/依赖体积与启动数据
./scripts/run.sh node scripts/baseline.mjs                 # 复现 OpenConnector 1.12.1 原生基线（首次需联网安装原生依赖，见第 7 节）
```

`npm run verify` 运行包版本检查、测试、文档检查、独立验收环境（`data/acceptance`、端口 `4515`）与无头 UI 检查；完成后清理自动化验收数据，不读取/覆盖 `data/default` 与人工验收环境。自动化测试、独立验收与 UI 检查默认禁用 Node 环境代理（`NODE_USE_ENV_PROXY=0`），避免测试用的假 REST/MCP 服务被用户代理转发；外网网络测试需要可直连外网。UI 检查使用 `data/acceptance-ui` 与端口 `4516`；缺少本机 Chrome 或 `tmp/ui-deps` 中的 `playwright-core` 时明确跳过；先执行 `bash scripts/setup-env.sh` 准备。普通 `ui-check` 只写被忽略的 `data/acceptance-ui-result.png`；仅当设置 `UI_SCREENSHOT_DIR` 时写入 `docs/acceptance/ui/`（脱敏 PNG + README，完整清单见 [docs/acceptance/ui/](acceptance/ui/README.md)）；自动化数量以 [acceptance-record.md](acceptance-record.md) 为准。

`./scripts/run.sh node scripts/baseline.mjs` 从完整 1.12.1 tarball 解出原生包到 `tmp/baseline/native/package`，首次或依赖缺失时在解出目录内执行 `npm install --omit=dev --ignore-scripts --no-audit --no-fund`（使用可写 `npm_config_cache`，默认仓库 `tmp/npm-cache`；需网络）；之后复用已装依赖。输出 `test/fixtures/native-baseline-1.12.1.json` 与 `tmp/baseline/samples.json`，自检失败或依赖安装失败以非 0 退出。复现与基线事实见 [baseline-comparison.md](reference/baseline-comparison.md)。

测试/验收不打印 Token/密码；不要把真实凭据放入测试数据。真实企业微信机器人扫码与真实禅道 21.7.9 主流程已验证；真实 GitHub OAuth、真实企业微信 MCP、真实外部 MCP 仍待验证，剩余边界见验收记录。自动化使用假服务。验收记录、逐项清单与人工验证步骤见 [acceptance-record.md](acceptance-record.md) 与 [core-chain-checklist.md](core-chain-checklist.md)。

## 7. 排障

- 启动失败：确认 Node 版本、端口是否被占用、数据目录是否可写；查看 `<dataDir>/logs/app.log`（脱敏）。单个 Provider 包加载失败不再导致启动失败（见「Provider 包加载失败」）。
- 401：运行 `./scripts/run.sh npm run token` 重新获取 Token；Token 轮换后旧值立即失效。
- 连接保存失败：检查 Provider 的 URL/账号/密码/访问 Token/权限；错误只显示脱敏状态；GitLab 自建实例使用 `baseUrl` + Personal access token，并确认 Token 具备 `api` 或所需 scope；禅道可先确认账号密码能通过 `/api.php/v1/tokens` 登录且具备 `projects_list` 所需 REST 权限。
- 禅道/内网 MCP 连接失败：确认服务监听在内网地址/主机名而非回环（默认可访问内网；若显式设置了 `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK=false` 请移除），且 DNS 解析为局域网地址；Provider 与内置校验器仍阻止 `127.0.0.1` 与解析到回环的域名。自定义 MCP 若确需访问受控回环服务，可在添加表单或详情中手动许可；企业微信内置 `wecom_mcp` 校验器不接受私有/回环地址，内网测试使用自定义 MCP 服务。
- 内置 Provider 不可安装：默认构建只保留 GitHub、GitLab、Hacker News、企业微信机器人、企业微信 MCP 五个内置可选 Provider；自定义 Provider 通过目录/zip 人工导入。
- Provider 包加载失败：启动或重建时单个启用包加载失败不会阻断服务；连接器列表显示「加载失败」，日志记录 `package_load_failed`（含 `service` 与错误码，不含凭据或正文）。在失败详情查看脱敏错误（入口语法错误、导出形状不符、`definition.service` 与 `connector.json` 不一致等）；修复包入口后重新启用/重启，或重装有效包，或禁用后再启用；修复前可从详情导出当前包文件。其他连接器不受影响，无需重置数据目录。
- 资源包导出：仅 custom entry Provider 包可导出；GitHub、GitLab、Hacker News、企业微信机器人、企业微信 MCP 为 `builtinService`，请求导出返回 400 `package_not_exportable`。已安装目录或清单不存在、或随包目录不存在返回 404 `package_not_found`；清单存在但损坏/非法或 `service` 不一致返回 400 `invalid_package`（随包目录存在但清单缺失亦为 400）；不提供 `.sha256` 下载路由（访问返回 404），导出响应头 `X-Package-SHA256` 即整份 zip 的 SHA-256；导出不加载 Provider、不访问 runtime，禁用包与加载失败包仍可导出。
- 数据：重置时停止服务并删除数据目录；备份/恢复按第 3 节复制/还原数据目录。
- 多连接 schema：旧单连接数据目录不迁移；启动时检测到旧 `connections` schema 会拒绝，删除数据目录后重新启动即可重建（旧连接与凭据会丢失）。
- `/api/runs`（或 `/api/runs/:id`）返回 404：目标运行时无执行审计/runs，属预期；动作执行响应不含 `executionId`/`auditPersisted`。
- 文件类动作失败：transit files 已移除；依赖文件转存的 Provider 动作（如 GitHub workflow artifact 下载、企业微信智能机器人媒体上传）会返回“transit file storage is not enabled / 未启用本地 transit file 存储”类错误，属已知限制（Provider 代码未改写）。
- 错误码：`unknown_action`（404）、`invalid_input`（400，`details[]` 为 schema 校验明细）、`authorization_failed`（未连接/缺凭据/默认连接已停用，403）、`connection_not_found`（指定连接不存在或已停用，404）、`invalid_connection_name`（连接名不符合命名规则，400）、`connection_name_exists`（目标连接名已存在，400）、`credential_verification_failed`（凭据校验失败，400，旧连接保留）、`oauth_client_config_required`（OAuth 未配置，400）、`oauth_custom_app_not_allowed`（内联自定义客户端，400）、`unsupported_auth_type`（非 OAuth Provider 发起授权，400）。
- 基线脚本失败：`Cannot find package ...` 或依赖安装失败表示 `tmp/baseline/native/package` 缺少完整上游依赖；确认网络/npm registry 与 `npm_config_cache` 可写后重试，或手动在该目录执行 `npm install --omit=dev --ignore-scripts --no-audit --no-fund`；不要复用不完整依赖。
- 未授权/越界：确认请求带当前 Token（轮换后旧值失效）；目标外路径（如 `/api/runs`、`/api/files`、`/v1/proxy/*`、`/docs`）带 Token 仍为 404 属预期。
