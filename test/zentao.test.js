import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { loadConfig } from "../src/config.js";
import { adminJson, makeApp, installPath, lanAddress, saveConnection } from "./helpers.js";

async function fakeZentao() {
  const address = lanAddress();
  if (!address) return undefined;
  const calls = [];
  let activeToken = null;
  const account = "acct_a";
  const password = "secret-zentao-password";
  const pager = { pageID: 1, recTotal: 1, recPerPage: 100, pageTotal: 1 };
  const listFixtures = {
    "/api.php/v2/programs": { status: "success", programs: [{ id: "1", name: "示例项目集" }], pager },
    "/api.php/v2/programs/1/projects": { status: "success", projects: [{ id: "101", name: "示例项目 A" }], pager },
    "/api.php/v2/programs/1/products": { status: "success", products: [{ id: "11", name: "示例产品" }], pager },
    "/api.php/v2/products": { status: "success", products: [{ id: "11", name: "示例产品" }], pager },
    "/api.php/v2/products/101/stories": { status: "success", stories: [{ id: "3001", title: "示例需求" }], pager },
    "/api.php/v2/projects/101/stories": { status: "success", stories: [{ id: "3001", title: "示例需求" }], pager },
    "/api.php/v2/executions/201/stories": { status: "success", stories: [{ id: "3001", title: "示例需求" }], pager },
    "/api.php/v2/products/101/epics": { status: "success", epics: [{ id: "4001", title: "示例业务需求" }], pager },
    "/api.php/v2/products/101/requirements": { status: "success", requirements: [{ id: "4002", title: "示例用户需求" }], pager },
    "/api.php/v2/products/101/productplans": { status: "success", productplans: [{ id: "401", title: "示例计划" }], pager },
    "/api.php/v2/products/101/releases": { status: "success", releases: [{ id: "501", name: "示例发布" }], pager },
    "/api.php/v2/projects/101/releases": { status: "success", releases: [{ id: "501", name: "示例发布" }], pager },
    "/api.php/v2/executions": { status: "success", executions: [{ id: "201", name: "示例迭代 1" }], pager },
    "/api.php/v2/executions/201/builds": { status: "success", builds: [{ id: "601", name: "示例版本" }], pager },
    "/api.php/v2/executions/201/bugs": { status: "success", bugs: [{ id: "701", title: "示例 Bug" }], pager },
    "/api.php/v2/executions/201/testcases": { status: "success", testcases: [{ id: "801", title: "示例用例" }], pager },
    "/api.php/v2/executions/201/testtasks": { status: "success", testtasks: [{ id: "901", name: "示例测试单" }], pager },
    "/api.php/v2/executions/201/testreports": { status: "success", testreports: [{ id: "1001", title: "示例报告" }], pager },
    "/api.php/v2/projects/101/builds": { status: "success", builds: [{ id: "601", name: "示例版本" }], pager },
    "/api.php/v2/projects/101/bugs": { status: "success", bugs: [{ id: "701", title: "示例 Bug" }], pager },
    "/api.php/v2/projects/101/testcases": { status: "success", testcases: [{ id: "801", title: "示例用例" }], pager },
    "/api.php/v2/projects/101/testtasks": { status: "success", testtasks: [{ id: "901", name: "示例测试单" }], pager },
    "/api.php/v2/projects/101/testreports": { status: "success", testreports: [{ id: "1001", title: "示例报告" }], pager },
    "/api.php/v2/products/101/bugs": { status: "success", bugs: [{ id: "701", title: "示例 Bug" }], pager },
    "/api.php/v2/products/101/testcases": { status: "success", testcases: [{ id: "801", title: "示例用例" }], pager },
    "/api.php/v2/products/101/testtasks": { status: "success", testtasks: [{ id: "901", name: "示例测试单" }], pager },
    "/api.php/v2/products/101/testreports": { status: "success", testreports: [{ id: "1001", title: "示例报告" }], pager },
    "/api.php/v2/products/101/systems": { status: "success", systems: [{ id: "1101", name: "示例应用" }], pager },
    "/api.php/v2/depts": { status: "success", depts: [{ id: "1", name: "示例部门" }] },
  };
  const detailFixtures = {
    "/api.php/v2/programs/1": { status: "success", program: { id: "1", name: "示例项目集" } },
    "/api.php/v2/products/101": { status: "success", product: { id: "101", name: "示例产品" } },
    "/api.php/v2/executions/201": { status: "success", execution: { id: "201", name: "示例迭代 1" } },
    "/api.php/v2/stories/3001": { status: "success", story: { id: "3001", title: "示例需求" }, actions: [{ id: "1" }] },
    "/api.php/v2/epics/3001": { status: "success", epic: { id: "3001", title: "示例业务需求" }, actions: [{ id: "1" }] },
    "/api.php/v2/requirements/3001": { status: "success", requirement: { id: "3001", title: "示例用户需求" }, actions: [{ id: "1" }] },
    "/api.php/v2/productplans/401": { status: "success", productplan: { id: "401", title: "示例计划" }, actions: [{ id: "1" }] },
    "/api.php/v2/releases/501": { status: "success", release: { id: "501", name: "示例发布" }, actions: [{ id: "1" }] },
    "/api.php/v2/builds/601": { status: "success", build: { id: "601", name: "示例版本" }, actions: [{ id: "1" }] },
    "/api.php/v2/bugs/701": { status: "success", bug: { id: "701", title: "示例 Bug" }, actions: [{ id: "1" }] },
    "/api.php/v2/testcases/801": { status: "success", testcase: { id: "801", title: "示例用例" }, actions: [{ id: "1" }] },
    "/api.php/v2/testtasks/901": { status: "success", testtask: { id: "901", name: "示例测试单" }, actions: [{ id: "1" }] },
    "/api.php/v2/testreports/1001": { status: "success", testreport: { id: "1001", title: "示例报告" }, actions: [{ id: "1" }] },
    "/api.php/v2/systems/1101": { status: "success", system: { id: "1101", name: "示例应用" }, actions: [{ id: "1" }] },
    "/api.php/v2/users/11": { status: "success", user: { id: "11", account: "acct_a", realname: "示例成员A" } },
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString("utf8");
    let requestBody;
    try { requestBody = text ? JSON.parse(text) : {}; } catch { requestBody = {}; }
    calls.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), token: req.headers.token });
    const send = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/api.php/v1/tokens" && req.method === "POST") {
      if (requestBody.account !== account || requestBody.password !== password) {
        return send(400, { error: "login failed" });
      }
      activeToken = `valid-zentao-token-${calls.length}`;
      return send(201, { token: activeToken });
    }
    if (req.headers.token !== activeToken) return send(401, { status: "error", message: "Not allowed" });
    if (url.pathname === "/api.php/v2/projects") {
      return send(200, { status: "success", projects: [{ id: "101", name: "示例项目 A", status: "doing" }], pager: { pageID: 1, recTotal: 1, recPerPage: 100, pageTotal: 1 } });
    }
    if (url.pathname === "/api.php/v2/projects/101") return send(200, { status: "success", project: { id: "101", name: "示例项目 A", budget: "100000" } });
    if (url.pathname === "/api.php/v2/projects/404") return send(404, { status: "fail", message: "not found" });
    if (url.pathname === "/api.php/v2/projects/500") return send(500, { status: "fail", message: "boom" });
    if (url.pathname === "/api.php/v2/projects/302") {
      res.writeHead(302, { location: "/index.php?m=my&f=changePassword&t=json", "content-type": "application/json" });
      res.end(JSON.stringify({ status: "success" }));
      return;
    }
    if (url.pathname === "/api.php/v2/projects/101/executions") {
      return send(200, { status: "success", executions: [{ id: "201", project: "101", name: "示例迭代 1" }], pager: { pageID: 1, recTotal: 1, recPerPage: 100, pageTotal: 1 } });
    }
    if (url.pathname === "/api.php/v2/executions/task") {
      return send(200, { status: "success", tasks: [{ id: "3001", project: "101", execution: "201", name: "示例任务" }], pager: { pageID: 1, recTotal: 1, recPerPage: 100, pageTotal: 1 } });
    }
    if (url.pathname === "/api.php/v2/tasks/3001") return send(200, { status: "success", task: { id: "3001", name: "示例任务" }, actions: [{ id: "1" }] });
    if (url.pathname === "/api.php/v2/users") {
      return send(200, { status: "success", users: [{ id: "11", account: "acct_a", realname: "示例成员A" }], pager: { pageID: 1, recTotal: 1, recPerPage: 100, pageTotal: 1 } });
    }
    if (url.pathname === "/api.php/v1/projects/101") {
      return send(200, { id: "101", name: "示例项目 A", teams: { acct_a: { account: "acct_a", role: "dev" } }, workhour: { totalHours: 160, totalEstimate: 40 } });
    }
    if (url.pathname === "/api.php/v1/executions/201") {
      return send(200, { id: "201", project: "101", teamMembers: [{ account: "acct_a", realname: "示例成员A" }], totalEstimate: 40 });
    }
    if (url.pathname === "/api.php/v1/tasks/3001") return send(200, { id: "3001", mode: "single", team: false, assignedTo: { account: "acct_a" } });
    if (url.pathname === "/api.php/v1/tasks/3001/estimate") {
      return send(200, { effort: { 501: { id: "501", objectID: "3001", account: "acct_a", date: "2026-01-08", consumed: 4 } } });
    }
    if (listFixtures[url.pathname]) return send(200, listFixtures[url.pathname]);
    if (detailFixtures[url.pathname]) return send(200, detailFixtures[url.pathname]);
    return send(404, { status: "fail", message: "not found" });
  });
  await new Promise((resolve) => server.listen(0, address, resolve));
  const port = server.address().port;
  return {
    baseUrl: `http://${address}:${port}`,
    account,
    password,
    calls,
    get token() { return activeToken; },
    invalidateToken() { activeToken = "invalidated"; },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const expectedActions = [
  "project_executions_list", "project_get", "projects_list", "task_detail", "task_effort_list",
  "task_get", "execution_get", "execution_tasks_list", "users_list", "project_team_workhour",
  "programs_list", "program_projects_list", "program_products_list", "products_list",
  "product_stories_list", "project_stories_list", "execution_stories_list", "product_epics_list",
  "product_requirements_list", "product_plans_list", "product_releases_list", "project_releases_list",
  "executions_list", "execution_builds_list", "execution_bugs_list", "execution_testcases_list",
  "execution_testtasks_list", "execution_testreports_list", "project_builds_list", "project_bugs_list",
  "project_testcases_list", "project_testtasks_list", "project_testreports_list", "product_bugs_list",
  "product_testcases_list", "product_testtasks_list", "product_testreports_list", "product_systems_list",
  "departments_list", "program_get", "product_get", "execution_basic_get", "story_get", "epic_get", "requirement_get",
  "product_plan_get", "release_get", "build_get", "bug_get", "testcase_get", "testtask_get",
  "testreport_get", "system_get", "user_get",
];

test("禅道 Provider 包：只读动作集合、假 REST、凭据不回显", async (t) => {
  const fake = await fakeZentao();
  if (!fake) { t.skip("没有可用于假 REST 服务的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp();
  try {
    await installPath(ctx.app, ctx.request, "packages/zentao");
    const detail = await ctx.json("/api/connectors/zentao");
    assert.equal(detail.response.status, 200);
    assert.equal(detail.data.service, "zentao");
    assert.deepEqual(detail.data.actions.map((action) => action.name).sort(), expectedActions.sort());
    assert.equal(detail.data.actions.every((action) => action.operationType === "read"), true);
    assert.equal(detail.data.authMethods[0].fields.find((field) => field.key === "password").secret, true);
    assert.equal(detail.data.authMethods[0].fields.some((field) => field.key === "token"), false);
    assert.equal(detail.data.credentialValidation, true);
    assert.equal(detail.data.homepageUrl, "https://www.zentao.net");
    assert.match(detail.data.package.providerReference, /OpenConnector-compatible custom Provider/);
    assert.match(detail.data.package.providerReference, /read-only 54 actions/);
    assert.match(detail.data.package.providerReference, /URL \+ account\/password/);
    assert.match(detail.data.package.providerReference, /auto-login/);

    const saved = await saveConnection(ctx.request, "zentao", {
      authType: "custom_credential",
      values: { baseUrl: fake.baseUrl, account: fake.account, password: fake.password },
    });
    assert.equal(saved.status, 200);
    const savedText = await saved.text();
    const firstToken = fake.token;
    assert.ok(firstToken);
    assert.equal(savedText.includes(fake.password), false);
    assert.equal(savedText.includes(firstToken), false);
    const storedConnection = (await adminJson(ctx.app, "/api/connections")).find((entry) => entry.service === "zentao");
    assert.equal(storedConnection?.configured, true);

    const actions = [
      ["projects_list", {}],
      ["project_get", { id: "101" }],
      ["project_executions_list", { id: "101" }],
      ["execution_tasks_list", { executionID: "201" }],
      ["task_get", { id: "3001" }],
      ["users_list", {}],
      ["project_team_workhour", { id: "101" }],
      ["execution_get", { id: "201" }],
      ["task_detail", { id: "3001" }],
      ["task_effort_list", { id: "3001" }],
      ["programs_list", {}],
      ["program_projects_list", { id: "1" }],
      ["program_products_list", { id: "1" }],
      ["products_list", {}],
      ["product_stories_list", { id: "101" }],
      ["project_stories_list", { id: "101" }],
      ["execution_stories_list", { id: "201" }],
      ["product_epics_list", { id: "101" }],
      ["product_requirements_list", { id: "101" }],
      ["product_plans_list", { id: "101" }],
      ["product_releases_list", { id: "101" }],
      ["project_releases_list", { id: "101" }],
      ["executions_list", {}],
      ["execution_builds_list", { id: "201" }],
      ["execution_bugs_list", { id: "201" }],
      ["execution_testcases_list", { id: "201" }],
      ["execution_testtasks_list", { id: "201" }],
      ["execution_testreports_list", { id: "201" }],
      ["project_builds_list", { id: "101" }],
      ["project_bugs_list", { id: "101" }],
      ["project_testcases_list", { id: "101" }],
      ["project_testtasks_list", { id: "101" }],
      ["project_testreports_list", { id: "101" }],
      ["product_bugs_list", { id: "101" }],
      ["product_testcases_list", { id: "101" }],
      ["product_testtasks_list", { id: "101" }],
      ["product_testreports_list", { id: "101" }],
      ["product_systems_list", { id: "101" }],
      ["departments_list", {}],
      ["program_get", { id: "1" }],
      ["product_get", { id: "101" }],
      ["execution_basic_get", { id: "201" }],
      ["story_get", { id: "3001" }],
      ["epic_get", { id: "3001" }],
      ["requirement_get", { id: "3001" }],
      ["product_plan_get", { id: "401" }],
      ["release_get", { id: "501" }],
      ["build_get", { id: "601" }],
      ["bug_get", { id: "701" }],
      ["testcase_get", { id: "801" }],
      ["testtask_get", { id: "901" }],
      ["testreport_get", { id: "1001" }],
      ["system_get", { id: "1101" }],
      ["user_get", { id: "11" }],
    ];
    for (const [name, input] of actions) {
      const result = await ctx.json("/v1/actions/zentao." + name, { method: "POST", body: { input } });
      assert.equal(result.response.status, 200, `${name} should execute`);
      assert.equal(result.data.success, true);
      assert.equal(JSON.stringify(result.data).includes(firstToken), false);
      assert.equal(JSON.stringify(result.data).includes(fake.password), false);
    }
    const effort = await ctx.json("/v1/actions/zentao.task_effort_list", { method: "POST", body: { input: { id: "3001" } } });
    assert.equal(effort.data.data.effort["501"].consumed, 4);
    assert.equal(fake.calls.some((call) => call.path === "/api.php/v2/executions/task" && call.query.executionID === "201"), true);
    assert.equal(fake.calls.filter((call) => call.path === "/api.php/v1/tokens").length, 1);

    const stories = await ctx.json("/v1/actions/zentao.product_stories_list", { method: "POST", body: { input: { id: "101" } } });
    assert.equal(stories.data.data.stories[0].id, "3001");
    assert.equal(stories.data.data.pager.recTotal, 1);
    assert.equal(fake.calls.some((call) => call.path === "/api.php/v2/products/101/stories" && call.query.browseType === "allstory"), true);
    const bug = await ctx.json("/v1/actions/zentao.bug_get", { method: "POST", body: { input: { id: "701" } } });
    assert.equal(bug.data.data.bug.title, "示例 Bug");
    assert.equal(bug.data.data.actions.length, 1);
    const departments = await ctx.json("/v1/actions/zentao.departments_list", { method: "POST", body: { input: {} } });
    assert.equal(departments.data.data.departments[0].id, "1");
    assert.equal("pager" in departments.data.data, false);
    const executions = await ctx.json("/v1/actions/zentao.executions_list", { method: "POST", body: { input: {} } });
    assert.equal(executions.data.data.executions[0].id, "201");
    assert.equal(fake.calls.some((call) => call.path === "/api.php/v2/executions" && call.query.status === "all"), true);

    fake.invalidateToken();
    const refreshed = await ctx.json("/v1/actions/zentao.projects_list", { method: "POST", body: { input: {} } });
    assert.equal(refreshed.response.status, 200);
    assert.equal(refreshed.data.success, true);
    assert.equal(fake.calls.filter((call) => call.path === "/api.php/v1/tokens").length, 2);
    const refreshedToken = fake.token;
    assert.notEqual(refreshedToken, firstToken);

    const badPassword = "wrong-secret-password";
    const badToken = await saveConnection(ctx.request, "zentao", {
      authType: "custom_credential",
      values: { baseUrl: fake.baseUrl, account: fake.account, password: badPassword },
    });
    assert.equal(badToken.status, 400);
    const badData = JSON.parse(await badToken.text());
    assert.equal(badData.error.code, "credential_verification_failed");
    const badText = JSON.stringify(badData);
    assert.equal(badText.includes(badPassword), false);
    assert.equal(badText.includes(fake.password), false);
    assert.equal(badText.includes(firstToken), false);
    assert.equal(badText.includes(refreshedToken), false);

    const stillStored = (await adminJson(ctx.app, "/api/connections")).find((entry) => entry.service === "zentao");
    assert.equal(stillStored?.id, storedConnection.id, "校验失败不应替换已有连接");
    assert.equal(stillStored.configured, true);

    const preserved = await ctx.json("/v1/actions/zentao.project_get", { method: "POST", body: { input: { id: "101" } } });
    assert.equal(preserved.response.status, 200);
    const logs = await ctx.json("/api/logs");
    const logsText = JSON.stringify(logs.data);
    assert.equal(logsText.includes(fake.password), false);
    assert.equal(logsText.includes(badPassword), false);
    assert.equal(logsText.includes(firstToken), false);
    assert.equal(logsText.includes(refreshedToken), false);
  } finally { await ctx.cleanup(); await fake.close(); }
});

test("Provider 网络默认允许内网；OpenConnector 环境变量显式关闭时拒绝", async (t) => {
  const defaults = loadConfig({});
  assert.equal(defaults.allowPrivateNetwork, true);
  const disabled = loadConfig({ OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK: "false" });
  assert.equal(disabled.allowPrivateNetwork, false);

  const fake = await fakeZentao();
  if (!fake) { t.skip("没有可用于假 REST 服务的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp({ allowPrivateNetwork: false });
  try {
    await installPath(ctx.app, ctx.request, "packages/zentao");
    const rejected = await saveConnection(ctx.request, "zentao", {
      authType: "custom_credential",
      values: { baseUrl: fake.baseUrl, account: fake.account, password: fake.password },
    });
    assert.equal(rejected.status, 400);
    const text = await rejected.text();
    assert.equal(text.includes(fake.password), false);
  } finally { await ctx.cleanup(); await fake.close(); }
});

test("禅道 Provider 错误：404/500/302 为脱敏失败", async (t) => {
  const fake = await fakeZentao();
  if (!fake) { t.skip("没有可用于假 REST 服务的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp();
  try {
    await installPath(ctx.app, ctx.request, "packages/zentao");
    await saveConnection(ctx.request, "zentao", { authType: "custom_credential", values: { baseUrl: fake.baseUrl, account: fake.account, password: fake.password } });
    const missing = await ctx.json("/v1/actions/zentao.project_get", { method: "POST", body: { input: { id: "404" } } });
    assert.equal(missing.response.status, 404);
    assert.equal(missing.data.success, false);
    const server = await ctx.json("/v1/actions/zentao.project_get", { method: "POST", body: { input: { id: "500" } } });
    assert.equal(server.response.status, 500);
    assert.equal(server.data.success, false);
    assert.equal(JSON.stringify(server.data).includes("boom"), false);
    const redirected = await ctx.json("/v1/actions/zentao.project_get", { method: "POST", body: { input: { id: "302" } } });
    assert.equal(redirected.response.status, 500);
    assert.equal(redirected.data.success, false);
    assert.equal(JSON.stringify(redirected.data).includes("changePassword"), false);
  } finally { await ctx.cleanup(); await fake.close(); }
});
