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

function normalizeAccount(value) {
  return typeof value === "string" ? value.trim() : "";
}

function cacheKey(context) {
  return `${normalizeBaseUrl(context.baseUrl)}\n${normalizeAccount(context.account)}`;
}

function normalizeFetchError(error, message) {
  if (error?.name === "AbortError") return error;
  if (error instanceof ProviderRequestError && error.status < 500) return error;
  return new ProviderRequestError(502, message, { cause: "network" });
}

async function readJson(response) {
  const text = await response.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch { return undefined; }
}

const tokenCache = new Map();

async function zentaoLogin(context) {
  const baseUrl = normalizeBaseUrl(context.baseUrl);
  const account = normalizeAccount(context.account);
  const password = context.password;
  if (!account || typeof password !== "string" || !password) {
    throw new ProviderRequestError(401, "禅道连接缺少 URL、账号或密码。");
  }

  let response;
  try {
    response = await context.fetcher(new URL(`${baseUrl}/api.php/v1/tokens`), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ account, password }),
      redirect: "manual",
      signal: context.signal,
    });
  } catch (error) {
    throw normalizeFetchError(error, "禅道登录请求失败。");
  }
  if (response.status >= 300 && response.status < 400) {
    await response.text().catch(() => "");
    throw new ProviderRequestError(401, "禅道登录返回了重定向，请检查 URL 与账号状态。");
  }

  const body = await readJson(response);
  if (!response.ok) throw new ProviderRequestError(401, "禅道认证失败，请检查 URL、账号或密码。");
  if (!body || typeof body.token !== "string" || !body.token) {
    throw new ProviderRequestError(502, "禅道登录返回了无法解析的结果。");
  }
  tokenCache.set(cacheKey(context), body.token);
  return body.token;
}

async function zentaoRequest(context, path, query, token) {
  const url = new URL(`${normalizeBaseUrl(context.baseUrl)}/api.php/${path}`);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  try {
    return await context.fetcher(url, {
      method: "GET",
      headers: { Token: token, Accept: "application/json" },
      redirect: "manual",
      signal: context.signal,
    });
  } catch (error) {
    throw normalizeFetchError(error, "禅道请求失败。");
  }
}

async function handleResponse(response) {
  if (response.status >= 300 && response.status < 400) {
    await response.text().catch(() => "");
    throw new ProviderRequestError(502, "禅道返回了重定向，请检查账号状态（如强制修改密码）与 URL。");
  }

  const body = await readJson(response);
  if (!response.ok) {
    const message = response.status === 401
      ? "禅道认证失败，请检查 URL、账号或密码。"
      : response.status === 403
        ? "禅道认证失败或账号无权限。"
        : response.status === 404
          ? "禅道资源不存在。"
          : response.status >= 500
            ? `禅道服务错误 (${response.status})。`
            : `禅道请求失败 (${response.status})。`;
    throw new ProviderRequestError(response.status, message);
  }
  if (body === undefined) throw new ProviderRequestError(502, "禅道返回了无法解析的 JSON。");
  if (body?.status === "failed") throw new ProviderRequestError(401, "禅道认证失败，请检查 URL、账号或密码。");
  if (body?.status === "fail" || body?.status === "error" || body?.error) {
    throw new ProviderRequestError(502, "禅道返回业务错误。");
  }
  return body;
}

async function zentaoGet(context, path, query) {
  const key = cacheKey(context);
  let token = tokenCache.get(key);
  if (!token) token = await zentaoLogin(context);

  let response = await zentaoRequest(context, path, query, token);
  if (response.status === 401) {
    await response.text().catch(() => "");
    tokenCache.delete(key);
    token = await zentaoLogin(context);
    response = await zentaoRequest(context, path, query, token);
  }
  return handleResponse(response);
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
      const rawBaseUrl = credential.values.baseUrl;
      const account = normalizeAccount(credential.values.account);
      const password = credential.values.password;
      if (!rawBaseUrl || !account || typeof password !== "string" || !password) {
        throw new ProviderRequestError(401, "禅道连接缺少 URL、账号或密码。");
      }
      return {
        baseUrl: normalizeBaseUrl(rawBaseUrl),
        account,
        password,
        fetcher,
        signal: executionContext.signal,
      };
    },
  });
}

async function validateCredential(input, { fetcher, signal }) {
  const values = input && typeof input === "object" ? input.values || {} : {};
  const rawBaseUrl = values.baseUrl;
  const account = normalizeAccount(values.account);
  const password = values.password;
  if (!rawBaseUrl || !account || typeof password !== "string" || !password) {
    throw new ProviderRequestError(401, "禅道连接缺少 URL、账号或密码。");
  }
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  const guarded = createProviderFetch({
    fetch: fetcher,
    allowPrivateNetwork: isPrivateNetworkAccessAllowed,
  });
  const context = { baseUrl, account, password, fetcher: guarded, signal };
  await zentaoLogin(context);
  await zentaoGet(context, "v2/projects", {
    browseType: "all", pageID: 1, recPerPage: 1,
  });
  return {};
}

export const provider = {
  definition: {
    service,
    displayName: "禅道",
    description: "禅道 21.7.9 只读 REST Provider（URL + 账号密码，自动登录）。",
    homepageUrl: "https://www.zentao.net",
    categories: ["项目管理"],
    authTypes: ["custom_credential"],
    auth: [{
      type: "custom_credential",
      label: "禅道 URL + 账号密码",
      description: "填写禅道站点根地址与只读账号密码。Provider 通过 /api.php/v1/tokens 换取 session Token 并在过期时自动重登；凭据只保存在本地加密存储中。",
      fields: [
        {
          key: "baseUrl", label: "禅道 URL", inputType: "text", required: true, secret: false,
          placeholder: "https://zentao.example.com/zentao",
          description: "站点根地址；安装在子目录时带子目录，末尾不要带 /api.php。",
        },
        {
          key: "account", label: "禅道账号", inputType: "text", required: true, secret: false,
          placeholder: "readonly_bot",
          description: "用于登录换 Token 的禅道账号；建议使用只读权限账号。",
        },
        {
          key: "password", label: "禅道密码", inputType: "password", required: true, secret: true,
          placeholder: "禅道账号密码",
          description: "仅用于登录换 Token；不会回显或写入日志。",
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
