import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import {
  CREDENTIAL_PROVIDER,
  ECHO_PROVIDER,
  TOKEN,
  connectMcpClient,
  installTestProvider,
  makeApp,
  mcpRaw,
  mountApp,
} from "./helpers.js";
import { MCP_BANNED, MCP_TOOLS } from "../scripts/runtime-contract.mjs";

const AUDIT_KEYS = ["executionId", "remoteExecutionId", "auditPersisted"];

function assertNoAuditMetadata(value, label) {
  const text = JSON.stringify(value);
  for (const key of AUDIT_KEYS) {
    assert.equal(text.includes(key), false, `${label} 不应包含 ${key}`);
  }
}

function runsCount(dataDir) {
  const database = new DatabaseSync(`${dataDir}/runtime/connect.sqlite`, { readOnly: true });
  try {
    const hasRuns = database.prepare("select 1 from sqlite_master where type = 'table' and name = 'runs'").get();
    return hasRuns ? database.prepare("select count(*) as count from runs").get().count : 0;
  } finally {
    database.close();
  }
}

async function withProviders(run) {
  const ctx = await makeApp();
  const mounted = await mountApp(ctx.app);
  let mcp;
  try {
    await installTestProvider(ctx, "echo");
    await installTestProvider(ctx, "credential");
    mcp = await connectMcpClient(mounted.url, TOKEN);
    await run({ ctx, mounted, mcp });
  } finally {
    await mcp?.close();
    await mounted.close();
    await ctx.cleanup();
  }
}

function headingsOf(markdown) {
  return (markdown.match(/^#{1,2} .+$/gm) || []).map((line) => line.trim());
}


test("真实 MCP 客户端端到端：恰 5 工具、发现链路、指南与执行成功/错误、无审计", async () => {
  const baseline = JSON.parse(await readFile("test/fixtures/native-baseline-1.12.1.json", "utf8"));
  const baselineTools = new Map(baseline.mcp.tools.map((tool) => [tool.name, tool]));

  await withProviders(async ({ ctx, mcp }) => {
    const { client } = mcp;

    // initialize：serverInfo/capabilities/instructions 沿用 runtime 契约，无 resources。
    assert.deepEqual(client.getServerVersion(), { name: "oomol-connect", version: "0.1.0" });
    assert.equal(client.getNegotiatedProtocolVersion(), "2025-11-25");
    const capabilities = client.getServerCapabilities();
    assert.deepEqual(Object.keys(capabilities), ["tools"]);
    assert.equal("resources" in capabilities, false);
    const instructions = client.getInstructions();
    for (const name of MCP_TOOLS) {
      assert.match(instructions, new RegExp(`\\b${name}\\b`));
    }
    assert.doesNotMatch(instructions, MCP_BANNED);

    // tools/list：恰 5 工具，名称、title、annotations 与 schema 均与原生基线对照（移除的字段除外）。
    const listed = await client.listTools();
    const tools = listed.tools;
    assert.deepEqual(tools.map((tool) => tool.name), MCP_TOOLS);
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));
    for (const tool of tools) {
      const native = baselineTools.get(tool.name);
      assert.equal(tool.title, native.title, `${tool.name} title 应与基线一致`);
      assert.deepEqual(tool.annotations, native.annotations, `${tool.name} annotations 应与基线一致`);
      assert.doesNotMatch(tool.description, MCP_BANNED, `${tool.name} 描述残留多连接/策略/审计措辞`);
      assert.doesNotMatch(JSON.stringify(tool.inputSchema), /redactInputPaths/);
    }
    assert.deepEqual(Object.keys(byName.list_apps.inputSchema.properties).sort(), ["cursor", "limit", "query"]);
    assert.deepEqual(byName.list_apps.inputSchema.required ?? [], baselineTools.get("list_apps").inputSchema.required ?? []);
    const listConnectionsSchema = byName.list_connections.inputSchema;
    assert.deepEqual(Object.keys(listConnectionsSchema.properties).sort(), ["cursor", "limit", "service"]);
    assert.deepEqual(listConnectionsSchema.required, ["service"]);
    assert.deepEqual(Object.keys(byName.search_actions.inputSchema.properties).sort(), ["limit", "query", "service"]);
    assert.deepEqual(byName.search_actions.inputSchema.required, ["query"]);
    assert.deepEqual(Object.keys(byName.get_action_guide.inputSchema.properties), ["actionId", "connectionName"]);
    assert.deepEqual(byName.get_action_guide.inputSchema.required, ["actionId"]);
    assert.deepEqual(Object.keys(byName.execute_action.inputSchema.properties), ["actionId", "input", "connectionName"]);
    assert.deepEqual(byName.execute_action.inputSchema.required, ["actionId"]);
    assert.equal("list_connections" in byName, true);

    const preview = await ctx.json("/mcp/tools");
    assert.equal(preview.response.status, 200);
    assert.deepEqual(preview.data.tools, tools.map(({ name, title, description }) => ({ name, title, description })));

    // 原始传输行为由 runtime 处理并按原状态/响应体透传。
    const getMcp = await ctx.request("/mcp", { method: "GET" });
    assert.equal(getMcp.status, 405);
    assert.deepEqual(await getMcp.json(), { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });

    // list_apps：只返回服务/显示名与分页游标。
    const apps = await client.callTool({ name: "list_apps", arguments: {} });
    assert.equal(apps.isError, undefined);
    assert.deepEqual(apps.structuredContent, {
      ok: true,
      data: [
        { service: ECHO_PROVIDER.service, displayName: ECHO_PROVIDER.displayName },
        { service: CREDENTIAL_PROVIDER.service, displayName: CREDENTIAL_PROVIDER.displayName },
      ],
      nextCursor: null,
    });
    assert.deepEqual(JSON.parse(apps.content[0].text), apps.structuredContent);

    // search_actions：紧凑摘要，不含 schema；可用性依据本地连接状态。
    const search = await client.callTool({ name: "search_actions", arguments: { query: "echo", service: ECHO_PROVIDER.service, limit: 5 } });
    assert.deepEqual(search.structuredContent, {
      ok: true,
      data: [{ id: `${ECHO_PROVIDER.service}.echo`, description: "Echo an object back unchanged.", available: true }],
    });
    assert.deepEqual(Object.keys(search.structuredContent.data[0]).sort(), ["available", "description", "id"]);
    const searchCredential = await client.callTool({ name: "search_actions", arguments: { query: "whoami", service: CREDENTIAL_PROVIDER.service } });
    assert.deepEqual(searchCredential.structuredContent, {
      ok: true,
      data: [{
        id: `${CREDENTIAL_PROVIDER.service}.whoami`,
        description: "Report whether an API key credential was resolved, echoing a message.",
        available: false,
      }],
    });

    // get_action_guide：能力对象与上游对齐，不含策略与原始 schema；动作详情仍提供 schema。
    const guideResult = await client.callTool({ name: "get_action_guide", arguments: { actionId: `${ECHO_PROVIDER.service}.echo` } });
    assert.equal(guideResult.isError, undefined);
    const guide = guideResult.structuredContent;
    assert.equal(guide.ok, true);
    assert.deepEqual(Object.keys(guide.data).sort(), ["capability", "markdown"]);
    const capability = guide.data.capability;
    assert.deepEqual(Object.keys(capability).sort(), [
      "authTypes", "connection", "execution", "operationType",
      "providerPermissions", "requiredScopes",
    ]);
    assert.equal(capability.operationType, "read");
    assert.deepEqual(capability.authTypes, ["no_auth"]);
    assert.deepEqual(capability.requiredScopes, []);
    assert.deepEqual(capability.providerPermissions, []);
    assert.equal("policy" in capability, false);
    assert.equal(capability.connection.service, ECHO_PROVIDER.service);
    assert.equal(capability.connection.connectionName, "default");
    assert.equal(capability.connection.default, true);
    assert.equal(capability.connection.authType, "no_auth");

    const detail = (await ctx.json(`/api/actions/${ECHO_PROVIDER.service}.echo`)).data;
    assert.equal(detail.inputSchema.properties.message.type, "string");
    assert.equal(detail.outputSchema.properties.echo.type, "object");

    const markdown = guide.data.markdown;
    const headings = headingsOf(markdown);
    assert.equal(headings[0], `# ${ECHO_PROVIDER.service}.echo`);
    for (const heading of [
      "## Execute",
      "## Input Parameters",
      "## Required Scopes",
      "## Provider Permissions",
      "## Current Connection",
      "## Notes For Agents",
    ]) {
      assert.ok(headings.includes(heading), `MCP guide 缺少 ${heading}；实际：${headings.join(" | ")}`);
    }
    assert.equal(headings.includes("## Execution Policy"), false);
    assert.equal(headings.includes("## Input Schema"), false);
    assert.equal(headings.includes("## Output Schema"), false);
    assert.doesNotMatch(markdown, /Execution Policy|executionId|auditPersisted|\bpolicy\b/i);
    assert.match(markdown.split("## Execute")[1].split("## Input Parameters")[0], /execute_action/);
    assert.match(markdown.split("## Execute")[1].split("## Input Parameters")[0], /connectionName/);

    // HTTP 指南与 MCP 指南同源，仅 Execute 传输示例不同。
    const httpGuide = await ctx.request(`/api/actions/${ECHO_PROVIDER.service}.echo/agent.md`);
    assert.equal(httpGuide.status, 200);
    assert.match(httpGuide.headers.get("content-type") ?? "", /text\/markdown/);
    const httpMarkdown = await httpGuide.text();
    assert.doesNotMatch(httpMarkdown, /Execution Policy|executionId|auditPersisted|\bpolicy\b/i);
    assert.match(httpMarkdown.split("## Execute")[1].split("## Input Parameters")[0], new RegExp(`/v1/actions/${ECHO_PROVIDER.service}\\.echo`));
    assert.equal(
      httpMarkdown.split("## Input Parameters")[1],
      markdown.split("## Input Parameters")[1],
      "MCP 与 HTTP 指南除 Execute 传输示例外应同源",
    );

    const guideUnconnected = await client.callTool({ name: "get_action_guide", arguments: { actionId: `${CREDENTIAL_PROVIDER.service}.whoami` } });
    assert.equal(guideUnconnected.isError, undefined);
    assert.equal(guideUnconnected.structuredContent.ok, true);
    assert.equal("connection" in guideUnconnected.structuredContent.data.capability, false);
    assert.equal("inputSchema" in guideUnconnected.structuredContent.data.capability, false);
    assert.equal("outputSchema" in guideUnconnected.structuredContent.data.capability, false);
    assert.doesNotMatch(guideUnconnected.structuredContent.data.markdown, /Execution Policy|\bpolicy\b/i);

    const guideUnknown = await client.callTool({ name: "get_action_guide", arguments: { actionId: "nope.missing" } });
    assert.equal(guideUnknown.isError, true);
    assert.deepEqual(guideUnknown.structuredContent, {
      ok: false,
      error: { code: "unknown_action", message: "Unknown action: nope.missing" },
    });

    // execute_action 成功：仅 {ok,data}，无审计/连接元数据，无凭据泄露。
    const executed = await client.callTool({
      name: "execute_action",
      arguments: { actionId: `${ECHO_PROVIDER.service}.echo`, input: { message: "hi", count: 2 } },
    });
    assert.equal(executed.isError, undefined);
    assert.deepEqual(executed.structuredContent, { ok: true, data: { echo: { message: "hi", count: 2 } } });
    assert.deepEqual(Object.keys(executed.structuredContent), ["ok", "data"]);
    assert.deepEqual(JSON.parse(executed.content[0].text), executed.structuredContent);
    assertNoAuditMetadata(executed.structuredContent, "execute_action 成功结果");
    assert.equal("connection" in executed.structuredContent, false);

    const invalid = await client.callTool({
      name: "execute_action",
      arguments: { actionId: `${ECHO_PROVIDER.service}.echo`, input: {} },
    });
    assert.equal(invalid.isError, true);
    assert.equal(invalid.structuredContent.ok, false);
    assert.equal(invalid.structuredContent.error.code, "invalid_input");
    assert.equal(invalid.structuredContent.error.message, "Action input does not match the action schema.");
    assert.ok(Array.isArray(invalid.structuredContent.error.details) && invalid.structuredContent.error.details.length > 0);
    assert.deepEqual(Object.keys(invalid.structuredContent), ["ok", "error"]);
    assertNoAuditMetadata(invalid.structuredContent, "execute_action 无效输入");

    const unknown = await client.callTool({
      name: "execute_action",
      arguments: { actionId: "nope.missing", input: {} },
    });
    assert.equal(unknown.isError, true);
    assert.deepEqual(unknown.structuredContent, {
      ok: false,
      error: { code: "unknown_action", message: "Unknown action: nope.missing" },
    });

    const unconnected = await client.callTool({
      name: "execute_action",
      arguments: { actionId: `${CREDENTIAL_PROVIDER.service}.whoami`, input: { message: "hi" } },
    });
    assert.equal(unconnected.isError, true);
    assert.equal(unconnected.structuredContent.ok, false);
    assert.equal(unconnected.structuredContent.error.code, "authorization_failed");
    assert.equal(typeof unconnected.structuredContent.error.message, "string");
    assert.ok(unconnected.structuredContent.error.message.length > 0);
    assert.equal(unconnected.structuredContent.error.details.status, 401);
    assertNoAuditMetadata(unconnected.structuredContent, "execute_action 未连接失败");
    assert.equal("connection" in unconnected.structuredContent, false);

    // 无审计：schema 不含 runs 表，/api/runs 在边缘即 404；输出不含本地 Token。
    assert.equal(runsCount(ctx.dataDir), 0, "执行后 runs 表应为 0 行");
    const runs = await ctx.json("/api/runs");
    assert.equal(runs.response.status, 404);
    const transcript = JSON.stringify([apps, search, searchCredential, guide, executed, invalid, unknown, unconnected, httpMarkdown]);
    assert.equal(transcript.includes(TOKEN), false, "MCP 结果不应泄露本地 Token");
  });
});

test("/v1 与 MCP 等价：provider/搜索/执行/错误与 agent.md 同源", async () => {
  await withProviders(async ({ ctx, mcp }) => {
    const { client } = mcp;

    // /v1/providers 与 list_apps 的 provider 集一致；保留摘要字段集合。
    const apps = await client.callTool({ name: "list_apps", arguments: {} });
    const mcpServices = apps.structuredContent.data.map((entry) => entry.service);
    const providers = await ctx.json("/v1/providers");
    assert.equal(providers.response.status, 200);
    assert.equal(providers.data.success, true);
    assert.deepEqual(providers.data.data.map((entry) => entry.service).sort(), [...mcpServices].sort());
    for (const provider of providers.data.data) {
      assert.deepEqual(Object.keys(provider).sort(), [
        "authTypes", "categories", "displayName", "homepageUrl", "iconUrl", "scenario", "service",
      ]);
    }

    // /v1/actions/search：搜索域与 MCP 一致；HTTP 原生含 schema，MCP 为紧凑摘要。
    const mcpSearch = await client.callTool({ name: "search_actions", arguments: { query: "echo", service: ECHO_PROVIDER.service, limit: 5 } });
    const v1Search = await ctx.json(`/v1/actions/search?query=echo&service=${ECHO_PROVIDER.service}&limit=5`);
    assert.equal(v1Search.response.status, 200);
    assert.equal(v1Search.data.success, true);
    assert.deepEqual(v1Search.data.data.map((entry) => entry.id), mcpSearch.structuredContent.data.map((entry) => entry.id));
    const v1Item = v1Search.data.data[0];
    assert.equal(v1Item.id, `${ECHO_PROVIDER.service}.echo`);
    assert.equal(v1Item.authenticated, false, "no-auth Provider 不需要凭据连接");
    assert.equal(v1Item.inputSchema.properties.message.type, "string");
    assert.equal(v1Item.outputSchema.properties.echo.type, "object");
    assert.equal("inputSchema" in mcpSearch.structuredContent.data[0], false);

    const mcpSearchCredential = await client.callTool({ name: "search_actions", arguments: { query: "whoami", service: CREDENTIAL_PROVIDER.service } });
    const v1SearchCredential = await ctx.json(`/v1/actions/search?query=whoami&service=${CREDENTIAL_PROVIDER.service}`);
    assert.deepEqual(v1SearchCredential.data.data.map((entry) => entry.id), mcpSearchCredential.structuredContent.data.map((entry) => entry.id));
    assert.equal(v1SearchCredential.data.data[0].authenticated, false);
    assert.equal(mcpSearchCredential.structuredContent.data[0].available, false);

    // 执行成功：/v1 data 与 MCP data 一致，meta 无审计字段。
    const mcpExecuted = await client.callTool({
      name: "execute_action",
      arguments: { actionId: `${ECHO_PROVIDER.service}.echo`, input: { message: "hi", count: 2 } },
    });
    const v1Executed = await ctx.json(`/v1/actions/${ECHO_PROVIDER.service}.echo`, {
      method: "POST", body: { input: { message: "hi", count: 2 } },
    });
    assert.equal(v1Executed.response.status, 200);
    assert.deepEqual(v1Executed.data, {
      success: true,
      message: "OK",
      data: { echo: { message: "hi", count: 2 } },
      meta: {},
    });
    assert.deepEqual(v1Executed.data.data, mcpExecuted.structuredContent.data);
    assertNoAuditMetadata(v1Executed.data, "/v1 成功执行结果");

    // 无效输入：错误码/message/details 一致，HTTP 400，meta 仅含 actionId。
    const mcpInvalid = await client.callTool({
      name: "execute_action",
      arguments: { actionId: `${ECHO_PROVIDER.service}.echo`, input: {} },
    });
    const v1Invalid = await ctx.json(`/v1/actions/${ECHO_PROVIDER.service}.echo`, { method: "POST", body: { input: {} } });
    assert.equal(v1Invalid.response.status, 400);
    assert.equal(v1Invalid.data.success, false);
    assert.equal(v1Invalid.data.errorCode, "invalid_input");
    assert.equal(v1Invalid.data.message, mcpInvalid.structuredContent.error.message);
    assert.deepEqual(v1Invalid.data.data, mcpInvalid.structuredContent.error.details);
    assert.deepEqual(v1Invalid.data.meta, { actionId: `${ECHO_PROVIDER.service}.echo` });
    assertNoAuditMetadata(v1Invalid.data, "/v1 无效输入失败结果");

    // 未知动作：错误码/message 一致，HTTP 404。
    const mcpUnknown = await client.callTool({ name: "execute_action", arguments: { actionId: "nope.missing", input: {} } });
    const v1Unknown = await ctx.json("/v1/actions/nope.missing", { method: "POST", body: { input: {} } });
    assert.equal(v1Unknown.response.status, 404);
    assert.equal(v1Unknown.data.success, false);
    assert.equal(v1Unknown.data.errorCode, "unknown_action");
    assert.equal(v1Unknown.data.message, mcpUnknown.structuredContent.error.message);
    assert.equal(v1Unknown.data.data, null);
    assert.deepEqual(v1Unknown.data.meta, { actionId: "nope.missing" });

    // 未连接：HTTP 403 authorization_failed，与 MCP 错误码/message/details 一致。
    const mcpUnconnected = await client.callTool({
      name: "execute_action",
      arguments: { actionId: `${CREDENTIAL_PROVIDER.service}.whoami`, input: { message: "hi" } },
    });
    const v1Unconnected = await ctx.json(`/v1/actions/${CREDENTIAL_PROVIDER.service}.whoami`, {
      method: "POST", body: { input: { message: "hi" } },
    });
    assert.equal(v1Unconnected.response.status, 403);
    assert.equal(v1Unconnected.data.success, false);
    assert.equal(v1Unconnected.data.errorCode, "authorization_failed");
    assert.equal(v1Unconnected.data.message, mcpUnconnected.structuredContent.error.message);
    assert.deepEqual(v1Unconnected.data.data, mcpUnconnected.structuredContent.error.details);
    assert.deepEqual(v1Unconnected.data.meta, { actionId: `${CREDENTIAL_PROVIDER.service}.whoami` });
    assertNoAuditMetadata(v1Unconnected.data, "/v1 未连接失败结果");

    // /api/actions/:id/agent.md 与 MCP guide markdown 同源。
    const guide = (await client.callTool({ name: "get_action_guide", arguments: { actionId: `${ECHO_PROVIDER.service}.echo` } })).structuredContent;
    const agentMd = await ctx.request(`/api/actions/${ECHO_PROVIDER.service}.echo/agent.md`);
    assert.equal(agentMd.status, 200);
    const httpMarkdown = await agentMd.text();
    assert.match(agentMd.headers.get("content-type") ?? "", /text\/markdown/);
    assert.equal(
      httpMarkdown.split("## Input Parameters")[1],
      guide.data.markdown.split("## Input Parameters")[1],
    );
    assert.match(httpMarkdown.split("## Execute")[1].split("## Input Parameters")[0], new RegExp(`/v1/actions/${ECHO_PROVIDER.service}\\.echo`));
    assert.match(guide.data.markdown.split("## Execute")[1].split("## Input Parameters")[0], /execute_action/);

    // 未知动作的 /api/actions 路由照常返回 runtime 404。
    const missingDetail = await ctx.json("/api/actions/nope.missing");
    assert.equal(missingDetail.response.status, 404);
    assert.equal(missingDetail.data.error.code, "not_found");
    const missingGuide = await ctx.json("/api/actions/nope.missing/agent.md");
    assert.equal(missingGuide.response.status, 404);
    assert.equal(missingGuide.data.error.code, "not_found");

    // 查询参数原样转发（多值 service）。
    const filtered = await ctx.json(`/v1/providers?service=${ECHO_PROVIDER.service}&service=${CREDENTIAL_PROVIDER.service}`);
    assert.equal(filtered.response.status, 200);
    assert.deepEqual(filtered.data.data.map((entry) => entry.service).sort(), [ECHO_PROVIDER.service, CREDENTIAL_PROVIDER.service].sort());

    assert.equal(runsCount(ctx.dataDir), 0, "执行后 runs 表应为 0 行");
  });
});

test("多连接：命名连接可保存、选择、列出与删除，且不泄露凭据", async () => {
  const ctx = await makeApp();
  try {
    await installTestProvider(ctx, "credential");
    const service = CREDENTIAL_PROVIDER.service;
    const otherSecret = "super-secret-other-key";
    const defaultSecret = "super-secret-default-key";

    // 第一个连接自动成为默认连接；省略 connectionName 时使用它。
    let saved = await ctx.json(`/api/connectors/${service}/connection`, {
      method: "PUT", body: { connectionName: "other", authType: "api_key", values: { apiKey: otherSecret } },
    });
    assert.equal(saved.response.status, 200, JSON.stringify(saved.data));
    assert.equal(saved.data.connectionName, "other");
    assert.equal(saved.data.default, true);
    assert.equal(JSON.stringify(saved.data).includes(otherSecret), false);

    let detail = await ctx.json(`/api/connectors/${service}`);
    assert.equal(detail.data.connection.connectionName, "other");
    assert.equal(detail.data.connections.length, 1);
    assert.equal(detail.data.connections[0].default, true);
    assert.equal(JSON.stringify(detail.data).includes(otherSecret), false);

    const unqualified = await ctx.json(`/v1/actions/${service}.whoami`, {
      method: "POST", body: { input: { message: "default" } },
    });
    assert.equal(unqualified.response.status, 200, JSON.stringify(unqualified.data));
    const named = await ctx.json(`/v1/actions/${service}.whoami`, {
      method: "POST", body: { input: { message: "other" }, connectionName: "other" },
    });
    assert.equal(named.response.status, 200, JSON.stringify(named.data));
    assert.deepEqual(named.data, {
      success: true, message: "OK", data: { hasKey: true, message: "other" }, meta: {},
    });
    const namedQuery = await ctx.json(`/v1/actions/${service}.whoami?connectionName=other`, {
      method: "POST", body: { input: { message: "query" } },
    });
    assert.equal(namedQuery.response.status, 200, JSON.stringify(namedQuery.data));
    assert.equal(JSON.stringify(namedQuery.data).includes(otherSecret), false);

    const missing = await ctx.json(`/v1/actions/${service}.whoami`, {
      method: "POST", body: { input: { message: "missing" }, connectionName: "ghost" },
    });
    assert.equal(missing.response.status, 404, JSON.stringify(missing.data));
    assert.equal(missing.data.errorCode, "connection_not_found");

    // 第二个连接使用名为 default 的主名称，但默认连接仍指向第一个连接。
    saved = await ctx.json(`/api/connectors/${service}/connection`, {
      method: "PUT", body: { connectionName: "default", authType: "api_key", values: { apiKey: defaultSecret } },
    });
    assert.equal(saved.response.status, 200, JSON.stringify(saved.data));
    assert.equal(saved.data.connectionName, "default");
    assert.equal(saved.data.default, false);
    detail = await ctx.json(`/api/connectors/${service}`);
    assert.equal(detail.data.connections.length, 2);
    assert.equal(detail.data.connection.connectionName, "other");
    assert.equal(detail.data.connections.some((entry) => entry.connectionName === "other" && entry.default === true), true);
    assert.equal(detail.data.connections.some((entry) => entry.connectionName === "default" && entry.default === false), true);

    const defaultResult = await ctx.json(`/v1/actions/${service}.whoami`, {
      method: "POST", body: { input: { message: "default" } },
    });
    assert.equal(defaultResult.response.status, 200, JSON.stringify(defaultResult.data));
    const namedDefault = await ctx.json(`/v1/actions/${service}.whoami`, {
      method: "POST", body: { input: { message: "named-default" }, connectionName: "default" },
    });
    assert.equal(namedDefault.response.status, 200, JSON.stringify(namedDefault.data));
    const otherResult = await ctx.json(`/v1/actions/${service}.whoami`, {
      method: "POST", body: { input: { message: "other" }, connectionName: "other" },
    });
    assert.equal(otherResult.response.status, 200, JSON.stringify(otherResult.data));
    assert.equal(JSON.stringify(otherResult.data).includes(otherSecret), false);
    assert.equal(JSON.stringify(defaultResult.data).includes(defaultSecret), false);

    // MCP list_connections / guide / execute 均可选择命名连接，default 字段表示默认指针。
    const listed = await mcpRaw(ctx, "tools/call", { name: "list_connections", arguments: { service } });
    assert.equal(listed.status, 200, listed.text.slice(0, 500));
    const connectionPayload = listed.body.result.structuredContent;
    assert.equal(connectionPayload.ok, true);
    assert.deepEqual(connectionPayload.data.map((entry) => entry.connectionName), ["default", "other"]);
    assert.deepEqual(connectionPayload.data.map((entry) => entry.default), [false, true]);
    assert.equal(JSON.stringify(connectionPayload).includes(otherSecret), false);
    assert.equal(JSON.stringify(connectionPayload).includes(defaultSecret), false);

    const missingMcp = await mcpRaw(ctx, "tools/call", {
      name: "execute_action",
      arguments: { actionId: `${service}.whoami`, input: { message: "missing" }, connectionName: "ghost" },
    });
    assert.equal(missingMcp.status, 200, missingMcp.text.slice(0, 500));
    assert.equal(missingMcp.body.result.isError, true);
    assert.equal(missingMcp.body.result.structuredContent.error.code, "connection_not_found");

    const rawGuide = await mcpRaw(ctx, "tools/call", {
      name: "get_action_guide",
      arguments: { actionId: `${service}.whoami`, connectionName: "other" },
    });
    assert.equal(rawGuide.status, 200, rawGuide.text.slice(0, 500));
    const mcpConnection = rawGuide.body.result.structuredContent.data.capability.connection;
    assert.equal(mcpConnection.connectionName, "other");
    assert.equal(mcpConnection.default, true);

    const rawMcp = await mcpRaw(ctx, "tools/call", {
      name: "execute_action",
      arguments: { actionId: `${service}.whoami`, input: { message: "mcp" }, connectionName: "other" },
    });
    assert.equal(rawMcp.status, 200, rawMcp.text.slice(0, 500));
    assert.deepEqual(rawMcp.body.result.structuredContent, { ok: true, data: { hasKey: true, message: "mcp" } });
    assertNoAuditMetadata(rawMcp.body.result.structuredContent, "MCP 多连接执行结果");

    // 停用默认指针连接：它从 MCP 列表消失，默认调用失败且不回退到其他连接。
    const searchBeforeDisable = await mcpRaw(ctx, "tools/call", {
      name: "search_actions", arguments: { query: "whoami", service },
    });
    assert.equal(searchBeforeDisable.body.result.structuredContent.data.find((entry) => entry.id === `${service}.whoami`).available, true);
    const disabled = await ctx.json(`/api/connectors/${service}/connection`, {
      method: "PATCH", body: { connectionName: "other", enabled: false },
    });
    assert.equal(disabled.response.status, 200, JSON.stringify(disabled.data));
    assert.equal(disabled.data.enabled, false);
    detail = await ctx.json(`/api/connectors/${service}`);
    assert.equal(detail.data.connections.find((entry) => entry.connectionName === "other").enabled, false);
    const listedDisabled = await mcpRaw(ctx, "tools/call", { name: "list_connections", arguments: { service } });
    assert.deepEqual(listedDisabled.body.result.structuredContent.data.map((entry) => entry.connectionName), ["default"]);
    assert.deepEqual(listedDisabled.body.result.structuredContent.data.map((entry) => entry.default), [false]);
    const disabledDirect = await ctx.json(`/v1/actions/${service}.whoami`, {
      method: "POST", body: { input: { message: "disabled" }, connectionName: "other" },
    });
    assert.equal(disabledDirect.response.status, 404, JSON.stringify(disabledDirect.data));
    assert.equal(disabledDirect.data.errorCode, "connection_not_found");
    const disabledDefaultNoName = await ctx.json(`/v1/actions/${service}.whoami`, {
      method: "POST", body: { input: { message: "disabled-default" } },
    });
    assert.equal(disabledDefaultNoName.response.status, 403, JSON.stringify(disabledDefaultNoName.data));
    const disabledMcp = await mcpRaw(ctx, "tools/call", {
      name: "execute_action",
      arguments: { actionId: `${service}.whoami`, input: { message: "disabled" }, connectionName: "other" },
    });
    assert.equal(disabledMcp.body.result.isError, true);
    assert.equal(disabledMcp.body.result.structuredContent.error.code, "connection_not_found");
    const searchStillAvailable = await mcpRaw(ctx, "tools/call", {
      name: "search_actions", arguments: { query: "whoami", service },
    });
    assert.equal(searchStillAvailable.body.result.structuredContent.data.find((entry) => entry.id === `${service}.whoami`).available, true);

    // 第二个连接也停用后，未指定连接的调用失败，动作不可用，MCP 不再列出任何连接。
    const disabledDefault = await ctx.json(`/api/connectors/${service}/connection`, {
      method: "PATCH", body: { connectionName: "default", enabled: false },
    });
    assert.equal(disabledDefault.response.status, 200, JSON.stringify(disabledDefault.data));
    assert.equal(disabledDefault.data.enabled, false);
    const noEnabled = await mcpRaw(ctx, "tools/call", { name: "list_connections", arguments: { service } });
    assert.deepEqual(noEnabled.body.result.structuredContent.data, []);
    const noDefaultAction = await ctx.json(`/v1/actions/${service}.whoami`, {
      method: "POST", body: { input: { message: "disabled-all" } },
    });
    assert.equal(noDefaultAction.response.status, 403, JSON.stringify(noDefaultAction.data));
    const noDefaultMcp = await mcpRaw(ctx, "tools/call", {
      name: "execute_action", arguments: { actionId: `${service}.whoami`, input: { message: "disabled-all" } },
    });
    assert.equal(noDefaultMcp.body.result.isError, true);
    assert.equal(noDefaultMcp.body.result.structuredContent.error.code, "authorization_failed");
    const searchUnavailable = await mcpRaw(ctx, "tools/call", {
      name: "search_actions", arguments: { query: "whoami", service },
    });
    assert.equal(searchUnavailable.body.result.structuredContent.data.find((entry) => entry.id === `${service}.whoami`).available, false);

    // 重新启用后恢复 MCP 与执行。
    for (const connectionName of ["other", "default"]) {
      const enabled = await ctx.json(`/api/connectors/${service}/connection`, {
        method: "PATCH", body: { connectionName, enabled: true },
      });
      assert.equal(enabled.response.status, 200, JSON.stringify(enabled.data));
      assert.equal(enabled.data.enabled, true);
    }
    const listedAgain = await mcpRaw(ctx, "tools/call", { name: "list_connections", arguments: { service } });
    assert.deepEqual(listedAgain.body.result.structuredContent.data.map((entry) => entry.connectionName), ["default", "other"]);
    assert.deepEqual(listedAgain.body.result.structuredContent.data.map((entry) => entry.default), [false, true]);
    assert.equal((await ctx.json(`/v1/actions/${service}.whoami`, { method: "POST", body: { input: { message: "enabled" } } })).response.status, 200);

    // 任意连接都可设为默认；默认调用随即切换到它。
    const setDefault = await ctx.json(`/api/connectors/${service}/connection`, {
      method: "PATCH", body: { connectionName: "default", setDefault: true },
    });
    assert.equal(setDefault.response.status, 200, JSON.stringify(setDefault.data));
    assert.equal(setDefault.data.default, true);
    detail = await ctx.json(`/api/connectors/${service}`);
    assert.equal(detail.data.connection.connectionName, "default");
    assert.deepEqual(detail.data.connections.map((entry) => [entry.connectionName, entry.default].join(":")).sort(), ["default:true", "other:false"]);

    // 名称可独立修改，默认指针保持不变。
    const renamed = await ctx.json(`/api/connectors/${service}/connection`, {
      method: "PATCH", body: { connectionName: "default", newConnectionName: "work" },
    });
    assert.equal(renamed.response.status, 200, JSON.stringify(renamed.data));
    assert.equal(renamed.data.connectionName, "work");
    assert.equal(renamed.data.default, true);
    detail = await ctx.json(`/api/connectors/${service}`);
    assert.equal(detail.data.connection.connectionName, "work");
    assert.equal(detail.data.connections.some((entry) => entry.connectionName === "default"), false);

    // 删除非默认连接不影响默认连接；删除默认连接后不再自动回退。
    await ctx.json(`/api/connectors/${service}/connection`, { method: "DELETE", body: { connectionName: "other" } });
    detail = await ctx.json(`/api/connectors/${service}`);
    assert.equal(detail.data.connections.length, 1);
    assert.equal(detail.data.connections[0].connectionName, "work");
    assert.equal((await ctx.json(`/v1/actions/${service}.whoami`, { method: "POST", body: { input: { message: "still" } } })).response.status, 200);
    await ctx.json(`/api/connectors/${service}/connection`, { method: "DELETE", body: { connectionName: "work" } });
    detail = await ctx.json(`/api/connectors/${service}`);
    assert.equal(detail.data.connections.length, 0);
    assert.equal((await ctx.json(`/v1/actions/${service}.whoami`, { method: "POST", body: { input: { message: "gone" } } })).response.status, 403);

    // 没有默认连接时，新接入的第一个连接仍自动成为默认。
    saved = await ctx.json(`/api/connectors/${service}/connection`, {
      method: "PUT", body: { connectionName: "fresh", authType: "api_key", values: { apiKey: otherSecret } },
    });
    assert.equal(saved.data.default, true);

    assert.equal(runsCount(ctx.dataDir), 0, "多连接执行后 runs 表应为 0 行");
  } finally {
    await ctx.cleanup();
  }
});
