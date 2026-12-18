# M03 通用远端 MCP 与企业微信复用

> Status: resolved
> Slice: Phase 1
> Blocked by: M02
> Write scope: Provider/MCP 接入模块、测试、`docs/technical-design.md` 与必要的接入文档；不写 UI（M07）。

## 目标

**以 OpenConnector 的 `wecom_mcp`、MCP Provider 与自定义 MCP 服务实现为基准。** 复用其已有能力接入：

- 通用远端 MCP：OpenConnector 自定义 MCP 服务或对应 MCP Provider；
- 企业微信：`wecom_mcp` 或自定义 MCP 服务。

不实现自己的通用 MCP 客户端，不支持本地 stdio，不重写企业微信 MCP 执行逻辑。

## 交付物

1. **通用远端 MCP**：
   - 通过 OpenConnector 自定义 MCP 服务/Provider 添加、配置、测试、启用、禁用远端 MCP；
   - 支持的鉴权由 OpenConnector 现有能力提供（no auth / API key/header / OAuth 等，以 M01 验证结果为准）；
   - 连接后同步工具为动作；失败保留上次成功动作；不暴露命名连接/多账号。
2. **企业微信**：
   - 复用 `wecom_mcp` 或自定义 MCP 服务接入 MCP URL；使用 OpenConnector Provider 的凭据/字段/工具发现/调用链；
   - 最小版本不实现二维码、7 天到期、双 upstream、直接工具名等增强；不得为此重写 MCP 客户端；
   - 若 OpenConnector 的 `wecom_mcp` 是单 MCP URL + `list_tools`/`call_tool`，则按该形态实现。
3. **连接约束**：每个连接器一份配置/凭据；不提供命名连接/多账号；远程 MCP 服务实例以独立服务/连接器存在，不叫“命名连接”。
4. **测试**：用假 HTTP MCP 服务（不是 stdio）验证通用 MCP 与企业微信的配置、测试、工具发现、调用、失败保留；验证不会拉起本地 MCP 进程。
5. 更新相关运行时/接入文档，记录未验证项（真实企业微信 URL/权限/授权到期等）。

## 验收

- 通用远端 MCP 可配置并成功发现/调用假远端工具；
- 企业微信路径可通过 OpenConnector MCP Provider/自定义 MCP 服务完成工具发现/调用；
- 没有本地 stdio、没有自写通用 MCP 客户端、没有企业微信执行重写；
- 单连接约束与凭据最小披露成立；
- 测试和文档同步。

## 备注

- 不实现企业微信 A 类 UI 增强；如未来要求，单独追加控制面/UI 薄包装任务，不改动 Provider 执行代码。
- 真实企业微信授权与文档/通讯录权限验证需真实环境，缺少时记录未验证。

## Resolution

- 通用远端 MCP 通过 OpenConnector `/api/custom-mcp` 管理：添加、headers/no-auth/OAuth 鉴权、连接保存在单连接模型下、工具发现/同步/调用、失败保留上次工具。
- 企业微信复用内置 `wecom_mcp`（单 MCP URL + `list_tools`/`call_tool`）；也可用自定义 MCP 服务。二维码/到期/双 upstream/直出工具名增强未实现。
- 无本地 MCP 客户端、无 stdio 子进程；测试使用假 HTTP MCP 服务（`test/mcp.test.js`），并验证不保留 runs。真实企业微信 URL/权限/授权到期未验证。
- 实现提交 `cf8fc1f`，复核修复 `08589fe`。

## 企业微信机器人补充

- 新增内置可选包 `wecom_bot`（企业微信群机器人 + API 模式智能机器人，54 个动作），复用 OpenConnector 原始 Provider；真实接入仍为人工验证。
- Provider 详情展示 `homepageUrl` 官网链接，以及字段说明/`help` 元数据中的官方接入链接。

## 企业微信机器人扫码补充

- `wecom_bot` 支持本地扫码创建 API 模式智能机器人：控制面调用与官方 `wecom-cli` 同源的扫码服务，本地生成二维码，服务端轮询并一次性读取 Bot ID/Secret，随后保存连接；Secret 不返回浏览器。不使用本地 CLI/子进程，不改 Provider 执行代码；失败/过期/保存失败保留手动填写回退。
