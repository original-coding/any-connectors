# 人工验收环境

> 本项目把开发、自动化验收与人工验收环境分开。人工验收环境是独立部署，不随开发提交自动更新；**未明确要求时不得创建、启动、更新或重置**。自动化验收结果与人工验证项记录见 [acceptance-record.md](acceptance-record.md) 与 [core-chain-checklist.md](core-chain-checklist.md)。

## 1. 环境矩阵

| 维度 | 开发 | 自动化验收 | 人工验收 |
| --- | --- | --- | --- |
| 代码来源 | 当前工作区 | 当前工作区 | `<target>/app` 提交快照（默认 `main`） |
| 数据目录 | `data/default` | `data/acceptance`、`data/acceptance-ui` | `<target>/data`，默认 `tmp/acceptance/data` |
| 端口 | `4310` | `4515`（verify）、`4516`（UI check） | `4320` |
| 启动方式 | `npm start` | `npm run verify` / `npm run test:ui` / `node scripts/acceptance.mjs` | `scripts/acceptance-env.sh deploy` / `start` |
| 更新方式 | 手动/开发 | 每次测试运行 | 仅明确要求时重新 `deploy` |
| 数据生命周期 | 开发数据 | 每次验收从干净状态开始，结束后清理 | 人工验收数据，仅该环境的 `reset`/重部署清理 |

开发、自动测试与浏览器检查不会读取或修改人工验收环境。生产部署默认端口为 Linux `4330`、Windows `4331`，与开发 `4310`、人工验收 `4320`、自动化验收 `4515/4516` 区分。

## 2. 默认位置与隔离

- 默认部署目录：`tmp/acceptance`
- 默认端口：`4320`
- 数据目录：`<target>/data`
- 代码：部署到 `<target>/app` 的提交快照，不引用开发工作区代码
- 日志：`<target>/logs/server.log`
- 管理脚本：`<target>/acceptance-env.sh`
- 元数据：`<target>/deploy.env` 与 `<target>/DEPLOY-INFO.md`

目标目录只能是仓库 `tmp/` 下的子目录，或仓库外目录；不能是仓库本身、仓库 `tmp/` 本身或仓库内其他路径。端口不能使用开发默认 `4310`、Linux 生产默认 `4330`、Windows 生产默认 `4331` 或自动验收端口 `4515/4516`。

## 3. 命令

```sh
# 在开发仓库：查看帮助
bash scripts/acceptance-env.sh --help

# 从 main 已提交快照部署到默认目录 tmp/acceptance，端口 4320
bash scripts/acceptance-env.sh deploy

# 当前开发分支尚未合入 main 时，指定 ref（只取已提交内容）
bash scripts/acceptance-env.sh deploy --ref <分支或提交>

# 部署后
cd tmp/acceptance
./acceptance-env.sh status
./acceptance-env.sh token
./acceptance-env.sh logs --lines 100
./acceptance-env.sh stop
./acceptance-env.sh start
./acceptance-env.sh reset
./acceptance-env.sh info
```

- `deploy` 默认从 `main` 的提交快照部署，不包含工作区未提交改动。重部署会停止旧进程并重置人工验收数据。
- `start` 不重置数据；`reset` 停止并删除该环境的数据目录，下次启动生成新的 Token 与主密钥。
- `status` 以 `http://127.0.0.1:<port>/health` 为准；`stop` 优先按 PID 文件并识别监听该端口的服务进程（兼容从其他 shell 或托管后台任务启动的服务）。
- `token` 只在本机终端输出当前 Token；不要写入文档、日志或验收记录。
- 默认部署了 Node 应用但没有构建步骤；`npm ci` 只在部署快照中安装依赖并准备 vendored runtime 与可选 Provider（`postinstall` 运行 `scripts/prune-runtime.mjs`）。
- 管理脚本会自动选择满足项目要求的 Node：优先 `ANY_CONNECTORS_NODE`，其次仓库 `.tools/node24`，再次当前 PATH、`~/.nvm` 中已安装的版本；部署时使用的绝对路径会写入 `deploy.env` 的 `DEPLOY_NODE`，后续 `token`/`start`/`status` 直接复用它。项目 Node 由 `bash scripts/setup-env.sh` 准备。
- 若机器没有兼容 Node，可显式指定：`ANY_CONNECTORS_NODE=/path/to/node ./acceptance-env.sh start`。

## 4. 验收操作规则

- 人工验收环境只能由明确请求触发创建/启动/更新/重置。
- 开发提交、`npm test`、`npm run verify`、`npm run test:ui` 不得更新或清理人工验收环境。
- 人工验收环境使用独立数据目录与端口，可与开发（4310）、自动化验收（4515/4516）、Linux 生产（4330）和 Windows 生产（4331）同时运行。
- 人工验收前建议从干净数据开始：新 `deploy` 或 `reset` 后 `start`。
- 验收记录只写环境、端口、数据目录与命令；不写 Token、凭据或请求/响应正文。

## 5. 人工验证项

真实 GitLab 本地实例（PAT）、真实 GitHub OAuth、真实企业微信 MCP、真实外部 MCP 在人工验收环境或具备相应外部环境的机器上验证；企业微信机器人扫码与真实禅道 21.7.9 主流程已通过。自动化假服务不替代真实环境结果。验证步骤与通过标准见 [core-chain-checklist.md](core-chain-checklist.md) 第 4 节，结果记录在 [acceptance-record.md](acceptance-record.md)；验收基线见 [实施计划](implementation-plan.md)。

## 6. 环境核对

- 自动化命令不得读写 `tmp/acceptance`；`npm test`、`npm run verify`、`node scripts/acceptance.mjs`、`node scripts/ui-check.mjs` 只使用 `data/acceptance`（4515）、`data/acceptance-ui`（4516）与临时目录。
- 验收记录只写环境、端口、数据目录与命令；不写 Token、凭据或请求/响应正文。
- 未验证项如实标注；不伪造真实外部环境结果。
