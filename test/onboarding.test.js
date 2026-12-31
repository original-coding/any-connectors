import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import {
  adminJson,
  installBundled,
  installPath,
  lanAddress,
  mcpRaw,
  makeApp,
  saveConnection,
} from "./helpers.js";

const FAKE_ZENTAO_TOKEN = "onboarding-zentao-token";
const FAKE_ZENTAO_ACCOUNT = "onboarding-account";
const FAKE_ZENTAO_PASSWORD = "onboarding-password";
const FAKE_ZENTAO_WRONG_PASSWORD = "onboarding-wrong-password";
const FAKE_UPSTREAM_BODY = "upstream-body-must-not-leak";

async function fakeZentao() {
  const address = lanAddress();
  if (!address) return undefined;
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://x");
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString("utf8");
    let auth = {};
    try { auth = text ? JSON.parse(text) : {}; } catch { auth = {}; }
    const send = (status, body) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/api.php/v1/tokens" && request.method === "POST") {
      if (auth.account !== FAKE_ZENTAO_ACCOUNT || auth.password !== FAKE_ZENTAO_PASSWORD) {
        return send(400, { error: FAKE_UPSTREAM_BODY });
      }
      return send(201, { token: FAKE_ZENTAO_TOKEN });
    }
    if (request.headers.token !== FAKE_ZENTAO_TOKEN) {
      return send(401, { status: "error", message: FAKE_UPSTREAM_BODY });
    }
    if (url.pathname === "/api.php/v2/projects") {
      return send(200, {
        status: "success",
        projects: [{ id: "101", name: "接入测试项目" }],
        pager: { pageID: 1, recTotal: 1, recPerPage: 100, pageTotal: 1 },
      });
    }
    if (url.pathname === "/api.php/v2/projects/404") return send(404, { status: "fail", message: FAKE_UPSTREAM_BODY });
    if (url.pathname === "/api.php/v2/projects/500") return send(500, { status: "fail", message: FAKE_UPSTREAM_BODY });
    return send(404, { status: "fail", message: FAKE_UPSTREAM_BODY });
  });
  await new Promise((resolve) => server.listen(0, address, resolve));
  return {
    baseUrl: `http://${address}:${server.address().port}`,
    account: FAKE_ZENTAO_ACCOUNT,
    password: FAKE_ZENTAO_PASSWORD,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function fakeMcp() {
  const address = lanAddress();
  if (!address) return undefined;
  const control = { failTools: false, extraTools: false };
  const requests = [];
  const server = createServer(async (request, response) => {
    if (request.method !== "POST") { response.writeHead(405); response.end(); return; }
    let raw = "";
    for await (const chunk of request) raw += chunk;
    let message;
    try { message = JSON.parse(raw); } catch { response.writeHead(400); response.end(); return; }
    requests.push({ method: message.method, apiKey: request.headers["x-api-key"] });
    if (message.method?.startsWith("notifications/")) { response.writeHead(202); response.end(); return; }
    const send = (result) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
    };
    if (message.method === "initialize") {
      return send({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "onboarding-fake-mcp", version: "1.0.0" } });
    }
    if (message.method === "tools/list") {
      if (control.failTools) {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: FAKE_UPSTREAM_BODY } }));
        return;
      }
      return send({
        tools: [
          {
            name: "echo",
            description: "Echo text back for onboarding tests.",
            inputSchema: {
              type: "object",
              properties: { text: { type: "string", description: "Text to echo." } },
              required: ["text"],
              additionalProperties: false,
            },
          },
          {
            name: "lookup",
            description: "Look up one record.",
            annotations: { readOnlyHint: true },
            inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
          },
          ...(control.extraTools ? [
            {
              name: "get-item",
              description: "Get one item by id (hyphen tool name).",
              annotations: { readOnlyHint: true },
              inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
            },
            {
              name: "sum.v1",
              description: "Sum one number (dot tool name).",
              annotations: { readOnlyHint: true },
              inputSchema: { type: "object", properties: { a: { type: "number" } }, required: ["a"], additionalProperties: false },
            },
          ] : []),
        ],
      });
    }
    if (message.method === "tools/call") {
      const toolName = message.params?.name;
      const args = message.params?.arguments ?? {};
      const text = toolName === "get-item" ? `item:${args.id ?? ""}` : toolName === "sum.v1" ? `sum:${args.a ?? ""}` : `echo:${args.text ?? ""}`;
      return send({ content: [{ type: "text", text }], isError: false });
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } }));
  });
  await new Promise((resolve) => server.listen(0, address, resolve));
  return {
    endpoint: `http://${address}:${server.address().port}/mcp`,
    control,
    requests,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function installOnboardingProviders(ctx) {
  for (const service of ["github", "gitlab", "hackernews", "wecom_bot", "wecom_mcp"]) {
    await installBundled(ctx.app, ctx.request, service);
  }
  await installPath(ctx.app, ctx.request, "packages/zentao");
  await installPath(ctx.app, ctx.request, "test/fixtures/oauth_probe");
  await installPath(ctx.app, ctx.request, "test/fixtures/unverified_probe");
}

test("接入引导：目标 Provider 的 setup 字段、官网/帮助、回调地址与 OAuth 状态一致", async () => {
  const ctx = await makeApp();
  try {
    await installOnboardingProviders(ctx);
    const origin = ctx.config.publicOrigin;

    // GitHub：全部鉴权方式与字段属性、本地化标签、OAuth 回调与缺失配置。
    const github = await ctx.json("/api/connectors/github");
    assert.equal(github.response.status, 200);
    assert.equal(github.data.homepageUrl, "https://github.com");
    assert.equal(github.data.credentialValidation, true);
    assert.deepEqual(github.data.authMethods.map((method) => method.type), ["oauth2", "api_key", "custom_credential"]);
    const oauth = github.data.authMethods.find((method) => method.type === "oauth2");
    assert.deepEqual(oauth.clientFields.map((field) => field.key), ["clientId", "clientSecret"]);
    assert.equal(oauth.clientFields.find((field) => field.key === "clientSecret").secret, true);
    assert.deepEqual(oauth.scopes, ["read:user", "user:email", "repo"]);
    assert.deepEqual(oauth.requiredScopes, ["read:user"]);
    assert.deepEqual(oauth.authorizationOptions.map((option) => option.id), ["workflow", "delete_repo"]);
    assert.equal(oauth.authorizationOptions.every((option) => option.label && option.description), true);
    const apiKey = github.data.authMethods.find((method) => method.type === "api_key");
    const apiKeyField = apiKey.fields[0];
    assert.equal(apiKeyField.key, "apiKey");
    assert.equal(apiKeyField.secret, true);
    assert.equal(apiKeyField.required, true);
    assert.equal(Boolean(apiKeyField.label && apiKeyField.placeholder && apiKeyField.description), true);
    assert.equal(apiKeyField.label, "个人访问令牌", "详情应使用 zh-CN setup 标签");
    const custom = github.data.authMethods.find((method) => method.type === "custom_credential");
    assert.equal(custom.label, "GitHub App 安装实例");
    assert.deepEqual(custom.fields.map((field) => field.key), ["appId", "installationId", "privateKey"]);
    assert.equal(custom.fields.find((field) => field.key === "privateKey").inputType, "textarea");
    assert.equal(custom.fields.find((field) => field.key === "privateKey").secret, true);
    assert.equal(github.data.oauthClient.configured, false);
    assert.deepEqual(github.data.oauthClient.missingFields, ["clientId", "clientSecret"]);
    assert.equal(github.data.oauthClient.expectedRedirectUri, `${origin}/oauth/callback`);

    // 企业微信机器人：官网、帮助元数据、字段说明中的官方链接。
    const wecomBot = await ctx.json("/api/connectors/wecom_bot");
    assert.equal(wecomBot.data.homepageUrl, "https://work.weixin.qq.com");
    assert.equal(wecomBot.data.help.docsUrl, "https://developer.work.weixin.qq.com/document/path/91770");
    assert.match(wecomBot.data.help.description, /官方/);
    const webhookField = wecomBot.data.authMethods.find((method) => method.type === "api_key").fields[0];
    assert.equal(webhookField.label, "Webhook 密钥");
    assert.match(webhookField.description, /https:\/\/developer\.work\.weixin\.qq\.com\/document\/path\/91770/);
    const botFields = wecomBot.data.authMethods.find((method) => method.type === "custom_credential").fields;
    assert.deepEqual(botFields.map((field) => field.key), ["botId", "secret"]);
    assert.equal(botFields.find((field) => field.key === "secret").secret, true);
    assert.match(botFields.find((field) => field.key === "botId").description, /https:\/\/open\.work\.weixin\.qq\.com\/help2\/pc\/cat\?doc_id=21677/);

    // 企业微信 MCP：帮助元数据与单 MCP URL 字段；扫码入口属于 wecom_bot 而非 wecom_mcp。
    const wecomMcp = await ctx.json("/api/connectors/wecom_mcp");
    assert.equal(wecomMcp.data.homepageUrl, "https://work.weixin.qq.com");
    assert.equal(wecomMcp.data.help.docsUrl, "https://open.work.weixin.qq.com/help2/pc/21676");
    const mcpFields = wecomMcp.data.authMethods[0].fields;
    assert.deepEqual(mcpFields.map((field) => field.key), ["mcpUrl"]);
    assert.equal(mcpFields[0].secret, true);
    assert.equal(mcpFields[0].inputType, "password");

    // 禅道：自定义 Provider 的 URL + 账号密码字段与说明，无 connector.json help。
    const zentao = await ctx.json("/api/connectors/zentao");
    assert.equal(zentao.data.homepageUrl, "https://www.zentao.net");
    assert.equal(zentao.data.help, undefined);
    assert.equal(zentao.data.authMethods[0].label, "禅道 URL + 账号密码");
    assert.match(zentao.data.authMethods[0].description, /只读账号密码/);
    assert.match(zentao.data.authMethods[0].description, /凭据只保存在本地/);
    assert.deepEqual(zentao.data.authMethods[0].fields.map((field) => field.key), ["baseUrl", "account", "password"]);
    assert.equal(zentao.data.authMethods[0].fields.find((field) => field.key === "account").secret, false);
    assert.equal(zentao.data.authMethods[0].fields.find((field) => field.key === "password").secret, true);
    assert.equal(zentao.data.credentialValidation, true);

    // GitLab：自建实例 URL 与访问 Token，OAuth 客户端额外包含 instanceUrl；无 connector.json help。
    const gitlab = await ctx.json("/api/connectors/gitlab");
    assert.equal(gitlab.data.homepageUrl, "https://gitlab.com");
    assert.equal(gitlab.data.credentialValidation, true);
    assert.equal(gitlab.data.help, undefined);
    assert.deepEqual(gitlab.data.authMethods.map((method) => method.type), ["oauth2", "api_key"]);
    const gitlabApiKey = gitlab.data.authMethods.find((method) => method.type === "api_key");
    assert.equal(gitlabApiKey.label, "Personal access token");
    assert.deepEqual(gitlabApiKey.fields.map((field) => field.key), ["apiKey", "baseUrl"]);
    assert.equal(gitlabApiKey.fields.find((field) => field.key === "apiKey").secret, true);
    const gitlabOAuth = gitlab.data.authMethods.find((method) => method.type === "oauth2");
    assert.equal(gitlabOAuth.clientFields.some((field) => field.key === "instanceUrl"), true);

    // Hacker News：no-auth 虚拟连接与无需校验。
    const hackernews = await ctx.json("/api/connectors/hackernews");
    assert.equal(hackernews.data.credentialValidation, false);
    assert.equal(hackernews.data.connection.configured, true);
    assert.equal(hackernews.data.connection.authType, "no_auth");
    assert.equal(hackernews.data.connection.virtual, true);

    // OAuth 引导元数据：clientSetup 步骤/文档、鉴权描述与 Provider 描述可由详情获取。
    const probe = await ctx.json("/api/connectors/oauth_probe");
    const probeOauth = probe.data.authMethods.find((method) => method.type === "oauth2");
    assert.equal(probeOauth.clientSetup.steps.length, 2);
    assert.equal(probeOauth.clientSetup.docsUrl, "https://docs.example.test/oauth-probe/register");
    assert.match(probe.data.description, /https:\/\/docs\.example\.test\/oauth-probe\/register/);
    assert.equal(probe.data.help.docsUrl, "https://docs.example.test/oauth-probe/start?ref=console&lang=zh");
    assert.deepEqual(probeOauth.authorizationOptions.map((option) => option.id), ["extra"]);
    assert.match(probeOauth.description, /https:\/\/docs\.example\.test\/oauth-probe\/auth/);
    const workspaceField = probeOauth.clientFields.find((field) => field.key === "workspace");
    assert.equal(workspaceField.required, false);
    assert.match(workspaceField.description, /https:\/\/docs\.example\.test\/oauth-probe\/workspace\?source=console&lang=zh/);
    const signingSecretField = probeOauth.clientFields.find((field) => field.key === "signingSecret");
    assert.equal(signingSecretField.secret, true);
    assert.equal(signingSecretField.location, "secretExtra");
    assert.equal(probe.data.oauthClient.configured, false);
    assert.deepEqual(probe.data.oauthClient.missingFields, ["clientId", "clientSecret"]);
    assert.equal(probe.data.oauthClient.clientId, null);
    assert.deepEqual(probe.data.oauthClient.extra, {});
    assert.equal(probe.data.oauthClient.customClientAvailable, false);

    // 未声明校验能力的 Provider：允许保存，连接标记为未验证且不回显凭据。
    const probeSave = await saveConnection(ctx.request, "unverified_probe", { authType: "api_key", values: { apiKey: "probe-secret-value" } });
    const probeText = await probeSave.text();
    assert.equal(probeSave.status, 200, probeText);
    assert.equal(probeText.includes("probe-secret-value"), false);
    const unverified = await ctx.json("/api/connectors/unverified_probe");
    assert.equal(unverified.data.credentialValidation, false);
    assert.equal(unverified.data.connection.configured, true);
    assert.equal(unverified.data.connection.authType, "api_key");
    assert.equal(JSON.stringify(unverified.data).includes("probe-secret-value"), false);
    const whoami = await ctx.json("/v1/actions/unverified_probe.whoami", { method: "POST", body: { input: {} } });
    assert.equal(whoami.response.status, 200);
    assert.equal(whoami.data.data.hasKey, true);

    // OAuth 配置：缺失配置提示 → 保存 → 授权 URL 形状与授权选项。
    const beforeConfig = await ctx.json("/api/oauth/authorizations", { method: "POST", body: { service: "github" } });
    assert.equal(beforeConfig.response.status, 400);
    assert.equal(beforeConfig.data.error.code, "oauth_client_config_required");
    const savedConfig = await ctx.json("/api/oauth/configs/github", {
      method: "PUT", body: { clientId: "onboarding-client", clientSecret: "onboarding-secret" },
    });
    assert.equal(savedConfig.response.status, 200, JSON.stringify(savedConfig.data));
    assert.equal(savedConfig.data.configured, true);
    assert.equal(JSON.stringify(savedConfig.data).includes("onboarding-secret"), false);
    const afterConfig = await ctx.json("/api/connectors/github");
    assert.equal(afterConfig.data.oauthClient.configured, true);
    assert.deepEqual(afterConfig.data.oauthClient.missingFields, []);
    assert.equal(afterConfig.data.oauthClient.expectedRedirectUri, `${origin}/oauth/callback`);
    assert.equal(afterConfig.data.oauthClient.clientId, "onboarding-client");
    assert.equal(afterConfig.data.oauthClient.redirectUri, null);
    assert.deepEqual(afterConfig.data.oauthClient.extra, {});
    assert.equal(JSON.stringify(afterConfig.data).includes("onboarding-secret"), false);

    const authorization = await ctx.json("/api/oauth/authorizations", { method: "POST", body: { service: "github", connectionName: "github-work" } });
    assert.equal(authorization.response.status, 200, JSON.stringify(authorization.data));
    const defaultUrl = new URL(authorization.data.authorizationUrl);
    assert.equal(defaultUrl.origin, "https://github.com");
    assert.equal(defaultUrl.pathname, "/login/oauth/authorize");
    assert.equal(defaultUrl.searchParams.get("client_id"), "onboarding-client");
    assert.equal(defaultUrl.searchParams.get("redirect_uri"), `${origin}/oauth/callback`);
    assert.equal(defaultUrl.searchParams.get("response_type"), "code");
    assert.equal(defaultUrl.searchParams.get("scope"), "read:user user:email repo");
    assert.equal(JSON.stringify(authorization.data).includes("onboarding-secret"), false);

    const optionAuthorization = await ctx.json("/api/oauth/authorizations", {
      method: "POST", body: { service: "github", connectionName: "github-work", authorizationOptionIds: ["workflow"] },
    });
    assert.equal(optionAuthorization.response.status, 200, JSON.stringify(optionAuthorization.data));
    const optionScopes = new URL(optionAuthorization.data.authorizationUrl).searchParams.get("scope").split(" ");
    assert.equal(optionScopes.includes("workflow"), true);
    assert.equal(optionScopes.includes("delete_repo"), false, "未选择的授权选项不应进入 scope");

    const nonOAuth = await ctx.json("/api/oauth/authorizations", { method: "POST", body: { service: "hackernews" } });
    assert.equal(nonOAuth.response.status, 400);
    assert.equal(nonOAuth.data.error.code, "unsupported_auth_type");

    // 自定义 OAuth Provider：保存配置后详情回显 clientId 与非 secret extra，secret 不回显。
    const probeConfig = await ctx.json("/api/oauth/configs/oauth_probe", {
      method: "PUT",
      body: {
        clientId: "probe-client",
        clientSecret: "probe-secret",
        extra: { workspace: "ws-1" },
        secretExtra: { signingSecret: "probe-signing-secret" },
      },
    });
    assert.equal(probeConfig.response.status, 200, JSON.stringify(probeConfig.data));
    assert.equal(probeConfig.data.extra.workspace, "ws-1");
    assert.equal(probeConfig.data.extra.signingSecret, undefined);
    assert.equal(JSON.stringify(probeConfig.data).includes("probe-secret"), false);
    assert.equal(JSON.stringify(probeConfig.data).includes("probe-signing-secret"), false);
    let probeDetail = await ctx.json("/api/connectors/oauth_probe");
    assert.equal(probeDetail.data.oauthClient.configured, true);
    assert.equal(probeDetail.data.oauthClient.clientId, "probe-client");
    assert.deepEqual(probeDetail.data.oauthClient.extra, { workspace: "ws-1" });
    assert.deepEqual(probeDetail.data.oauthClient.missingFields, []);
    assert.equal(probeDetail.data.oauthClient.expectedRedirectUri, `${origin}/oauth/callback`);
    assert.equal(probeDetail.data.oauthClient.customClientAvailable, false);
    assert.equal(probeDetail.data.oauthClient.requestedScopes, null);
    assert.equal(JSON.stringify(probeDetail.data).includes("probe-secret"), false);
    assert.equal(JSON.stringify(probeDetail.data).includes("probe-signing-secret"), false);

    // 仅改 clientId/其他字段并合并已有 extra：workspace 保留、旧 secret 不泄露、新 clientId 生效。
    const probeUpdated = await ctx.json("/api/oauth/configs/oauth_probe", {
      method: "PUT",
      body: { clientId: "probe-client-2", clientSecret: "probe-secret-2", extra: { workspace: "ws-2" } },
    });
    assert.equal(probeUpdated.response.status, 200, JSON.stringify(probeUpdated.data));
    probeDetail = await ctx.json("/api/connectors/oauth_probe");
    assert.equal(probeDetail.data.oauthClient.clientId, "probe-client-2");
    assert.deepEqual(probeDetail.data.oauthClient.extra, { workspace: "ws-2" });
    assert.equal(JSON.stringify(probeDetail.data).includes("probe-secret"), false);
    assert.equal(JSON.stringify(probeDetail.data).includes("probe-secret-2"), false);

    const probeAuthorization = await ctx.json("/api/oauth/authorizations", {
      method: "POST", body: { service: "oauth_probe", connectionName: "oauth-probe-work", authorizationOptionIds: ["extra"] },
    });
    assert.equal(probeAuthorization.response.status, 200, JSON.stringify(probeAuthorization.data));
    const probeUrl = new URL(probeAuthorization.data.authorizationUrl);
    assert.equal(probeUrl.origin, "https://auth.example.test");
    assert.equal(probeUrl.pathname, "/authorize");
    assert.equal(probeUrl.searchParams.get("client_id"), "probe-client-2");
    assert.equal(probeUrl.searchParams.get("redirect_uri"), `${origin}/oauth/callback`);
    assert.match(probeUrl.searchParams.get("scope"), /\bextra\b/);
  } finally {
    await ctx.cleanup();
  }
});

test("凭据校验：失败保留旧连接并返回脱敏可操作提示；禁用保留连接、卸载删除连接", async (t) => {
  const fake = await fakeZentao();
  if (!fake) { t.skip("没有可用于假禅道 REST 的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp();
  try {
    await installPath(ctx.app, ctx.request, "packages/zentao");
    const saved = await saveConnection(ctx.request, "zentao", {
      authType: "custom_credential", values: { baseUrl: fake.baseUrl, account: fake.account, password: fake.password },
    });
    assert.equal(saved.status, 200, await saved.text());
    const before = (await adminJson(ctx.app, "/api/connections")).find((entry) => entry.service === "zentao");
    assert.equal(before.configured, true);

    // 校验失败：返回 Provider 的脱敏可操作提示，而不是泛化占位；旧连接 ID 与可用性保持不变。
    const failed = await ctx.json("/api/connectors/zentao/connection", {
      method: "PUT", body: { authType: "custom_credential", values: { baseUrl: fake.baseUrl, account: fake.account, password: FAKE_ZENTAO_WRONG_PASSWORD } },
    });
    assert.equal(failed.response.status, 400);
    assert.equal(failed.data.error.code, "credential_verification_failed");
    assert.notEqual(failed.data.error.message, "连接保存失败", "应透出 Provider 的脱敏诊断信息");
    assert.match(failed.data.error.message, /禅道|认证失败|检查|账号|密码/);
    const failedText = JSON.stringify(failed.data);
    for (const secret of [FAKE_ZENTAO_TOKEN, FAKE_ZENTAO_PASSWORD, FAKE_ZENTAO_WRONG_PASSWORD, FAKE_UPSTREAM_BODY]) {
      assert.equal(failedText.includes(secret), false, "错误不得泄露凭据或上游正文");
    }
    const after = (await adminJson(ctx.app, "/api/connections")).find((entry) => entry.service === "zentao");
    assert.equal(after.id, before.id, "校验失败不应替换已有连接");
    assert.equal(after.configured, true);
    const preserved = await ctx.json("/v1/actions/zentao.projects_list", { method: "POST", body: { input: {} } });
    assert.equal(preserved.response.status, 200);
    assert.equal(preserved.data.data.projects[0].id, "101");

    // 缺失字段同样是可操作的脱敏提示。
    const missing = await ctx.json("/api/connectors/zentao/connection", {
      method: "PUT", body: { authType: "custom_credential", values: {} },
    });
    assert.equal(missing.response.status, 400);
    assert.equal(missing.data.error.code, "invalid_input");
    assert.notEqual(missing.data.error.message, "连接保存失败");
    assert.equal(missing.data.error.message.length > 0, true);

    // 详情保持已校验标记与连接状态，日志不含凭据。
    const detail = await ctx.json("/api/connectors/zentao");
    assert.equal(detail.data.credentialValidation, true);
    assert.equal(detail.data.connection.configured, true);
    const logs = await ctx.json("/api/logs");
    const logsText = JSON.stringify(logs.data);
    assert.equal(logsText.includes(FAKE_ZENTAO_TOKEN), false);
    assert.equal(logsText.includes(FAKE_ZENTAO_PASSWORD), false);
    assert.equal(logsText.includes(FAKE_ZENTAO_WRONG_PASSWORD), false);

    // 禁用 Provider 包保留连接；重新启用后连接仍为已连接；卸载包删除本地连接。
    const disabled = await ctx.json("/api/packages/zentao/disable", { method: "POST", body: {} });
    assert.equal(disabled.response.status, 200);
    const disabledList = await ctx.json("/api/connectors");
    const disabledCard = disabledList.data.connectors.find((entry) => entry.service === "zentao");
    assert.equal(disabledCard.status, "disabled");
    const disabledDetail = await ctx.json("/api/connectors/zentao");
    assert.equal(disabledDetail.data.disabledPackage, true);
    const enabled = await ctx.json("/api/packages/zentao/enable", { method: "POST", body: {} });
    assert.equal(enabled.response.status, 200);
    const reenabled = await ctx.json("/api/connectors/zentao");
    assert.equal(reenabled.data.connection.configured, true);
    assert.equal(reenabled.data.connection.authType, "custom_credential");
    const removed = await ctx.json("/api/packages/zentao", { method: "DELETE" });
    assert.equal(removed.response.status, 200);
    const connections = await adminJson(ctx.app, "/api/connections");
    assert.equal(connections.some((entry) => entry.service === "zentao" && entry.configured), false);
    assert.equal((await ctx.json("/api/connectors/zentao")).response.status, 404);
  } finally {
    await ctx.cleanup();
    await fake.close();
  }
});

test("自定义远端 MCP：headers 连接、同步失败保留工具、改名、禁用保留连接、删除与错误脱敏", async (t) => {
  const fake = await fakeMcp();
  if (!fake) { t.skip("没有可用于假 MCP 的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp();
  try {
    const headerSecret = "onboarding-mcp-header-secret";
    const created = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: {
        displayName: "接入 MCP",
        service: "onboarding_mcp",
        endpoint: fake.endpoint,
        transport: "streamable_http",
        auth: { type: "headers", headers: [{ name: "X-Api-Key", prefix: "" }] },
      },
    });
    assert.equal(created.response.status, 200, JSON.stringify(created.data));

    // headers 鉴权字段出现在 setup/详情中，保存连接时 secret 不回显。
    let detail = await ctx.json("/api/connectors/onboarding_mcp");
    assert.equal(detail.response.status, 200);
    assert.equal(detail.data.credentialValidation, false);
    assert.equal(detail.data.customMcp.enabled, true);
    const headerFields = detail.data.authMethods[0].fields;
    assert.deepEqual(headerFields.map((field) => field.key), ["X-Api-Key"]);
    assert.equal(headerFields[0].secret, true);
    assert.equal(detail.data.actions.length, 0, "headers 服务保存连接前没有工具");
    const saved = await saveConnection(ctx.request, "onboarding_mcp", {
      authType: "custom_credential", values: { "X-Api-Key": headerSecret },
    });
    const savedText = await saved.text();
    assert.equal(saved.status, 200, savedText);
    assert.equal(savedText.includes(headerSecret), false);

    // 测试并同步：发现 2 个工具，请求带已保存的 Header。
    const synced = await ctx.json("/api/connectors/onboarding_mcp/test", { method: "POST", body: {} });
    assert.equal(synced.response.status, 200, JSON.stringify(synced.data));
    assert.equal(synced.data.tested, true);
    assert.equal(synced.data.syncError, null);
    assert.equal(synced.data.actionCount, 2);
    assert.equal(fake.requests.some((entry) => entry.method === "tools/list" && entry.apiKey === headerSecret), true);
    detail = await ctx.json("/api/connectors/onboarding_mcp");
    assert.deepEqual(detail.data.actions.map((action) => action.name).sort(), ["echo", "lookup"]);
    assert.equal(detail.data.actions.find((action) => action.name === "lookup").operationType, "read");
    assert.equal(detail.data.actions.find((action) => action.name === "echo").operationType, "destructive");

    // 同步失败：保留上次工具集合与连接，显示 syncError；上游正文不泄露。
    fake.control.failTools = true;
    const failedSync = await ctx.json("/api/connectors/onboarding_mcp/sync", { method: "POST", body: {} });
    assert.equal(failedSync.response.status, 200, JSON.stringify(failedSync.data));
    detail = await ctx.json("/api/connectors/onboarding_mcp");
    assert.deepEqual(detail.data.actions.map((action) => action.name).sort(), ["echo", "lookup"], "同步失败应保留上次工具");
    assert.equal(typeof detail.data.customMcp.syncError, "string");
    assert.equal(detail.data.customMcp.syncError.length > 0, true);
    assert.equal(detail.data.connection.configured, true);
    assert.equal(JSON.stringify(detail.data).includes(FAKE_UPSTREAM_BODY), false, "同步错误不得泄露上游正文");
    assert.equal(JSON.stringify(detail.data).includes(headerSecret), false);
    const failedTest = await ctx.json("/api/connectors/onboarding_mcp/test", { method: "POST", body: {} });
    assert.equal(failedTest.response.status, 200);
    assert.equal(failedTest.data.tested, true);
    assert.equal(typeof failedTest.data.syncError, "string");
    fake.control.failTools = false;

    // 更新显示名（PATCH /api/custom-mcp/:service）同时保留启用状态；重名返回可诊断错误。
    const renamed = await ctx.json("/api/custom-mcp/onboarding_mcp", {
      method: "PATCH", body: { displayName: "改名后的 MCP", enabled: true },
    });
    assert.equal(renamed.response.status, 200, JSON.stringify(renamed.data));
    assert.equal(renamed.data.displayName, "改名后的 MCP");
    detail = await ctx.json("/api/connectors/onboarding_mcp");
    assert.equal(detail.data.displayName, "改名后的 MCP");
    assert.equal((await ctx.json("/api/connectors")).data.connectors.find((entry) => entry.service === "onboarding_mcp").displayName, "改名后的 MCP");

    const second = await ctx.json("/api/mcp-services", {
      method: "POST", body: { displayName: "第二 MCP", service: "onboarding_mcp_2", endpoint: fake.endpoint, auth: { type: "none" } },
    });
    assert.equal(second.response.status, 200, JSON.stringify(second.data));
    const duplicate = await ctx.json("/api/custom-mcp/onboarding_mcp_2", {
      method: "PATCH", body: { displayName: "改名后的 MCP", enabled: true },
    });
    assert.equal(duplicate.response.status, 409);
    assert.equal(duplicate.data.error.code, "provider_name_exists");
    assert.notEqual(duplicate.data.error.message, "远端 MCP 服务更新失败", "应透出可诊断的重名提示");
    assert.equal((await ctx.json("/api/mcp-services/onboarding_mcp_2", { method: "DELETE" })).response.status, 200);

    // 禁用保留连接与工具快照，重新启用后工具恢复；列表与详情状态一致。
    const disabled = await ctx.json("/api/connectors/onboarding_mcp/disable", { method: "POST", body: {} });
    assert.equal(disabled.response.status, 200);
    detail = await ctx.json("/api/connectors/onboarding_mcp");
    assert.equal(detail.data.customMcp.enabled, false);
    assert.equal(detail.data.connection.configured, true, "禁用服务应保留连接");
    assert.equal(detail.data.actions.length, 0, "禁用服务时动作不可用");
    assert.equal((await ctx.json("/api/connectors")).data.connectors.find((entry) => entry.service === "onboarding_mcp").status, "disabled");
    const enabled = await ctx.json("/api/connectors/onboarding_mcp/enable", { method: "POST", body: {} });
    assert.equal(enabled.response.status, 200);
    detail = await ctx.json("/api/connectors/onboarding_mcp");
    assert.equal(detail.data.customMcp.enabled, true);
    assert.deepEqual(detail.data.actions.map((action) => action.name).sort(), ["echo", "lookup"], "重新启用应恢复上次工具集合");
    assert.equal(detail.data.connection.configured, true);

    // 删除：移除服务与本地连接。
    const deleted = await ctx.json("/api/mcp-services/onboarding_mcp", { method: "DELETE" });
    assert.equal(deleted.response.status, 200);
    assert.equal((await ctx.json("/api/connectors/onboarding_mcp")).response.status, 404);
    assert.equal((await adminJson(ctx.app, "/api/connections")).some((entry) => entry.service === "onboarding_mcp" && entry.configured), false);

    // 错误脱敏：日志中不出现 Header 密钥或上游正文。
    const logsText = JSON.stringify((await ctx.json("/api/logs")).data);
    assert.equal(logsText.includes(headerSecret), false);
    assert.equal(logsText.includes(FAKE_UPSTREAM_BODY), false);
  } finally {
    await ctx.cleanup();
    await fake.close();
  }
});

test("Action ID 边缘校验与 runtime 对齐：含 -/./_ 的合法动作可查详情、指南与执行", async (t) => {
  const fake = await fakeMcp();
  if (!fake) { t.skip("没有可用于假 MCP 的非回环 IPv4 地址。"); return; }
  fake.control.extraTools = true;
  const ctx = await makeApp();
  try {
    const created = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: { displayName: "Edge ID MCP", service: "_edge-mcp", endpoint: fake.endpoint, auth: { type: "none" } },
    });
    assert.equal(created.response.status, 200, JSON.stringify(created.data));
    assert.equal(created.data.service, "_edge-mcp");
    assert.deepEqual(created.data.actions.map((action) => action.name).sort(), ["echo", "get-item", "lookup", "sum.v1"]);

    // 服务名以下划线/连字符开头且含连字符时，详情、setup 与动作路由与 runtime 语法一致。
    const detail = await ctx.json("/api/connectors/_edge-mcp");
    assert.equal(detail.response.status, 200, JSON.stringify(detail.data));
    assert.equal(detail.data.service, "_edge-mcp");
    assert.equal((await ctx.json("/v1/providers/_edge-mcp/setup")).response.status, 200);

    const cases = [
      { id: "_edge-mcp.get-item", input: { id: "42" }, output: "item:42" },
      { id: "_edge-mcp.sum.v1", input: { a: 2 }, output: "sum:2" },
    ];
    for (const item of cases) {
      const action = await ctx.json(`/api/actions/${item.id}`);
      assert.equal(action.response.status, 200, `${item.id} 详情应可达：${JSON.stringify(action.data)}`);
      assert.equal(action.data.id, item.id);
      const guide = await ctx.json(`/api/actions/${item.id}/agent.md`);
      assert.equal(guide.response.status, 200, `${item.id} 指南应可达`);
      assert.doesNotMatch(String(guide.data), /## Input Schema/);
      assert.doesNotMatch(String(guide.data), /## Output Schema/);
      assert.match(String(guide.data), new RegExp(item.id.replace(".", "\\.")));
      const executed = await ctx.json(`/v1/actions/${item.id}`, { method: "POST", body: { input: item.input } });
      assert.equal(executed.response.status, 200, `${item.id} 执行应可达：${JSON.stringify(executed.data)}`);
      assert.deepEqual(executed.data.meta, {});
      assert.match(JSON.stringify(executed.data.data), new RegExp(item.output));
    }

    // 非法/穿越/编码段仍被边缘拒绝，不进入 runtime。
    for (const path of [
      "/api/actions/_edge-mcp%2Fget-item",
      "/api/actions/_edge-mcp.get-item%2F..",
      "/api/actions/..%2Fpackage.json",
      "/api/actions/_edge-mcp.get-item/agent.md%2F..",
      "/api/actions/Edge.get-item",
      "/api/actions/_edge-mcp.",
      "/v1/actions/_edge-mcp%2Fget-item",
      "/v1/actions/_edge-mcp.get-item%2F..",
      "/v1/actions/Edge.get-item",
      "/v1/actions/_edge-mcp.",
    ]) {
      const response = await ctx.request(path, { method: path.startsWith("/v1/") ? "POST" : "GET", body: path.startsWith("/v1/") ? { input: {} } : undefined });
      assert.equal(response.status, 404, `${path} 应被边缘拒绝为 404`);
    }
    assert.equal((await ctx.json("/api/actions/_edge-mcp.get-item/agent.md")).response.status, 200);
  } finally {
    await ctx.cleanup();
    await fake.close();
  }
});

test("自定义远端 MCP：OAuth2 自动发现失败提示可操作、手动 OAuth 端点可创建", async (t) => {
  const fake = await fakeMcp();
  if (!fake) { t.skip("没有可用于假 MCP 的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp();
  try {
    // 自动发现失败：透出运行时脱敏诊断（提示手动填写 OAuth 端点），不暴露上游正文。
    const auto = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: { displayName: "自动 OAuth", service: "oauth_auto", endpoint: fake.endpoint, auth: { type: "oauth2" } },
    });
    assert.equal(auto.response.status, 502, "Provider OAuth 发现失败应映射为 502 且不泄露上游正文");
    assert.equal(auto.data.error.code, "mcp_oauth_failed");
    assert.notEqual(auto.data.error.message, "远端 MCP 服务添加失败");
    // 假 MCP 使用局域网地址；runtime 的 OAuth 发现探针默认阻止私有地址，因此此处验证
    // 的是错误被透出且脱敏，而不是某个特定英文措辞。
    assert.match(auto.data.error.message, /private|reserved|OAuth|endpoint/i);
    assert.equal(auto.data.error.message.length > 0, true);
    assert.equal(JSON.stringify(auto.data).includes(FAKE_UPSTREAM_BODY), false);

    // 非法输入：可操作错误提示。
    const badEndpoint = await ctx.json("/api/mcp-services", {
      method: "POST", body: { displayName: "坏地址", endpoint: "not-a-url", auth: { type: "none" } },
    });
    assert.equal(badEndpoint.response.status, 400);
    assert.equal(badEndpoint.data.error.code, "invalid_input");
    assert.notEqual(badEndpoint.data.error.message, "远端 MCP 服务添加失败");
    assert.match(badEndpoint.data.error.message, /URL/i);

    // 手动 OAuth：创建成功，详情呈 oauth2 鉴权字段、scopes 与 OAuth 客户端配置状态。
    const manual = await ctx.json("/api/mcp-services", {
      method: "POST",
      body: {
        displayName: "手动 OAuth MCP",
        service: "oauth_manual",
        endpoint: fake.endpoint,
        auth: {
          type: "oauth2",
          client: { clientId: "manual-client", clientSecret: "manual-client-secret" },
          manual: {
            authorizationUrl: "https://auth.example.test/authorize",
            tokenUrl: "https://auth.example.test/token",
            issuer: "https://auth.example.test",
            scopes: ["read"],
            tokenEndpointAuthMethod: "client_secret_post",
          },
        },
      },
    });
    assert.equal(manual.response.status, 200, JSON.stringify(manual.data));
    const detail = await ctx.json("/api/connectors/oauth_manual");
    assert.equal(detail.response.status, 200);
    assert.equal(detail.data.authMethods[0].type, "oauth2");
    assert.deepEqual(detail.data.authMethods[0].scopes, ["read"]);
    assert.equal(detail.data.authMethods[0].requiresClientConfig, true);
    assert.equal(JSON.stringify(detail.data).includes("manual-client-secret"), false);
    // 手动 OAuth 创建时可提供客户端凭据，授权入口应可直接给出 Provider 授权地址。
    if (detail.data.oauthClient?.configured) {
      const started = await ctx.json("/api/connectors/oauth_manual/oauth/start", { method: "POST", body: { connectionName: "oauth-manual-work" } });
      assert.equal(started.response.status, 200, JSON.stringify(started.data));
      const url = new URL(started.data.authorizationUrl);
      assert.equal(url.origin, "https://auth.example.test");
      assert.equal(url.pathname, "/authorize");
      assert.equal(url.searchParams.get("client_id"), "manual-client");
    } else {
      const missing = await ctx.json("/api/connectors/oauth_manual/oauth/start", { method: "POST", body: { connectionName: "oauth-manual-work" } });
      assert.equal(missing.response.status, 400);
      assert.notEqual(missing.data.error.message, "OAuth 授权启动失败");
      assert.match(missing.data.error.message, /OAuth|client/i);
    }
    const deleted = await ctx.json("/api/mcp-services/oauth_manual", { method: "DELETE" });
    assert.equal(deleted.response.status, 200);
  } finally {
    await ctx.cleanup();
    await fake.close();
  }
});

test("动作：指南与 MCP 同源且不暴露原始 schema，调试执行与错误形状对齐真实链路", async (t) => {
  const fake = await fakeZentao();
  if (!fake) { t.skip("没有可用于假禅道 REST 的非回环 IPv4 地址。"); return; }
  const ctx = await makeApp();
  try {
    await installPath(ctx.app, ctx.request, "packages/zentao");
    const saved = await saveConnection(ctx.request, "zentao", {
      authType: "custom_credential", values: { baseUrl: fake.baseUrl, account: fake.account, password: fake.password },
    });
    assert.equal(saved.status, 200);

    // 动作详情含完整输入/输出 schema（调试弹窗加载来源）。
    const manifest = await ctx.json("/api/actions/zentao.projects_list");
    assert.equal(manifest.response.status, 200);
    assert.equal(manifest.data.operationType, "read");
    assert.equal(manifest.data.inputSchema.type, "object");
    assert.equal(manifest.data.outputSchema.type, "object");

    // HTTP 指南（agent.md）与 MCP get_action_guide 同源，不暴露原始 schema，且无多连接/审计措辞。
    const httpGuide = await ctx.request("/api/actions/zentao.projects_list/agent.md");
    assert.equal(httpGuide.status, 200);
    assert.match(httpGuide.headers.get("content-type") ?? "", /text\/markdown/);
    const httpMarkdown = await httpGuide.text();
    for (const heading of ["## Execute", "## Input Parameters"]) {
      assert.equal(httpMarkdown.includes(heading), true, `agent.md 缺少 ${heading}`);
    }
    assert.equal(httpMarkdown.includes("## Input Schema"), false);
    assert.equal(httpMarkdown.includes("## Output Schema"), false);
    assert.match(httpMarkdown, /\/v1\/actions\/zentao\.projects_list/);
    assert.doesNotMatch(httpMarkdown, /Execution Policy|executionId|auditPersisted/);

    const raw = await mcpRaw(ctx, "tools/call", { name: "get_action_guide", arguments: { actionId: "zentao.projects_list" } });
    assert.equal(raw.response.status, 200);
    const mcpGuide = raw.body?.result?.structuredContent ?? JSON.parse(raw.body?.result?.content?.[0]?.text ?? "{}");
    assert.equal(mcpGuide.ok, true);
    assert.equal(mcpGuide.data.markdown.includes("## Input Schema"), false);
    assert.equal(mcpGuide.data.markdown.includes("## Output Schema"), false);
    assert.match(mcpGuide.data.markdown.split("## Execute")[1].split("## Input Parameters")[0], /connectionName/);
    assert.equal("publicValues" in (mcpGuide.data.capability.connection || {}), false, "Agent 面部不应暴露控制台预填字段");
    // 除 Execute 传输示例（HTTP 用 curl/TS，MCP 用 execute_action）外，正文同源。
    const afterExecute = (markdown) => markdown.split("## Input Parameters")[1];
    assert.equal(afterExecute(httpMarkdown), afterExecute(mcpGuide.data.markdown));

    // 调试执行走 /v1/actions/:actionId 真实执行，成功结果无审计字段。
    const executed = await ctx.json("/v1/actions/zentao.projects_list", { method: "POST", body: { input: {} } });
    assert.equal(executed.response.status, 200);
    assert.equal(executed.data.success, true);
    assert.equal(executed.data.data.projects[0].name, "接入测试项目");
    assert.deepEqual(executed.data.meta, {});
    assert.equal(JSON.stringify(executed.data).includes("executionId"), false);

    // 无效输入：400 invalid_input，带 details 供调试界面展示，且无审计字段/上游正文。
    const invalid = await ctx.json("/v1/actions/zentao.project_get", { method: "POST", body: { input: {} } });
    assert.equal(invalid.response.status, 400);
    assert.equal(invalid.data.success, false);
    assert.equal(invalid.data.errorCode, "invalid_input");
    assert.equal(Array.isArray(invalid.data.data), true);
    assert.equal(invalid.data.data.length > 0, true);
    assert.equal(JSON.stringify(invalid.data).includes("executionId"), false);
    assert.equal(JSON.stringify(invalid.data).includes(FAKE_UPSTREAM_BODY), false);

    // 上游失败：脱敏错误（不泄露上游正文）且无审计字段。
    const upstreamFailure = await ctx.json("/v1/actions/zentao.project_get", { method: "POST", body: { input: { id: "500" } } });
    assert.equal(upstreamFailure.response.status, 500);
    assert.equal(upstreamFailure.data.success, false);
    assert.equal(JSON.stringify(upstreamFailure.data).includes(FAKE_UPSTREAM_BODY), false);
    assert.equal(JSON.stringify(upstreamFailure.data).includes("executionId"), false);

    // 未知动作与未知指南：404 且可诊断。
    const unknown = await ctx.json("/v1/actions/nope.missing", { method: "POST", body: { input: {} } });
    assert.equal(unknown.response.status, 404);
    assert.equal(unknown.data.errorCode, "unknown_action");
    assert.match(unknown.data.message, /Unknown action|nope\.missing/);
    const unknownGuide = await ctx.request("/api/actions/nope.missing/agent.md");
    assert.equal(unknownGuide.status, 404);

    // 无审计执行面：runs 路由不可达且数据库无执行记录。
    assert.equal((await ctx.json("/api/runs")).response.status, 404);
  } finally {
    await ctx.cleanup();
    await fake.close();
  }
});

test("Agent 接入：5 工具与 /mcp/tools 一致，端点/Token/OpenAPI 可达且轮换后旧 Token 失效", async () => {
  const ctx = await makeApp();
  try {
    await installOnboardingProviders(ctx);
    const tools = await ctx.json("/mcp/tools");
    assert.equal(tools.response.status, 200);
    assert.deepEqual(tools.data.tools.map((tool) => tool.name), ["list_apps", "list_connections", "search_actions", "get_action_guide", "execute_action"]);
    for (const tool of tools.data.tools) {
      assert.equal(typeof tool.title, "string");
      assert.equal(typeof tool.description, "string");
      assert.equal(tool.description.length > 0, true);
    }
    assert.equal(JSON.stringify(tools.data).includes("list_connections"), true);
    assert.equal(tools.data.tools.some((tool) => /policy|audit/i.test(tool.description)), false);

    // Agent 页面使用的端点与 Token 来源：/api/status.publicOrigin、/api/agent/token、/api/settings.publicOrigin。
    const status = await ctx.json("/api/status");
    assert.equal(status.data.publicOrigin, ctx.config.publicOrigin);
    const settings = await ctx.json("/api/settings");
    assert.equal(settings.data.publicOrigin, ctx.config.publicOrigin);
    const tokenA = (await ctx.json("/api/agent/token")).data.token;
    assert.equal(tokenA, (await ctx.json("/api/agent/token")).data.token);

    // MCP 端点与 HTTP 端点可用；OpenAPI 公开可达且与暴露一致。
    assert.equal((await ctx.json("/v1/health")).response.status, 200);
    const openapi = await ctx.json("/openapi.json");
    assert.equal(openapi.response.status, 200);
    assert.equal(openapi.data.paths["/mcp"].post.description.includes("list_apps"), true);
    assert.equal(JSON.stringify(openapi.data).includes("list_connections"), true);

    // 轮换：旧 Token 对 Agent 入口立即 401，新 Token 可用。
    const rotated = await ctx.json("/api/agent/token/rotate", { method: "POST", body: {} });
    assert.equal(rotated.response.status, 200);
    assert.notEqual(rotated.data.token, tokenA);
    const oldMcp = await ctx.request("/mcp/tools", { token: tokenA });
    assert.equal(oldMcp.status, 401);
    const oldV1 = await ctx.request("/v1/health", { token: tokenA });
    assert.equal(oldV1.status, 401);
    const newMcp = await ctx.request("/mcp/tools", { token: rotated.data.token });
    assert.equal(newMcp.status, 200);
    const newV1 = await ctx.request("/v1/health", { token: rotated.data.token });
    assert.equal(newV1.status, 200);
  } finally {
    await ctx.cleanup();
  }
});
