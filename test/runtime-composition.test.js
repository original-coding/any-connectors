import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { networkInterfaces, tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createConnectorRuntime } from "../vendor/open-connector/src/server/connector-runtime.js";
import { defineApiKeyProviderExecutors, defineProviderAction, defineProviderExecutors, s } from "../vendor/open-connector/src/provider.js";
import { KEEP_PROVIDERS, MCP_BANNED, MCP_TOOLS, OPENAPI_PATHS } from "../scripts/runtime-contract.mjs";

const TOKEN = "composition-token-0123456789";
const ORIGIN = "http://127.0.0.1:4599";
const VENDOR = resolve("vendor/open-connector");
const KEEP = KEEP_PROVIDERS;
const ALLOWED_OPENAPI_PATHS = OPENAPI_PATHS;

function lanAddress() {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal && !address.address.startsWith("169.254.")) return address.address;
    }
  }
  return undefined;
}

async function exists(path) {
  try { await readFile(path); return true; } catch { return false; }
}

async function walk(directory, root = directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full, root));
    else if (entry.isFile()) files.push(relative(root, full).split(sep).join("/"));
  }
  return files.sort();
}

function echoProvider() {
  return {
    definition: {
      service: "echo_probe",
      displayName: "Echo Probe",
      description: "Local no-auth echo provider used by runtime composition tests.",
      categories: ["Developer Tools"],
      authTypes: ["no_auth"],
      auth: [{ type: "no_auth" }],
      homepageUrl: "https://example.invalid/echo",
      actions: [
        defineProviderAction("echo_probe", {
          name: "echo",
          description: "Echo an object back unchanged.",
          operationType: "read",
          inputSchema: s.object("Echo input.", {
            message: s.string("Message to echo.", { minLength: 1 }),
            count: s.integer("Optional counter.", { minimum: 0 }),
          }, { required: ["message"], additionalProperties: false }),
          outputSchema: s.object("Echo output.", {
            echo: s.object("Echoed input object.", {
              message: s.string("Echoed message."),
              count: s.integer("Echoed counter."),
            }, { required: ["message"], additionalProperties: false }),
          }, { required: ["echo"], additionalProperties: false }),
        }),
      ],
    },
    load: async () => ({
      executors: defineProviderExecutors({
        service: "echo_probe",
        handlers: {
          echo(input) {
            return { echo: input };
          },
        },
        createContext() {
          return {};
        },
      }),
    }),
  };
}

function credentialProvider() {
  return {
    definition: {
      service: "probe_cred",
      displayName: "Probe Cred",
      description: "Local API-key provider used by runtime composition tests.",
      categories: ["Developer Tools"],
      authTypes: ["api_key"],
      auth: [{
        type: "api_key",
        label: "API Key",
        description: "Probe credential for single-connection tests.",
      }],
      homepageUrl: "https://example.invalid/cred",
      actions: [
        defineProviderAction("probe_cred", {
          name: "whoami",
          description: "Report whether an API key credential was resolved, echoing a message.",
          operationType: "read",
          inputSchema: s.object("Whoami input.", {
            message: s.string("Message to echo.", { minLength: 1 }),
          }, { required: ["message"], additionalProperties: false }),
          outputSchema: s.object("Whoami output.", {
            hasKey: s.boolean("Whether a credential was available."),
            message: s.string("Echoed message."),
          }, { required: ["hasKey", "message"], additionalProperties: false }),
        }),
      ],
    },
    load: async () => ({
      executors: defineApiKeyProviderExecutors("probe_cred", {
        whoami(input, context) {
          return { hasKey: Boolean(context.apiKey), message: input.message };
        },
      }),
    }),
  };
}

function customProviders() {
  return [echoProvider(), credentialProvider()];
}

async function startRuntime(options = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), "any-connectors-composition-"));
  const runtime = await createConnectorRuntime({
    dataDir,
    publicOrigin: ORIGIN,
    adminToken: TOKEN,
    runtimeToken: TOKEN,
    encryptionKey: randomBytes(32).toString("hex"),
    customProviders: options.customProviders ?? customProviders(),
    network: { allowPrivateNetwork: true, trustedHosts: [] },
    runLimit: 0,
    lazySchemas: true,
    logger: { error() {}, info() {}, warn() {} },
  });
  const request = async (path, { method = "GET", body, token = TOKEN, headers = {}, accept } = {}) => {
    const h = new Headers(headers);
    if (accept) h.set("accept", accept);
    if (token !== null) h.set("authorization", `Bearer ${token}`);
    if (body !== undefined && !h.has("content-type")) h.set("content-type", "application/json");
    return runtime.fetch(new Request(`${ORIGIN}${path}`, {
      method,
      headers: h,
      body: body === undefined ? undefined : (typeof body === "string" ? body : JSON.stringify(body)),
    }));
  };
  const json = async (path, options) => {
    const response = await request(path, options);
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : undefined; } catch { data = text; }
    return { response, data, text };
  };
  const mcpRaw = async (method, params, { id = 1, token = TOKEN, headers = {} } = {}) => {
    const response = await request("/mcp", {
      method: "POST",
      token,
      accept: "application/json, text/event-stream",
      headers,
      body: { jsonrpc: "2.0", id, method, params },
    });
    const contentType = response.headers.get("content-type") ?? "";
    const text = await response.text();
    let parsed;
    if (contentType.includes("text/event-stream")) {
      const dataLines = text.trim().split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice("data:".length).trim())
        .filter(Boolean);
      for (const line of dataLines.reverse()) {
        try { parsed = JSON.parse(line); break; } catch { /* try previous event */ }
      }
    } else {
      try { parsed = JSON.parse(text); } catch { parsed = undefined; }
    }
    return { response, status: response.status, contentType, text, body: parsed };
  };
  const callTool = async (name, args, options) => {
    const result = await mcpRaw("tools/call", { name, arguments: args }, options);
    assert.equal(result.status, 200, `MCP tools/call ${name} HTTP ${result.status}: ${result.text.slice(0, 500)}`);
    assert.ok(result.body?.result, `MCP tools/call ${name} missing result: ${result.text.slice(0, 500)}`);
    return result.body.result;
  };
  const runsCount = () => {
    const database = new DatabaseSync(`${dataDir}/connect.sqlite`, { readOnly: true });
    try {
      const hasRuns = database.prepare("select 1 from sqlite_master where type = 'table' and name = 'runs'").get();
      return hasRuns ? database.prepare("select count(*) as count from runs").get().count : 0;
    } finally {
      database.close();
    }
  };
  const schemaTables = () => {
    const database = new DatabaseSync(`${dataDir}/connect.sqlite`, { readOnly: true });
    try {
      return database.prepare("select name from sqlite_master where type = 'table' order by name").all().map((row) => row.name);
    } finally {
      database.close();
    }
  };
  const cleanup = async () => {
    await runtime.close();
    await rm(dataDir, { recursive: true, force: true });
  };
  return { runtime, dataDir, request, json, mcpRaw, callTool, runsCount, schemaTables, cleanup };
}

async function fakeMcpServer() {
  const address = lanAddress();
  if (!address) return undefined;
  const control = { failTools: false };
  const server = createServer(async (request, response) => {
    if (request.method !== "POST") { response.writeHead(405); response.end(); return; }
    let raw = "";
    for await (const chunk of request) raw += chunk;
    let message;
    try { message = JSON.parse(raw); } catch {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
      return;
    }
    if (message.method === "notifications/initialized" || message.method?.startsWith("notifications/")) {
      response.writeHead(202);
      response.end();
      return;
    }
    const send = (result) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
    };
    if (message.method === "initialize") {
      send({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "composition-fake-mcp", version: "1.0.0" } });
      return;
    }
    if (message.method === "tools/list") {
      if (control.failTools) {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: "simulated discovery failure" } }));
        return;
      }
      send({
        tools: [
          {
            name: "echo",
            description: "Echo text back for composition tests.",
            inputSchema: { type: "object", properties: { text: { type: "string", description: "Text to echo." } }, required: ["text"], additionalProperties: false },
          },
          {
            name: "lookup",
            description: "Look up a record (read-only).",
            annotations: { readOnlyHint: true },
            inputSchema: { type: "object", properties: { id: { type: "string", description: "Record id." } }, required: ["id"], additionalProperties: false },
          },
        ],
      });
      return;
    }
    if (message.method === "tools/call") {
      const toolName = message.params?.name;
      const args = message.params?.arguments ?? {};
      const text = toolName === "lookup" ? `lookup:${args.id ?? ""}` : `echo:${args.text ?? ""}`;
      send({ content: [{ type: "text", text }], isError: false });
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } }));
  });
  await new Promise((resolveListen) => server.listen(0, address, resolveListen));
  return {
    baseUrl: `http://${address}:${server.address().port}`,
    control,
    close: () => new Promise((resolveClose) => server.close(resolveClose)),
  };
}

function assertNoAuditMetadata(value, label) {
  const text = JSON.stringify(value);
  for (const key of ["executionId", "remoteExecutionId", "auditPersisted"]) {
    assert.equal(text.includes(key), false, `${label} 不应包含 ${key}`);
  }
}

test("MCP：恰 4 工具，指南含完整 schema，执行无审计/多连接元数据", async () => {
  const ctx = await startRuntime();
  try {
    const init = await ctx.mcpRaw("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "composition-test", version: "1.0.0" },
    });
    assert.equal(init.status, 200, init.text.slice(0, 500));
    const initResult = init.body.result;
    assert.equal(initResult.protocolVersion, "2025-11-25");
    assert.deepEqual(initResult.serverInfo, { name: "oomol-connect", version: "0.1.0" });
    assert.deepEqual(Object.keys(initResult.capabilities), ["tools"]);
    assert.equal("resources" in initResult.capabilities, false);
    for (const name of MCP_TOOLS) {
      assert.match(initResult.instructions, new RegExp(`\\b${name}\\b`));
    }
    assert.doesNotMatch(initResult.instructions, MCP_BANNED);

    const listed = await ctx.mcpRaw("tools/list", {});
    assert.equal(listed.status, 200, listed.text.slice(0, 500));
    const tools = listed.body.result.tools;
    assert.deepEqual(tools.map((tool) => tool.name), MCP_TOOLS);
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));
    assert.deepEqual(Object.keys(byName.list_apps.inputSchema.properties).sort(), ["cursor", "limit", "query"]);
    assert.deepEqual(Object.keys(byName.search_actions.inputSchema.properties).sort(), ["limit", "query", "service"]);
    assert.deepEqual(Object.keys(byName.get_action_guide.inputSchema.properties), ["actionId"]);
    assert.deepEqual(byName.get_action_guide.inputSchema.required, ["actionId"]);
    assert.deepEqual(Object.keys(byName.execute_action.inputSchema.properties), ["actionId", "input"]);
    assert.deepEqual(byName.execute_action.inputSchema.required, ["actionId"]);
    for (const tool of tools) {
      assert.doesNotMatch(tool.description, MCP_BANNED, `${tool.name} 描述残留多连接/策略/审计措辞`);
      assert.doesNotMatch(JSON.stringify(tool.inputSchema), /connectionName|redactInputPaths/);
    }

    const preview = await ctx.json("/mcp/tools");
    assert.equal(preview.response.status, 200);
    assert.deepEqual(preview.data.tools, tools.map(({ name, title, description }) => ({ name, title, description })));

    assert.equal((await ctx.request("/mcp", { method: "GET" })).status, 405);
    assert.equal((await ctx.request("/mcp", { method: "DELETE" })).status, 405);

    // list_apps -> search_actions -> get_action_guide -> execute_action
    const apps = await ctx.callTool("list_apps", {});
    assert.deepEqual(apps.structuredContent, {
      ok: true,
      data: [
        { service: "echo_probe", displayName: "Echo Probe" },
        { service: "github", displayName: "GitHub" },
        { service: "gitlab", displayName: "GitLab" },
        { service: "hackernews", displayName: "Hacker News" },
        { service: "probe_cred", displayName: "Probe Cred" },
        { service: "wecom_bot", displayName: "WeCom Bot" },
        { service: "wecom_mcp", displayName: "WeCom MCP" },
      ],
      nextCursor: null,
    });

    const search = await ctx.callTool("search_actions", { query: "echo", service: "echo_probe", limit: 5 });
    assert.deepEqual(search.structuredContent, {
      ok: true,
      data: [{ id: "echo_probe.echo", description: "Echo an object back unchanged.", available: true }],
    });
    assert.deepEqual(Object.keys(search.structuredContent.data[0]).sort(), ["available", "description", "id"]);

    const guideResult = await ctx.callTool("get_action_guide", { actionId: "echo_probe.echo" });
    assert.equal(guideResult.isError, undefined);
    const guide = guideResult.structuredContent;
    assert.equal(guide.ok, true);
    assert.deepEqual(Object.keys(guide.data).sort(), ["capability", "markdown"]);
    const capability = guide.data.capability;
    assert.equal(capability.operationType, "read");
    assert.deepEqual(capability.authTypes, ["no_auth"]);
    assert.deepEqual(capability.requiredScopes, []);
    assert.deepEqual(capability.providerPermissions, []);
    assert.equal("policy" in capability, false);
    assert.equal("connectionName" in capability.connection, false);
    assert.equal("default" in capability.connection, false);
    assert.equal(capability.connection.service, "echo_probe");
    assert.equal(capability.connection.authType, "no_auth");
    const detail = (await ctx.json("/api/actions/echo_probe.echo")).data;
    assert.deepEqual(capability.inputSchema, detail.inputSchema);
    assert.deepEqual(capability.outputSchema, detail.outputSchema);

    const markdown = guide.data.markdown;
    const headings = markdown.match(/^#{1,2} .+$/gm).map((line) => line.trim());
    assert.equal(headings[0], "# echo_probe.echo");
    for (const heading of [
      "## Execute",
      "## Input Parameters",
      "## Input Schema",
      "## Output Schema",
      "## Required Scopes",
      "## Provider Permissions",
      "## Current Connection",
      "## Notes For Agents",
    ]) {
      assert.ok(headings.includes(heading), `MCP guide 缺少 ${heading}；实际：${headings.join(" | ")}`);
    }
    assert.equal(headings.includes("## Execution Policy"), false);
    assert.doesNotMatch(markdown, /connectionName|Execution Policy|list_connections|executionId|auditPersisted|\bpolicy\b/i);
    const inputJson = JSON.parse(markdown.split("## Input Schema")[1].split("## Output Schema")[0].match(/```json\n([\s\S]*?)\n```/)[1]);
    const outputJson = JSON.parse(markdown.split("## Output Schema")[1].split("## Required Scopes")[0].match(/```json\n([\s\S]*?)\n```/)[1]);
    assert.deepEqual(inputJson, detail.inputSchema);
    assert.deepEqual(outputJson, detail.outputSchema);
    assert.match(markdown.split("## Execute")[1].split("## Input Parameters")[0], /execute_action/);

    const httpGuideResponse = await ctx.request("/api/actions/echo_probe.echo/agent.md");
    assert.equal(httpGuideResponse.status, 200);
    assert.match(httpGuideResponse.headers.get("content-type") ?? "", /text\/markdown/);
    const httpMarkdown = await httpGuideResponse.text();
    assert.doesNotMatch(httpMarkdown, /connectionName|Execution Policy|list_connections|executionId|auditPersisted|\bpolicy\b/i);
    assert.match(httpMarkdown.split("## Execute")[1].split("## Input Parameters")[0], /\/v1\/actions\/echo_probe\.echo/);
    assert.equal(
      httpMarkdown.split("## Input Parameters")[1],
      markdown.split("## Input Parameters")[1],
      "MCP 与 HTTP 指南除 Execute 传输示例外应同源",
    );

    const guideUnknown = await ctx.callTool("get_action_guide", { actionId: "nope.missing" });
    assert.equal(guideUnknown.isError, true);
    assert.deepEqual(guideUnknown.structuredContent, {
      ok: false,
      error: { code: "unknown_action", message: "Unknown action: nope.missing" },
    });

    const guideGithub = await ctx.callTool("get_action_guide", { actionId: "github.get_current_user" });
    assert.equal(guideGithub.isError, undefined);
    assert.equal(guideGithub.structuredContent.ok, true);
    assert.equal("connection" in guideGithub.structuredContent.data.capability, false);
    assert.doesNotMatch(guideGithub.structuredContent.data.markdown, /connectionName|Execution Policy|\bpolicy\b/i);

    const executed = await ctx.callTool("execute_action", { actionId: "echo_probe.echo", input: { message: "hi", count: 2 } });
    assert.equal(executed.isError, undefined);
    assert.deepEqual(executed.structuredContent, { ok: true, data: { echo: { message: "hi", count: 2 } } });
    assert.deepEqual(Object.keys(executed.structuredContent), ["ok", "data"]);
    assert.deepEqual(JSON.parse(executed.content[0].text), executed.structuredContent);
    assertNoAuditMetadata(executed.structuredContent, "execute_action 成功结果");
    assert.equal("connection" in executed.structuredContent, false);

    const invalid = await ctx.callTool("execute_action", { actionId: "echo_probe.echo", input: {} });
    assert.equal(invalid.isError, true);
    assert.equal(invalid.structuredContent.ok, false);
    assert.equal(invalid.structuredContent.error.code, "invalid_input");
    assert.equal(invalid.structuredContent.error.message, "Action input does not match the action schema.");
    assert.ok(Array.isArray(invalid.structuredContent.error.details) && invalid.structuredContent.error.details.length > 0);
    assert.deepEqual(Object.keys(invalid.structuredContent), ["ok", "error"]);
    assertNoAuditMetadata(invalid.structuredContent, "execute_action 无效输入");

    const unknown = await ctx.callTool("execute_action", { actionId: "nope.missing", input: {} });
    assert.equal(unknown.isError, true);
    assert.deepEqual(unknown.structuredContent, {
      ok: false,
      error: { code: "unknown_action", message: "Unknown action: nope.missing" },
    });

    const unconnected = await ctx.callTool("execute_action", { actionId: "github.get_current_user", input: {} });
    assert.equal(unconnected.isError, true);
    assert.equal(unconnected.structuredContent.ok, false);
    assert.equal(unconnected.structuredContent.error.code, "authorization_failed");
    assert.equal(typeof unconnected.structuredContent.error.message, "string");
    assert.ok(unconnected.structuredContent.error.message.length > 0);
    assertNoAuditMetadata(unconnected.structuredContent, "execute_action 未连接失败");
    assert.equal("connection" in unconnected.structuredContent, false);

    assert.equal(ctx.runsCount(), 0, "执行后不应存在 runs 审计表/记录");
    assert.deepEqual(ctx.schemaTables(), ["connection_retirements", "connections", "custom_mcp", "oauth_client_configs", "oauth_states"], "数据库只包含单连接运行时的最小 schema");
  } finally {
    await ctx.cleanup();
  }
});

test("鉴权与路由裁剪：公开路径、401、已移除路由 404 与 OpenAPI 收敛", async () => {
  const ctx = await startRuntime();
  try {
    const missing = await ctx.json("/health", { token: null });
    assert.equal(missing.response.status, 200);
    assert.equal(missing.data.ok, true);

    const health = await ctx.json("/v1/health");
    assert.equal(health.response.status, 200);
    assert.equal(health.data.success, true);
    assert.equal(health.data.data.runtime, "oomol-connect");

    assert.equal((await ctx.json("/v1/health", { token: null })).response.status, 401);
    const v1Unauthorized = await ctx.json("/v1/health", { token: null });
    assert.deepEqual(v1Unauthorized.data, {
      success: false,
      message: "A valid local bearer token is required.",
      data: null,
      errorCode: "unauthorized",
      meta: {},
    });
    const apiUnauthorized = await ctx.json("/api/providers", { token: null });
    assert.equal(apiUnauthorized.response.status, 401);
    assert.deepEqual(apiUnauthorized.data, {
      error: { code: "unauthorized", message: "A valid local bearer token is required." },
    });
    assert.match(apiUnauthorized.response.headers.get("www-authenticate") ?? "", /Bearer/);
    for (const path of ["/mcp/tools", "/openapi.json", "/api/connections", "/oauth/callback"]) {
      const response = await ctx.request(path, { token: path === "/oauth/callback" ? null : "wrong-token" });
      if (path === "/oauth/callback") {
        assert.equal(response.status, 400, "OAuth 回调应公开但缺少参数时返回 400");
      } else {
        assert.equal(response.status, 401, `${path} 错误 Token 应 401`);
      }
    }
    const mcpUnauthorized = await ctx.mcpRaw("tools/list", {}, { token: null });
    assert.equal(mcpUnauthorized.status, 401);
    assert.deepEqual(mcpUnauthorized.body, {
      error: { code: "unauthorized", message: "A valid local bearer token is required." },
    });
    const healthWithToken = await ctx.mcpRaw("tools/list", {});
    assert.equal(healthWithToken.status, 200);

    const removed = [
      ["GET", "/v1/apps"],
      ["GET", "/v1/apps/authenticated"],
      ["GET", "/v1/apps/services/github"],
      ["GET", "/v1/connections"],
      ["GET", "/v1/connections/by-id/abc"],
      ["GET", "/v1/connection-requests/abc"],
      ["POST", "/api/oauth/connection-requests"],
      ["GET", "/api/runtime-tokens"],
      ["GET", "/api/runtime-tokens/abc"],
      ["GET", "/api/runtime-policy"],
      ["GET", "/api/scopes/tenant"],
      ["DELETE", "/api/scopes/tenant"],
      ["GET", "/api/auth/session"],
      ["POST", "/api/auth/logout"],
      ["GET", "/api/runs"],
      ["GET", "/api/runs/abc"],
      ["GET", "/api/files"],
      ["POST", "/api/files"],
      ["GET", "/api/files/abc"],
      ["GET", "/api/trigger-subscriptions"],
      ["POST", "/api/trigger-subscriptions/abc/cancel"],
      ["GET", "/api/marketplace"],
      ["GET", "/api/marketplace/discovery"],
      ["GET", "/api/oauth-clients"],
      ["GET", "/api/oauth-clients/abc"],
      ["POST", "/api/oauth-clients/abc/rotate-secret"],
      ["GET", "/api/provider-preferences"],
      ["GET", "/api/connection-requests/abc"],
      ["POST", "/v1/proxy/github"],
      ["GET", "/v1/providers/github/trigger-permissions"],
      ["POST", "/v1/providers/github/triggers/demo/execute"],
      ["POST", "/v1/providers/slackbot/events/verify"],
      ["POST", "/v1/providers/microsoft_teams_bot/events/verify"],
      ["POST", "/v1/providers/feishu_app_bot/events/verify"],
      ["GET", "/oauth/mcp"],
      ["POST", "/oauth/mcp"],
      ["GET", "/oauth/jwks"],
      ["GET", "/.well-known/oauth-authorization-server"],
      ["GET", "/.well-known/oauth-protected-resource"],
      ["GET", "/oauth/saas/complete"],
      ["GET", "/oauth/managed-project"],
      ["GET", "/oauth/sources/github"],
      ["GET", "/docs"],
    ];
    for (const [method, path] of removed) {
      const response = await ctx.request(path, { method, body: method === "GET" ? undefined : {} });
      assert.equal(response.status, 404, `${method} ${path} 应已移除（带 Token 404）`);
      const anonymous = await ctx.request(path, { method, body: method === "GET" ? undefined : {}, token: null });
      assert.equal(anonymous.status, 401, `${method} ${path} 未认证应统一 401`);
    }

    const allowed = [
      "/api/providers",
      "/api/providers/github",
      "/api/actions",
      "/api/actions/search?q=echo",
      "/api/actions/echo_probe.echo",
      "/api/actions/echo_probe.echo/agent.md",
      "/api/connections",
      "/api/oauth/configs",
      "/api/custom-mcp",
      "/v1/providers",
      "/v1/providers/github/setup",
      "/v1/actions",
      "/v1/actions/search?q=echo",
      "/v1/actions/echo_probe.echo",
      "/mcp/tools",
      "/openapi.json",
    ];
    for (const path of allowed) {
      const response = await ctx.request(path);
      assert.equal(response.status, 200, `GET ${path} 应可用`);
    }
    const executed = await ctx.json("/v1/actions/echo_probe.echo", { method: "POST", body: { input: { message: "ok" } } });
    assert.equal(executed.response.status, 200);
    assert.deepEqual(executed.data.meta, {});

    const v1Search = await ctx.json("/v1/actions/search?q=echo&service=echo_probe");
    assert.equal(v1Search.response.status, 200);
    assert.equal(v1Search.data.success, true);
    assert.equal(v1Search.data.data.length, 1);
    assert.equal(v1Search.data.data[0].id, "echo_probe.echo");
    assert.equal(v1Search.data.data[0].inputSchema.properties.message.type, "string");
    assert.equal(v1Search.data.data[0].outputSchema.properties.echo.type, "object");
    const consoleSearch = await ctx.json("/api/actions/search?q=echo&service=echo_probe");
    assert.equal(consoleSearch.response.status, 200);
    assert.equal(consoleSearch.data[0].id, "echo_probe.echo");
    assert.equal(consoleSearch.data[0].inputSchema.properties.message.type, "string");

    const invalidV1 = await ctx.json("/v1/actions/echo_probe.echo", { method: "POST", body: { input: {} } });
    assert.equal(invalidV1.response.status, 400);
    assert.equal(invalidV1.data.success, false);
    assert.equal(invalidV1.data.errorCode, "invalid_input");
    assert.deepEqual(invalidV1.data.meta, { actionId: "echo_probe.echo" });
    assert.ok(Array.isArray(invalidV1.data.data));
    assertNoAuditMetadata(invalidV1.data, "/v1 无效输入失败结果");

    const unknownV1 = await ctx.json("/v1/actions/nope.missing", { method: "POST", body: { input: {} } });
    assert.equal(unknownV1.response.status, 404);
    assert.equal(unknownV1.data.success, false);
    assert.equal(unknownV1.data.errorCode, "unknown_action");
    assert.deepEqual(unknownV1.data.meta, { actionId: "nope.missing" });

    const unconnectedV1 = await ctx.json("/v1/actions/github.get_current_user", { method: "POST", body: { input: {} } });
    assert.equal(unconnectedV1.response.status, 403);
    assert.equal(unconnectedV1.data.success, false);
    assert.equal(unconnectedV1.data.errorCode, "authorization_failed");
    assert.deepEqual(unconnectedV1.data.meta, { actionId: "github.get_current_user" });
    assert.equal(JSON.stringify(unconnectedV1.data).includes("executionId"), false);

    // The minimal runtime has no Idempotency-Key semantics: repeated keys execute independently.
    const firstKeyed = await ctx.json("/v1/actions/echo_probe.echo", {
      method: "POST",
      headers: { "Idempotency-Key": "same-key" },
      body: { input: { message: "first" } },
    });
    const secondKeyed = await ctx.json("/v1/actions/echo_probe.echo", {
      method: "POST",
      headers: { "Idempotency-Key": "same-key" },
      body: { input: { message: "second" } },
    });
    assert.equal(firstKeyed.response.status, 200);
    assert.equal(secondKeyed.response.status, 200);
    assert.equal(firstKeyed.data.data.echo.message, "first");
    assert.equal(secondKeyed.data.data.echo.message, "second");
    assert.equal(firstKeyed.text.includes("idempotency"), false);

    const openapi = await ctx.json("/openapi.json");
    assert.equal(openapi.response.status, 200);
    const document = openapi.data;
    assert.deepEqual(Object.keys(document.paths).sort(), [...ALLOWED_OPENAPI_PATHS].sort());
    assert.ok(document.components?.securitySchemes?.bearerAuth, "OpenAPI 应声明 bearerAuth 安全方案");
    assert.deepEqual(document.security, [{ bearerAuth: [] }]);
    assert.deepEqual(document.paths["/health"].get.security, []);
    for (const [path, item] of Object.entries(document.paths)) {
      if (path === "/health") continue;
      for (const [method, operation] of Object.entries(item)) {
        if (!["get", "post", "put", "delete", "patch"].includes(method)) continue;
        assert.notDeepEqual(operation.security, [], `${method.toUpperCase()} ${path} 不应公开`);
      }
    }
    const tags = (document.tags ?? []).map((tag) => tag.name).sort();
    assert.deepEqual(tags, ["Catalog", "Connections", "MCP", "OAuth", "System"]);

    const mcpPost = document.paths["/mcp"].post;
    assert.match(mcpPost.description ?? "", /list_apps/);
    assert.match(mcpPost.description ?? "", /search_actions/);
    assert.match(mcpPost.description ?? "", /get_action_guide/);
    assert.match(mcpPost.description ?? "", /execute_action/);
    assert.doesNotMatch(JSON.stringify(document.paths["/mcp/tools"]), /list_connections/);

    const actionPost = document.paths["/v1/actions/{actionId}"].post;
    const requestSchema = actionPost.requestBody.content["application/json"].schema;
    assert.deepEqual(Object.keys(requestSchema.properties).sort(), ["input"]);
    assert.equal(JSON.stringify(actionPost).includes("connectionName"), false);
    assert.equal(JSON.stringify(actionPost).includes("redactInputPaths"), false);
    assert.equal(JSON.stringify(actionPost).includes("Idempotency"), false);
    assert.equal(JSON.stringify(actionPost).includes("executionId"), false);
    assert.equal(JSON.stringify(actionPost).includes("auditPersisted"), false);
    assert.equal(JSON.stringify(actionPost).includes("remoteExecutionId"), false);
    const successSchema = actionPost.responses["200"].content["application/json"].schema;
    assert.deepEqual(successSchema.properties.meta.properties ?? {}, {});
    assert.equal("executionId" in (successSchema.properties.meta.properties ?? {}), false);

    const openapiText = JSON.stringify(document);
    const bannedOpenApi = [
      "list_connections",
      "connectionName",
      "redactInputPaths",
      "executionId",
      "auditPersisted",
      "remoteExecutionId",
      "Idempotency",
      "idempotency",
      "/api/runs",
      "/api/files",
      "/api/trigger",
      "/api/marketplace",
      "/api/oauth-clients",
      "/api/runtime-tokens",
      "/api/runtime-policy",
      "/api/scopes",
      "/v1/proxy",
      "/v1/apps",
      "/v1/connections",
      "/v1/connection-requests",
      "/api/oauth/connection-requests",
      "/oauth/mcp",
      "/oauth/jwks",
      "/.well-known",
      "/oauth/saas",
      "/docs",
      "Execution Policy",
      "execution policy",
      "named connection",
      "multiple accounts",
      "SaaS",
      "marketplace",
      "transit",
      "audit",
      "trigger",
      "proxy",
    ];
    for (const word of bannedOpenApi) {
      assert.equal(openapiText.includes(word), false, `OpenAPI 仍包含禁用词：${word}`);
    }
    assert.equal(/\bpolicy\b/i.test(openapiText), false, "OpenAPI 不应出现 policy 措辞");
    assert.equal(/\bscope\b/i.test(openapiText), false, "OpenAPI 不应出现隔离 scope 措辞");
    assert.equal(/\btokens?\b/i.test(openapiText), false, "OpenAPI 不应出现 token 管理措辞");
    assert.equal(/\b(?:runs|files|triggers?|proxies|proxy)\b/i.test(openapiText), false, "OpenAPI 不应出现已移除能力措辞");

    const refs = [];
    const collectRefs = (value) => {
      if (!value || typeof value !== "object") return;
      if (Array.isArray(value)) { value.forEach(collectRefs); return; }
      for (const [key, entry] of Object.entries(value)) {
        if (key === "$ref" && typeof entry === "string" && entry.startsWith("#/components/schemas/")) refs.push(entry);
        else collectRefs(entry);
      }
    };
    collectRefs(document);
    assert.ok(refs.length > 0);
    for (const ref of new Set(refs)) {
      const name = ref.slice("#/components/schemas/".length);
      assert.ok(document.components.schemas[name], `OpenAPI 引用无效：${ref}`);
    }
  } finally {
    await ctx.cleanup();
  }
});

test("单连接：连接名/别名/连接 ID 等选择器被忽略，只读写默认连接", async () => {
  const ctx = await startRuntime();
  try {
    // 保存连接时携带任何上游选择器都被忽略：只写入唯一的默认连接。
    const saveVariants = [
      { path: "/api/connections/probe_cred", headers: {}, body: { authType: "api_key", values: { apiKey: "secret-key" }, connectionName: "other" } },
      { path: "/api/connections/probe_cred", headers: {}, body: { authType: "api_key", values: { apiKey: "secret-key" }, alias: "other" } },
      { path: "/api/connections/probe_cred", headers: {}, body: { authType: "api_key", values: { apiKey: "secret-key" }, connectionId: "other" } },
      { path: "/api/connections/probe_cred?connectionName=other", headers: {}, body: { authType: "api_key", values: { apiKey: "secret-key" } } },
      { path: "/api/connections/probe_cred?alias=other", headers: {}, body: { authType: "api_key", values: { apiKey: "secret-key" } } },
      { path: "/api/connections/probe_cred?connectionId=other", headers: {}, body: { authType: "api_key", values: { apiKey: "secret-key" } } },
      { path: "/api/connections/probe_cred", headers: { "x-oo-connector-alias": "other" }, body: { authType: "api_key", values: { apiKey: "secret-key" } } },
      { path: "/api/connections/probe_cred", headers: { "x-oo-connector-app-id": "other" }, body: { authType: "api_key", values: { apiKey: "secret-key" } } },
    ];
    for (const variant of saveVariants) {
      const saved = await ctx.json(variant.path, { method: "PUT", headers: variant.headers, body: variant.body });
      assert.equal(saved.response.status, 200, `${variant.path} ${JSON.stringify(saved.headers)} ${JSON.stringify(saved.data)}`);
      assert.equal(saved.data.service, "probe_cred");
      assert.equal("connectionName" in saved.data, false);
      assert.equal("default" in saved.data, false);
      assert.equal(saved.data.authType, "api_key");
      assert.equal(saved.data.configured, true);
      assert.equal(saved.data.status, "active");
      assert.equal(saved.data.virtual, false);
      assert.equal(saved.text.includes("secret-key"), false);
      const connections = await ctx.json("/api/connections");
      const probeConnections = connections.data.filter((entry) => entry.service === "probe_cred");
      assert.equal(probeConnections.length, 1, "始终只有一份默认连接");
      assert.equal(probeConnections[0].configured, true);
      assert.equal("connectionName" in probeConnections[0], false);
      assert.equal("default" in probeConnections[0], false);
      assert.equal(connections.data.every((entry) => !("connectionName" in entry) && !("default" in entry)), true);
    }

    const executed = await ctx.json("/v1/actions/probe_cred.whoami", { method: "POST", body: { input: { message: "hello" } } });
    assert.equal(executed.response.status, 200, JSON.stringify(executed.data));
    assert.deepEqual(executed.data, {
      success: true,
      message: "OK",
      data: { hasKey: true, message: "hello" },
      meta: {},
    });
    assert.equal(executed.text.includes("secret-key"), false);
    assertNoAuditMetadata(executed.data, "/v1 成功执行结果");
    assert.equal("connection" in executed.data, false);
    assert.equal("connection" in executed.data.meta, false);

    // 执行时携带选择器也被忽略：全部使用默认连接并成功，无 400。
    const selectorExecutions = [
      { body: { input: { message: "x" }, connectionName: "other" }, headers: {}, path: "/v1/actions/probe_cred.whoami" },
      { body: { input: { message: "x" }, alias: "other" }, headers: {}, path: "/v1/actions/probe_cred.whoami" },
      { body: { input: { message: "x" } }, headers: {}, path: "/v1/actions/probe_cred.whoami?connectionName=other" },
      { body: { input: { message: "x" } }, headers: {}, path: "/v1/actions/probe_cred.whoami?alias=other" },
      { body: { input: { message: "x" } }, headers: { "x-oo-connector-alias": "other" }, path: "/v1/actions/probe_cred.whoami" },
      { body: { input: { message: "x" } }, headers: { "x-oo-connector-app-id": "other" }, path: "/v1/actions/probe_cred.whoami" },
      { body: { input: { message: "x" }, connectionId: "other" }, headers: {}, path: "/v1/actions/probe_cred.whoami" },
      { body: { input: { message: "x" } }, headers: {}, path: "/v1/actions/probe_cred.whoami?connectionId=other" },
    ];
    for (const variant of selectorExecutions) {
      const result = await ctx.json(variant.path, { method: "POST", headers: variant.headers, body: variant.body });
      assert.equal(result.response.status, 200, `${variant.path} ${JSON.stringify(variant.headers)} ${JSON.stringify(result.data)}`);
      assert.deepEqual(result.data, { success: true, message: "OK", data: { hasKey: true, message: "x" }, meta: {} });
      assert.equal(result.text.includes("unsupported_connection_name"), false);
      assert.equal(result.text.includes("secret-key"), false);
    }

    // 指南带选择器仍返回默认连接信息，且连接摘要不含命名连接字段。
    const guide = await ctx.json("/api/actions/echo_probe.echo/agent.md?connectionName=other", { headers: { "x-oo-connector-app-id": "other" } });
    assert.equal(guide.response.status, 200);
    assert.match(guide.data, /## Current Connection/);
    assert.match(guide.data, /Echo Probe Public/);

    const mcpExecuted = await ctx.callTool("execute_action", { actionId: "probe_cred.whoami", input: { message: "mcp" } });
    assert.deepEqual(mcpExecuted.structuredContent, { ok: true, data: { hasKey: true, message: "mcp" } });
    assertNoAuditMetadata(mcpExecuted.structuredContent, "MCP 需凭据执行结果");

    const mcpGuide = await ctx.callTool("get_action_guide", { actionId: "probe_cred.whoami" });
    assert.equal("connectionName" in mcpGuide.structuredContent.data.capability.connection, false);
    assert.equal("default" in mcpGuide.structuredContent.data.capability.connection, false);
    assert.equal(mcpGuide.structuredContent.data.capability.connection.service, "probe_cred");
    assert.equal(mcpGuide.structuredContent.data.capability.connection.authType, "api_key");

    // 删除时携带选择器仍删除唯一默认连接。
    const deleted = await ctx.json("/api/connections/probe_cred?connectionName=other", {
      method: "DELETE",
      headers: { "x-oo-connector-alias": "other" },
      body: { connectionName: "other", connectionId: "other" },
    });
    assert.equal(deleted.response.status, 200, JSON.stringify(deleted.data));
    assert.equal(deleted.data.configured, false);
    const afterDelete = await ctx.json("/api/connections");
    assert.equal(afterDelete.data.filter((entry) => entry.service === "probe_cred").length, 0);
    assert.equal((await ctx.json("/api/actions/echo_probe.echo/agent.md")).response.status, 200);

    assert.equal(ctx.runsCount(), 0, "单连接执行后 runs 表应为 0 行");
  } finally {
    await ctx.cleanup();
  }
});

test("Provider 目录与 setup：5 内置 + 自定义，裁剪触发器元数据；OAuth 配置与授权 URL", async () => {
  const ctx = await startRuntime();
  try {
    const providers = await ctx.json("/api/providers?locale=zh-CN");
    assert.equal(providers.response.status, 200);
    assert.ok(Array.isArray(providers.data));
    const services = providers.data.map((provider) => provider.service).sort();
    assert.deepEqual(services, ["echo_probe", "github", "gitlab", "hackernews", "probe_cred", "wecom_bot", "wecom_mcp"]);
    for (const provider of providers.data) {
      assert.equal("triggers" in provider, false, `${provider.service} 不应暴露 triggers`);
      assert.equal("triggerPermissions" in provider, false, `${provider.service} 不应暴露 triggerPermissions`);
      assert.ok(Array.isArray(provider.setup), `${provider.service} 应保留 setup 摘要`);
    }
    assert.equal(JSON.stringify(providers.data).includes("trigger"), false);

    const githubSummary = providers.data.find((provider) => provider.service === "github");
    assert.equal(githubSummary.actions.length, 147);
    const gitlabSummary = providers.data.find((provider) => provider.service === "gitlab");
    assert.equal(gitlabSummary.actions.length, 20);
    assert.equal(gitlabSummary.setup.some((auth) => auth.type === "api_key"), true);
    assert.equal(githubSummary.setup.some((auth) => auth.type === "oauth2"), true);

    const githubDetail = await ctx.json("/api/providers/github?locale=zh-CN");
    assert.equal(githubDetail.response.status, 200);
    assert.equal("setup" in githubDetail.data, false);
    assert.equal("triggers" in githubDetail.data, false);
    assert.equal("triggerPermissions" in githubDetail.data, false);
    assert.equal(githubDetail.data.actions.length, 147);
    assert.equal(githubDetail.data.actions.some((action) => action.name === "get_current_user"), true);
    assert.equal(githubDetail.data.homepageUrl, "https://github.com");
    assert.deepEqual(githubDetail.data.authTypes, ["oauth2", "api_key", "custom_credential"]);

    const runtimeProviders = await ctx.json("/v1/providers");
    assert.equal(runtimeProviders.response.status, 200);
    assert.equal(runtimeProviders.data.success, true);
    assert.ok(Array.isArray(runtimeProviders.data.data), JSON.stringify(runtimeProviders.data).slice(0, 300));
    assert.deepEqual(runtimeProviders.data.data.map((provider) => provider.service).sort(), services);
    for (const provider of runtimeProviders.data.data) {
      assert.deepEqual(Object.keys(provider).sort(), ["authTypes", "categories", "displayName", "homepageUrl", "iconUrl", "scenario", "service"]);
    }

    const setupBefore = await ctx.json("/v1/providers/github/setup?locale=zh-CN");
    assert.equal(setupBefore.response.status, 200);
    assert.equal(setupBefore.data.success, true);
    assert.equal(setupBefore.data.data.service, "github");
    const authTypes = setupBefore.data.data.auth.map((auth) => auth.type).sort();
    assert.deepEqual(authTypes, ["api_key", "custom_credential", "oauth2"]);
    const oauthSetup = setupBefore.data.data.auth.find((auth) => auth.type === "oauth2");
    assert.deepEqual(oauthSetup.clientFields.map((field) => field.key), ["clientId", "clientSecret"]);
    assert.equal(oauthSetup.clientFields.find((field) => field.key === "clientSecret").secret, true);
    assert.deepEqual(oauthSetup.requiredScopes, ["read:user"]);
    assert.equal(oauthSetup.supportsScopeSelection, true);
    const apiKeySetup = setupBefore.data.data.auth.find((auth) => auth.type === "api_key");
    assert.deepEqual(apiKeySetup.fields.map((field) => field.key), ["apiKey"]);
    const customSetup = setupBefore.data.data.auth.find((auth) => auth.type === "custom_credential");
    assert.deepEqual(customSetup.fields.map((field) => field.key), ["appId", "installationId", "privateKey"]);
    assert.equal(setupBefore.data.data.oauthClient.configured, false);
    assert.equal(setupBefore.data.data.oauthClient.customClientAvailable, false);
    assert.equal(setupBefore.data.data.oauthClient.expectedRedirectUri, `${ORIGIN}/oauth/callback`);
    assert.deepEqual(setupBefore.data.data.oauthClient.missingFields, ["clientId", "clientSecret"]);
    assert.equal(JSON.stringify(setupBefore.data).includes("trigger"), false);

    const beforeConfig = await ctx.json("/api/oauth/authorizations", { method: "POST", body: { service: "github" } });
    assert.equal(beforeConfig.response.status, 400);
    assert.deepEqual(beforeConfig.data, {
      error: { code: "oauth_client_config_required", message: "Configure an OAuth client for github first." },
    });

    const configSaved = await ctx.json("/api/oauth/configs/github", {
      method: "PUT",
      body: { clientId: "composition-client", clientSecret: "composition-secret" },
    });
    assert.equal(configSaved.response.status, 200, JSON.stringify(configSaved.data));
    for (const key of ["service", "configured", "customClientAvailable", "clientId", "expectedRedirectUri", "redirectUri", "missingFields", "auth", "requestedScopes", "effectiveScopes", "extra", "configSource"]) {
      assert.ok(key in configSaved.data, `OAuth 配置响应缺少 ${key}`);
    }
    assert.equal(configSaved.data.configured, true);
    assert.equal(configSaved.data.clientId, "composition-client");
    assert.equal(configSaved.data.expectedRedirectUri, `${ORIGIN}/oauth/callback`);
    assert.equal(configSaved.text.includes("composition-secret"), false);

    const configs = await ctx.json("/api/oauth/configs");
    assert.equal(configs.response.status, 200);
    assert.equal(configs.data.length, 2);
    const githubConfig = configs.data.find((entry) => entry.service === "github");
    assert.ok(githubConfig, "应包含 GitHub OAuth 配置");
    assert.deepEqual(githubConfig.oauthSource, { mode: "local" });
    assert.equal(configs.text.includes("composition-secret"), false);

    const setupAfter = await ctx.json("/v1/providers/github/setup?locale=zh-CN");
    assert.equal(setupAfter.data.data.oauthClient.configured, true);
    assert.deepEqual(setupAfter.data.data.oauthClient.missingFields, []);
    assert.equal(setupAfter.text.includes("composition-secret"), false);

    const authorization = await ctx.json("/api/oauth/authorizations", { method: "POST", body: { service: "github" } });
    assert.equal(authorization.response.status, 200, JSON.stringify(authorization.data));
    assert.deepEqual(Object.keys(authorization.data).sort(), ["authorizationUrl", "state"]);
    const url = new URL(authorization.data.authorizationUrl);
    assert.equal(url.origin, "https://github.com");
    assert.equal(url.pathname, "/login/oauth/authorize");
    assert.deepEqual([...url.searchParams.keys()], ["client_id", "redirect_uri", "response_type", "state", "scope"]);
    assert.equal(url.searchParams.get("client_id"), "composition-client");
    assert.equal(url.searchParams.get("redirect_uri"), `${ORIGIN}/oauth/callback`);
    assert.equal(url.searchParams.get("response_type"), "code");
    assert.equal(url.searchParams.get("state"), authorization.data.state);
    assert.equal(url.searchParams.get("scope"), "read:user user:email repo");
    assert.equal(authorization.text.includes("composition-secret"), false);

    const nonOAuth = await ctx.json("/api/oauth/authorizations", { method: "POST", body: { service: "hackernews" } });
    assert.equal(nonOAuth.response.status, 400);
    assert.equal(nonOAuth.data.error.code, "unsupported_auth_type");

    // 连接名/别名等上游选择器被忽略：授权始终作用于默认连接。
    const withSelector = await ctx.json("/api/oauth/authorizations", {
      method: "POST",
      headers: { "x-oo-connector-alias": "other", "x-oo-connector-app-id": "other" },
      body: { service: "github", connectionName: "other", alias: "other", connectionId: "other" },
    });
    assert.equal(withSelector.response.status, 200, JSON.stringify(withSelector.data));
    assert.match(withSelector.data.authorizationUrl, /^https:\/\/github\.com\/login\/oauth\/authorize/);
    assert.equal(JSON.stringify(withSelector.data).includes("unsupported_connection_name"), false);
  } finally {
    await ctx.cleanup();
  }
});

test("自定义 MCP：新增、同步失败保留工具、执行与删除", async (t) => {
  const fake = await fakeMcpServer();
  if (!fake) { t.skip("没有可用于假 MCP 服务的非回环 IPv4 地址。"); return; }
  const ctx = await startRuntime();
  try {
    const created = await ctx.json("/api/custom-mcp", {
      method: "POST",
      body: {
        displayName: "Probe MCP",
        service: "probe_mcp",
        endpoint: `${fake.baseUrl}/mcp`,
        transport: "streamable_http",
        auth: { type: "none" },
      },
    });
    assert.equal(created.response.status, 201, JSON.stringify(created.data));
    assert.equal(created.data.service, "probe_mcp");
    assert.equal(created.data.enabled, true);
    assert.deepEqual(created.data.actions.map((action) => action.name).sort(), ["echo", "lookup"]);
    const lookup = created.data.actions.find((action) => action.name === "lookup");
    assert.equal(lookup.operationType, "read");
    assert.equal(lookup.id, "probe_mcp.lookup");
    assert.equal(created.data.actions.find((action) => action.name === "echo").operationType, "destructive");

    const apps = await ctx.callTool("list_apps", { query: "probe mcp" });
    assert.equal(apps.structuredContent.ok, true);
    assert.deepEqual(apps.structuredContent.data, [{ service: "probe_mcp", displayName: "Probe MCP" }]);

    const search = await ctx.callTool("search_actions", { query: "lookup", service: "probe_mcp" });
    assert.deepEqual(search.structuredContent.data.map((entry) => ({ id: entry.id, available: entry.available })), [
      { id: "probe_mcp.lookup", available: true },
    ]);

    const executed = await ctx.json("/v1/actions/probe_mcp.lookup", { method: "POST", body: { input: { id: "x" } } });
    assert.equal(executed.response.status, 200, JSON.stringify(executed.data));
    assert.deepEqual(executed.data, {
      success: true,
      message: "OK",
      data: { content: [{ type: "text", text: "lookup:x" }], isError: false },
      meta: {},
    });
    assertNoAuditMetadata(executed.data, "自定义 MCP 执行结果");

    fake.control.failTools = true;
    const failedSync = await ctx.json("/api/custom-mcp/probe_mcp/sync", { method: "POST", body: {} });
    assert.equal(failedSync.response.status, 200, JSON.stringify(failedSync.data));
    assert.deepEqual(failedSync.data.actions.map((action) => action.name).sort(), ["echo", "lookup"]);
    assert.equal(typeof failedSync.data.syncError, "string");
    assert.ok(failedSync.data.syncError.length > 0);
    assert.equal(failedSync.text.includes("secret"), false);

    const stillExecutable = await ctx.json("/v1/actions/probe_mcp.lookup", { method: "POST", body: { input: { id: "y" } } });
    assert.equal(stillExecutable.response.status, 200, JSON.stringify(stillExecutable.data));
    assert.match(JSON.stringify(stillExecutable.data.data), /lookup:y/);
    const mcpExecuted = await ctx.callTool("execute_action", { actionId: "probe_mcp.lookup", input: { id: "z" } });
    assert.deepEqual(mcpExecuted.structuredContent, {
      ok: true,
      data: { content: [{ type: "text", text: "lookup:z" }], isError: false },
    });

    fake.control.failTools = false;
    const synced = await ctx.json("/api/custom-mcp/probe_mcp/sync", { method: "POST", body: {} });
    assert.equal(synced.response.status, 200, JSON.stringify(synced.data));
    assert.deepEqual(synced.data.actions.map((action) => action.name).sort(), ["echo", "lookup"]);
    assert.equal(synced.data.syncError, undefined);

    const deleted = await ctx.json("/api/custom-mcp/probe_mcp", { method: "DELETE" });
    assert.equal(deleted.response.status, 200);
    assert.deepEqual(deleted.data, { deleted: true });
    const remaining = await ctx.json("/api/custom-mcp");
    assert.equal(remaining.response.status, 200);
    assert.deepEqual(remaining.data, []);
    assert.equal(ctx.runsCount(), 0, "自定义 MCP 执行后 runs 表应为 0 行");
  } finally {
    await ctx.cleanup();
    await fake.close();
  }
});

test("Provider 文件与 catalog 校验和未变，KEEP 集合保持一致", async () => {
  const providerDirs = (await readdir(join(VENDOR, "src", "providers"), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  assert.deepEqual(providerDirs, [...KEEP].sort());

  const catalogApps = (await readdir(join(VENDOR, "assets", "open-connector", "catalog", "apps")))
    .filter((name) => name !== "empty")
    .sort();
  assert.deepEqual(catalogApps, KEEP.map((service) => `${service}.json`).sort());

  const upstream = await readFile(join(VENDOR, "UPSTREAM.md"), "utf8");
  const section = upstream.split(/^## /m).find((part) => part.split("\n")[0].includes("保留文件校验和"));
  assert.ok(section, "UPSTREAM.md 缺少保留文件校验和章节");
  const manifest = new Map();
  for (const line of section.split("\n")) {
    const match = /^\|\s*`([^`]+)`\s*\|\s*`([0-9a-f]{64})`\s*\|\s*$/.exec(line.trim());
    if (match) manifest.set(match[1], match[2]);
  }
  const files = [];
  for (const service of KEEP) {
    for (const file of await walk(join(VENDOR, "src", "providers", service))) {
      files.push(join("src", "providers", service, file));
    }
    files.push(join("assets", "open-connector", "catalog", "apps", `${service}.json`));
  }
  files.sort();
  assert.deepEqual([...manifest.keys()].sort(), files);
  for (const file of files) {
    const digest = createHash("sha256").update(await readFile(join(VENDOR, file))).digest("hex");
    assert.equal(digest, manifest.get(file), `${file} 与 UPSTREAM.md 校验和不一致`);
  }
  assert.equal(await exists(join(VENDOR, "UPSTREAM.md")), true);
});
