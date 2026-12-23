import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { installBundled, installTestProvider, lanAddress, makeApp, mcpRaw, TOKEN } from "./helpers.js";
import { MCP_TOOLS, OPENAPI_PATH_METHODS, OPENAPI_PATHS } from "../scripts/runtime-contract.mjs";

const UNAUTHORIZED_MESSAGE = "A valid local bearer token is required.";
const MCP_ACCEPT = "application/json, text/event-stream";

function mcpRpc(method, params, id = 1, extra = {}) {
  return { jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }), ...extra };
}

const ALLOWED_OPENAPI_PATHS = OPENAPI_PATHS;

// 目标外能力与自写访问层入口：带 Token 必须 404（边缘拒绝），未授权时 401。
const OUT_OF_BOUNDS = [
  ["GET", "/docs"],
  ["GET", "/.well-known/oauth-authorization-server"],
  ["GET", "/.well-known/oauth-protected-resource"],
  ["GET", "/oauth/mcp"],
  ["POST", "/oauth/mcp"],
  ["GET", "/oauth/jwks"],
  ["GET", "/oauth/saas/complete"],
  ["GET", "/oauth/managed-project"],
  ["GET", "/oauth/sources/github"],
  ["POST", "/v1/proxy/github"],
  ["GET", "/v1/apps"],
  ["GET", "/v1/apps/authenticated"],
  ["GET", "/v1/apps/services/github"],
  ["GET", "/v1/connections"],
  ["GET", "/v1/connections/by-id/abc"],
  ["GET", "/v1/connection-requests/abc"],
  ["GET", "/v1/providers/github/trigger-permissions"],
  ["POST", "/v1/providers/github/triggers/demo/execute"],
  ["POST", "/v1/providers/slackbot/events/verify"],
  ["POST", "/v1/providers/microsoft_teams_bot/events/verify"],
  ["POST", "/v1/providers/feishu_app_bot/events/verify"],
  ["GET", "/api/runs"],
  ["GET", "/api/runs/abc"],
  ["GET", "/api/runtime-tokens"],
  ["GET", "/api/runtime-policy"],
  ["GET", "/api/scopes/tenant"],
  ["GET", "/api/files"],
  ["POST", "/api/files"],
  ["GET", "/api/trigger-subscriptions"],
  ["POST", "/api/trigger-subscriptions/abc/cancel"],
  ["GET", "/api/oauth-clients"],
  ["GET", "/api/marketplace"],
  ["GET", "/api/marketplace/discovery"],
  ["GET", "/api/provider-preferences"],
  ["POST", "/api/oauth/connection-requests"],
  ["GET", "/api/auth/session"],
  ["POST", "/api/auth/logout"],
  ["GET", "/api/connection-requests/abc"],
  // 目标外自写访问层入口；OpenAPI 列出的控制面路径另行验证可达。
  ["GET", "/v1/openapi.json"],
  ["GET", "/v1/connectors"],
  ["GET", "/v1/actions/echo_probe.echo/guide"],
  ["POST", "/api/actions/echo_probe.echo/execute"],
  ["GET", "/v1/actions/search/extra"],
  ["GET", "/mcp/unknown"],
  ["GET", "/nope"],
  ["GET", "/api/nope"],
  ["GET", "/v1/nope"],
];

test("边缘健康检查、静态控制台与路径穿越拒绝", async () => {
  const ctx = await makeApp();
  try {
    const health = await ctx.json("/health", { token: null });
    assert.equal(health.response.status, 200);
    assert.deepEqual(health.data, { ok: true, version: "0.1.0" });
    const healthWrongToken = await ctx.json("/health", { token: "wrong-token" });
    assert.equal(healthWrongToken.response.status, 200);
    const healthPost = await ctx.json("/health", { method: "POST", token: null, body: {} });
    assert.equal(healthPost.response.status, 404);

    const unauthorized = await ctx.json("/api/status", { token: null });
    assert.equal(unauthorized.response.status, 401);
    const status = await ctx.json("/api/status");
    assert.equal(status.response.status, 200);
    assert.equal(status.data.connectors.total, 0);
    assert.equal(status.data.runtimeRef, "OpenConnector 1.12.1");
    assert.equal(status.data.publicOrigin, ctx.config.publicOrigin);

    const index = await ctx.request("/", { token: null });
    assert.equal(index.status, 200);
    assert.match(index.headers.get("content-type") ?? "", /text\/html/);
    assert.match(await index.text(), /Any Connectors/i);
    assert.equal((await ctx.request("/index.html", { token: null })).status, 200);
    const favicon = await ctx.request("/favicon.svg", { token: null });
    assert.equal(favicon.status, 200);
    assert.match(favicon.headers.get("content-type") ?? "", /image\/svg\+xml/);
    const script = await ctx.request("/assets/app.js", { token: null });
    assert.equal(script.status, 200);
    assert.match(script.headers.get("content-type") ?? "", /text\/javascript/);
    const styles = await ctx.request("/assets/styles.css", { token: null });
    assert.equal(styles.status, 200);
    assert.match(styles.headers.get("content-type") ?? "", /text\/css/);
    const head = await ctx.request("/", { method: "HEAD", token: null });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");

    // 编码/明文路径穿越、非法文件名与不存在的静态资源一律拒绝。
    for (const path of [
      "/assets/..%2f..%2fpackage.json",
      "/assets/%2e%2e%2fpackage.json",
      "/assets/..%2fpackage.json",
      "/assets/.env",
      "/assets/",
      "/assets/app.js/",
      "/assets/missing.js",
    ]) {
      const response = await ctx.request(path, { token: null });
      assert.equal(response.status, 404, `${path} 应拒绝`);
    }
    const traversalWithToken = await ctx.request("/assets/../package.json");
    assert.equal(traversalWithToken.status, 404);
    const sourcePath = await ctx.request("/src/app.js");
    assert.equal(sourcePath.status, 404);
    const sourceAnonymous = await ctx.request("/src/app.js", { token: null });
    assert.equal(sourceAnonymous.status, 401);
  } finally {
    await ctx.cleanup();
  }
});

test("鉴权：公开路径、401 形状与非法 Token", async () => {
  const ctx = await makeApp();
  try {
    // 公开路径：/health、/openapi.json、/oauth/callback*。
    for (const path of ["/health", "/openapi.json"]) {
      const anon = await ctx.request(path, { token: null });
      assert.equal(anon.status, 200, `${path} 应公开`);
      const wrong = await ctx.request(path, { token: "wrong-token" });
      assert.equal(wrong.status, 200, `${path} 对错误 Token 仍公开`);
    }
    for (const options of [{ token: null }, { token: "wrong-token" }]) {
      const callback = await ctx.json("/oauth/callback", options);
      assert.equal(callback.response.status, 400, "OAuth 回调应公开但缺少 state/code 返回 400");
      assert.equal(callback.data.error.code, "invalid_oauth_callback");
    }

    const protectedGet = [
      "/v1/health",
      "/v1/providers",
      "/v1/actions/search?query=x",
      "/mcp/tools",
      "/mcp/unknown",
      "/api/status",
      "/api/connectors",
      "/api/actions/echo_probe.echo",
      "/api/runs",
      "/api/nope",
    ];
    const protectedPost = ["/mcp", "/v1/actions/nope.missing", "/api/actions/echo_probe.echo/execute"];
    for (const path of protectedGet) {
      for (const token of [null, "wrong-token"]) {
        const result = await ctx.json(path, { token, headers: path === "/mcp" ? { accept: MCP_ACCEPT } : {} });
        assert.equal(result.response.status, 401, `${path} (${token ?? "no token"}) 应 401`);
        assert.match(result.response.headers.get("www-authenticate") ?? "", /Bearer/);
        if (path.startsWith("/v1/")) {
          assert.deepEqual(result.data, {
            success: false,
            message: UNAUTHORIZED_MESSAGE,
            data: null,
            errorCode: "unauthorized",
            meta: {},
          });
        } else {
          assert.deepEqual(result.data, { error: { code: "unauthorized", message: UNAUTHORIZED_MESSAGE } });
        }
      }
    }
    for (const path of protectedPost) {
      for (const token of [null, "wrong-token"]) {
        const result = await ctx.json(path, {
          method: "POST",
          token,
          headers: path === "/mcp" ? { accept: MCP_ACCEPT } : {},
          body: path === "/mcp" ? mcpRpc("tools/list", {}) : {},
        });
        assert.equal(result.response.status, 401, `${path} (${token ?? "no token"}) 应 401`);
        assert.match(result.response.headers.get("www-authenticate") ?? "", /Bearer/);
        if (path.startsWith("/v1/")) {
          assert.deepEqual(result.data, {
            success: false,
            message: UNAUTHORIZED_MESSAGE,
            data: null,
            errorCode: "unauthorized",
            meta: {},
          });
        } else {
          assert.deepEqual(result.data, { error: { code: "unauthorized", message: UNAUTHORIZED_MESSAGE } });
        }
      }
    }

    // 格式错误/不完整的 Authorization 均视为未授权。
    const malformed = [
      "Basic abc",
      "Bearer",
      "Bearer ",
      "bearer",
      "Token test-runtime-token-0123456789",
      `Bearer  ${TOKEN}`,
      `Bearer ${TOKEN} extra`,
    ];
    for (const authorization of malformed) {
      for (const path of ["/v1/health", "/mcp/tools", "/api/status"]) {
        const response = await ctx.request(path, { token: null, headers: { authorization } });
        assert.equal(response.status, 401, `${path} 对非法 Authorization ${JSON.stringify(authorization)} 应 401`);
      }
    }

    // 合法 Token（含小写 bearer scheme）可通过。
    const lowercase = await ctx.request("/v1/health", { token: null, headers: { authorization: `bearer ${TOKEN}` } });
    assert.equal(lowercase.status, 200);
    const v1Health = await ctx.json("/v1/health");
    assert.equal(v1Health.response.status, 200);
    assert.deepEqual(v1Health.data, {
      success: true,
      message: "OK",
      data: { ok: true, runtime: "oomol-connect" },
      meta: {},
    });
    const mcpTools = await ctx.json("/mcp/tools");
    assert.equal(mcpTools.response.status, 200);
    assert.equal(mcpTools.data.tools.length, 4);
  } finally {
    await ctx.cleanup();
  }
});

test("越界与未知路径：带 Token 404、未授权 401，目标外自写接口不可达", async () => {
  const ctx = await makeApp();
  try {
    for (const [method, path] of OUT_OF_BOUNDS) {
      const options = { method, body: method === "GET" ? undefined : {} };
      const authorized = await ctx.json(path, options);
      assert.equal(authorized.response.status, 404, `${method} ${path} 带 Token 应 404`);
      const anonymous = await ctx.json(path, { ...options, token: null });
      assert.equal(anonymous.response.status, 401, `${method} ${path} 未授权应 401`);
    }

    // 仍被边缘拒绝的目标外控制面/自写路由返回统一 404 JSON，而不是 runtime 的成功响应。
    for (const path of ["/api/runs", "/api/runtime-tokens", "/api/actions/echo_probe.echo/execute", "/v1/connectors"]) {
      const result = await ctx.json(path);
      assert.equal(result.response.status, 404);
      assert.deepEqual(result.data, { error: { code: "not_found", message: "Not found." } });
    }

    // 方法处理：MCP 的 405 由 runtime 处理；其它方法明确 404/405。
    const getMcp = await ctx.json("/mcp", { method: "GET" });
    assert.equal(getMcp.response.status, 405);
    assert.deepEqual(getMcp.data, { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });
    const deleteMcp = await ctx.json("/mcp", { method: "DELETE" });
    assert.equal(deleteMcp.response.status, 405);
    for (const method of ["PUT", "PATCH", "OPTIONS"]) {
      const response = await ctx.request("/mcp", { method, body: method === "OPTIONS" ? undefined : {} });
      assert.ok([404, 405].includes(response.status), `${method} /mcp 应明确 404/405，实际 ${response.status}`);
    }
    assert.equal((await ctx.request("/mcp", { method: "GET", token: null })).status, 401);
    assert.equal((await ctx.request("/v1/health", { method: "OPTIONS", token: null })).status, 401);
    assert.equal((await ctx.request("/v1/health", { method: "OPTIONS" })).status, 404);
    assert.equal((await ctx.request("/api/connectors", { method: "OPTIONS" })).status, 404);
  } finally {
    await ctx.cleanup();
  }
});

test("MCP 原始传输转发：方法、Accept/Content-Type 与解析错误由 runtime 处理", async () => {
  const ctx = await makeApp();
  try {
    const initialize = await mcpRaw(ctx, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "raw-test", version: "1.0.0" } });
    assert.equal(initialize.status, 200);
    assert.equal(initialize.body.result.protocolVersion, "2025-11-25");
    assert.deepEqual(initialize.body.result.serverInfo, { name: "oomol-connect", version: "0.1.0" });
    assert.deepEqual(Object.keys(initialize.body.result.capabilities), ["tools"]);
    assert.match(initialize.body.result.instructions, /list_apps/);
    assert.doesNotMatch(initialize.body.result.instructions, /list_connections|\bpolicy\b|connectionName|audit/i);

    const listed = await mcpRaw(ctx, "tools/list", {});
    assert.equal(listed.status, 200);
    assert.deepEqual(listed.body.result.tools.map((tool) => tool.name), MCP_TOOLS);
    assert.equal(JSON.stringify(listed.body).includes("list_connections"), false);

    const getMcp = await ctx.json("/mcp", { method: "GET" });
    assert.equal(getMcp.response.status, 405);
    assert.deepEqual(getMcp.data, { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });
    const deleteMcp = await ctx.json("/mcp", { method: "DELETE" });
    assert.equal(deleteMcp.response.status, 405);
    assert.deepEqual(deleteMcp.data, { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });

    // 缺少 text/event-stream 的 Accept 由 runtime 返回 406。
    const acceptOnlyJson = await ctx.request("/mcp", {
      method: "POST",
      headers: { accept: "application/json" },
      body: mcpRpc("tools/list", {}),
    });
    assert.equal(acceptOnlyJson.status, 406);

    // 畸形 JSON 由 runtime 返回 400 JSON-RPC Parse error。
    const malformed = await ctx.app.fetch(new Request(`${ctx.config.publicOrigin}/mcp`, {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, accept: MCP_ACCEPT, "content-type": "application/json" },
      body: "{",
    }));
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), {
      jsonrpc: "2.0",
      error: { code: -32700, message: "Parse error: Invalid JSON" },
      id: null,
    });

    // 缺少 Content-Type 的 POST 由 runtime 返回 415。
    const missingContentType = await ctx.app.fetch(new Request(`${ctx.config.publicOrigin}/mcp`, {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, accept: MCP_ACCEPT },
      body: JSON.stringify(mcpRpc("tools/list", {})),
    }));
    assert.equal(missingContentType.status, 415);

    // 响应头保持 runtime 原生 MCP 传输（JSON 或 SSE 事件流），不做缓冲/改写。
    assert.match(listed.response.headers.get("content-type") ?? "", /^(application\/json|text\/event-stream)/);
  } finally {
    await ctx.cleanup();
  }
});

test("OpenAPI：公开发现文档恰为 23 条目标路径，/mcp 描述 4 工具且无禁用词", async () => {
  const ctx = await makeApp();
  try {
    const anonymous = await ctx.json("/openapi.json", { token: null });
    assert.equal(anonymous.response.status, 200);
    const withWrongToken = await ctx.json("/openapi.json", { token: "wrong-token" });
    assert.equal(withWrongToken.response.status, 200);
    const authorized = await ctx.json("/openapi.json");
    assert.equal(authorized.response.status, 200);
    assert.deepEqual(withWrongToken.data, authorized.data, "公开发现文档不应随 Token 变化");

    const document = authorized.data;
    assert.deepEqual(Object.keys(document.paths).sort(), [...ALLOWED_OPENAPI_PATHS].sort());
    for (const [path, expectedMethods] of Object.entries(OPENAPI_PATH_METHODS)) {
      const actual = Object.keys(document.paths[path] || {})
        .filter((key) => ["get", "post", "put", "patch", "delete"].includes(key))
        .sort();
      assert.deepEqual(actual, [...expectedMethods].sort(), `${path} 的 OpenAPI 方法应与边缘白名单一致`);
    }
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
    assert.deepEqual((document.tags ?? []).map((tag) => tag.name).sort(), ["Catalog", "Connections", "MCP", "OAuth", "System"]);

    const mcpPost = document.paths["/mcp"].post;
    for (const name of MCP_TOOLS) {
      assert.match(mcpPost.description ?? "", new RegExp(`\\b${name}\\b`));
    }
    assert.doesNotMatch(JSON.stringify(document.paths["/mcp"]), /list_connections/);
    assert.doesNotMatch(JSON.stringify(document.paths["/mcp/tools"]), /list_connections/);

    const actionPost = document.paths["/v1/actions/{actionId}"].post;
    const requestSchema = actionPost.requestBody.content["application/json"].schema;
    assert.deepEqual(Object.keys(requestSchema.properties).sort(), ["input"]);
    assert.equal(JSON.stringify(actionPost).includes("connectionName"), false);
    assert.equal(JSON.stringify(actionPost).includes("redactInputPaths"), false);
    assert.equal(JSON.stringify(actionPost).includes("Idempotency"), false);
    assert.equal(JSON.stringify(actionPost).includes("executionId"), false);
    assert.equal(JSON.stringify(actionPost).includes("auditPersisted"), false);
    const successSchema = actionPost.responses["200"].content["application/json"].schema;
    assert.deepEqual(successSchema.properties.meta.properties ?? {}, {});
    assert.equal("executionId" in (successSchema.properties.meta.properties ?? {}), false);

    const openapiText = JSON.stringify(document);
    const banned = [
      "list_connections", "connectionName", "redactInputPaths", "executionId", "auditPersisted",
      "remoteExecutionId", "Idempotency", "idempotency", "/api/runs", "/api/files", "/api/trigger",
      "/api/marketplace", "/api/oauth-clients", "/api/runtime-tokens", "/api/runtime-policy", "/api/scopes",
      "/v1/proxy", "/v1/apps", "/v1/connections", "/v1/connection-requests", "/api/oauth/connection-requests",
      "/oauth/mcp", "/oauth/jwks", "/.well-known", "/oauth/saas", "/docs", "Execution Policy",
      "execution policy", "named connection", "multiple accounts", "SaaS", "marketplace", "transit", "audit",
      "trigger", "proxy",
    ];
    for (const word of banned) {
      assert.equal(openapiText.includes(word), false, `OpenAPI 仍包含禁用词：${word}`);
    }
    assert.equal(/\bpolicy\b/i.test(openapiText), false);
    assert.equal(/\bscope\b/i.test(openapiText), false);
    assert.equal(/\btokens?\b/i.test(openapiText), false);
    assert.equal(/\b(?:runs|files|triggers?|proxies|proxy)\b/i.test(openapiText), false);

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
      assert.ok(document.components.schemas[ref.slice("#/components/schemas/".length)], `OpenAPI 引用无效：${ref}`);
    }
  } finally {
    await ctx.cleanup();
  }
});

test("控制面适配：Provider 列表/详情、动作搜索与包启停经边缘可用", async (t) => {
  const ctx = await makeApp();
  try {
    const installed = await installBundled(ctx.app, ctx.request, "hackernews");
    assert.equal(installed.service, "hackernews");
    const connectors = await ctx.json("/api/connectors");
    assert.equal(connectors.response.status, 200);
    assert.equal(connectors.data.connectors.length, 1);
    assert.equal(connectors.data.connectors[0].service, "hackernews");
    assert.equal(connectors.data.connectors[0].actionCount, 14);
    assert.equal(connectors.data.connectors[0].status, "connected");

    const detail = await ctx.json("/api/connectors/hackernews");
    assert.equal(detail.response.status, 200);
    assert.equal(detail.data.displayName, "Hacker News");
    assert.equal(detail.data.actions.length, 14);
    assert.equal(detail.data.homepageUrl, "https://news.ycombinator.com");

    // /v1/actions/search 保留 runtime 原生 HTTP 形状（含 schema）。
    const search = await ctx.json("/v1/actions/search?query=item&limit=2");
    assert.equal(search.response.status, 200);
    assert.equal(search.data.success, true);
    assert.equal(search.data.data.length, 2);
    assert.equal(search.data.data[0].id.startsWith("hackernews."), true);
    assert.equal(search.data.data[0].authenticated, false, "no-auth Provider 不需要凭据连接");
    assert.equal("inputSchema" in search.data.data[0], true);
    assert.equal("outputSchema" in search.data.data[0], true);
    if (process.env.ANY_CONNECTORS_NETWORK_TESTS !== "1") {
      t.diagnostic("跳过 Hacker News 外网执行；设置 ANY_CONNECTORS_NETWORK_TESTS=1 运行。");
    } else {
      const execute = await ctx.json("/v1/actions/hackernews.get_item", { method: "POST", body: { input: { id: 8863 } } });
      assert.equal(execute.response.status, 200);
      assert.equal(execute.data.data.id, 8863);
      assert.equal("executionId" in (execute.data.meta || {}), false);
    }

    // 禁用后动作不可用；启用后恢复。
    const disable = await ctx.json("/api/packages/hackernews/disable", { method: "POST", body: {} });
    assert.equal(disable.response.status, 200);
    const disabledConnectors = await ctx.json("/api/connectors");
    assert.equal(disabledConnectors.data.connectors[0].status, "disabled");
    const disabledDetail = await ctx.json("/api/connectors/hackernews");
    assert.equal(disabledDetail.data.disabledPackage, true);
    const blockedSearch = await ctx.json("/v1/actions/search?query=item");
    assert.equal(blockedSearch.response.status, 200);
    assert.equal(blockedSearch.data.data.length, 0);
    const blockedExecute = await ctx.json("/v1/actions/hackernews.get_item", { method: "POST", body: { input: { id: 1 } } });
    assert.equal(blockedExecute.response.status, 404);
    assert.equal(blockedExecute.data.errorCode, "unknown_action");

    const enable = await ctx.json("/api/packages/hackernews/enable", { method: "POST", body: {} });
    assert.equal(enable.response.status, 200);
    const enabledConnectors = await ctx.json("/api/connectors");
    assert.equal(enabledConnectors.data.connectors[0].status, "connected");
    const searchAgain = await ctx.json("/v1/actions/search?query=item&limit=1");
    assert.equal(searchAgain.data.data.length, 1);

    const removed = await ctx.json("/api/packages/hackernews", { method: "DELETE" });
    assert.equal(removed.response.status, 200);
    assert.equal((await ctx.json("/api/connectors")).data.connectors.length, 0);
  } finally {
    await ctx.cleanup();
  }
});

test("控制面适配：GitHub 复杂 Provider 的详情、OAuth 配置与授权链接经边缘可用", async () => {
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
    assert.equal(detail.data.oauthClient.configured, false);
    assert.equal(detail.data.oauthClient.expectedRedirectUri, `${ctx.config.publicOrigin}/oauth/callback`);
    assert.equal(JSON.stringify(detail.data).includes("trigger"), false, "Provider 元数据不应暴露触发器字段");

    const oauthConfig = await ctx.json("/api/connectors/github/oauth/config", {
      method: "PUT", body: { clientId: "test-oauth-client", clientSecret: "test-oauth-secret" },
    });
    assert.equal(oauthConfig.response.status, 200, JSON.stringify(oauthConfig.data));
    assert.equal(oauthConfig.data.configured, true);
    assert.equal(JSON.stringify(oauthConfig.data).includes("test-oauth-secret"), false);
    const oauthStart = await ctx.json("/api/connectors/github/oauth/start", { method: "POST", body: {} });
    assert.equal(oauthStart.response.status, 200, JSON.stringify(oauthStart.data));
    const url = new URL(oauthStart.data.authorizationUrl);
    assert.equal(url.origin, "https://github.com");
    assert.equal(url.pathname, "/login/oauth/authorize");
    assert.equal(url.searchParams.get("client_id"), "test-oauth-client");
    assert.equal(url.searchParams.get("redirect_uri"), `${ctx.config.publicOrigin}/oauth/callback`);
    assert.equal(JSON.stringify(oauthStart.data).includes("test-oauth-secret"), false);

    // setup 经 /v1 可见，且裁剪触发器元数据、OAuth 回调地址与边缘公开地址一致。
    const setup = await ctx.json("/v1/providers/github/setup?locale=zh-CN");
    assert.equal(setup.response.status, 200);
    assert.equal(setup.data.data.service, "github");
    assert.deepEqual(setup.data.data.auth.map((auth) => auth.type).sort(), ["api_key", "custom_credential", "oauth2"]);
    assert.equal(setup.data.data.oauthClient.configured, true);
    assert.equal(setup.data.data.oauthClient.expectedRedirectUri, `${ctx.config.publicOrigin}/oauth/callback`);
    assert.equal(JSON.stringify(setup.data).includes("trigger"), false);
  } finally {
    await ctx.cleanup();
  }
});

test("控制面适配：企业微信机器人 Provider 的官网与接入帮助经边缘可见", async () => {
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
  } finally {
    await ctx.cleanup();
  }
});

async function fakeMcpServer() {
  const address = lanAddress();
  if (!address) return undefined;
  const server = createServer(async (req, res) => {
    if (req.method !== "POST") { res.writeHead(405); res.end(); return; }
    let raw = "";
    for await (const chunk of req) raw += chunk;
    let message;
    try { message = JSON.parse(raw); } catch { res.writeHead(400); res.end(); return; }
    if (message.method === "notifications/initialized" || message.method?.startsWith("notifications/")) {
      res.writeHead(202);
      res.end();
      return;
    }
    const send = (result) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
    };
    if (message.method === "initialize") {
      send({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "edge-fake-mcp", version: "1.0.0" } });
      return;
    }
    if (message.method === "tools/list") {
      send({
        tools: [{
          name: "echo",
          description: "Echo text back for edge tests.",
          inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false },
        }],
      });
      return;
    }
    if (message.method === "tools/call") {
      send({ content: [{ type: "text", text: `echo:${message.params?.arguments?.text ?? ""}` }], isError: false });
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } }));
  });
  await new Promise((resolve) => server.listen(0, address, resolve));
  return {
    url: `http://${address}:${server.address().port}/mcp`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("OpenAPI 列出的控制面路径经边缘可达，禁用路径与适配器边界不变", async (t) => {
  const ctx = await makeApp();
  const fake = await fakeMcpServer();
  if (!fake) t.diagnostic("没有可用于假 MCP 服务的非回环 IPv4 地址；跳过 /api/custom-mcp/{service} 参数化路径。");
  try {
    await installTestProvider(ctx, "echo");
    await installTestProvider(ctx, "credential");
    await installBundled(ctx.app, ctx.request, "github");

    const probed = new Set();

    // /health、/v1/* 与 MCP：OpenAPI 中除控制面外的路径。
    probed.add("/health");
    assert.equal((await ctx.request("/health", { token: null })).status, 200);
    probed.add("/v1/health");
    assert.equal((await ctx.request("/v1/health")).status, 200);
    probed.add("/v1/providers");
    assert.equal((await ctx.request("/v1/providers")).status, 200);
    probed.add("/v1/providers/{service}/setup");
    assert.equal((await ctx.request("/v1/providers/echo_probe/setup?locale=zh-CN")).status, 200);
    probed.add("/v1/actions");
    assert.equal((await ctx.request("/v1/actions")).status, 200);
    probed.add("/v1/actions/search");
    assert.equal((await ctx.request("/v1/actions/search?query=echo&service=echo_probe")).status, 200);
    probed.add("/v1/actions/{actionId}");
    const executed = await ctx.json("/v1/actions/echo_probe.echo", { method: "POST", body: { input: { message: "hi" } } });
    assert.equal(executed.response.status, 200);
    assert.deepEqual(executed.data.meta, {});
    assert.equal((await ctx.request("/v1/actions/echo_probe.echo")).status, 200);
    probed.add("/mcp");
    assert.equal((await mcpRaw(ctx, "tools/list", {})).status, 200);
    probed.add("/mcp/tools");
    assert.equal((await ctx.request("/mcp/tools")).status, 200);

    // /api/providers*、/api/actions*：控制面转发（适配器之外的目标 OpenAPI 路径）。
    probed.add("/api/providers");
    const providers = await ctx.json("/api/providers?locale=zh-CN");
    assert.equal(providers.response.status, 200);
    assert.ok(providers.data.some((provider) => provider.service === "echo_probe"));
    probed.add("/api/providers/{service}");
    const providerDetail = await ctx.json("/api/providers/echo_probe?locale=zh-CN");
    assert.equal(providerDetail.response.status, 200);
    assert.equal(providerDetail.data.service, "echo_probe");
    probed.add("/api/actions");
    const actions = await ctx.json("/api/actions");
    assert.equal(actions.response.status, 200);
    assert.ok(Array.isArray(actions.data) && actions.data.some((action) => action.id === "echo_probe.echo"));
    probed.add("/api/actions/search");
    const consoleSearch = await ctx.json("/api/actions/search?query=echo&service=echo_probe");
    assert.equal(consoleSearch.response.status, 200);
    assert.equal(consoleSearch.data[0].id, "echo_probe.echo");
    probed.add("/api/actions/{actionId}");
    assert.equal((await ctx.json("/api/actions/echo_probe.echo")).response.status, 200);
    probed.add("/api/actions/{actionId}/agent.md");
    const consoleGuide = await ctx.request("/api/actions/echo_probe.echo/agent.md");
    assert.equal(consoleGuide.status, 200);
    assert.match(consoleGuide.headers.get("content-type") ?? "", /text\/markdown/);

    // /api/connections*：默认连接可查询、保存、删除。
    probed.add("/api/connections");
    const connections = await ctx.json("/api/connections");
    assert.equal(connections.response.status, 200);
    assert.ok(Array.isArray(connections.data));
    assert.equal(connections.data.every((entry) => !("connectionName" in entry) && !("default" in entry)), true);
    probed.add("/api/connections/{service}");
    const connectionSecret = "edge-control-plane-secret";
    const saved = await ctx.json("/api/connections/probe_cred", {
      method: "PUT", body: { authType: "api_key", values: { apiKey: connectionSecret } },
    });
    assert.equal(saved.response.status, 200, JSON.stringify(saved.data));
    assert.equal(saved.data.configured, true);
    assert.equal(JSON.stringify(saved.data).includes(connectionSecret), false);
    assert.equal((await ctx.json("/api/connections")).data.some((entry) => entry.service === "probe_cred"), true);
    const removed = await ctx.json("/api/connections/probe_cred", { method: "DELETE", body: { revoke: false } });
    assert.equal(removed.response.status, 200, JSON.stringify(removed.data));
    assert.equal((await ctx.json("/api/connections")).data.some((entry) => entry.service === "probe_cred" && entry.configured), false);

    // /api/oauth/*：配置列表、保存/删除与授权发起。
    probed.add("/api/oauth/configs");
    assert.equal((await ctx.json("/api/oauth/configs")).response.status, 200);
    probed.add("/api/oauth/configs/{service}");
    const oauthSecret = "edge-oauth-client-secret";
    const config = await ctx.json("/api/oauth/configs/github", {
      method: "PUT", body: { clientId: "edge-oauth-client", clientSecret: oauthSecret },
    });
    assert.equal(config.response.status, 200, JSON.stringify(config.data));
    assert.equal(config.data.configured, true);
    assert.equal(JSON.stringify(config.data).includes(oauthSecret), false);
    const configs = await ctx.json("/api/oauth/configs");
    assert.equal(configs.response.status, 200);
    assert.equal(configs.data.some((entry) => entry.service === "github"), true);
    probed.add("/api/oauth/authorizations");
    const authorization = await ctx.json("/api/oauth/authorizations", { method: "POST", body: { service: "github" } });
    assert.equal(authorization.response.status, 200, JSON.stringify(authorization.data));
    assert.match(authorization.data.authorizationUrl, /^https:\/\/github\.com\/login\/oauth\/authorize/);
    assert.equal(JSON.stringify(authorization.data).includes(oauthSecret), false);
    const configRemoved = await ctx.json("/api/oauth/configs/github", { method: "DELETE" });
    assert.equal(configRemoved.response.status, 200, JSON.stringify(configRemoved.data));

    // /api/custom-mcp*：列表、新增、详情/更新/同步/删除。
    probed.add("/api/custom-mcp");
    assert.equal((await ctx.json("/api/custom-mcp")).response.status, 200);
    if (fake) {
      const created = await ctx.json("/api/custom-mcp", {
        method: "POST",
        body: {
          displayName: "Edge MCP",
          service: "edge_mcp",
          endpoint: fake.url,
          transport: "streamable_http",
          auth: { type: "none" },
        },
      });
      assert.equal(created.response.status, 201, JSON.stringify(created.data));
      assert.equal(created.data.service, "edge_mcp");
      assert.deepEqual(created.data.actions.map((action) => action.name), ["echo"]);
      probed.add("/api/custom-mcp/{service}");
      const mcpDetail = await ctx.json("/api/custom-mcp/edge_mcp");
      assert.equal(mcpDetail.response.status, 200);
      assert.equal(mcpDetail.data.service, "edge_mcp");
      const patched = await ctx.json("/api/custom-mcp/edge_mcp", {
        method: "PATCH", body: { displayName: "Edge MCP Updated", enabled: true },
      });
      assert.equal(patched.response.status, 200, JSON.stringify(patched.data));
      assert.equal(patched.data.displayName, "Edge MCP Updated");
      probed.add("/api/custom-mcp/{service}/sync");
      const synced = await ctx.json("/api/custom-mcp/edge_mcp/sync", { method: "POST", body: {} });
      assert.equal(synced.response.status, 200, JSON.stringify(synced.data));
      assert.equal(synced.data.actions.some((action) => action.name === "echo"), true);
      const deleted = await ctx.json("/api/custom-mcp/edge_mcp", { method: "DELETE" });
      assert.equal(deleted.response.status, 200, JSON.stringify(deleted.data));
      assert.deepEqual(deleted.data, { deleted: true });
    } else {
      // 无 LAN 假服务时仍验证路由已转发（非法输入由 runtime 拒绝为 400，而不是边缘 404）。
      const invalidCreate = await ctx.json("/api/custom-mcp", { method: "POST", body: {} });
      assert.equal(invalidCreate.response.status, 400);
    }

    // 适配器不受影响：/api/status、/api/connectors*、/api/packages* 仍由边缘处理。
    assert.equal((await ctx.json("/api/status")).response.status, 200);
    assert.equal((await ctx.json("/api/connectors")).response.status, 200);
    assert.equal((await ctx.json("/api/connectors/echo_probe")).response.status, 200);
    assert.equal((await ctx.json("/api/packages")).response.status, 200);

    // 未授权仍 401，且与新转发路径一致；鉴权形状与 native 相同。
    for (const path of [
      "/api/providers",
      "/api/providers/echo_probe",
      "/api/actions",
      "/api/actions/search?query=echo",
      "/api/connections",
      "/api/oauth/configs",
      "/api/custom-mcp",
    ]) {
      const anonymous = await ctx.json(path, { token: null });
      assert.equal(anonymous.response.status, 401, `${path} 未授权应 401`);
      assert.deepEqual(anonymous.data, {
        error: { code: "unauthorized", message: "A valid local bearer token is required." },
      });
      assert.match(anonymous.response.headers.get("www-authenticate") ?? "", /Bearer/);
    }
    for (const [method, path] of [
      ["PUT", "/api/connections/probe_cred"],
      ["POST", "/api/oauth/authorizations"],
      ["POST", "/api/custom-mcp"],
    ]) {
      const anonymous = await ctx.json(path, { method, token: null, body: {} });
      assert.equal(anonymous.response.status, 401, `${method} ${path} 未授权应 401`);
    }

    // 未列入 OpenAPI 的控制面路径仍 404（禁用能力）与 404（方法不符）。
    for (const path of [
      "/api/runs",
      "/api/runtime-tokens",
      "/api/runtime-policy",
      "/api/scopes/tenant",
      "/api/files",
      "/api/trigger-subscriptions",
      "/api/oauth-clients",
      "/api/marketplace",
      "/api/provider-preferences",
      "/api/actions/echo_probe.echo/execute",
      "/api/nope",
    ]) {
      const denied = await ctx.json(path);
      assert.equal(denied.response.status, 404, `${path} 仍应 404`);
    }
    assert.equal((await ctx.json("/api/providers", { method: "POST", body: {} })).response.status, 404);
    assert.equal((await ctx.json("/api/connections", { method: "POST", body: {} })).response.status, 404);
    assert.equal((await ctx.json("/api/oauth/authorizations")).response.status, 404);
    assert.equal((await ctx.json("/api/custom-mcp/unknown/sync")).response.status, 404);
    // 边缘方法白名单与 OpenAPI 一致：OAuth configs 仅 GET，item 仅 PUT/DELETE。
    for (const [method, path] of [
      ["POST", "/api/oauth/configs"],
      ["DELETE", "/api/oauth/configs"],
      ["GET", "/api/oauth/configs/github"],
      ["PATCH", "/api/oauth/configs/github"],
      ["PUT", "/api/oauth/authorizations"],
      ["PATCH", "/api/connections"],
      ["PATCH", "/api/providers"],
      ["POST", "/api/actions"],
    ]) {
      const rejected = await ctx.request(path, { method, body: method === "GET" ? undefined : {} });
      assert.equal(rejected.status, 404, `${method} ${path} 不应被边缘白名单放行`);
    }

    // OpenAPI 23 条路径均已实际探测且均不为 404（无 LAN 时跳过自定义 MCP 参数化路径）。
    const expectedProbed = ALLOWED_OPENAPI_PATHS.filter((path) => fake
      || (path !== "/api/custom-mcp/{service}" && path !== "/api/custom-mcp/{service}/sync"));
    assert.deepEqual([...probed].sort(), [...expectedProbed].sort());
  } finally {
    await fake?.close();
    await ctx.cleanup();
  }
});
