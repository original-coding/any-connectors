import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { makeApp, installBundled, lanAddress, saveConnection } from "./helpers.js";

async function fakeMcp(bindAddress) {
  const address = bindAddress ?? lanAddress();
  if (!address) return undefined;
  const requests = [];
  const control = { failTools: false };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    requests.push({ method: req.method, path: url.pathname, authorization: req.headers.authorization });
    if (req.method !== "POST") { res.writeHead(405); res.end(); return; }
    let raw = "";
    for await (const chunk of req) raw += chunk;
    let message;
    try { message = JSON.parse(raw); } catch { res.writeHead(400); res.end(); return; }
    if (message.method === "notifications/initialized" || message.method?.startsWith("notifications/")) {
      res.writeHead(202); res.end(); return;
    }
    const send = (result) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
    };
    if (message.method === "initialize") {
      return send({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "fake-mcp", version: "1.0.0" } });
    }
    if (message.method === "tools/list") {
      if (control.failTools) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: "simulated discovery failure" } }));
        return;
      }
      return send({ tools: [{
        name: "echo",
        description: "Echo text back for local tests.",
        inputSchema: { type: "object", properties: { text: { type: "string", description: "Text to echo." } }, required: ["text"], additionalProperties: false },
      }] });
    }
    if (message.method === "tools/call") {
      const text = message.params?.arguments?.text ?? "";
      return send({ content: [{ type: "text", text: `echo:${text}` }], isError: false });
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } }));
  });
  await new Promise((resolve) => server.listen(0, address, resolve));
  const port = server.address().port;
  return {
    baseUrl: `http://${address}:${port}`,
    requests,
    control,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("通用远端 MCP：无认证服务可发现工具并执行", async (t) => {
  const fake = await fakeMcp();
  if (!fake) { t.skip("没有可用于假 MCP 服务的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp();
  try {
    const created = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: { displayName: "Team inventory", service: "team_inventory", endpoint: `${fake.baseUrl}/mcp`, auth: { type: "none" } },
    });
    assert.equal(created.response.status, 200, JSON.stringify(created.data));
    assert.equal(created.data.service, "team_inventory");
    const detail = await ctx.json("/api/connectors/team_inventory");
    assert.equal(detail.response.status, 200);
    assert.equal(detail.data.actions.some((action) => action.name === "echo"), true);
    assert.equal(detail.data.credentialValidation, false);
    const search = await ctx.json("/v1/actions/search?query=echo&service=team_inventory");
    assert.equal(search.data.data.length, 1);
    assert.equal(search.data.data[0].id, "team_inventory.echo");
    const run = await ctx.json("/v1/actions/team_inventory.echo", { method: "POST", body: { input: { text: "local" } } });
    assert.equal(run.response.status, 200, JSON.stringify(run.data));
    assert.equal(run.data.success, true);
    assert.match(JSON.stringify(run.data.data), /echo:local/);
    assert.deepEqual(run.data.meta, {}, "自定义 MCP 执行不应产生审计 meta");
    assert.equal(JSON.stringify(run.data).includes("executionId"), false);
    assert.equal(JSON.stringify(run.data).includes("auditPersisted"), false);
    assert.equal(JSON.stringify(run.data).includes("connectionName"), false);

    // 自定义 MCP 同步使用默认连接；connectionId 选择器被忽略，不产生 500/第二份连接。
    for (const connectionId of ["ghost-id", "hackernews:default", "default"]) {
      const synced = await ctx.json("/api/custom-mcp/team_inventory/sync", {
        method: "POST", body: { connectionId },
      });
      assert.equal(synced.response.status, 200, `${connectionId}: ${JSON.stringify(synced.data)}`);
      assert.equal(synced.data.actions.some((action) => action.name === "echo"), true);
      assert.equal("syncConnectionId" in synced.data, false);
      assert.equal(JSON.stringify(synced.data).includes("unsupported_connection_name"), false);
      assert.equal(JSON.stringify(synced.data).includes("internal_error"), false);
    }
    const afterSelector = await ctx.json("/api/connectors/team_inventory");
    assert.equal(afterSelector.data.actions.some((action) => action.name === "echo"), true, "带选择器的同步保持工具快照");
    assert.equal((await ctx.json("/api/connections")).data.filter((entry) => entry.service === "team_inventory" && !entry.virtual).length, 0, "同步不创建额外连接");
    assert.equal((await ctx.json("/api/runs")).response.status, 404);
    const database = new DatabaseSync(`${ctx.dataDir}/runtime/connect.sqlite`, { readOnly: true });
    try {
      assert.equal(database.prepare("select 1 from sqlite_master where type = 'table' and name = 'runs'").get(), undefined, "最小 schema 不含 runs 审计表");
      assert.deepEqual(database.prepare("select name from sqlite_master where type = 'table' order by name").all().map((row) => row.name), ["connection_retirements", "connections", "custom_mcp", "oauth_client_configs", "oauth_states"]);
    } finally { database.close(); }
  } finally { await ctx.cleanup(); await fake.close(); }
});

test("通用远端 MCP：Headers 鉴权通过 OpenConnector 连接保存，同步失败保留上次工具", async (t) => {
  const fake = await fakeMcp();
  if (!fake) { t.skip("没有可用于假 MCP 服务的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp();
  try {
    const created = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: { displayName: "Secret inventory", service: "team_secret", endpoint: `${fake.baseUrl}/mcp`, auth: { type: "headers", headers: [{ name: "X-Api-Key", prefix: "" }] } },
    });
    assert.equal(created.response.status, 200, JSON.stringify(created.data));
    // Header-auth services need a connection before tools can be discovered.
    let detail = await ctx.json("/api/connectors/team_secret");
    assert.equal(detail.data.actions.length, 0);
    const saved = await saveConnection(ctx.request, "team_secret", { authType: "custom_credential", values: { "X-Api-Key": "secret-mcp-key" } });
    assert.equal(saved.status, 200, await saved.text());
    const synced = await ctx.json("/api/connectors/team_secret/sync", { method: "POST", body: {} });
    assert.equal(synced.response.status, 200, JSON.stringify(synced.data));
    detail = await ctx.json("/api/connectors/team_secret");
    assert.equal(detail.data.actions.some((action) => action.name === "echo"), true);
    assert.ok(detail.data.connection.healthCheckedAt, "MCP 同步成功后应记录连接健康时间");
    assert.equal(detail.data.connection.healthErrorCode, undefined);
    fake.control.failTools = true;
    const fail = await ctx.json("/api/connectors/team_secret/sync", { method: "POST", body: {} });
    assert.equal(fail.response.status, 200, JSON.stringify(fail.data));
    detail = await ctx.json("/api/connectors/team_secret");
    assert.equal(detail.data.actions.some((action) => action.name === "echo"), true);
    assert.ok(detail.data.customMcp.syncError);
    assert.equal(detail.data.connection.healthErrorCode, "mcp_sync_failed");
    const failedAt = detail.data.connection.healthCheckedAt;
    assert.ok(failedAt);
    fake.control.failTools = false;
    const tested = await ctx.json("/api/connectors/team_secret/test", { method: "POST", body: {} });
    assert.equal(tested.response.status, 200, JSON.stringify(tested.data));
    assert.equal(tested.data.tested, true);
    assert.equal(tested.data.syncError, null);
    assert.equal(tested.data.actionCount, 1);
    detail = await ctx.json("/api/connectors/team_secret");
    assert.equal(detail.data.connection.healthErrorCode, undefined);
    assert.ok(detail.data.connection.healthCheckedAt >= failedAt);
    const logs = await ctx.json("/api/logs");
    assert.equal(JSON.stringify(logs.data).includes("secret-mcp-key"), false);
  } finally { await ctx.cleanup(); await fake.close(); }
});

test("自定义 MCP 回环访问：默认拒绝、显式许可可用、OAuth2/保留地址仍拒绝", async (t) => {
  const fake = await fakeMcp("127.0.0.1");
  if (!fake) { t.skip("没有可用于回环假 MCP 服务的地址。"); return; }
  const ctx = await makeApp();
  try {
    const endpoint = `${fake.baseUrl}/mcp`;
    const denied = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: { displayName: "Loopback denied", service: "loopback_denied", endpoint, auth: { type: "headers", headers: [{ name: "Authorization", prefix: "Bearer " }] } },
    });
    assert.equal(denied.response.status, 400, JSON.stringify(denied.data));

    const headers = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: {
        displayName: "Loopback headers", service: "loopback_headers", endpoint, allowLoopback: true,
        auth: { type: "headers", headers: [{ name: "Authorization", prefix: "Bearer " }] },
      },
    });
    assert.equal(headers.response.status, 200, JSON.stringify(headers.data));
    const saved = await saveConnection(ctx.request, "loopback_headers", { authType: "custom_credential", values: { Authorization: "loopback-secret" } });
    assert.equal(saved.status, 200, await saved.text());
    const headersDetail = await ctx.json("/api/connectors/loopback_headers");
    assert.equal(headersDetail.data.actions.some((action) => action.name === "echo"), true);
    assert.equal(fake.requests.some((entry) => entry.authorization === "Bearer loopback-secret"), true);

    const none = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: { displayName: "Loopback none", service: "loopback_none", endpoint, allowLoopback: true, auth: { type: "none" } },
    });
    assert.equal(none.response.status, 200, JSON.stringify(none.data));
    const noneDetail = await ctx.json("/api/connectors/loopback_none");
    assert.equal(noneDetail.data.actions.some((action) => action.name === "echo"), true);
    assert.equal(noneDetail.data.customMcp.allowLoopback, true);

    const oauth = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: { displayName: "Loopback oauth", service: "loopback_oauth", endpoint, allowLoopback: true, auth: { type: "oauth2" } },
    });
    assert.equal(oauth.response.status, 400, JSON.stringify(oauth.data));
    assert.match(oauth.data.error.message, /OAuth2|loopback/i);

    const reserved = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: { displayName: "Loopback reserved", service: "loopback_reserved", endpoint: "http://169.254.169.254/mcp", allowLoopback: true, auth: { type: "none" } },
    });
    assert.equal(reserved.response.status, 400, JSON.stringify(reserved.data));

    const revoke = await ctx.json("/api/custom-mcp/loopback_none", {
      method: "PATCH",
      body: { displayName: "Loopback none", enabled: true, allowLoopback: false },
    });
    assert.equal(revoke.response.status, 200, JSON.stringify(revoke.data));
    assert.equal(revoke.data.allowLoopback, false);
    const afterRevoke = await ctx.json("/api/connectors/loopback_none/test", { method: "POST", body: {} });
    assert.equal(afterRevoke.response.status, 200, JSON.stringify(afterRevoke.data));
    assert.ok(afterRevoke.data.syncError || afterRevoke.data.actionCount === 0, "撤销回环权限后同步应失败或不再可用");
  } finally { await ctx.cleanup(); await fake.close(); }
});

test("自定义 MCP 后台连接检查：失败显示连接异常，恢复后清除并刷新工具", async (t) => {
  const fake = await fakeMcp();
  if (!fake) { t.skip("没有可用于假 MCP 服务的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp({ healthCheckIntervalMs: 100 });
  const statusOf = async () => {
    const data = await ctx.json("/api/connectors");
    return data.data.connectors.find((entry) => entry.service === "periodic_mcp")?.status;
  };
  const waitStatus = async (expected) => {
    const deadline = Date.now() + 4_000;
    while (Date.now() < deadline) {
      if (await statusOf() === expected) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`等待 MCP 状态 ${expected} 超时，当前 ${await statusOf()}`);
  };
  try {
    const created = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: { displayName: "Periodic MCP", service: "periodic_mcp", endpoint: `${fake.baseUrl}/mcp`, auth: { type: "none" } },
    });
    assert.equal(created.response.status, 200, JSON.stringify(created.data));
    await waitStatus("connected");

    fake.control.failTools = true;
    await waitStatus("error");
    const failed = await ctx.json("/api/connectors/periodic_mcp");
    assert.equal(failed.data.status, "error");
    assert.ok(failed.data.customMcp.syncError);
    assert.equal(failed.data.actions.some((action) => action.name === "echo"), true, "连接异常时仍保留上次工具快照");

    fake.control.failTools = false;
    await waitStatus("connected");
    const recovered = await ctx.json("/api/connectors/periodic_mcp");
    assert.equal(recovered.data.status, "connected");
    assert.equal(recovered.data.customMcp.syncError ?? null, null);
    assert.equal(recovered.data.actions.some((action) => action.name === "echo"), true);

    const concurrent = await Promise.all([
      ctx.json("/api/custom-mcp/periodic_mcp/sync", { method: "POST", body: {} }),
      ctx.json("/api/custom-mcp/periodic_mcp/sync", { method: "POST", body: {} }),
    ]);
    for (const result of concurrent) {
      assert.equal(result.response.status, 200, JSON.stringify(result.data));
      assert.equal(result.data.actions.some((action) => action.name === "echo"), true);
    }
  } finally { fake.control.failTools = false; await ctx.cleanup(); await fake.close(); }
});

test("企业微信复用 OpenConnector wecom_mcp：动作与单 MCP URL 凭据字段", async (t) => {
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "wecom_mcp");
    const detail = await ctx.json("/api/connectors/wecom_mcp");
    assert.equal(detail.response.status, 200);
    assert.deepEqual(detail.data.actions.map((action) => action.name).sort(), ["call_tool", "list_tools"]);
    assert.equal(detail.data.authMethods[0].fields[0].key, "mcpUrl");
    assert.equal(detail.data.authMethods[0].fields[0].secret, true);
    assert.equal(detail.data.homepageUrl, "https://work.weixin.qq.com");
    assert.equal(detail.data.help.docsUrl, "https://open.work.weixin.qq.com/help2/pc/21676");
    // OpenConnector's built-in wecom_mcp validator intentionally refuses private/loopback
    // test endpoints. The reusable MCP execution path is covered by the custom MCP tests;
    // real WeCom URLs and permissions remain a documented manual gate.
    t.diagnostic("企业微信真实 URL/权限未验证；本地假服务无法通过上游 SSRF 校验。");
  } finally { await ctx.cleanup(); }
});
