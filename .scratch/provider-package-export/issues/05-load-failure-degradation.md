# T05 加载失败降级（启动不因坏包失败 + 失败状态暴露 + 失败包可导出）

> Status: ready-for-agent
> Slice: 加载失败降级
> Blocked by: T02
> Write scope: `src/package-manager.js`、`src/runtime-manager.js`、`src/connector-service.js`、`public/app.js`、`public/styles.css`、`test/package-load-failure.test.js`（新文件）。不改 `src/app.js`、`scripts/**`、`vendor/**`、`packages/**`、`docs/**`。与 T03 并行：`src/connector-service.js` 只做失败状态/详情分支，不实现导出 API 路由与导出方法（T03 负责；如遇文本冲突由 merger 处理）。不实现导出按钮（T04 负责把导出按钮加到失败详情）。

## 目标

把「启用包加载失败」从应用启动失败改为按包记录失败并继续运行，暴露失败状态给控制台与 API，使失败包可查看、可导出（复用 T02 核心）、可禁用/卸载；修复或重装后恢复。这是 [spec.md](../spec.md) 已确认决策 Q3（加载失败可导出）的落地前提。

## 输入与上下文

- 契约：[T01 ticket](01-docs-export-contract.md)、[spec.md](../spec.md)「设计 / 4. 加载失败前提」「T05 加载失败降级」、[technical-design.md](../../../docs/technical-design.md) §4.4、[connector-packages.md](../../../docs/connector-packages.md) §2、[functional-design.md](../../../docs/functional-design.md) §2.2/§2.4。
- 现有实现：
  - `src/package-manager.js`：`loadEnabled()` 遍历启用 custom 包并调 `prepareImport()`；任一失败即 `throw packageError(...)`（启动 fail-fast）；`list()` 读取 `.installed.json`（`enabled`、`checksum` 等）。
  - `src/runtime-manager.js`：`open()` 调 `packages.loadEnabled()`，把 `customProviders` 传给 `createConnectorRuntime`；`start()`/`restart()` 串行队列；`logger.info("runtime_started", ...)`。
  - `src/connector-service.js`：`listConnectors()` 在 runtime catalog 缺少某包时（`!provider && source.package`）当前返回 `status: "disabled"`；`detail()` 调 runtime `/api/providers/:service`，异常时若 `!packageEntry.enabled` 返回 `{ disabledPackage: true, package }`，否则抛出。
  - `public/app.js`：`statusText()`、`renderConnectorList()`、`renderDetail()` 的 `disabledPackage` 分支；`runSimple()` 调 POST 后 `route()` 重渲染。
  - 现有测试：`test/package.test.js` 末尾「自定义入口加载失败不替换现有包，runtime 保持可用」验证安装期校验失败不替换现有包（本 ticket 必须保持）；`test/helpers.js` 提供 `makeApp`、`installTestProvider(ctx, "echo" | "credential")`（两个不同 service：`echo_probe`、`probe_cred`）。
- 环境：Node v24.22.1，`./scripts/run.sh`；不新增依赖。

## 固定契约

### 内部加载状态

- `loadEnabled()` 按包捕获加载失败：记录 `{ service, code, message }`（`code` 为失败错误的 `code` 或 `package_load_failed`；`message` 为可操作的脱敏中文提示，不包含堆栈/凭据/包外绝对路径敏感信息——可沿用 `error.message` 但需截断并去除堆栈），继续加载其他启用包；**不删除包、不改 `.installed.json` 的 `enabled`、不改包文件**。
- 日志：每包失败记录 `package_load_failed`（含 `service` 与错误码；不写凭据/正文）。
- 返回/保存：`RuntimeManager` 保存本次 `open()` 的失败列表（如 `this.loadFailures` Map/数组，`open()` 重置），仅把成功加载的 `customProviders` 传给 runtime；`createConnectorRuntime` 失败等全局错误仍按原逻辑抛出（不吞掉 runtime 启动失败）。
- 失败 Provider：不注册动作；不出现在 runtime `/api/providers`、`/v1/providers`、MCP `list_apps`/`search_actions`/`execute_action`、`/api/actions*`；`builtinServices` 与其他成功包不受影响。

### API 契约

- `GET /api/connectors`（`listConnectors()`）：
  - 对「已安装、启用、custom entry、加载失败」的包返回条目：
    ```json
    {
      "service": "<service>",
      "displayName": "<manifest displayName>",
      "categories": [],
      "authTypes": [],
      "authLabels": [],
      "actionCount": 0,
      "status": "load_failed",
      "kind": "custom",
      "version": "<manifest version>",
      "source": "<manifest source>",
      "loadError": { "code": "<code>", "message": "<message>" }
    }
    ```
    （可保留/增加不会误导的字段；`status` 必须为 `"load_failed"` 且带 `loadError`；不得显示为 `connected`/`not_configured`/`disabled`。）
  - 禁用包保持现状：`status: "disabled"`（无 `loadError`）；成功加载包保持现状。
- `GET /api/connectors/:service`（`detail()`）：
  - 已启用但加载失败的 custom entry 包返回「仅包信息」详情（不抛错、不依赖 runtime provider）：
    ```json
    {
      "service": "<service>",
      "displayName": "<manifest displayName>",
      "loadFailedPackage": true,
      "loadError": { "code": "<code>", "message": "<message>" },
      "package": { /* publicPackage(entry)，enabled 必须为 true */ }
    }
    ```
  - 禁用包仍返回既有 `{ service, displayName, disabledPackage: true, package }` 分支；
  - 正常包详情字段不变；`builtinService` 包不受影响。
  - 失败状态只来自本次 `RuntimeManager` 加载记录；未记录失败时保留原有错误回退行为。
- 导出核心：`app.packages.exportPackage(service, "installed")`（T02）对失败包可用，因为导出不加载入口；本 ticket 测试直接调用该核心证明失败包可导出（API 路由由 T03 提供、界面入口由 T04 提供）。

### 控制台契约（本 ticket 范围）

- `public/app.js`：
  - `statusText` 增加 `load_failed → "加载失败"`；列表卡片对 `load_failed` 使用可区分的状态徽章（如 `badge load_failed`）与「查看详情」文案，不显示为正常可用 Provider。
  - `renderDetail()` 增加 `detail.loadFailedPackage`（或 `detail.loadError` + 包信息）分支：
    - 标题/副标题明确「Provider 包加载失败」；显示脱敏 `loadError.message`；说明包文件与连接保留、动作未注册；
    - 提供「禁用包」与「卸载包」按钮（行为复用现有 `/api/connectors/:service/disable`、`uninstallPackage(service)`）；不显示动作/接入表单等正常详情内容；
    - 保留返回列表入口；**导出按钮由 T04 添加**，本 ticket 不新增导出按钮。
  - 移除/绕过导致坏包阻塞的启动假设：坏包状态下页面不白屏、不出现未处理错误；其他连接器正常展示和操作。
  - 列表筛选保持既有 4 项（全部/已连接/待配置/已禁用）；`load_failed` 条目出现在「全部」中，计入总数，不被误计为已禁用（`counts` 逻辑自动累加即可，不新增筛选项）。
- `public/styles.css`：为 `load_failed` 徽章与失败详情错误提示提供清晰样式（复用现有 `badge`/`alert error` 体系，不破坏现有样式）。

## 必须交付

1. `src/package-manager.js`：`loadEnabled()` 按包降级、记录失败、继续加载；保持安装期校验与 `prepareImport` 语义不变；确保 `open()` 重复调用时失败列表被更新（修复后清除旧失败）。
2. `src/runtime-manager.js`：保存/暴露失败列表给 `ConnectorService`；只传成功 custom providers；启动日志记录失败 service（脱敏）；`restart()` 后失败状态随之刷新；`close()` 不泄漏旧状态（`open()` 重置即可）。
3. `src/connector-service.js`：`listConnectors()` 与 `detail()` 按上述契约暴露失败状态；`/api/packages` 行为保持（可不加入 loadError）；导出核心调用可直接读 `this.packages.exportPackage`（测试用）。
4. `public/app.js`、`public/styles.css`：列表与失败详情展示；禁用/卸载入口可用；不破坏禁用分支、正常详情、现有 UI 检查 19 组。
5. `test/package-load-failure.test.js`（新文件，使用 `makeApp`、`installTestProvider` 等）最低覆盖：
   - **安装有效包后破坏入口 → 重启/重建应用仍启动**：安装 `echo_probe` 与 `probe_cred`（或 `hackernews` 等内置作为正常对照）；把 `dataDir/packages/echo_probe/index.js` 改为语法错误（或导入时抛错）；调用 `ctx.app.runtime.restart()` 或关闭旧 app 后用同一 `dataDir` 新建 `App` 并 `start()` → 不抛错、`/health` 正常；
   - **失败状态暴露**：`GET /api/connectors` 中 `echo_probe` 为 `status: "load_failed"` + `loadError`（含 code/message），`probe_cred` 正常；`GET /api/connectors/echo_probe` 返回 `loadFailedPackage: true`、`loadError`、`package.enabled === true`；`probe_cred` 详情正常；
   - **失败 Provider 不进入工具面**：MCP `list_apps` 不含 `echo_probe`、`search_actions`/`/v1/actions` 不含其动作、`POST /v1/actions/echo_probe.echo` 不可用（404/`unknown_action` 等既有语义）；`probe_cred` 的动作仍可执行；
   - **失败包可导出（核心）**：`app.packages.exportPackage("echo_probe", "installed")` 成功（或经 `app.connectors.exportPackage` 若 T03 已合并；以 T02 核心为准），zip 含 `connector.json` 与包内现状文件，无 `.installed.json`、无宿主 node_modules 链接；
   - **恢复路径**：
     - 修复 `echo_probe/index.js` 为有效入口后 `runtime.restart()`（或重新启用/重启）→ `echo_probe` 恢复加载：列表无 `load_failed`、详情正常、动作可执行、`loadError` 清除；
     - 禁用失败包：`POST /api/connectors/echo_probe/disable` 后详情返回 `disabledPackage: true`，列表 `disabled`；重新启用有效包恢复；或重新安装有效包后恢复（至少覆盖修复+重启、禁用两种恢复）；
   - **`.installed.json` 与包文件不被失败修改**：失败前后 `.installed.json` 的 `enabled` 仍为 true、包文件未删；
   - **启动日志**：记录 `package_load_failed` 事件（不含凭据；不要求逐字断言 message）。
   - **原有安装期校验不回归**：`test/package.test.js` 现有「自定义入口加载失败不替换现有包」保持通过（无需改该用例语义）。
6. 全量 `./scripts/run.sh npm test` 通过；不减少既有测试。

## 验收

- 坏包不阻断启动；失败状态按上述 API 契约暴露；失败包可导出（核心）、可禁用/卸载；正常 Provider 与内置 Provider 不受影响；修复/重装/重新启用可恢复。
- `./scripts/run.sh npm test` 通过；不触碰 `tmp/acceptance`、`data/default`；不新增依赖；不改 `vendor/**`、`packages/**`、`src/app.js`（T03 负责）、`scripts/ui-check.mjs`（T04 负责）。
- 提交信息中文；完成时不要自行改 `Status` 或追加 `## Resolution`（由 merger 关闭）。
