# M08 打包、隔离验收环境与资源基线

> Status: resolved
> Slice: Phase 4
> Blocked by: M07
> Write scope: 构建/运行/验收脚本与打包清单、`docs/runbook.md`、`docs/acceptance-record.md` 的必要记录、`docs/technical-design.md` 的体积/依赖说明。

## 目标

固化可复现的运行与验收方式，建立独立本地验收环境，并记录最小依赖/体积基线。

## 交付物

1. 按 M01 结论固化构建/发行形态（Node/Bun、依赖布局/单文件等）；不引入 Go，使用当前脚本。
2. 构建/运行/检查命令：
   - 本地开发启动/重置；
   - 一条外环检查或验收命令；
   - Provider 包安装/移除验证入口；
   - 至少能运行 M04 Agent 接口、M05 禅道假服务测试、M07 UI 无头检查。
3. **独立本地验收环境**：
   - 独立端口、数据目录/卷、进程/项目名，与开发环境隔离；默认不占开发端口、不删除开发数据；
   - 启动、健康检查、停止、清理/重置可重复，失败返回非零；
   - 不打印 Token/密钥；验收从干净数据开始；
   - 具体采用 Node/Bun 进程还是容器由 M01/实现决定，但必须满足隔离要求。
4. 文档/计划门禁：提供一键检查（至少覆盖 Markdown 相对链接与 `.scratch`/docs 中引用的现存文件；如可行校验任务依赖状态），避免入口文档和任务卡出现断链/过期引用。
5. 资源基线：
   - 默认构建（空 Provider）与加载目标 Provider 后的体积/依赖/启动内存；
   - 不允许全量 1,783 Provider 进入默认构建；
   - 记录新增依赖及其用途/体积。
6. 更新 [runbook](../../../docs/runbook.md)，将实际可用命令写入；未实际验证的命令不得写成“通过”。

## 验收

- 从干净状态可启动验收环境并健康检查；与开发环境可并存；
- 停止/清理/重置可重复，不删除开发数据；无凭据泄露；
- 构建默认不含全量 Provider；目标 Provider 可按需加载；
- 命令与体积/依赖记录写入文档；
- 不引入 Go、非当前脚本或非当前路径。

## 备注

- 不实现新功能；只做打包、运行、验收与资源基线。
- 真实外部环境（禅道实例等）验证在 M09 记录。

## Resolution

- 已固化 Node.js 运行时 + 依赖形态；`npm start`、`npm run token`、`npm test`（26 例）、`npm run check`、`npm run verify`、`npm run test:ui`、`npm run prepare-runtime` 写入 runbook。
- `npm run verify` 使用独立端口 4515 与 `data/acceptance`，从干净数据开始，检查健康、鉴权、包安装、Agent 搜索、MCP 4 元工具；失败非零；不打印 Token；完成后清理。
- 体积/启动内存与依赖记录见 Phase 0 报告与验收记录；默认构建仅保留 3 个可选 Provider 的代码/目录；npm 依赖树 701 节点约 128MB 的容量限制已记录。
- 实现提交 `cf8fc1f`，复核修复 `08589fe`。
