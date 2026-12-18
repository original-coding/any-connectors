import test from "node:test";
import assert from "node:assert/strict";
import { makeApp, installBundled, installPath, TOKEN } from "./helpers.js";

test("本地健康检查与空运行时状态", async () => {
  const ctx = await makeApp();
  try {
    const health = await ctx.json("/health");
    assert.equal(health.response.status, 200);
    assert.equal(health.data.ok, true);
    const unauthorized = await ctx.json("/api/status", { token: null });
    assert.equal(unauthorized.response.status, 401);
    const status = await ctx.json("/api/status");
    assert.equal(status.response.status, 200);
    assert.equal(status.data.connectors.total, 0);
    assert.equal(status.data.runtimeRef, "OpenConnector 1.12.1");
  } finally { await ctx.cleanup(); }
});

test("MCP 只暴露 4 个固定元工具，HTTP /v1 与它等价", async () => {
  const ctx = await makeApp();
  try {
    const list = await ctx.json("/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
    assert.equal(list.response.status, 200);
    const names = list.data.result.tools.map((tool) => tool.name);
    assert.deepEqual(names, ["list_connectors", "search_actions", "get_action_guide", "execute_action"]);
    assert.equal(new Set(names).size, 4);

    const init = await ctx.json("/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "2025-03-26" } } });
    assert.equal(init.data.result.protocolVersion, "2025-03-26");
    assert.deepEqual(Object.keys(init.data.result.capabilities), ["tools"]);

    const v1 = await ctx.json("/v1/connectors");
    assert.equal(v1.response.status, 200);
    assert.equal(v1.data.success, true);
    assert.deepEqual(v1.data.data, []);

    const mcpList = await ctx.json("/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_connectors", arguments: {} } } });
    assert.equal(mcpList.data.result.isError, false);
    assert.deepEqual(mcpList.data.result.structuredContent, []);
    assert.deepEqual(mcpList.data.result.structuredContent, v1.data.data);
  } finally { await ctx.cleanup(); }
});

test("未授权、错误 token 与未知动作返回最小错误", async () => {
  const ctx = await makeApp();
  try {
    const noAuth = await ctx.json("/v1/connectors", { token: null });
    assert.equal(noAuth.response.status, 401);
    assert.equal(noAuth.data.errorCode, "unauthorized");
    const wrong = await ctx.json("/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 1, method: "tools/list" }, token: "wrong" });
    assert.equal(wrong.response.status, 401);
    const before = await ctx.json("/v1/actions/nope.get_thing", { method: "POST", body: { input: {} } });
    assert.equal(before.response.status, 404);
    assert.equal(before.data.errorCode, "unknown_action");
  } finally { await ctx.cleanup(); }
});

test("安装未修改的 OpenConnector Hacker News Provider 后可搜索并执行", async (t) => {
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "hackernews");
    const connectors = await ctx.json("/api/connectors");
    assert.equal(connectors.data.connectors.length, 1);
    assert.equal(connectors.data.connectors[0].service, "hackernews");
    assert.equal(connectors.data.connectors[0].actionCount, 14);
    const search = await ctx.json("/v1/actions/search?query=item&limit=2");
    assert.equal(search.response.status, 200);
    assert.equal(search.data.data.length, 2);
    assert.equal(search.data.data[0].id.startsWith("hackernews."), true);
    assert.equal("inputSchema" in search.data.data[0], false);
    if (process.env.ANY_CONNECTORS_NETWORK_TESTS !== "1") {
      t.diagnostic("跳过 Hacker News 外网执行；设置 ANY_CONNECTORS_NETWORK_TESTS=1 运行。");
      return;
    }
    const execute = await ctx.json("/v1/actions/hackernews.get_item", { method: "POST", body: { input: { id: 8863 } } });
    assert.equal(execute.response.status, 200);
    assert.equal(execute.data.data.id, 8863);
    assert.equal("executionId" in (execute.data.meta || {}), false);
  } finally { await ctx.cleanup(); }
});

test("安装未修改的 OpenConnector GitHub 复杂 Provider 后动作目录与鉴权方式可用", async () => {
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "github");
    const detail = await ctx.json("/api/connectors/github");
    assert.equal(detail.response.status, 200);
    assert.equal(detail.data.homepageUrl, "https://github.com");
    assert.ok(detail.data.actions.length > 100);
    assert.equal(detail.data.actions.some((action) => action.name === "get_current_user"), true);
    assert.equal(detail.data.authTypes.includes("oauth2"), true);
    assert.equal(detail.data.authTypes.includes("api_key"), true);
    assert.equal(detail.data.authMethods.some((method) => method.type === "oauth2" && method.clientFields.length >= 2), true);
    const oauthConfig = await ctx.json("/api/connectors/github/oauth/config", {
      method: "PUT", body: { clientId: "test-oauth-client", clientSecret: "test-oauth-secret" },
    });
    assert.equal(oauthConfig.response.status, 200, JSON.stringify(oauthConfig.data));
    assert.equal(JSON.stringify(oauthConfig.data).includes("test-oauth-secret"), false);
    const oauthStart = await ctx.json("/api/connectors/github/oauth/start", { method: "POST", body: {} });
    assert.equal(oauthStart.response.status, 200, JSON.stringify(oauthStart.data));
    assert.match(oauthStart.data.authorizationUrl, /^https:\/\/github\.com\/login\/oauth\/authorize/);
  } finally { await ctx.cleanup(); }
});

test("安装企业微信机器人 Provider：动作目录、鉴权方式、官网与接入帮助", async () => {
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "wecom_bot");
    const detail = await ctx.json("/api/connectors/wecom_bot");
    assert.equal(detail.response.status, 200);
    assert.equal(detail.data.displayName, "企业微信机器人");
    assert.equal(detail.data.actions.length, 54);
    assert.equal(detail.data.authTypes.includes("api_key"), true);
    assert.equal(detail.data.authTypes.includes("custom_credential"), true);
    assert.equal(detail.data.homepageUrl, "https://work.weixin.qq.com");
    assert.equal(detail.data.help.docsUrl, "https://developer.work.weixin.qq.com/document/path/91770");
    assert.equal(detail.data.credentialValidation, true);
  } finally { await ctx.cleanup(); }
});

test("Provider 包可禁用、启用与卸载，禁用后动作不可用", async () => {
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "hackernews");
    const filteredOut = await ctx.json("/api/connectors?q=does-not-exist");
    assert.equal(filteredOut.data.connectors.length, 0);
    const filteredIn = await ctx.json("/api/connectors?q=hacker");
    assert.equal(filteredIn.data.connectors.length, 1);
    let response = await ctx.request("/api/connectors/hackernews/disable", { method: "POST", body: {} });
    assert.equal(response.status, 200);
    let connectors = await ctx.json("/api/connectors");
    assert.equal(connectors.data.connectors[0].status, "disabled");
    let search = await ctx.json("/v1/actions/search?query=item");
    assert.equal(search.response.status, 200);
    assert.equal(search.data.data.length, 0);
    response = await ctx.request("/api/connectors/hackernews/enable", { method: "POST", body: {} });
    assert.equal(response.status, 200);
    connectors = await ctx.json("/api/connectors");
    assert.equal(connectors.data.connectors[0].status, "connected");
    response = await ctx.request("/api/packages/hackernews", { method: "DELETE" });
    assert.equal(response.status, 200);
    connectors = await ctx.json("/api/connectors");
    assert.equal(connectors.data.connectors.length, 0);
  } finally { await ctx.cleanup(); }
});

test("Agent guide 按需返回 schema，且不暴露管理接口", async () => {
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "hackernews");
    const guide = await ctx.json("/v1/actions/hackernews.get_item/guide");
    assert.equal(guide.response.status, 200);
    assert.match(guide.data.data.guide, /get_item/);
    assert.equal(guide.data.data.inputSchema.properties.id.type, "integer");
    assert.equal(guide.data.data.outputSchema.anyOf.length, 2);
    const admin = await ctx.json("/api/runs", { token: TOKEN });
    assert.equal(admin.response.status, 404);
    const openapi = await ctx.request("/openapi.json");
    assert.equal(openapi.status, 200);
    const document = await openapi.json();
    assert.deepEqual(document["x-agent-tools"], ["list_connectors", "search_actions", "get_action_guide", "execute_action"]);
    assert.deepEqual(document.paths["/v1/health"].get.security, []);
  } finally { await ctx.cleanup(); }
});
