# 禅道 21.7.9 只读 REST API 对接文档（选定接口）

[返回参考资料说明](../../README.md)

> 目标版本：**禅道开源版 21.7.9**（发布 2026-03-03，源码 tag `zentaopms_21.7.9_20260303`）。
> 用途：**本项目 ZenTao REST Provider 包的实现依据**（21.7.9 只读、原始数据接口子集）；由网关的 Provider 直接调用禅道 REST，Agent 不直接访问禅道。不做数据处理/指标/成本金额/EVM。
> 核对状态：本文路径、字段、参数基于 **21.7.9 源码 + 官方文档**核对；**尚无真实 21.7.9 实例运行结果**，涉及实际响应/权限/类型的项标记为 `[待验证]`（即“待真实环境验证”），验证后按实际结果回改本文。
> 不使用 `zentao-cli` 或现成禅道 MCP（原因见 §1）；本项目不实现 `zentao-mcp` 服务、外部 MCP 服务或本地进程。

## 1. 范围、版本与实现选择

### 1.1 为什么直接调 REST

- 官方 `zentao-cli` 0.5.x 最低要求开源版 **22.0**；对 21.7.9 会因版本检查失败返回 `E2010`，数据操作不可用。
- 官方新版禅道 MCP 随 `zentao-cli` 提供，同样受 22.0/22.5+ 门槛限制。
- 旧版 `zentao-mcp` 1.0.3 虽标称支持 21.7.8+，但已停止维护；只覆盖 v2 基础读，缺项目/执行成员和工时日志，且筛选参数按 22.x 写，与 21.7.9 不一致。
- 不升级禅道、不使用现成 CLI/MCP，因此本项目 ZenTao REST Provider 直接调用 21.7.9 的 REST：**v2 为主 + v1 补成员/逐人 team/工时日志**。

### 1.2 选定接口

**v2（主路径）**

- `POST /api.php/v2/users/login` — 登录换 Token
- `GET /api.php/v2/projects` — 项目列表
- `GET /api.php/v2/projects/{id}` — 项目详情
- `GET /api.php/v2/projects/{id}/executions` — 项目下执行列表
- `GET /api.php/v2/executions/task?executionID={id}` 或 `GET /api.php/v2/executions/{id}/tasks` — 执行下任务列表
- `GET /api.php/v2/tasks/{id}` — 任务详情
- `GET /api.php/v2/users` — 用户列表

**v1（补成员/工时）**

- `GET /api.php/v1/projects/{id}?fields=team,workhour` — 项目成员 + 项目工时汇总
- `GET /api.php/v1/executions/{id}` — 执行详情（执行成员 `teamMembers`）
- `GET /api.php/v1/tasks/{id}` — 任务详情（逐人 `team[]`）
- `GET /api.php/v1/tasks/{id}/estimate` — 任务工时日志

除登录的 POST 外，本方案只调用只读 GET。

### 1.3 不在本轮范围

- 全部 API 的完整验证；本轮只验证 §1.2 选定接口。
- 写入/流转：创建/修改/删除/关闭任务、需求、Bug、工时、项目等；DB 查询（`/api.php/v2/db/query`）。
- 风险/问题（22.5+、旗舰版/IPD）、项目报告/EVM/单价人工成本（旗舰版/IPD）、周报（22.7+、旗舰版/IPD）、项目/执行成员端点（22.5+）。
- 数据清洗、聚合、指标口径、成本金额、人天折算、风险评分。只返回源字段/原值。

## 2. 基础约定

### 2.1 地址

- `ZENTAO_URL`：禅道站点根地址；装在子目录时带子目录；示例假设不带末尾 `/`：
  - `https://zentao.example.com` → API：`https://zentao.example.com/api.php/v2/...`
  - `https://zentao.example.com/zentao` → API：`https://zentao.example.com/zentao/api.php/v2/...`
- 直接 REST **不需要** `GET /?mode=getconfig`（该参数只供 CLI/SDK 探测版本）。
- 只读接入不需要 cookie/CSRF；认证用 `Token` 请求头。客户端需要跟随 HTTP 重定向（部分端点内部重定向，见各接口说明）。

### 2.2 认证：登录换 Token

`POST {ZENTAO_URL}/api.php/v2/users/login`，`Content-Type: application/json`：

```json
{ "account": "<ZENTAO_ACCOUNT>", "password": "<ZENTAO_PASSWORD>" }
```

成功（HTTP 200，合成示例）：

```json
{
  "status": "success",
  "token": "<ZENTAO_TOKEN>",
  "user": { "id": "1", "account": "readonly_bot", "realname": "示例只读账号" }
}
```

失败（HTTP 可能仍为 200）：

```json
{ "status": "failed", "reason": "登录失败，请检查账号或密码" }
```

要点：

- 请求头：`Token: <token>`（HTTP 头名大小写不敏感；源码读取 `HTTP_TOKEN`）。**v1 与 v2 共用同一个 Token**。
- Token 是 **PHP 会话**，会过期；**没有 refresh token**，过期后重新调用登录接口换取。具体 TTL 以目标站点为准 `[待验证]`。
- 登录失败用 `status: "failed"` + `reason`；不是 `"fail"`。
- 密码只在登录时使用；不要写入 `.env`、文档、日志或仓库。只读约束靠只读账号权限 + 只调只读接口，直接 REST 没有独立的只读 Token/Scope。
- `ZENTAO_ACCOUNT` 只用于换取/刷新 Token，不用于业务请求。

### 2.3 响应包络与错误

| 项 | v2 | v1 |
| --- | --- | --- |
| 成功 | `{ "status": "success", ... }`，业务字段在顶层（如 `projects`、`project`、`executions`、`tasks`、`users`） | 无外层 status；直接返回数据对象；列表返回 `{ page, total, limit, <items> }` |
| 业务/请求失败 | `{ "status": "fail", "message": "..." }`（HTTP 4xx/5xx 或 200，按实际） | `{ "error": "..." }`，HTTP 4xx |
| 无权限/Token 无效 | HTTP 403 `{ "status": "error", "message": "Not allowed" }` | HTTP 401 `{ "error": "Unauthorized" }` |
| 登录失败 | HTTP 可能 200，`{ "status": "failed", "reason": "..." }` | 登录用 v2；v1 另有 `/api.php/v1/tokens`（不在本轮依赖） |
| 内容类型 | JSON | JSON |

> 以上错误形态来自源码/文档；实际 HTTP 状态码与 message 可能因版本配置略有差异 `[待验证]`。

### 2.4 分页

**v2**

- 参数：`pageID`（从 1 开始）、`recPerPage`（文档上限 ≤1000）；部分接口可用 `recTotal`。
- 响应带 `pager`：`{ pageID, recTotal, recPerPage, pageTotal, ... }`。
- 源码默认值（以实际为准）：项目列表 15、执行列表 20、项目下执行 100、执行任务 100、用户 20。

**v1**

- 参数：`page`（从 1 开始）、`limit`。
- 响应顶层：`{ page, total, limit, <items> }`；默认值（以实际为准）：项目 20、执行 20、执行任务 100、用户 20。

约定：

- 拉全量：循环 `pageID`/`page` 直到取完，按 ID 去重；21.7.9 没有稳定快照，分页期间数据变化可能造成漂移。
- 分页参数与 `--all` 等 CLI 参数无关；这是直接 HTTP 调用。

### 2.5 筛选与默认值（21.7.9 特有）

注意：21.7.9 与 22.x 的参数名不同，不要照抄 22.x 文档。**API 模式下，缺少 `browseType`/`status` 时很多接口会被统一置为 `all`**；但为避免歧义，建议显式传 `all`。

| 端点 | 21.7.9 参数 | 取值/默认 |
| --- | --- | --- |
| v2 `/projects` | `browseType` | `all` / `undone` / `wait` / `doing` 等（以文档/实际为准）；API 缺省为 `all`；v1 `/projects` 用 `status` |
| v2 `/executions` | `status` | `all` 等；22.5+ 改名 `browseType`，21.7.9 必须用 `status` |
| v2 `/projects/{id}/executions` | `status` | `all` / `undone` / `wait` / `doing` 等；API 缺省 `all`；v1 默认 `undone`（务必显式传 `all`） |
| v2 `/executions/task`、`/executions/{id}/tasks` | `status` | `all` / `unclosed` / `assignedtome` / `myinvolved` / `assignedbyme` 等；API 缺省 `all`；控制器默认 `unclosed` |
| v2 `/users` | `browseType` | API 缺省 `all`；v1 `/users` 默认 `browse=inside` |

说明：

- 任务列表已确认的筛选参数为 `status`；更细的按人/时间等过滤不要臆造参数，以站点实际支持为准。
- 项目/执行/用户列表在 SDK 中还有部分筛选能力；本方案只依赖上面列出的参数。
- 筛选策略是“先按接口参数取数，必要时在 Agent 侧按原始字段筛选”；但本方案不替业务定义口径。

### 2.6 类型、日期与常见字段形态

- ID 多为字符串（如 `"id": "101"`）；`account` 是登录账号字符串。
- 日期：v2 常见 `YYYY-MM-DD` / `YYYY-MM-DD HH:MM:SS` 或 `null`；v1 部分字段转 ISO 8601，部分可能仍是 `"0000-00-00"`；`deadline` 可能为空/零日期。
- `progress`：项目/执行上可能是字符串或数字，任务上为数字（0–100）；**不要按固定类型解析** `[待验证]`。
- 数值：任务/执行/项目的 `estimate/consumed/left` 在不同端点可能是数字或数字字符串；**保留原值**，不要假设固定类型 `[待验证]`。
- 项目列表的 `estimate`/`budget`/`consume`/`surplus` 是**格式化显示值**（如 `"40h"`、`"¥ 100000"`），不是原始数值；取项目详情得到原始值。
- `statusTitle` 等是本地化展示文本；请用 `status` 等原始枚举值。
- `desc` 是 HTML；本方案不解析/清洗它。
- `totalHours` 是团队容量/可用工时，**不是已消耗工时**。
- 用户列表可能含邮箱/手机等 PII；只看所需字段，不写日志、不导出、不进入交付物。

## 3. “项目视图”的组合方式

“项目视图”是禅道 UI/集合概念，**不是单个 API**。21.7.9 上建议按以下顺序取原始数据：

```text
1) v2 GET /projects?browseType=all&recPerPage=100&pageID=1
   → 选目标项目 ID
2) v2 GET /projects/{id}
   → 项目详情、预算 budget/budgetUnit、汇总字段
   v1 GET /projects/{id}?fields=team,workhour
   → 项目成员 teams、项目工时汇总 workhour、经典项目 executionID
3) v2 GET /projects/{id}/executions?status=all&recPerPage=100&pageID=1
   → 执行列表；选目标执行 ID
   v1 GET /executions/{id}
   → 执行成员 teamMembers、执行汇总
4) v2 GET /executions/task?executionID={id}&status=all&recPerPage=100&pageID=1
   → 任务列表；选目标任务 ID
   v2 GET /tasks/{id}      → 任务详情（基础字段）
   v1 GET /tasks/{id}      → 逐人 team[]、assignedTo 对象
   v1 GET /tasks/{id}/estimate  → 逐条工时日志（按任务逐个拉）
5) v2 GET /users?browseType=all&recPerPage=100&pageID=1
   → account ↔ realname/dept/role 映射（如权限允许）
```

补充：

- **没有项目级任务列表**；任务只在执行下。经典项目（`multiple=0`）可能没有可见执行列表，用 v1 项目详情的 `executionID` 继续取任务。
- **没有全局工时列表/日期范围工时 API**；逐条日志必须遍历任务逐个调用 v1 `/tasks/{id}/estimate`。
- **没有项目/执行成员独立端点**（22.5+ 才有）；项目成员取 v1 `teams`，执行成员取 v1 `teamMembers`；v1 `/executions/{id}/members` 路由存在但实现缺失，不要用。
- 不需要等待一个统一的“快照”调用；按 ID 组装，注意分页漂移。
- 逐人当前工时：优先 v1 任务详情 `team[]`（多任务）；单人任务 `team=false`，看 `assignedTo`。日期级明细：v1 任务日志。不要用执行任务列表里多人任务的 `assignedTo` 判断负责人。

## 4. 选定接口详解

> 以下示例均为**合成占位数据**（项目 `101`、执行 `201`、任务 `3001/3002`、账号 `readonly_bot/acct_a/acct_b`）；实际字段值/类型以目标 21.7.9 站点响应为准。所有接口标注 `[待验证]` 的真实行为见 §8。

### 4.1 登录换取 Token

- 路径：`POST /api.php/v2/users/login`
- 核对：官方文档 + 21.7.9 源码已核对；真实环境 `[待验证]`
- 请求：见 §2.2。
- 响应字段：`status`、`token`、`user`（可能还有更多用户字段）；失败为 `status:"failed"` + `reason`。
- 说明：Token 用于后续所有请求头 `Token`；v1/v2 共用；过期重登。

### 4.2 项目列表（v2）

- 路径：`GET /api.php/v2/projects`
- 核对：官方文档 + 源码已核对；真实环境 `[待验证]`
- 参数：`browseType`（建议 `all`）、`orderBy`（可选，取值以文档/实际为准）、`recPerPage`、`pageID`、`programID`（可选）。
- 响应：`{ status, projects: [...], pager }`。
- 常见字段（`projects[]`，以实际响应为准）：`id`、`name`、`code`、`model`（`scrum|waterfall|kanban|agileplus|waterfallplus|ipd`）、`type`、`status`（`wait|doing|suspended|closed`）、`subStatus`、`begin`、`end`、`realBegan`、`realEnd`、`progress`、`estimate`（格式化）、`consumed`、`left`、`teamCount`、`teamMembers`（账号数组，源码行为）、`PM`/`PO`/`QD`/`RD`、`parent`、`budget`（格式化）、`budgetUnit`、`acl`、`storyCount`、`executionCount`、`leftTasks`、`delay` 等。
- 注意：`estimate`/`budget`/`consume`/`surplus` 在列表是格式化字符串；需要原始数值请取项目详情。`statusTitle` 为本地化文本，不要解析它。

合成示例：

```json
{
  "status": "success",
  "projects": [
    {
      "id": "101",
      "name": "示例项目 A",
      "code": "DEMO-A",
      "model": "scrum",
      "status": "doing",
      "begin": "2026-01-05",
      "end": "2026-03-31",
      "progress": "30",
      "estimate": "40h",
      "consumed": 12,
      "left": 28,
      "teamCount": 2,
      "teamMembers": ["acct_a", "acct_b"],
      "budget": "¥ 100000",
      "budgetUnit": "CNY",
      "executionCount": 1
    }
  ],
  "pager": { "pageID": 1, "recTotal": 1, "recPerPage": 100, "pageTotal": 1 }
}
```

### 4.3 项目详情（v2）

- 路径：`GET /api.php/v2/projects/{id}`
- 核对：21.7.9 源码存在该路由并返回 `project`；**公开 v2 API 手册未列出项目详情字段**，真实环境字段/类型 `[待验证]`
- 参数：路径参数 `id`；无必填查询参数。
- 响应：`{ status, project: { ... } }`。
- 常见字段（合成/源码核对；以实际响应为准）：`id`、`name`、`code`、`status`、`multiple`、`begin`、`end`、`progress`、`estimate`、`consumed`、`left`、`budget`、`budgetUnit`、`teamCount` 等。
- 注意：
  - 原始预算/工时值从详情取；不要用列表的格式化字符串反推。
  - 本端点**不含项目成员列表**（`teamMembers` 可能出现在项目列表；v1 项目详情用 `teams` 提供成员与角色）；成员用 §4.8。
  - 如实际响应缺字段，记录并回改本文档；不要用 22.x 文档推断。

合成示例：

```json
{
  "status": "success",
  "project": {
    "id": "101",
    "name": "示例项目 A",
    "code": "DEMO-A",
    "status": "doing",
    "multiple": "1",
    "begin": "2026-01-05",
    "end": "2026-03-31",
    "progress": 30,
    "estimate": 40,
    "consumed": 12,
    "left": 28,
    "budget": "100000",
    "budgetUnit": "CNY",
    "teamCount": 2
  }
}
```

### 4.4 项目下执行列表（v2）

- 路径：`GET /api.php/v2/projects/{id}/executions`
- 核对：官方文档/源码已核对；真实环境 `[待验证]`
- 参数：`status`（建议 `all`；不要用 22.x 的 `browseType`）、`recPerPage`、`pageID`。
- 重定向：内部重定向到 `/projects/execution?projectID=...`；正常 HTTP 客户端跟随重定向即可。
- 响应：`{ status, executions: [...], pager }`。
- 常见字段：`id`、`project`、`name`、`type`、`status`、`begin`、`end`、`progress`、`estimate`、`left`、`consumed`、`totalEstimate`、`totalConsumed`、`totalLeft`、`totalHours`、`delay`、`burns`、`projectName`、`projectModel`、`productName`、`teamCount` 等。
- 注意：`totalHours` 是团队容量，不是已消耗；列表数值类型可能为字符串/数字，以实际为准；`status` 缺失时 API 倾向 `all`，仍建议显式传；没有执行的项目可能返回空列表，经典项目见 §3。

合成示例：

```json
{
  "status": "success",
  "executions": [
    {
      "id": "201",
      "project": "101",
      "name": "示例迭代 1",
      "type": "sprint",
      "status": "doing",
      "begin": "2026-01-05",
      "end": "2026-01-31",
      "progress": 30,
      "totalEstimate": 40,
      "totalConsumed": 12,
      "totalLeft": 28,
      "totalHours": 160,
      "teamCount": 2
    }
  ],
  "pager": { "pageID": 1, "recTotal": 1, "recPerPage": 100, "pageTotal": 1 }
}
```

### 4.5 执行下任务列表（v2）

- 路径（二选一）：
  - `GET /api.php/v2/executions/task?executionID={id}`
  - `GET /api.php/v2/executions/{id}/tasks`（内部重定向到 `/executions/task`）
- 核对：官方文档/源码已核对；真实环境 `[待验证]`
- 参数：`executionID`（第一种路径）或路径 `id`；`status`（建议 `all`；可选 `all|unclosed|assignedtome|myinvolved|assignedbyme` 等，以实际为准）、`recPerPage`、`pageID`。
- 响应：`{ status, tasks: [...], pager }`。
- 常见字段：`id`、`project`、`execution`、`parent`、`name`、`type`、`pri`、`estimate`、`consumed`、`left`、`deadline`、`status`（`wait|doing|done|pause|cancel|closed` 等）、`subStatus`、`assignedTo`、`assignedToRealName`、`assignedDate`、`estStarted`、`realStarted`、`finishedBy`、`finishedDate`、`progress`、`delay`、`story`、`product`、`module`、`desc`、`mode`、`team` 等。
- 重要：
  - **没有项目级任务列表**，只能按执行拉。
  - 多人任务（`mode="multi"`）在**执行任务列表**里的 `assignedTo` 会按当前查看者处理（查看者在团队中则显示为查看者，否则为空）；不要用它判断负责人，使用任务详情/`team[]`/工时日志。
  - `team` 在列表里可能是原始 `zt_taskteam` 行（无 `realname`）；逐人带姓名/工时的 `team[]` 请用 §4.10 v1 任务详情。
  - `deadline` 可能为空；`progress` 为数字（0–100）；`desc` 为 HTML。
  - 列表任务进度按源码公式：`left > 0` 时 `round(consumed/(consumed+left)*100, 2)`；`consumed == 0` 为 0；否则 100 `[待验证]`。

合成示例：

```json
{
  "status": "success",
  "tasks": [
    {
      "id": "3001",
      "project": "101",
      "execution": "201",
      "name": "示例任务-单负责人",
      "mode": "single",
      "status": "doing",
      "assignedTo": "acct_a",
      "assignedToRealName": "示例成员A",
      "estimate": 8,
      "consumed": 4,
      "left": 4,
      "deadline": "2026-01-20",
      "progress": 50,
      "team": false
    },
    {
      "id": "3002",
      "project": "101",
      "execution": "201",
      "name": "示例任务-多人协作",
      "mode": "multi",
      "status": "doing",
      "assignedTo": "",
      "estimate": 16,
      "consumed": 8,
      "left": 8,
      "deadline": "2026-01-25",
      "progress": 50,
      "team": [
        { "account": "acct_a", "estimate": 8, "consumed": 4, "left": 4 },
        { "account": "acct_b", "estimate": 8, "consumed": 4, "left": 4 }
      ]
    }
  ],
  "pager": { "pageID": 1, "recTotal": 2, "recPerPage": 100, "pageTotal": 1 }
}
```

### 4.6 任务详情（v2）

- 路径：`GET /api.php/v2/tasks/{id}`
- 核对：21.7.9 源码存在；**公开 v2 手册的任务详情字段表为空**，字段/类型 `[待验证]`
- 参数：路径参数 `id`。
- 响应：`{ status, task: { ... }, actions: [...] }`。
- 字段：同 §4.5 的任务字段（`id`、`project`、`execution`、`name`、`assignedTo`、`estimate`、`consumed`、`left`、`deadline`、`status`、`progress`、`mode`、`team` 等），加 `actions`（操作历史，可能很大，本方案不需要）。
- 注意：
  - v2 的 `assignedTo` 是账号字符串；多人任务以 `team`/v1 详情为准。
  - **逐人带姓名/工时的 `team[]` 用 v1 `/tasks/{id}`（§4.10）**；v2 `team` 可能是原始行。
  - 如果只为取任务基础字段（标题/状态/工时/截止），v2 详情够用；需要逐人分摊/工时日志时走 v1 详情 + v1 日志。

合成示例：

```json
{
  "status": "success",
  "task": {
    "id": "3001",
    "project": "101",
    "execution": "201",
    "name": "示例任务-单负责人",
    "mode": "single",
    "status": "doing",
    "assignedTo": "acct_a",
    "estimate": 8,
    "consumed": 4,
    "left": 4,
    "deadline": "2026-01-20",
    "progress": 50,
    "team": false
  },
  "actions": []
}
```

### 4.7 用户列表（v2）

- 路径：`GET /api.php/v2/users`
- 核对：官方文档/源码已核对；真实环境 `[待验证]`
- 参数：`browseType`（建议 `all`）、`recPerPage`、`pageID`。
- 重定向：内部转到公司浏览；客户端跟随重定向。
- 响应：`{ status, users: [...], pager }`。
- 常见字段：`id`（字符串）、`account`、`realname`、`dept`、`role`、`type`（`inside|outside`）、`email`、`mobile`、`phone`、`join`、`last`、`deleted` 等（不含密码；以实际为准）。
- 注意：
  - **需要公司浏览（company-browse）权限**；权限不足会 403/失败/空，先让管理员确认。
  - 含 PII；只取必要字段，不写日志、不导出、不进入交付记录。
  - v1 `/users` 默认只返回 `account/realname`；`full=1` 才返回完整字段且同样需要公司浏览（额外字段参数在源码中拼写为 `fileds`）。本方案不依赖 v1 用户接口，仅作备注。

合成示例：

```json
{
  "status": "success",
  "users": [
    { "id": "11", "account": "acct_a", "realname": "示例成员A", "dept": "1", "role": "dev", "type": "inside" },
    { "id": "12", "account": "acct_b", "realname": "示例成员B", "dept": "1", "role": "qa", "type": "inside" }
  ],
  "pager": { "pageID": 1, "recTotal": 2, "recPerPage": 100, "pageTotal": 1 }
}
```

### 4.8 项目成员 + 项目工时汇总（v1）

- 路径：`GET /api.php/v1/projects/{id}?fields=team,workhour`
- 核对：21.7.9 源码/官方 v1 文档已核对；真实环境 `[待验证]`
- 参数：路径 `id`；`fields` 指定附加字段，至少传 `team,workhour`。
- 响应：顶层为平铺项目对象（**无外层 status**），附加：
  - `teams`：以账号为 key 的对象，每项含 `account`、`role`、`join`、`realname`、`avatar`（**不含工时**）。
  - `workhour`：`{ totalHours, totalEstimate, totalConsumed, totalLeft, progress }`；按源码由项目顶层任务（`parent < 1`）计算，**不是逐人、也不含子任务**。
  - 经典项目（`multiple=0`）可能带 `executionID`；可用于继续取任务。
- 注意：
  - 项目成员端点在 21.7.9 **不存在**；只能从 v1 项目详情 `teams` 拿项目成员与角色。
  - 不要用 `fields` 之外未确认的字段名；不传 `fields` 时 `teams`/`workhour` 不会出现。
  - `workhour` 是源码计算字段，与项目表持久化汇总可能不一致；按原字段返回，不二次汇总。

合成示例：

```json
{
  "id": "101",
  "name": "示例项目 A",
  "status": "doing",
  "multiple": "1",
  "teams": {
    "acct_a": { "account": "acct_a", "role": "dev", "join": "2026-01-05", "realname": "示例成员A", "avatar": "" },
    "acct_b": { "account": "acct_b", "role": "qa", "join": "2026-01-06", "realname": "示例成员B", "avatar": "" }
  },
  "workhour": {
    "totalHours": 160,
    "totalEstimate": 40,
    "totalConsumed": 12,
    "totalLeft": 28,
    "progress": 30
  }
}
```

### 4.9 执行详情与执行成员（v1）

- 路径：`GET /api.php/v1/executions/{id}`（可选 `?fields=members`）
- 核对：21.7.9 源码/官方 v1 文档已核对；真实环境 `[待验证]`
- 参数：路径 `id`；`fields=members` 时额外返回 `members: { account: realname }`。
- 响应：平铺执行对象（无外层 status），包含：
  - `teamMembers`：原始 `zt_team` 行数组；常见字段 `account`、`role`、`position`、`limited`、`join`、`days`、`hours`、`estimate`、`consumed`、`left`、`order`、`totalHours`、`userID`、`realname`、`root`、`type`、`id` 等。
  - 汇总/进度字段：`totalEstimate`、`totalConsumed`、`totalLeft`、`totalHours`、`progress` 等。
  - 注：v2 执行详情没有 `teamMembers`（只有 `teamCount` 等）；执行成员只能走 v1。
- 注意：
  - `teamMembers` 里的 `estimate/consumed/left` 来自原始团队行，**项目/执行级团队行上可能为 0/未使用**；不要把它当作逐人投入工时。逐人投入看 §4.10 任务 `team[]` 与 §4.11 工时日志。
  - `totalHours` 是团队容量，不是已投入；`progress` 是执行进度。
  - 不要调用 v1 `/executions/{id}/members`：21.7.9 声明了路由但没有实现类，会 404/失败。

合成示例：

```json
{
  "id": "201",
  "project": "101",
  "name": "示例迭代 1",
  "status": "doing",
  "totalEstimate": 40,
  "totalConsumed": 12,
  "totalLeft": 28,
  "totalHours": 160,
  "progress": 30,
  "teamMembers": [
    { "account": "acct_a", "realname": "示例成员A", "role": "dev", "join": "2026-01-05", "days": 20, "hours": 8, "estimate": 0, "consumed": 0, "left": 0 },
    { "account": "acct_b", "realname": "示例成员B", "role": "qa", "join": "2026-01-06", "days": 20, "hours": 8, "estimate": 0, "consumed": 0, "left": 0 }
  ]
}
```

### 4.10 任务详情（v1，逐人 `team[]`）

- 路径：`GET /api.php/v1/tasks/{id}`
- 核对：官方 v1 文档 + 21.7.9 源码已核对；真实环境 `[待验证]`
- 参数：路径 `id`。
- 响应：平铺任务对象（无外层 status）。关键差异：
  - `assignedTo`：用户对象（含 `id`、`account`、`avatar`、`realname` 等）或空。
  - `team`：多人任务（`mode="multi"`）时为带 `realname/avatar` 的团队数组，每项含 `account`、`realname`、`avatar`、`estimate`、`consumed`、`left`、`progress`；单人任务表现为 `team=false`，以 `assignedTo` 为准。
  - `mode`：`single` / `multi`。
  - `estimate`、`consumed`、`left`、`progress`、`deadline`、`status` 等与任务列表字段一致；部分日期转 ISO，部分可能保留 `"0000-00-00"`。
- 用途：**逐人当前任务工时**的首选来源（尤其多人任务）；`team[]` 的 `estimate/consumed/left` 是逐人字段。日期级明细仍用 §4.11 日志。
- 注意：不要用执行任务列表的 `assignedTo` 判断多人任务负责人；以本接口 `team[]` 为准。

合成示例：

```json
{
  "id": "3002",
  "project": "101",
  "execution": "201",
  "name": "示例任务-多人协作",
  "mode": "multi",
  "status": "doing",
  "assignedTo": { "id": "11", "account": "acct_a", "realname": "示例成员A", "avatar": "" },
  "estimate": 16,
  "consumed": 8,
  "left": 8,
  "deadline": "2026-01-25",
  "progress": 50,
  "team": [
    { "account": "acct_a", "realname": "示例成员A", "avatar": "", "estimate": 8, "consumed": 4, "left": 4, "progress": 50 },
    { "account": "acct_b", "realname": "示例成员B", "avatar": "", "estimate": 8, "consumed": 4, "left": 4, "progress": 50 }
  ]
}
```

### 4.11 任务工时日志（v1）

- 路径：`GET /api.php/v1/tasks/{id}/estimate`
- 核对：官方 v1 文档“获取任务日志” + 21.7.9 源码已核对；真实环境 `[待验证]`
- 参数：路径 `id`。
- 响应：`{ "effort": { "<日志ID>": { ... }, ... } }` —— **按日志 ID 为 key 的对象**，不是数组；无日志时为 `{}`。
- 日志字段（以实际为准）：`id`、`objectType`（`"task"`）、`objectID`、`product`、`project`、`execution`、`account`、`work`、`vision`、`date`、`left`、`consumed`、`begin`、`end`、`extra`、`order`、`deleted` 等。
- 限制：
  - 只有**按任务**的日志接口；没有全局/按日期范围/按项目的工时日志端点 → 需要先拿任务列表，再逐任务调用。
  - 开源版 21.7.9 走 `task->recordWorkhour` 回退，任务日志可用；不要尝试 bug/story 的日志端点（开源版不支持）。
  - 逐条日志本身不带金额/费率；不要在这里计算成本。

合成示例（两条日志）：

```json
{
  "effort": {
    "501": {
      "id": "501",
      "objectType": "task",
      "objectID": "3001",
      "account": "acct_a",
      "date": "2026-01-08",
      "consumed": 4,
      "left": 4,
      "work": "完成示例接口核对",
      "deleted": "0"
    },
    "502": {
      "id": "502",
      "objectType": "task",
      "objectID": "3001",
      "account": "acct_a",
      "date": "2026-01-09",
      "consumed": 0,
      "left": 4,
      "work": "示例补充说明",
      "deleted": "0"
    }
  }
}
```

## 5. 字段与数据项对照

| 数据项 | 建议来源 | 说明/注意 |
| --- | --- | --- |
| 项目基本信息 | v2 `/projects` + `/projects/{id}` | 列表用于发现/过滤；详情取原始预算/汇总 |
| 项目预算 | v2 `/projects/{id}` 的 `budget`/`budgetUnit` | 人工填写字段；**不是实际成本**；列表里的 `budget` 是格式化值 |
| 项目成员/角色 | v1 `/projects/{id}?fields=team` 的 `teams` | 无工时；不含项目/执行成员端点 |
| 执行列表/进度 | v2 `/projects/{id}/executions` | `status=all`；`totalHours` 是容量；重定向需跟随 |
| 执行成员/角色 | v1 `/executions/{id}` 的 `teamMembers` / `members` | 原始团队行；其中工时字段可能为 0/未使用 |
| 执行汇总工时 | v1 `/executions/{id}` 的 `totalEstimate/totalConsumed/totalLeft`；v2 `/projects/{id}/executions` 列表的同名字段 | 源字段原样返回；与逐任务汇总可能不一致 |
| 任务基础信息 | v2 `/executions/task` + `/tasks/{id}` | 任务只在执行下；多人任务列表 `assignedTo` 不可靠 |
| 任务逐人工时 | v1 `/tasks/{id}` 的 `team[]` | 多人任务逐人 `estimate/consumed/left/progress`；单人 `team=false` 看 `assignedTo` |
| 工时日志（日期级） | v1 `/tasks/{id}/estimate` | 按任务逐个拉；`effort` 为对象；无全局列表 |
| 项目工时汇总（计算值） | v1 `/projects/{id}?fields=workhour` | 源码按顶层任务（`parent < 1`）算；与持久化汇总可能不同 |
| 人员映射 | v2 `/users`（需公司浏览）；备选 `teams`/`teamMembers`/`team[]` 中的 `account/realname` | PII；只看必要字段 |
| 成本费率/EVM/实际成本 | **无** | 开源 21.7.9 无单价/费率/EVM/实际成本 API；只能后续用外部费率分析 |

## 6. 已知限制与特例

### 6.1 21.7.9 没有的端点/能力

- 项目/执行成员独立端点（`/projects/{id}/members`、`/executions/{id}/members`）：22.5+ 才有；21.7.9 用 v1 `teams`/`teamMembers`。v1 `/executions/{id}/members` 路由存在但实现缺失，不可用。
- v2 工时日志、全局工时列表、按日期范围工时：不存在；只有 v1 按任务 `/tasks/{id}/estimate`。
- 项目级任务列表：不存在；任务只在执行下。经典项目可能使用隐藏执行，用 v1 项目详情 `executionID`。
- v2 项目详情公开文档：缺失；源码存在，字段待真实环境确认。
- v2 任务详情字段表：公开文档为空；字段/`actions` 行为待真实环境确认。
- 风险/问题、项目报告、周报、EVM、单价人工成本、实际成本：开源版 21.7.9 没有；风险/问题 22.5+ 且为旗舰版/IPD，周报 22.7+ 且为旗舰版/IPD，EVM/单价人工成本为旗舰版/IPD；`zt_workestimation` 为 max/IPD 表且无 OSS API。
- 没有 `GET /projects/{id}` 的 v2 公开文档；没有项目详情里的成员列表；没有按人跨项目的工时汇总 API。

### 6.2 易错点

- **项目列表 vs 详情**：列表 `estimate`/`budget`/`consume`/`surplus` 是格式化显示值；取原始值用详情。
- **v2/v1 参数名不同**：21.7.9 用 `browseType`（项目）/`status`（执行、任务）；22.x 把执行/任务改成了 `browseType`，不要照抄。
- **API 默认值**：缺 `browseType`/`status` 时 API 模式常置为 `all`；但 v1 `/projects/{id}/executions` 默认 `undone`，显式传 `all` 最稳。
- **多人任务 `assignedTo`**：执行任务列表里依赖当前查看者；以 v1 任务详情 `team[]` 或日志为准。
- **`team=false`**：单人任务的 v1 `team` 为 `false`，不是字段缺失；看 `assignedTo`。
- **`totalHours` 是容量**：不是已投入工时；已投入看 `consumed`/`totalConsumed`/`workhour.totalConsumed`。
- **持久化 vs 计算汇总**：项目/执行表里的汇总是持久化值；v1 `workhour` 是源码按顶层任务重算值；二者可能不一致，固定来源，不二次汇总。
- **项目汇总不含子任务**：v1 `workhour` 按顶层任务（`parent < 1`）计算；子任务可能不计入。需要逐任务/逐人时走任务 + 日志。
- **日期/类型**：v2 raw 日期、v1 部分 ISO；`deadline` 可能为空；`progress`/`estimate/consumed/left` 类型在不同端点可能不一致，保留原值，不要假设固定类型。
- **重定向**：`/projects/{id}/executions`、`/executions/{id}/tasks`、`/users` 内部重定向；客户端需跟随。
- **Token**：PHP 会话；过期需重新登录；没有 refresh token；无独立只读 Token scope。
- **没有 `getconfig` 也可用**：直接 REST 不需要 `/?mode=getconfig`；不要用 CLI 的版本探测来影响 REST。
- **PII**：`users` 含邮箱/手机；只取必要字段，不进日志/交付记录。

## 7. 原始数据边界

- 本方案输出的是**接口原始响应字段**：不做清洗、补全、聚合、指标/口径计算、金额/人天换算、风险评分。
- 禅道返回的汇总/进度字段（`workhour`、`totalConsumed`、`progress` 等）按原字段透传，不二次计算；接口之间的差异见 §6。
- 成本相关只包括：工时原始字段 + 手工项目预算 `budget/budgetUnit`；**没有费率、单价人工成本、实际成本、EVM**；金额计算不在本链路内，后续由业务方给出口径/费率后在 Agent 对话中分析。
- 不写入；不调用创建/修改/删除/流转/DB 查询接口。
- 不固化业务口径；不声称验证了全部 API；本项目只验证选定接口子集。

## 8. 核对状态与待真实环境验证项

当前状态：**21.7.9 源码/官方文档核对，未在真实 21.7.9 实例上运行**。以下项需在真实环境验证并回改：

1. v2 `/projects/{id}` 实际响应字段、原始预算/工时类型、`multiple` 字段。
2. v2 `/tasks/{id}` 响应字段、`actions` 大小、`team` 形态。
3. v2 `/users` 权限（company-browse）与字段、是否重定向、PII 字段实际范围。
4. v1 `/projects/{id}?fields=team,workhour` 的 `teams`/`workhour` 实际字段、`executionID`（经典项目）、与持久化汇总差异。
5. v1 `/executions/{id}` 的 `teamMembers` 字段与 `estimate/consumed/left` 语义（是否 0/未使用）、`?fields=members`。
6. v1 `/tasks/{id}` 的 `team[]` 字段、单/多人任务、`assignedTo` 对象、日期 ISO/零日期。
7. v1 `/tasks/{id}/estimate` 的 `effort` 对象、空 `{}`、字段/日期/`work` 实际值。
8. 任务/执行/项目 `estimate/consumed/left/progress` 的实际 JSON 类型。
9. 重定向行为与 HTTP 状态码；Token 过期 TTL/401/403 行为。
10. 筛选参数（`browseType`/`status`/`browse`）在 21.7.9 实际是否按预期生效；默认值。
11. 只读账号权限：项目视图/ACL、公司浏览、是否可读目标项目/执行/任务。
12. 写入隔离：仅调用只读接口；不测试写接口（不通过写入验证权限）。

验证后按实际结果更新本文档，且不将真实数据写入仓库、日志或验证记录。

## 9. 官方来源与版本

- 21.7.9 发布页：<https://www.zentao.net/download/pms21.7.9-86057.html>
- 21.7.9 源码 tag：<https://github.com/easysoft/zentaopms/tree/zentaopms_21.7.9_20260303>
- API v2 教程：<https://www.zentao.net/book/api/2309.html>
- v2 登录：<https://www.zentao.net/book/api/post-users-login-2142.html>
- v2 项目列表：<https://www.zentao.net/book/api/get-projects-2158.html>
- v2 项目执行：<https://www.zentao.net/book/api/get-projects-projectid-executions-2163.html>
- v2 执行列表/详情：<https://www.zentao.net/book/api/get-executions-2162.html>、<https://www.zentao.net/book/api/get-executions-executionid-2164.html>
- v2 执行任务：<https://www.zentao.net/book/api/get-executions-executionid-tasks-2209.html>
- v2 任务详情：<https://www.zentao.net/book/api/get-tasks-taskid-2210.html>
- v2 用户列表：<https://www.zentao.net/book/api/get-users-2145.html>
- v1 项目列表/详情：<https://www.zentao.net/book/api/699.html>、<https://www.zentao.net/book/api/701.html>
- v1 执行列表/详情：<https://www.zentao.net/book/api/710.html>、<https://www.zentao.net/book/api/712.html>
- v1 任务列表/详情：<https://www.zentao.net/book/api/715.html>、<https://www.zentao.net/book/api/717.html>
- v1 任务工时日志：<https://www.zentao.net/book/api/1199.html>
- v1 用户：<https://www.zentao.net/book/api/666.html>
- `zentao-cli` 版本要求（说明为什么不用）：<https://github.com/easysoft/zentao-cli>
- 旧版 `zentao-mcp`（说明为什么不作为主路径）：<https://www.zentao.net/book/zentaopms/mcp-2536.html>

> 本文档与上述官方文档冲突时，以真实目标站点 21.7.9 的响应为准；请记录差异并回改本文。
