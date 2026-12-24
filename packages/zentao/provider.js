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

const listSpecs = [
  {
    name: "programs_list",
    description: "列出禅道项目集（21.7.9 v2 /programs，只读）。",
    title: "项目集列表",
    path: "v2/programs",
    responseKey: "programs",
    output: "项目集列表：programs 与分页 pager。",
    query: {
      status: { description: "项目集状态，默认 all。", default: "all" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "program_projects_list",
    description: "列出项目集下的项目（21.7.9 v2 /programs/{id}/projects，只读）。",
    title: "项目集项目列表",
    id: "项目集 ID。",
    path: (id) => `v2/programs/${encodeURIComponent(id)}/projects`,
    responseKey: "projects",
    output: "项目列表：projects 与分页 pager。",
    query: {
      browseType: { description: "浏览类型，默认 all。", default: "all" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "program_products_list",
    description: "列出项目集下的产品（21.7.9 v2 /programs/{id}/products，只读）。",
    title: "项目集产品列表",
    id: "项目集 ID。",
    path: (id) => `v2/programs/${encodeURIComponent(id)}/products`,
    responseKey: "products",
    output: "产品列表：products 与分页 pager。",
    query: {
      browseType: { description: "浏览类型，默认 all。", default: "all" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "products_list",
    description: "列出禅道产品（21.7.9 v2 /products，只读）。",
    title: "产品列表",
    path: "v2/products",
    responseKey: "products",
    output: "产品列表：products 与分页 pager。",
    query: {
      browseType: { description: "浏览类型，默认 all。", default: "all" },
      orderBy: { description: "排序字段（可选）。" },
      programID: { description: "按项目集 ID 过滤（可选）。" },
    },
  },
  {
    name: "product_stories_list",
    description: "列出产品下的需求（21.7.9 v2 /products/{id}/stories，只读）。",
    title: "产品需求列表",
    id: "产品 ID。",
    path: (id) => `v2/products/${encodeURIComponent(id)}/stories`,
    responseKey: "stories",
    output: "需求列表：stories 与分页 pager。",
    query: {
      browseType: { description: "需求浏览类型，默认 allstory。", default: "allstory" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "project_stories_list",
    description: "列出项目关联的需求（21.7.9 v2 /projects/{id}/stories，只读）。",
    title: "项目需求列表",
    id: "项目 ID。",
    path: (id) => `v2/projects/${encodeURIComponent(id)}/stories`,
    responseKey: "stories",
    output: "需求列表：stories 与分页 pager。",
    query: {
      browseType: { description: "需求浏览类型，默认 allstory。", default: "allstory" },
      productID: { description: "按产品 ID 过滤（可选）。" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "execution_stories_list",
    description: "列出执行关联的需求（21.7.9 v2 /executions/{id}/stories，只读）。",
    title: "执行需求列表",
    id: "执行 ID。",
    path: (id) => `v2/executions/${encodeURIComponent(id)}/stories`,
    responseKey: "stories",
    output: "需求列表：stories 与分页 pager。",
    query: {
      type: { description: "需求范围/筛选类型，默认 all。", default: "all" },
      storyType: { description: "需求层级，默认 story。", default: "story" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "product_epics_list",
    description: "列出产品下的业务需求（21.7.9 v2 /products/{id}/epics，只读）。",
    title: "产品业务需求列表",
    id: "产品 ID。",
    path: (id) => `v2/products/${encodeURIComponent(id)}/epics`,
    responseKey: "epics",
    output: "业务需求列表：epics 与分页 pager。",
    query: {
      browseType: { description: "浏览类型，默认 allstory。", default: "allstory" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "product_requirements_list",
    description: "列出产品下的用户需求（21.7.9 v2 /products/{id}/requirements，只读）。",
    title: "产品用户需求列表",
    id: "产品 ID。",
    path: (id) => `v2/products/${encodeURIComponent(id)}/requirements`,
    responseKey: "requirements",
    output: "用户需求列表：requirements 与分页 pager。",
    query: {
      browseType: { description: "浏览类型，默认 allstory。", default: "allstory" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "product_plans_list",
    description: "列出产品计划（21.7.9 v2 /products/{id}/productplans，只读）。",
    title: "产品计划列表",
    id: "产品 ID。",
    path: (id) => `v2/products/${encodeURIComponent(id)}/productplans`,
    responseKey: "productplans",
    output: "产品计划列表：productplans 与分页 pager。",
    query: {
      browseType: { description: "浏览类型，默认 all。", default: "all" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "product_releases_list",
    description: "列出产品发布（21.7.9 v2 /products/{id}/releases，只读）。",
    title: "产品发布列表",
    id: "产品 ID。",
    path: (id) => `v2/products/${encodeURIComponent(id)}/releases`,
    responseKey: "releases",
    output: "发布列表：releases 与分页 pager。",
    query: {
      type: { description: "发布状态筛选，默认 all。", default: "all" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "project_releases_list",
    description: "列出项目关联的发布（21.7.9 v2 /projects/{id}/releases，只读）。",
    title: "项目发布列表",
    id: "项目 ID。",
    path: (id) => `v2/projects/${encodeURIComponent(id)}/releases`,
    responseKey: "releases",
    output: "发布列表：releases 与分页 pager。",
    query: {
      type: { description: "发布状态筛选，默认 all。", default: "all" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "executions_list",
    description: "列出禅道执行（21.7.9 v2 /executions，只读）。",
    title: "执行列表",
    path: "v2/executions",
    responseKey: "executions",
    output: "执行列表：executions 与分页 pager。",
    query: {
      status: { description: "执行状态，默认 all。", default: "all" },
      productID: { description: "按产品 ID 过滤（可选）。" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "execution_builds_list",
    description: "列出执行下的版本（21.7.9 v2 /executions/{id}/builds，只读）。",
    title: "执行版本列表",
    id: "执行 ID。",
    path: (id) => `v2/executions/${encodeURIComponent(id)}/builds`,
    responseKey: "builds",
    output: "版本列表：builds 与分页 pager。",
    query: {
      type: { description: "版本筛选类型，默认 all。", default: "all" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "execution_bugs_list",
    description: "列出执行下的 Bug（21.7.9 v2 /executions/{id}/bugs，只读）。",
    title: "执行 Bug 列表",
    id: "执行 ID。",
    path: (id) => `v2/executions/${encodeURIComponent(id)}/bugs`,
    responseKey: "bugs",
    output: "Bug 列表：bugs 与分页 pager。",
    query: {
      type: { description: "Bug 筛选类型，默认 all。", default: "all" },
      productID: { description: "按产品 ID 过滤（可选）。" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "execution_testcases_list",
    description: "列出执行关联的测试用例（21.7.9 v2 /executions/{id}/testcases，只读）。",
    title: "执行测试用例列表",
    id: "执行 ID。",
    path: (id) => `v2/executions/${encodeURIComponent(id)}/testcases`,
    responseKey: "testcases",
    output: "测试用例列表：testcases 与分页 pager。",
    query: {
      type: { description: "用例筛选类型，默认 all。", default: "all" },
      productID: { description: "按产品 ID 过滤（可选）。" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "execution_testtasks_list",
    description: "列出执行下的测试单（21.7.9 v2 /executions/{id}/testtasks，只读）。",
    title: "执行测试单列表",
    id: "执行 ID。",
    path: (id) => `v2/executions/${encodeURIComponent(id)}/testtasks`,
    responseKey: "testtasks",
    output: "测试单列表：testtasks 与分页 pager。",
    query: {
      productID: { description: "按产品 ID 过滤（可选）。" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "execution_testreports_list",
    description: "列出执行下的测试报告（21.7.9 v2 /executions/{id}/testreports，只读）。",
    title: "执行测试报告列表",
    id: "执行 ID。",
    path: (id) => `v2/executions/${encodeURIComponent(id)}/testreports`,
    responseKey: "testreports",
    output: "测试报告列表：testreports 与分页 pager。",
    query: {
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "project_builds_list",
    description: "列出项目关联的版本（21.7.9 v2 /projects/{id}/builds，只读）。",
    title: "项目版本列表",
    id: "项目 ID。",
    path: (id) => `v2/projects/${encodeURIComponent(id)}/builds`,
    responseKey: "builds",
    output: "版本列表：builds 与分页 pager。",
    query: {
      type: { description: "版本筛选类型，默认 all。", default: "all" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "project_bugs_list",
    description: "列出项目关联的 Bug（21.7.9 v2 /projects/{id}/bugs，只读）。",
    title: "项目 Bug 列表",
    id: "项目 ID。",
    path: (id) => `v2/projects/${encodeURIComponent(id)}/bugs`,
    responseKey: "bugs",
    output: "Bug 列表：bugs 与分页 pager。",
    query: {
      type: { description: "Bug 筛选类型，默认 all。", default: "all" },
      productID: { description: "按产品 ID 过滤（可选）。" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "project_testcases_list",
    description: "列出项目关联的测试用例（21.7.9 v2 /projects/{id}/testcases，只读）。",
    title: "项目测试用例列表",
    id: "项目 ID。",
    path: (id) => `v2/projects/${encodeURIComponent(id)}/testcases`,
    responseKey: "testcases",
    output: "测试用例列表：testcases 与分页 pager。",
    query: {
      browseType: { description: "浏览类型，默认 all。", default: "all" },
      productID: { description: "按产品 ID 过滤（可选）。" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "project_testtasks_list",
    description: "列出项目关联的测试单（21.7.9 v2 /projects/{id}/testtasks，只读）。",
    title: "项目测试单列表",
    id: "项目 ID。",
    path: (id) => `v2/projects/${encodeURIComponent(id)}/testtasks`,
    responseKey: "testtasks",
    output: "测试单列表：testtasks 与分页 pager。",
    query: {
      productID: { description: "按产品 ID 过滤（可选）。" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "project_testreports_list",
    description: "列出项目关联的测试报告（21.7.9 v2 /projects/{id}/testreports，只读）。",
    title: "项目测试报告列表",
    id: "项目 ID。",
    path: (id) => `v2/projects/${encodeURIComponent(id)}/testreports`,
    responseKey: "testreports",
    output: "测试报告列表：testreports 与分页 pager。",
    query: {
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "product_bugs_list",
    description: "列出产品下的 Bug（21.7.9 v2 /products/{id}/bugs，只读）。",
    title: "产品 Bug 列表",
    id: "产品 ID。",
    path: (id) => `v2/products/${encodeURIComponent(id)}/bugs`,
    responseKey: "bugs",
    output: "Bug 列表：bugs 与分页 pager。",
    query: {
      browseType: { description: "Bug 浏览类型，默认 all。", default: "all" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "product_testcases_list",
    description: "列出产品下的测试用例（21.7.9 v2 /products/{id}/testcases，只读）。",
    title: "产品测试用例列表",
    id: "产品 ID。",
    path: (id) => `v2/products/${encodeURIComponent(id)}/testcases`,
    responseKey: "testcases",
    output: "测试用例列表：testcases 与分页 pager。",
    query: {
      browseType: { description: "浏览类型，默认 all。", default: "all" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "product_testtasks_list",
    description: "列出产品下的测试单（21.7.9 v2 /products/{id}/testtasks，只读）。",
    title: "产品测试单列表",
    id: "产品 ID。",
    path: (id) => `v2/products/${encodeURIComponent(id)}/testtasks`,
    responseKey: "testtasks",
    output: "测试单列表：testtasks 与分页 pager。",
    query: {
      type: { description: "测试单范围/状态筛选（可选，格式如 local,totalStatus）。" },
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "product_testreports_list",
    description: "列出产品下的测试报告（21.7.9 v2 /products/{id}/testreports，只读）。",
    title: "产品测试报告列表",
    id: "产品 ID。",
    path: (id) => `v2/products/${encodeURIComponent(id)}/testreports`,
    responseKey: "testreports",
    output: "测试报告列表：testreports 与分页 pager。",
    query: {
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "product_systems_list",
    description: "列出产品下的应用（21.7.9 v2 /products/{id}/systems，只读）。",
    title: "产品应用列表",
    id: "产品 ID。",
    path: (id) => `v2/products/${encodeURIComponent(id)}/systems`,
    responseKey: "systems",
    output: "应用列表：systems 与分页 pager。",
    query: {
      orderBy: { description: "排序字段（可选）。" },
    },
  },
  {
    name: "departments_list",
    description: "列出禅道部门（21.7.9 v2 /depts，只读，返回指定层级下的部门）。",
    title: "部门列表",
    id: "父部门 ID（可选，省略时返回最上层部门）。",
    requiredId: false,
    idKey: "id",
    idQuery: "deptID",
    path: "v2/depts",
    responseKey: "depts",
    outputKey: "departments",
    pager: false,
    output: "部门列表：departments。",
    query: {},
  },
];

const getSpecs = [
  {
    name: "program_get",
    description: "获取项目集详情（21.7.9 v2 /programs/{id}，只读）。",
    path: "v2/programs",
    responseKey: "program",
    output: "项目集对象 program。",
  },
  {
    name: "execution_basic_get",
    description: "获取执行基础详情（21.7.9 v2 /executions/{id}，只读；执行成员用 execution_get）。",
    path: "v2/executions",
    responseKey: "execution",
    output: "执行对象 execution。",
  },
  {
    name: "product_get",
    description: "获取产品详情（21.7.9 v2 /products/{id}，只读）。",
    path: "v2/products",
    responseKey: "product",
    output: "产品对象 product。",
  },
  {
    name: "story_get",
    description: "获取需求详情（21.7.9 v2 /stories/{id}，只读）。",
    path: "v2/stories",
    responseKey: "story",
    actions: true,
    output: "需求对象 story 与 actions 操作记录。",
  },
  {
    name: "epic_get",
    description: "获取业务需求详情（21.7.9 v2 /epics/{id}，只读）。",
    path: "v2/epics",
    responseKey: "epic",
    actions: true,
    output: "业务需求对象 epic 与 actions 操作记录。",
  },
  {
    name: "requirement_get",
    description: "获取用户需求详情（21.7.9 v2 /requirements/{id}，只读）。",
    path: "v2/requirements",
    responseKey: "requirement",
    actions: true,
    output: "用户需求对象 requirement 与 actions 操作记录。",
  },
  {
    name: "product_plan_get",
    description: "获取产品计划详情（21.7.9 v2 /productplans/{id}，只读）。",
    path: "v2/productplans",
    responseKey: "productplan",
    actions: true,
    output: "产品计划对象 productplan 与 actions 操作记录。",
  },
  {
    name: "release_get",
    description: "获取发布详情（21.7.9 v2 /releases/{id}，只读）。",
    path: "v2/releases",
    responseKey: "release",
    actions: true,
    output: "发布对象 release 与 actions 操作记录。",
  },
  {
    name: "build_get",
    description: "获取版本详情（21.7.9 v2 /builds/{id}，只读）。",
    path: "v2/builds",
    responseKey: "build",
    actions: true,
    output: "版本对象 build 与 actions 操作记录。",
  },
  {
    name: "bug_get",
    description: "获取 Bug 详情（21.7.9 v2 /bugs/{id}，只读）。",
    path: "v2/bugs",
    responseKey: "bug",
    actions: true,
    output: "Bug 对象 bug 与 actions 操作记录。",
  },
  {
    name: "testcase_get",
    description: "获取测试用例详情（21.7.9 v2 /testcases/{id}，只读）。",
    path: "v2/testcases",
    responseKey: "testcase",
    actions: true,
    output: "测试用例对象 testcase 与 actions 操作记录。",
  },
  {
    name: "testtask_get",
    description: "获取测试单详情（21.7.9 v2 /testtasks/{id}，只读）。",
    path: "v2/testtasks",
    responseKey: "testtask",
    actions: true,
    output: "测试单对象 testtask 与 actions 操作记录。",
  },
  {
    name: "testreport_get",
    description: "获取测试报告详情（21.7.9 v2 /testreports/{id}，只读）。",
    path: "v2/testreports",
    responseKey: "testreport",
    actions: true,
    output: "测试报告对象 testreport 与 actions 操作记录。",
  },
  {
    name: "system_get",
    description: "获取应用详情（21.7.9 v2 /systems/{id}，只读）。",
    path: "v2/systems",
    responseKey: "system",
    actions: true,
    output: "应用对象 system 与 actions 操作记录。",
  },
  {
    name: "user_get",
    description: "获取用户详情（21.7.9 v2 /users/{id}，只读，可能需要公司浏览权限）。",
    path: "v2/users",
    responseKey: "user",
    output: "用户对象 user（不含密码）。",
  },
];

function buildListAction(spec) {
  const properties = {};
  const required = [];
  if (spec.id) {
    const key = spec.idKey ?? "id";
    properties[key] = idInput(spec.id);
    if (spec.requiredId !== false) required.push(key);
  }
  for (const [key, filter] of Object.entries(spec.query || {})) {
    properties[key] = s.string(filter.description, filter.default !== undefined ? { default: filter.default } : {});
  }
  if (spec.pager !== false) {
    properties.recPerPage = s.integer("每页数量，默认 100。", { minimum: 1, maximum: 1000 });
    properties.pageID = s.integer("页码，从 1 开始，默认 1。", { minimum: 1 });
  }
  return defineProviderAction(service, {
    name: spec.name,
    description: spec.description,
    operationType: "read",
    inputSchema: s.object(`${spec.title}输入。`, properties, { required, additionalProperties: false }),
    outputSchema: rawOutput(spec.output),
  });
}

function buildGetAction(spec) {
  return defineProviderAction(service, {
    name: spec.name,
    description: spec.description,
    operationType: "read",
    inputSchema: s.object("资源详情输入。", { id: idInput("资源 ID。") }, { required: ["id"], additionalProperties: false }),
    outputSchema: rawOutput(spec.output),
  });
}

export const actions = [
  projectsList, projectGet, projectExecutionsList, executionTasksList, taskGet,
  usersList, projectTeamWorkhour, executionGet, taskDetail, taskEffortList,
  ...listSpecs.map(buildListAction),
  ...getSpecs.map(buildGetAction),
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

const generatedHandlers = {};

for (const spec of listSpecs) {
  generatedHandlers[spec.name] = async (input, context) => {
    const data = objectInput(input);
    const idKey = spec.idKey ?? "id";
    const dataId = data[idKey];
    const path = typeof spec.path === "function" ? spec.path(dataId) : spec.path;
    const query = {};
    for (const [key, filter] of Object.entries(spec.query || {})) {
      const value = data[key] ?? filter.default;
      if (value !== undefined && value !== null && value !== "") query[key] = value;
    }
    if (spec.idQuery && dataId !== undefined && dataId !== null && dataId !== "") query[spec.idQuery] = dataId;
    if (spec.pager !== false) {
      query.pageID = data.pageID ?? 1;
      query.recPerPage = data.recPerPage ?? 100;
    }
    const body = await zentaoGet(context, path, query);
    const value = body[spec.responseKey];
    if (spec.pager === false) {
      return { [spec.outputKey ?? spec.responseKey]: Array.isArray(value) ? value : [] };
    }
    return { [spec.responseKey]: Array.isArray(value) ? value : [], pager: body.pager ?? null };
  };
}

for (const spec of getSpecs) {
  generatedHandlers[spec.name] = async (input, context) => {
    const data = objectInput(input);
    const body = await zentaoGet(context, `${spec.path}/${encodeURIComponent(String(data.id))}`);
    const result = { [spec.responseKey]: body[spec.responseKey] ?? null };
    if (spec.actions) result.actions = Array.isArray(body.actions) ? body.actions : [];
    return result;
  };
}

export function createExecutors() {
  return defineProviderExecutors({
    service,
    handlers: { ...handlers, ...generatedHandlers },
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
