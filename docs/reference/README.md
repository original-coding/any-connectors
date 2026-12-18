# 参考资料

本目录记录实现依赖的上游事实，不是产品契约。产品行为见 [../functional-design.md](../functional-design.md)，目标架构见 [../technical-design.md](../technical-design.md)，验收结果见 [../acceptance-record.md](../acceptance-record.md)。

- [openconnector.md](openconnector.md)：OpenConnector 的 Provider 运行时、自定义 Provider / MCP、vendored 事实、基线捕获、目标适配与限制、体积与许可事实；
- [zentao/api/zentao-21.7.9-read-only.md](zentao/api/zentao-21.7.9-read-only.md)：禅道开源版 21.7.9 的只读接口、字段、分页与特例，供本项目禅道 REST Provider 使用。

原生基线证据：捕获脚本 `scripts/baseline.mjs`、fixture `test/fixtures/native-baseline-1.12.1.json`，以及 [baseline-comparison.md](../../.scratch/minimal-runtime/baseline-comparison.md)（原生 5 工具 → 目标 4 工具、58 → 23 条 OpenAPI 路径、无审计与 guide schema 适配的对照与复现说明）。
