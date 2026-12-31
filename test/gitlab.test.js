import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { adminJson, connectMcpClient, installBundled, lanAddress, makeApp, mountApp, saveConnection } from "./helpers.js";

const TOKEN = "glpat-fake-gitlab-token-0123456789";
const WRONG_TOKEN = "glpat-wrong-gitlab-token-9876543210";

async function fakeGitlab() {
  const address = lanAddress();
  if (!address) return undefined;
  const calls = [];
  let tokenValid = true;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString("utf8");
    calls.push({
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      authorization: req.headers.authorization,
    });
    const send = (status, body, headers = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(JSON.stringify(body));
    };
    if (!tokenValid || req.headers.authorization !== `Bearer ${TOKEN}`) {
      return send(401, { message: "401 Unauthorized" });
    }
    if (url.pathname === "/api/v4/user" && req.method === "GET") {
      return send(200, { id: 42, username: "gitlab-bot", name: "GitLab Bot", web_url: "http://gitlab.example.test/gitlab-bot" });
    }
    if (url.pathname === "/api/v4/projects" && req.method === "GET") {
      return send(200, [{ id: 7, path_with_namespace: "team/app", name: "示例项目" }], { "x-total": "1", "x-next-page": "" });
    }
    if (url.pathname === "/api/v4/projects" && req.method === "POST") {
      let body = {};
      try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
      return send(201, { id: 8, name: body.name, path_with_namespace: "team/new-app" });
    }
    if (url.pathname === "/api/v4/projects/7" && req.method === "GET") {
      return send(200, { id: 7, path_with_namespace: "team/app", name: "示例项目" });
    }
    if (url.pathname === "/api/v4/projects/7/issues" && req.method === "GET") {
      return send(200, [{ id: 1001, iid: 3, title: "示例 Issue" }], { "x-total": "1", "x-next-page": "" });
    }
    if (url.pathname === "/api/v4/projects/7/issues" && req.method === "POST") {
      let body = {};
      try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
      return send(201, { id: 1002, iid: 4, title: body.title, description: body.description });
    }
    if (url.pathname === "/api/v4/projects/7/issues/3" && req.method === "GET") {
      return send(200, { id: 1001, iid: 3, title: "示例 Issue" });
    }
    if (url.pathname === "/api/v4/projects/7/merge_requests" && req.method === "GET") {
      return send(200, [{ id: 2001, iid: 5, title: "示例 MR" }], { "x-total": "1", "x-next-page": "" });
    }
    return send(404, { message: "404 Not Found" });
  });
  await new Promise((resolve) => server.listen(0, address, resolve));
  return {
    baseUrl: `http://${address}:${server.address().port}`,
    calls,
    invalidate() { tokenValid = false; },
    restore() { tokenValid = true; },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("Provider 保存凭据定期检查：失效显示连接异常，恢复后清除", async (t) => {
  const fake = await fakeGitlab();
  if (!fake) { t.skip("没有可用于假 REST 服务的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp({ healthCheckIntervalMs: 100 });
  const statusOf = async () => {
    const data = await ctx.json("/api/connectors");
    return data.data.connectors.find((entry) => entry.service === "gitlab")?.status;
  };
  const waitStatus = async (expected) => {
    const deadline = Date.now() + 4_000;
    while (Date.now() < deadline) {
      if (await statusOf() === expected) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`等待 GitLab 状态 ${expected} 超时，当前 ${await statusOf()}`);
  };
  try {
    await installBundled(ctx.app, ctx.request, "gitlab");
    const saved = await saveConnection(ctx.request, "gitlab", {
      authType: "api_key",
      values: { apiKey: TOKEN, baseUrl: fake.baseUrl },
    });
    assert.equal(saved.status, 200, await saved.text());
    await waitStatus("connected");
    const initial = (await ctx.json("/api/connectors/gitlab")).data.connection;
    assert.ok(initial.healthCheckedAt, "保存成功后应记录最近检查时间");
    assert.equal(initial.healthErrorCode, undefined);
    assert.equal(initial.publicValues.baseUrl, fake.baseUrl, "控制台应收到非敏感字段用于编辑预填");
    assert.equal("apiKey" in initial.publicValues, false, "不应向控制台返回 secret 字段");

    fake.invalidate();
    await waitStatus("error");
    const failed = (await ctx.json("/api/connectors/gitlab")).data.connection;
    assert.match(failed.healthErrorCode, /credential|oauth/);
    assert.ok(failed.healthCheckedAt);

    fake.restore();
    await waitStatus("connected");
    const recovered = (await ctx.json("/api/connectors/gitlab")).data.connection;
    assert.equal(recovered.healthErrorCode, undefined);
    assert.ok(recovered.healthCheckedAt);

    // 停用后跳过后台检查，凭据保留且不再以该连接提供服务。
    const disabled = await ctx.json("/api/connectors/gitlab/connection", {
      method: "PATCH", body: { enabled: false },
    });
    assert.equal(disabled.response.status, 200, JSON.stringify(disabled.data));
    assert.equal(disabled.data.enabled, false);
    await waitStatus("not_configured");
    const disabledBefore = (await ctx.json("/api/connectors/gitlab")).data.connection;
    fake.invalidate();
    await new Promise((resolve) => setTimeout(resolve, 300));
    const disabledAfter = (await ctx.json("/api/connectors/gitlab")).data.connection;
    assert.equal(disabledAfter.enabled, false);
    assert.equal(disabledAfter.healthCheckedAt, disabledBefore.healthCheckedAt, "停用连接不应被后台健康检查更新");
    assert.equal(disabledAfter.healthErrorCode, undefined);
    const enabled = await ctx.json("/api/connectors/gitlab/connection", {
      method: "PATCH", body: { enabled: true },
    });
    assert.equal(enabled.response.status, 200, JSON.stringify(enabled.data));
    assert.equal(enabled.data.enabled, true);
    await waitStatus("error");
  } finally { fake.restore(); await ctx.cleanup(); await fake.close(); }
});

test("GitLab Provider 包：本地实例 URL + PAT、OAuth 声明、动作与凭据不回显", async (t) => {
  const fake = await fakeGitlab();
  if (!fake) { t.skip("没有可用于假 REST 服务的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "gitlab");
    const detail = await ctx.json("/api/connectors/gitlab");
    assert.equal(detail.response.status, 200);
    assert.equal(detail.data.service, "gitlab");
    assert.equal(detail.data.actionCount, 20);
    assert.equal(detail.data.credentialValidation, true);
    assert.equal(detail.data.homepageUrl, "https://gitlab.com");
    assert.deepEqual(detail.data.authMethods.map((method) => method.type), ["oauth2", "api_key"]);
    const apiKey = detail.data.authMethods.find((method) => method.type === "api_key");
    assert.equal(apiKey.label, "Personal access token");
    assert.deepEqual(apiKey.fields.map((field) => field.key), ["apiKey", "baseUrl"]);
    assert.equal(apiKey.fields.find((field) => field.key === "apiKey").secret, true);
    assert.equal(apiKey.fields.find((field) => field.key === "baseUrl").required, false);
    const oauth = detail.data.authMethods.find((method) => method.type === "oauth2");
    assert.deepEqual(oauth.clientFields.map((field) => field.key), ["clientId", "clientSecret", "instanceUrl"]);
    assert.equal(oauth.clientFields.find((field) => field.key === "instanceUrl").defaultValue, "https://gitlab.com");
    assert.match(detail.data.package.providerReference, /vendor\/open-connector\/src\/providers\/gitlab/);
    assert.match(detail.data.package.providerReference, /byte-identical/);

    const saved = await saveConnection(ctx.request, "gitlab", {
      authType: "api_key",
      values: { apiKey: TOKEN, baseUrl: fake.baseUrl },
    });
    assert.equal(saved.status, 200);
    const savedText = await saved.text();
    assert.equal(savedText.includes(TOKEN), false);
    const stored = (await adminJson(ctx.app, "/api/connections")).find((entry) => entry.service === "gitlab");
    assert.equal(stored?.configured, true);

    const me = await ctx.json("/v1/actions/gitlab.get_current_user", { method: "POST", body: { input: {} } });
    assert.equal(me.response.status, 200);
    assert.equal(me.data.data.username, "gitlab-bot");
    const projects = await ctx.json("/v1/actions/gitlab.list_projects", { method: "POST", body: { input: { search: "app", perPage: 5 } } });
    assert.equal(projects.response.status, 200);
    assert.equal(projects.data.data.projects[0].path_with_namespace, "team/app");
    assert.equal(projects.data.data.total, 1);
    const issue = await ctx.json("/v1/actions/gitlab.create_project_issue", {
      method: "POST",
      body: { input: { projectId: "7", title: "新建 Issue", description: "来自连接器测试" } },
    });
    assert.equal(issue.response.status, 200);
    assert.equal(issue.data.data.title, "新建 Issue");
    assert.equal(fake.calls.some((call) => call.path === "/api/v4/projects" && call.query.search === "app" && call.query.per_page === "5"), true);
    assert.equal(fake.calls.every((call) => call.authorization === `Bearer ${TOKEN}`), true);

    const mounted = await mountApp(ctx.app);
    let mcp;
    try {
      mcp = await connectMcpClient(mounted.url);
      const guide = await mcp.client.callTool({ name: "get_action_guide", arguments: { actionId: "gitlab.get_current_user" } });
      assert.equal(guide.structuredContent.data.capability.connection.service, "gitlab");
      assert.equal(guide.structuredContent.data.markdown.includes("gitlab.get_current_user"), true);
      const executed = await mcp.client.callTool({ name: "execute_action", arguments: { actionId: "gitlab.get_current_user", input: {} } });
      assert.equal(executed.structuredContent.ok, true);
      assert.equal(executed.structuredContent.data.username, "gitlab-bot");
    } finally {
      await mcp?.close();
      await mounted.close();
    }

    const bad = await saveConnection(ctx.request, "gitlab", {
      authType: "api_key",
      values: { apiKey: WRONG_TOKEN, baseUrl: fake.baseUrl },
    });
    assert.equal(bad.status, 400);
    const badData = await bad.json();
    assert.equal(badData.error.code, "credential_verification_failed");
    const badText = JSON.stringify(badData);
    assert.equal(badText.includes(WRONG_TOKEN), false);
    assert.equal(badText.includes(TOKEN), false);

    const stillStored = (await adminJson(ctx.app, "/api/connections")).find((entry) => entry.service === "gitlab");
    assert.equal(stillStored?.id, stored.id, "校验失败不应替换已有连接");
    const preserved = await ctx.json("/v1/actions/gitlab.get_current_user", { method: "POST", body: { input: {} } });
    assert.equal(preserved.response.status, 200);

    const logs = await ctx.json("/api/logs");
    const logsText = JSON.stringify(logs.data);
    assert.equal(logsText.includes(TOKEN), false);
    assert.equal(logsText.includes(WRONG_TOKEN), false);

    const removed = await ctx.json("/api/packages/gitlab", { method: "DELETE" });
    assert.equal(removed.response.status, 200);
    assert.equal((await ctx.json("/api/connectors/gitlab")).response.status, 404);
  } finally {
    await ctx.cleanup();
    await fake.close();
  }
});
