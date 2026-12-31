import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { installPath, makeApp } from "./helpers.js";

const SERVICE = "oauth_callback_probe";
const CLIENT_SECRET = "oauth-client-secret-must-not-leak";
const ACCESS_TOKEN = "oauth-access-token-must-not-leak";
const REFRESH_TOKEN = "oauth-refresh-token-must-not-leak";

async function installOAuthProbe(ctx) {
  const directory = await mkdtemp(join(tmpdir(), "any-connectors-oauth-probe-"));
  try {
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "connector.json"), JSON.stringify({
      service: SERVICE,
      displayName: "OAuth Callback Probe",
      version: "1.0.0",
      entry: "index.js",
      source: "test fixture: OAuth callback integration",
      providerReference: "hand-written test CustomProvider; OAuth token endpoint is a LAN fake server",
      license: "MIT",
    }, null, 2));
    const action = {
      id: `${SERVICE}.whoami`,
      service: SERVICE,
      name: "whoami",
      description: "Report whether an OAuth access token is available.",
      operationType: "read",
      requiredScopes: ["read"],
      providerPermissions: [],
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      outputSchema: {
        type: "object",
        properties: { hasToken: { type: "boolean" } },
        required: ["hasToken"],
        additionalProperties: false,
      },
    };
    await writeFile(join(directory, "index.js"), `
const action = ${JSON.stringify(action, null, 2)};
export const provider = {
  definition: {
    service: ${JSON.stringify(SERVICE)},
    displayName: "OAuth Callback Probe",
    description: "Local OAuth callback probe.",
    categories: ["Test"],
    authTypes: ["oauth2"],
    auth: [{
      type: "oauth2",
      authorizationUrl: "https://auth.example.test/authorize",
      tokenUrl: "https://auth.example.test/token",
      scopes: ["read"],
      requiredScopes: ["read"],
      tokenEndpointAuthMethod: "client_secret_post",
      description: "OAuth callback probe.",
    }],
    actions: [action],
  },
  load: async () => ({
    executors: {
      ${JSON.stringify(action.id)}: async (_input, context) => {
        const credential = await context.getCredential(${JSON.stringify(SERVICE)});
        return { ok: true, output: { hasToken: Boolean(credential && credential.accessToken) } };
      },
    },
    oauth: {
      async exchangeCode({ code, createError }) {
        if (code !== "good-code") throw createError("bad authorization code");
        return {
          accessToken: ${JSON.stringify(ACCESS_TOKEN)},
          tokenType: "Bearer",
          refreshToken: ${JSON.stringify(REFRESH_TOKEN)},
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          metadata: { scope: "read" },
        };
      },
    },
  }),
};
`);
    await installPath(ctx.app, ctx.request, directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("OAuth 回调：state 一次性换取凭据并写入默认连接，拒绝/重放/非法回调与脱敏正确", async () => {
  const ctx = await makeApp();
  try {
    await installOAuthProbe(ctx);

    // 保存 OAuth 客户端配置并启动授权。
    const savedConfig = await ctx.json(`/api/oauth/configs/${SERVICE}`, {
      method: "PUT", body: { clientId: "client-id", clientSecret: CLIENT_SECRET },
    });
    assert.equal(savedConfig.response.status, 200, JSON.stringify(savedConfig.data));
    assert.equal(JSON.stringify(savedConfig.data).includes(CLIENT_SECRET), false);

    const started = await ctx.json("/api/oauth/authorizations", { method: "POST", body: { service: SERVICE, connectionName: "default" } });
    assert.equal(started.response.status, 200, JSON.stringify(started.data));
    const state = new URL(started.data.authorizationUrl).searchParams.get("state");
    assert.ok(state);
    assert.equal(new URL(started.data.authorizationUrl).searchParams.get("redirect_uri"), `${ctx.config.publicOrigin}/oauth/callback`);

    // 公开回调：用 code 换取 token 并保存连接；返回完成页，不含 token/secret。
    const callback = await ctx.request(`/oauth/callback?state=${encodeURIComponent(state)}&code=good-code`, { token: null });
    const callbackText = await callback.text();
    assert.equal(callback.status, 200, callbackText);
    assert.match(callbackText, /<html/i);
    for (const secret of [ACCESS_TOKEN, REFRESH_TOKEN, CLIENT_SECRET]) {
      assert.equal(callbackText.includes(secret), false, "回调页面不应泄露凭据");
    }

    // 连接已保存为默认 OAuth 连接，摘要不含凭据字段。
    const connections = await ctx.json("/api/connections");
    const oauthConnections = connections.data.filter((entry) => entry.service === SERVICE);
    assert.equal(oauthConnections.length, 1);
    assert.equal(oauthConnections[0].configured, true);
    assert.equal(oauthConnections[0].authType, "oauth2");
    assert.equal(oauthConnections[0].connectionName, "default");
    assert.equal(oauthConnections[0].default, true);
    const connectionsText = JSON.stringify(connections.data);
    for (const secret of [ACCESS_TOKEN, REFRESH_TOKEN, CLIENT_SECRET]) {
      assert.equal(connectionsText.includes(secret), false, "连接响应不应泄露凭据");
    }

    // 动作通过刚保存的 OAuth 凭据真实执行。
    const executed = await ctx.json(`/v1/actions/${SERVICE}.whoami`, { method: "POST", body: { input: {} } });
    assert.equal(executed.response.status, 200, JSON.stringify(executed.data));
    assert.deepEqual(executed.data.data, { hasToken: true });
    assert.equal(JSON.stringify(executed.data).includes(ACCESS_TOKEN), false);

    // 同一 state 不能重放；返回 400。
    const replay = await ctx.request(`/oauth/callback?state=${encodeURIComponent(state)}&code=good-code`, { token: null });
    assert.equal(replay.status, 400);
    assert.equal((await replay.json()).error.code, "invalid_oauth_state");

    // 换取失败：返回脱敏错误、消费 state，旧连接保留。
    const badStart = await ctx.json("/api/oauth/authorizations", { method: "POST", body: { service: SERVICE } });
    const badState = new URL(badStart.data.authorizationUrl).searchParams.get("state");
    const exchangeFailed = await ctx.request(`/oauth/callback?state=${encodeURIComponent(badState)}&code=bad-code`, { token: null });
    assert.equal(exchangeFailed.status, 400);
    assert.equal((await exchangeFailed.json()).error.code, "oauth_token_exchange_failed");
    assert.equal((await ctx.json("/api/connections")).data.filter((entry) => entry.service === SERVICE && entry.configured).length, 1);

    // 缺失 state/code 与未知 state 的错误形状。
    const missing = await ctx.request("/oauth/callback?state=only-state", { token: null });
    assert.equal(missing.status, 400);
    assert.equal((await missing.json()).error.code, "invalid_oauth_callback");
    const unknown = await ctx.request("/oauth/callback?state=unknown-state&code=good-code", { token: null });
    assert.equal(unknown.status, 400);
    assert.equal((await unknown.json()).error.code, "invalid_oauth_state");

    // 拒绝回调：消费 state，之后不能再用该 state 完成连接，原连接保持。
    const started2 = await ctx.json("/api/oauth/authorizations", { method: "POST", body: { service: SERVICE } });
    const state2 = new URL(started2.data.authorizationUrl).searchParams.get("state");
    const refused = await ctx.request(`/oauth/callback?state=${encodeURIComponent(state2)}&error=access_denied`, { token: null });
    assert.equal(refused.status, 200);
    assert.match(await refused.text(), /<html/i);
    const afterRefusal = await ctx.request(`/oauth/callback?state=${encodeURIComponent(state2)}&code=good-code`, { token: null });
    assert.equal(afterRefusal.status, 400);
    assert.equal((await afterRefusal.json()).error.code, "invalid_oauth_state");
    assert.equal((await ctx.json("/api/connections")).data.filter((entry) => entry.service === SERVICE && entry.configured).length, 1);

    // 数据库加密存储：原始 SQLite 文件不出现明文凭据；日志不含凭据/token。
    const database = new DatabaseSync(`${ctx.dataDir}/runtime/connect.sqlite`, { readOnly: true });
    try {
      const raw = JSON.stringify(database.prepare("select * from connections").all());
      for (const secret of [ACCESS_TOKEN, REFRESH_TOKEN, CLIENT_SECRET]) {
        assert.equal(raw.includes(secret), false, "SQLite 不应明文保存凭据");
      }
      assert.equal(database.prepare("select count(*) as count from oauth_states").get().count, 0, "OAuth state 消费后应清空");
    } finally {
      database.close();
    }
    for (const name of ["server.log"]) {
      let log = "";
      try { log = await readFile(join(ctx.dataDir, "logs", name), "utf8"); } catch { /* optional */ }
      for (const secret of [ACCESS_TOKEN, REFRESH_TOKEN, CLIENT_SECRET]) {
        assert.equal(log.includes(secret), false, `日志 ${name} 不应包含凭据`);
      }
    }

    // 删除连接清理 OAuth 连接与凭据（schema 仍只有当前 5 表）。
    const deleted = await ctx.json(`/api/connections/${SERVICE}`, { method: "DELETE", body: { revoke: false } });
    assert.equal(deleted.response.status, 200, JSON.stringify(deleted.data));
    assert.equal((await ctx.json("/api/connections")).data.filter((entry) => entry.service === SERVICE && entry.configured).length, 0);
    const failedAfterDelete = await ctx.json(`/v1/actions/${SERVICE}.whoami`, { method: "POST", body: { input: {} } });
    assert.ok(
      failedAfterDelete.response.status !== 200 || failedAfterDelete.data.data?.hasToken === false,
      "删除连接后不应再能解析到 OAuth 凭据",
    );
  } finally {
    await ctx.cleanup();
  }
});

test("OAuth 多账号：connectionName 绑定授权并写入指定命名连接", async () => {
  const ctx = await makeApp();
  try {
    await installOAuthProbe(ctx);
    const savedConfig = await ctx.json(`/api/oauth/configs/${SERVICE}`, {
      method: "PUT", body: { clientId: "client-id", clientSecret: CLIENT_SECRET },
    });
    assert.equal(savedConfig.response.status, 200, JSON.stringify(savedConfig.data));

    const start = async (connectionName) => {
      const started = await ctx.json("/api/oauth/authorizations", {
        method: "POST", body: { service: SERVICE, ...(connectionName ? { connectionName } : {}) },
      });
      assert.equal(started.response.status, 200, JSON.stringify(started.data));
      const state = new URL(started.data.authorizationUrl).searchParams.get("state");
      assert.ok(state);
      const callback = await ctx.request(`/oauth/callback?state=${encodeURIComponent(state)}&code=good-code`, { token: null });
      assert.equal(callback.status, 200, await callback.text());
    };

    await start("work");
    let connections = (await ctx.json("/api/connections")).data.filter((entry) => entry.service === SERVICE);
    assert.deepEqual(connections.map((entry) => entry.connectionName), ["work"]);
    assert.equal(connections[0].default, true);
    assert.equal(connections[0].authType, "oauth2");

    // 第一个连接自动成为默认，未指定连接可直接使用；第二个连接使用另一个名称。
    const noDefault = await ctx.json(`/v1/actions/${SERVICE}.whoami`, { method: "POST", body: { input: {} } });
    assert.equal(noDefault.response.status, 200, JSON.stringify(noDefault.data));
    assert.deepEqual(noDefault.data.data, { hasToken: true });
    const named = await ctx.json(`/v1/actions/${SERVICE}.whoami`, {
      method: "POST", body: { input: {}, connectionName: "work" },
    });
    assert.equal(named.response.status, 200, JSON.stringify(named.data));
    assert.deepEqual(named.data.data, { hasToken: true });

    await start("default");
    connections = (await ctx.json("/api/connections")).data.filter((entry) => entry.service === SERVICE);
    assert.deepEqual(connections.map((entry) => entry.connectionName), ["default", "work"]);
    assert.deepEqual(connections.map((entry) => entry.default), [false, true]);
    const switched = await ctx.json(`/api/connections/${SERVICE}`, {
      method: "PATCH", body: { connectionName: "default", setDefault: true },
    });
    assert.equal(switched.response.status, 200, JSON.stringify(switched.data));
    assert.equal(switched.data.default, true);
    assert.equal((await ctx.json(`/v1/actions/${SERVICE}.whoami`, { method: "POST", body: { input: {} } })).response.status, 200);
    assert.equal((await ctx.json(`/v1/actions/${SERVICE}.whoami`, { method: "POST", body: { input: {}, connectionName: "work" } })).response.status, 200);

    // 删除非默认连接保留默认连接。
    const removed = await ctx.json(`/api/connections/${SERVICE}`, { method: "DELETE", body: { connectionName: "work" } });
    assert.equal(removed.response.status, 200, JSON.stringify(removed.data));
    connections = (await ctx.json("/api/connections")).data.filter((entry) => entry.service === SERVICE);
    assert.deepEqual(connections.map((entry) => entry.connectionName), ["default"]);
    assert.equal(connections[0].default, true);
  } finally {
    await ctx.cleanup();
  }
});
