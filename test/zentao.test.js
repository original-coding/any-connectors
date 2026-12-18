import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { loadConfig } from "../src/config.js";
import { adminJson, makeApp, installPath, lanAddress, saveConnection } from "./helpers.js";

async function fakeZentao() {
  const address = lanAddress();
  if (!address) return undefined;
  const calls = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    calls.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), token: req.headers.token });
    const send = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.headers.token !== "valid-zentao-token") return send(401, { status: "error", message: "Not allowed" });
    if (url.pathname === "/api.php/v2/projects") {
      return send(200, { status: "success", projects: [{ id: "101", name: "示例项目 A", status: "doing" }], pager: { pageID: 1, recTotal: 1, recPerPage: 100, pageTotal: 1 } });
    }
    if (url.pathname === "/api.php/v2/projects/101") return send(200, { status: "success", project: { id: "101", name: "示例项目 A", budget: "100000" } });
    if (url.pathname === "/api.php/v2/projects/404") return send(404, { status: "fail", message: "not found" });
    if (url.pathname === "/api.php/v2/projects/500") return send(500, { status: "fail", message: "boom" });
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
    return send(404, { status: "fail", message: "not found" });
  });
  await new Promise((resolve) => server.listen(0, address, resolve));
  const port = server.address().port;
  return {
    baseUrl: `http://${address}:${port}`,
    calls,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const expectedActions = [
  "project_executions_list", "project_get", "projects_list", "task_detail", "task_effort_list",
  "task_get", "execution_get", "execution_tasks_list", "users_list", "project_team_workhour",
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
    assert.equal(detail.data.authMethods[0].fields.find((field) => field.key === "token").secret, true);
    assert.equal(detail.data.credentialValidation, true);
    assert.equal(detail.data.homepageUrl, "https://www.zentao.net");
    assert.match(detail.data.package.providerReference, /OpenConnector-compatible custom Provider/);
    assert.match(detail.data.package.providerReference, /read-only 10 actions/);
    assert.match(detail.data.package.providerReference, /URL \+ manual Token/);

    const saved = await saveConnection(ctx.request, "zentao", {
      authType: "custom_credential",
      values: { baseUrl: fake.baseUrl, token: "valid-zentao-token" },
    });
    assert.equal(saved.status, 200);
    const savedText = await saved.text();
    assert.equal(savedText.includes("valid-zentao-token"), false);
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
    ];
    for (const [name, input] of actions) {
      const result = await ctx.json("/v1/actions/zentao." + name, { method: "POST", body: { input } });
      assert.equal(result.response.status, 200, `${name} should execute`);
      assert.equal(result.data.success, true);
      assert.equal(JSON.stringify(result.data).includes("valid-zentao-token"), false);
    }
    const effort = await ctx.json("/v1/actions/zentao.task_effort_list", { method: "POST", body: { input: { id: "3001" } } });
    assert.equal(effort.data.data.effort["501"].consumed, 4);
    assert.equal(fake.calls.some((call) => call.path === "/api.php/v2/executions/task" && call.query.executionID === "201"), true);

    const badToken = await saveConnection(ctx.request, "zentao", {
      authType: "custom_credential",
      values: { baseUrl: fake.baseUrl, token: "wrong-secret-token" },
    });
    assert.equal(badToken.status, 400);
    const badData = JSON.parse(await badToken.text());
    assert.equal(badData.error.code, "credential_verification_failed");
    const badText = JSON.stringify(badData);
    assert.equal(badText.includes("wrong-secret-token"), false);
    assert.equal(badText.includes("valid-zentao-token"), false);

    const stillStored = (await adminJson(ctx.app, "/api/connections")).find((entry) => entry.service === "zentao");
    assert.equal(stillStored?.id, storedConnection.id, "校验失败不应替换已有连接");
    assert.equal(stillStored.configured, true);

    const preserved = await ctx.json("/v1/actions/zentao.project_get", { method: "POST", body: { input: { id: "101" } } });
    assert.equal(preserved.response.status, 200);
    const logs = await ctx.json("/api/logs");
    const logsText = JSON.stringify(logs.data);
    assert.equal(logsText.includes("valid-zentao-token"), false);
    assert.equal(logsText.includes("wrong-secret-token"), false);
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
      values: { baseUrl: fake.baseUrl, token: "valid-zentao-token" },
    });
    assert.equal(rejected.status, 400);
    const text = await rejected.text();
    assert.equal(text.includes("valid-zentao-token"), false);
  } finally { await ctx.cleanup(); await fake.close(); }
});

test("禅道 Provider 错误：404/500 为脱敏失败", async (t) => {
  const fake = await fakeZentao();
  if (!fake) { t.skip("没有可用于假 REST 服务的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp();
  try {
    await installPath(ctx.app, ctx.request, "packages/zentao");
    await saveConnection(ctx.request, "zentao", { authType: "custom_credential", values: { baseUrl: fake.baseUrl, token: "valid-zentao-token" } });
    const missing = await ctx.json("/v1/actions/zentao.project_get", { method: "POST", body: { input: { id: "404" } } });
    assert.equal(missing.response.status, 404);
    assert.equal(missing.data.success, false);
    const server = await ctx.json("/v1/actions/zentao.project_get", { method: "POST", body: { input: { id: "500" } } });
    assert.equal(server.response.status, 500);
    assert.equal(server.data.success, false);
    assert.equal(JSON.stringify(server.data).includes("boom"), false);
  } finally { await ctx.cleanup(); await fake.close(); }
});
