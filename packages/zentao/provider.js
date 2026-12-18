import {
  ProviderRequestError,
  createProviderFetch,
  defineProviderAction,
  defineProviderExecutors,
  isPrivateNetworkAccessAllowed,
  s,
} from "@oomol-lab/open-connector/provider";

const service = "zentao";
const idInput = (description) => s.string(description, { minLength: 1, maxLength: 100 });
const pageInput = (label) => s.object(`${label}分页输入。`, {
  recPerPage: s.integer("每页数量，1-1000。", { minimum: 1, maximum: 1000 }),
  pageID: s.integer("页码，从 1 开始。", { minimum: 1 }),
}, { required: [], additionalProperties: false });
const rawOutput = (description) => s.looseObject({}, { description, additionalProperties: true });

const projectsList = defineProviderAction(service, {
  name: "projects_list",
  description: "列出禅道项目（21.7.9 v2 /projects，只读）。",
  operationType: "read",
  inputSchema: s.object("项目列表输入。", {
    browseType: s.string("浏览类型，默认 all。", { default: "all" }),
    recPerPage: s.integer("每页数量，默认 100。", { minimum: 1, maximum: 1000 }),
    pageID: s.integer("页码，从 1 开始，默认 1。", { minimum: 1 }),
  }, { required: [], additionalProperties: false }),
  outputSchema: rawOutput("项目列表：projects 与分页 pager。"),
});

const projectGet = defineProviderAction(service, {
  name: "project_get",
  description: "获取单个禅道项目详情（21.7.9 v2 /projects/{id}，只读）。",
  operationType: "read",
  inputSchema: s.object("项目详情输入。", { id: idInput("项目 ID。") }, { required: ["id"], additionalProperties: false }),
  outputSchema: rawOutput("项目详情对象 project。"),
});

const projectExecutionsList = defineProviderAction(service, {
  name: "project_executions_list",
  description: "列出项目下的执行（21.7.9 v2 /projects/{id}/executions，只读）。",
  operationType: "read",
  inputSchema: s.object("项目执行列表输入。", {
    id: idInput("项目 ID。"),
    status: s.string("执行状态，默认 all。", { default: "all" }),
    recPerPage: s.integer("每页数量，默认 100。", { minimum: 1, maximum: 1000 }),
    pageID: s.integer("页码，从 1 开始，默认 1。", { minimum: 1 }),
  }, { required: ["id"], additionalProperties: false }),
  outputSchema: rawOutput("执行列表：executions 与分页 pager。"),
});

const executionTasksList = defineProviderAction(service, {
  name: "execution_tasks_list",
  description: "列出执行下的任务（21.7.9 v2 /executions/task，只读）。",
  operationType: "read",
  inputSchema: s.object("执行任务列表输入。", {
    executionID: idInput("执行 ID。"),
    status: s.string("任务状态，默认 all。", { default: "all" }),
    recPerPage: s.integer("每页数量，默认 100。", { minimum: 1, maximum: 1000 }),
    pageID: s.integer("页码，从 1 开始，默认 1。", { minimum: 1 }),
  }, { required: ["executionID"], additionalProperties: false }),
  outputSchema: rawOutput("任务列表：tasks 与分页 pager。"),
});

const taskGet = defineProviderAction(service, {
  name: "task_get",
  description: "获取任务详情基础字段（21.7.9 v2 /tasks/{id}，只读）。",
  operationType: "read",
  inputSchema: s.object("任务详情输入。", { id: idInput("任务 ID。") }, { required: ["id"], additionalProperties: false }),
  outputSchema: rawOutput("任务详情对象 task。"),
});

const usersList = defineProviderAction(service, {
  name: "users_list",
  description: "列出禅道用户（21.7.9 v2 /users，只读，可能需要公司浏览权限）。",
  operationType: "read",
  inputSchema: s.object("用户列表输入。", {
    browseType: s.string("浏览类型，默认 all。", { default: "all" }),
    recPerPage: s.integer("每页数量，默认 100。", { minimum: 1, maximum: 1000 }),
    pageID: s.integer("页码，从 1 开始，默认 1。", { minimum: 1 }),
  }, { required: [], additionalProperties: false }),
  outputSchema: rawOutput("用户列表：users 与分页 pager。"),
});

const projectTeamWorkhour = defineProviderAction(service, {
  name: "project_team_workhour",
  description: "获取项目成员与项目工时汇总（21.7.9 v1 /projects/{id}?fields=team,workhour，只读）。",
  operationType: "read",
  inputSchema: s.object("项目成员/工时输入。", { id: idInput("项目 ID。") }, { required: ["id"], additionalProperties: false }),
  outputSchema: rawOutput("原始团队行 teams 与工时汇总 workhour。"),
});

const executionGet = defineProviderAction(service, {
  name: "execution_get",
  description: "获取执行详情与执行成员（21.7.9 v1 /executions/{id}，只读）。",
  operationType: "read",
  inputSchema: s.object("执行详情输入。", { id: idInput("执行 ID。") }, { required: ["id"], additionalProperties: false }),
  outputSchema: rawOutput("原始执行对象，含 teamMembers 等字段。"),
});

const taskDetail = defineProviderAction(service, {
  name: "task_detail",
  description: "获取任务详情与逐人 team[]（21.7.9 v1 /tasks/{id}，只读）。",
  operationType: "read",
  inputSchema: s.object("任务详情输入。", { id: idInput("任务 ID。") }, { required: ["id"], additionalProperties: false }),
  outputSchema: rawOutput("原始任务对象，含逐人 team[]。"),
});

const taskEffortList = defineProviderAction(service, {
  name: "task_effort_list",
  description: "获取任务工时日志（21.7.9 v1 /tasks/{id}/estimate，只读）。",
  operationType: "read",
  inputSchema: s.object("任务工时日志输入。", { id: idInput("任务 ID。") }, { required: ["id"], additionalProperties: false }),
  outputSchema: rawOutput("以日志 ID 为 key 的 effort 对象。"),
});

export const actions = [
  projectsList, projectGet, projectExecutionsList, executionTasksList, taskGet,
  usersList, projectTeamWorkhour, executionGet, taskDetail, taskEffortList,
];

function normalizeBaseUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) {
    throw new ProviderRequestError(400, "baseUrl must be an http(s) URL.");
  }
  return value.trim().replace(/\/+$/u, "");
}

function addPaging(query, input, v1 = false) {
  if (v1) {
    query.set("page", String(input.page ?? 1));
    query.set("limit", String(input.limit ?? 100));
    return;
  }
  query.set("pageID", String(input.pageID ?? 1));
  query.set("recPerPage", String(input.recPerPage ?? 100));
}

async function zentaoGet(context, path, query) {
  const url = new URL(`${normalizeBaseUrl(context.baseUrl)}/api.php/${path}`);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  let response;
  try {
    response = await context.fetcher(url, {
      method: "GET",
      headers: { Token: context.token, Accept: "application/json" },
      signal: context.signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ProviderRequestError(502, "禅道请求失败。", { cause: "network" });
  }
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : {}; } catch { body = undefined; }
  if (!response.ok) {
    const message = response.status === 401 || response.status === 403
      ? "禅道认证失败，请检查 URL 与 Token。"
      : response.status === 404
        ? "禅道资源不存在。"
        : response.status >= 500
          ? `禅道服务错误 (${response.status})。`
          : `禅道请求失败 (${response.status})。`;
    throw new ProviderRequestError(response.status, message);
  }
  if (body === undefined) throw new ProviderRequestError(502, "禅道返回了无法解析的 JSON。");
  if (body?.status === "failed" || body?.status === "fail" || body?.status === "error") {
    if (body.status === "failed") throw new ProviderRequestError(401, "禅道认证失败，请检查 URL 与 Token。");
    throw new ProviderRequestError(502, "禅道返回业务错误。");
  }
  if (body?.error) throw new ProviderRequestError(502, "禅道返回业务错误。");
  return body;
}

function objectInput(input) {
  return input && typeof input === "object" ? input : {};
}

const handlers = {
  async projects_list(input, context) {
    const data = objectInput(input);
    const body = await zentaoGet(context, "v2/projects", {
      browseType: data.browseType || "all",
      pageID: data.pageID ?? 1,
      recPerPage: data.recPerPage ?? 100,
    });
    return { projects: Array.isArray(body.projects) ? body.projects : [], pager: body.pager ?? null };
  },
  async project_get(input, context) {
    const data = objectInput(input);
    const body = await zentaoGet(context, `v2/projects/${encodeURIComponent(String(data.id))}`);
    return { project: body.project ?? null };
  },
  async project_executions_list(input, context) {
    const data = objectInput(input);
    const body = await zentaoGet(context, `v2/projects/${encodeURIComponent(String(data.id))}/executions`, {
      status: data.status || "all",
      pageID: data.pageID ?? 1,
      recPerPage: data.recPerPage ?? 100,
    });
    return { executions: Array.isArray(body.executions) ? body.executions : [], pager: body.pager ?? null };
  },
  async execution_tasks_list(input, context) {
    const data = objectInput(input);
    const body = await zentaoGet(context, "v2/executions/task", {
      executionID: String(data.executionID),
      status: data.status || "all",
      pageID: data.pageID ?? 1,
      recPerPage: data.recPerPage ?? 100,
    });
    return { tasks: Array.isArray(body.tasks) ? body.tasks : [], pager: body.pager ?? null };
  },
  async task_get(input, context) {
    const data = objectInput(input);
    const body = await zentaoGet(context, `v2/tasks/${encodeURIComponent(String(data.id))}`);
    return { task: body.task ?? null };
  },
  async users_list(input, context) {
    const data = objectInput(input);
    const body = await zentaoGet(context, "v2/users", {
      browseType: data.browseType || "all",
      pageID: data.pageID ?? 1,
      recPerPage: data.recPerPage ?? 100,
    });
    return { users: Array.isArray(body.users) ? body.users : [], pager: body.pager ?? null };
  },
  async project_team_workhour(input, context) {
    const data = objectInput(input);
    const body = await zentaoGet(context, `v1/projects/${encodeURIComponent(String(data.id))}`, { fields: "team,workhour" });
    return { teams: body.teams ?? {}, workhour: body.workhour ?? null };
  },
  async execution_get(input, context) {
    const data = objectInput(input);
    const body = await zentaoGet(context, `v1/executions/${encodeURIComponent(String(data.id))}`, { fields: "members" });
    return { execution: body };
  },
  async task_detail(input, context) {
    const data = objectInput(input);
    const body = await zentaoGet(context, `v1/tasks/${encodeURIComponent(String(data.id))}`);
    return { task: body };
  },
  async task_effort_list(input, context) {
    const data = objectInput(input);
    const body = await zentaoGet(context, `v1/tasks/${encodeURIComponent(String(data.id))}/estimate`);
    return { effort: body.effort ?? {} };
  },
};

export function createExecutors() {
  return defineProviderExecutors({
    service,
    handlers,
    allowPrivateNetwork: isPrivateNetworkAccessAllowed,
    async createContext(executionContext, fetcher) {
      const credential = await executionContext.getCredential(service);
      if (!credential || credential.authType !== "custom_credential") {
        throw new ProviderRequestError(401, "禅道连接尚未配置。");
      }
      const baseUrl = credential.values.baseUrl;
      const token = credential.values.token;
      if (!baseUrl || !token) throw new ProviderRequestError(401, "禅道连接缺少 URL 或 Token。");
      return { baseUrl, token, fetcher, signal: executionContext.signal };
    },
  });
}

async function validateCredential(input, { fetcher, signal }) {
  const values = input && typeof input === "object" ? input.values || {} : {};
  const baseUrl = values.baseUrl;
  const token = values.token;
  if (!baseUrl || !token) throw new ProviderRequestError(401, "禅道连接缺少 URL 或 Token。");
  const guarded = createProviderFetch({
    fetch: fetcher,
    allowPrivateNetwork: isPrivateNetworkAccessAllowed,
  });
  await zentaoGet({ baseUrl, token, fetcher: guarded, signal }, "v2/projects", {
    browseType: "all", pageID: 1, recPerPage: 1,
  });
  return {};
}

export const provider = {
  definition: {
    service,
    displayName: "禅道",
    description: "禅道 21.7.9 只读 REST Provider（URL + 手动 Token）。",
    homepageUrl: "https://www.zentao.net",
    categories: ["项目管理"],
    authTypes: ["custom_credential"],
    auth: [{
      type: "custom_credential",
      label: "禅道 URL + Token",
      description: "填写禅道站点根地址与可访问 REST 的 Token。Token 只保存在本地加密存储中。",
      fields: [
        {
          key: "baseUrl", label: "禅道 URL", inputType: "text", required: true, secret: false,
          placeholder: "https://zentao.example.com/zentao",
          description: "站点根地址；安装在子目录时带子目录，末尾不要带 /api.php。",
        },
        {
          key: "token", label: "手动 Token", inputType: "password", required: true, secret: true,
          placeholder: "禅道 REST Token",
          description: "用于请求头 Token。不要使用账号密码；Token 过期后请更新。",
        },
      ],
      testAction: { actionName: "projects_list", input: {} },
    }],
    actions,
  },
  load: async () => ({
    executors: createExecutors(),
    credentialValidators: { customCredential: validateCredential },
  }),
};
