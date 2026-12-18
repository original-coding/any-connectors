import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";

let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  try {
    const require = createRequire("/opt/dsh-e2e/package.json");
    ({ chromium } = require("playwright-core"));
  } catch {
    console.log("跳过 UI 无头检查：未找到 playwright-core。");
    process.exit(0);
  }
}
const executablePath = [process.env.CHROME_PATH, "/opt/google/chrome/chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((candidate) => candidate && existsSync(candidate));
if (!executablePath) {
  console.log("跳过 UI 无头检查：未找到 Chrome。");
  process.exit(0);
}

function lanAddress() {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal && !address.address.startsWith("169.254.")) return address.address;
    }
  }
  return undefined;
}

const fakeAddress = lanAddress();
if (!fakeAddress) {
  console.log("跳过 UI 无头检查：没有可用于假 REST/假 MCP 服务的非回环 IPv4 地址。");
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Fake ZenTao REST service (LAN only, fixed fake token).
// ---------------------------------------------------------------------------
const fakeToken = `ui-fake-token-${randomBytes(8).toString("hex")}`;
const wrongToken = `ui-wrong-token-${randomBytes(8).toString("hex")}`;
const zentaoCalls = [];
const fakeServer = createServer((request, response) => {
  const url = new URL(request.url, "http://x");
  zentaoCalls.push({ method: request.method, path: url.pathname, token: request.headers.token });
  const send = (status, body) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  if (request.headers.token !== fakeToken) return send(401, { status: "error", message: "Not allowed" });
  if (url.pathname === "/api.php/v2/projects") {
    return send(200, { status: "success", projects: [{ id: "101", name: "UI 假项目" }], pager: { pageID: 1, recTotal: 1, recPerPage: 1, pageTotal: 1 } });
  }
  if (url.pathname === "/api.php/v2/projects/404") return send(404, { status: "fail", message: "ui-upstream-404-body" });
  return send(404, { status: "fail", message: "not found" });
});
await new Promise((resolve) => fakeServer.listen(0, fakeAddress, resolve));
const fakeBaseUrl = `http://${fakeAddress}:${fakeServer.address().port}`;

// ---------------------------------------------------------------------------
// Fake remote MCP service (Streamable HTTP, LAN only) with tool-failure toggle.
// ---------------------------------------------------------------------------
const fakeMcp = { failTools: false, requests: [] };
const fakeMcpServer = createServer(async (request, response) => {
  if (request.method !== "POST") { response.writeHead(405); response.end(); return; }
  let raw = "";
  for await (const chunk of request) raw += chunk;
  let message;
  try { message = JSON.parse(raw); } catch { response.writeHead(400); response.end(); return; }
  fakeMcp.requests.push({ method: message.method, apiKey: request.headers["x-api-key"] });
  if (message.method?.startsWith("notifications/")) { response.writeHead(202); response.end(); return; }
  const send = (result) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
  };
  if (message.method === "initialize") {
    return send({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "ui-fake-mcp", version: "1.0.0" } });
  }
  if (message.method === "tools/list") {
    if (fakeMcp.failTools) {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: "ui-upstream-mcp-body" } }));
      return;
    }
    return send({
      tools: [
        {
          name: "echo",
          description: "Echo text back for UI checks.",
          inputSchema: { type: "object", properties: { text: { type: "string", description: "Text to echo." } }, required: ["text"], additionalProperties: false },
        },
        {
          name: "lookup",
          description: "Look up one UI record.",
          annotations: { readOnlyHint: true },
          inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
        },
      ],
    });
  }
  if (message.method === "tools/call") {
    return send({ content: [{ type: "text", text: `echo:${message.params?.arguments?.text ?? ""}` }], isError: false });
  }
  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } }));
});
await new Promise((resolve) => fakeMcpServer.listen(0, fakeAddress, resolve));
const fakeMcpEndpoint = `http://${fakeAddress}:${fakeMcpServer.address().port}/mcp`;

const port = 4516;
const origin = `http://127.0.0.1:${port}`;
const dataDir = join(process.cwd(), "data", "acceptance-ui");
await rm(dataDir, { recursive: true, force: true });
await mkdir(dataDir, { recursive: true, mode: 0o700 });
let token = `ac_${randomBytes(24).toString("hex")}`;
const child = spawn(process.execPath, ["src/server.js"], {
  cwd: process.cwd(),
  env: { ...process.env, ANY_CONNECTORS_DATA_DIR: dataDir, ANY_CONNECTORS_PORT: String(port), ANY_CONNECTORS_HOST: "127.0.0.1", ANY_CONNECTORS_TOKEN: token },
  stdio: "ignore",
});
async function waitForHealth() {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return; } catch { /* wait */ }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("UI 检查服务未启动。");
}

const checked = [];
function pass(label) { checked.push(label); }

let browser;
let failed = false;
const pageErrors = [];
const consoleErrors = [];
const resourceErrors = [];
try {
  await waitForHealth();
  browser = await chromium.launch({ executablePath, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (/Failed to load resource/.test(message.text())) resourceErrors.push(message.text());
    else consoleErrors.push(message.text());
  });

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------
  const bodyText = () => page.evaluate(() => document.body.innerText);
  const waitText = async (text, timeout = 15_000) => {
    await page.waitForFunction((needle) => document.body.innerText.includes(needle), text, { timeout });
  };
  const waitToast = async (text, timeout = 15_000) => {
    await page.waitForFunction((needle) => [...document.querySelectorAll(".toast")].some((node) => node.textContent.includes(needle)), text, { timeout });
  };
  const clearModal = () => page.evaluate(() => { document.querySelector("#modal-root").innerHTML = ""; });
  const assertNoText = async (secrets, label) => {
    const text = await bodyText();
    const html = await page.content();
    for (const secret of secrets) {
      if (!secret) continue;
      if (text.includes(secret) || html.includes(secret)) throw new Error(`${label} 不得出现敏感值（长度 ${String(secret).length}）。`);
    }
  };
  const assertNoAuditIds = async (label) => {
    const text = await bodyText();
    for (const key of ["executionId", "auditPersisted", "remoteExecutionId"]) {
      if (text.includes(key)) throw new Error(`${label} 不得展示审计字段 ${key}。`);
    }
  };
  const authedJson = async (path, options = {}) => {
    const response = await fetch(`${origin}${path}`, {
      ...options,
      headers: { authorization: `Bearer ${token}`, ...(options.body ? { "content-type": "application/json" } : {}), ...(options.headers || {}) },
    });
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : undefined; } catch { data = text; }
    return { status: response.status, data };
  };
  const checkLinks = async (label) => {
    const links = await page.evaluate(() => [...document.querySelectorAll("a[href]")].map((anchor) => ({ href: anchor.getAttribute("href"), target: anchor.getAttribute("target") })).filter((entry) => entry.href));
    if (!links.length) return;
    for (const link of links) {
      if (link.href === "#" || link.href.startsWith("javascript:")) throw new Error(`${label} 存在空/非法链接：${link.href}`);
      if (/^https?:\/\//.test(link.href)) continue;
      if (link.href === "/openapi.json") {
        const response = await fetch(`${origin}${link.href}`);
        if (!response.ok) throw new Error(`${label} OpenAPI 链接不可达（${response.status}）。`);
        continue;
      }
      const response = await fetch(`${origin}${link.href}`);
      if (!response.ok) throw new Error(`${label} 站内链接不可达：${link.href}（${response.status}）。`);
    }
  };
  const openInstall = async () => {
    await page.waitForSelector("#install-package");
    await page.click("#install-package");
    await page.waitForSelector('.modal [data-bundled]');
  };
  const installBundledViaUi = async (service, title) => {
    await openInstall();
    await page.click(`[data-bundled="${service}"]`);
    await page.waitForFunction((expected) => document.querySelector(".detail-head h1")?.textContent === expected, title, { timeout: 20_000 });
  };
  const backToList = async () => {
    if (await page.$("#back")) await page.click("#back");
    await page.waitForSelector("#install-package");
  };
  const switchAuth = async (type) => {
    await page.selectOption("#auth-type", type);
    await page.waitForTimeout(80);
  };
  const openTab = async (tab) => {
    await page.click(`[data-tab="${tab}"]`);
    await page.waitForTimeout(120);
  };
  const runAction = async ({ search, actionId, input, exampleIncludes }) => {
    await openTab("actions");
    await page.fill("#action-search", search);
    await page.waitForSelector(`[data-debug="${actionId}"]`);
    await page.click(`[data-debug="${actionId}"]`);
    await page.waitForSelector("#action-input");
    if (exampleIncludes !== undefined) {
      const exampleText = await page.inputValue("#action-input");
      if (!exampleText.includes(exampleIncludes)) throw new Error(`动作 ${actionId} 的输入示例缺少 ${exampleIncludes}。`);
    }
    if (input !== undefined) await page.fill("#action-input", typeof input === "string" ? input : JSON.stringify(input));
    await page.click("#run-action");
  };

  // -------------------------------------------------------------------------
  // 1. 登录、空态与 401/404 基础状态
  // -------------------------------------------------------------------------
  await page.goto(origin, { waitUntil: "load" });
  await page.waitForSelector("#login-form");
  await page.fill("#token-input", "ui-invalid-token");
  await page.click("#login-form button[type=submit]");
  await page.waitForSelector("#login-error:not([hidden])");
  if (!(await page.textContent("#login-error")).includes("Token 无效")) throw new Error("错误 Token 登录应显示明确提示。");
  await page.fill("#token-input", token);
  await page.click("#login-form button[type=submit]");
  await page.waitForSelector("#view .page-head");
  await waitText("还没有连接器");
  await waitText("安装 Provider 包，或添加一个远端 MCP 服务开始");
  pass("登录、错误 Token 提示与连接器空态");

  // 未知详情 404 回到连接器列表；未知 hash 默认进入连接器页。
  await page.evaluate(() => { location.hash = "#/connectors/nope"; });
  await page.waitForSelector("#install-package");
  if (!(await page.evaluate(() => location.hash)).includes("#/connectors")) throw new Error("未知连接器应回到连接器列表。");
  await page.evaluate(() => { location.hash = "#/unknown-page"; });
  await page.waitForSelector("#install-package");
  pass("未知详情/未知路由的 404 回退");

  // -------------------------------------------------------------------------
  // 2. Hacker News：内置包安装、官网、no-auth 虚拟连接、动作搜索、包启停、链接检查
  // -------------------------------------------------------------------------
  await installBundledViaUi("hackernews", "Hacker News");
  await page.waitForSelector('a[href="https://news.ycombinator.com"]');
  const hnHome = await page.getAttribute('a[href="https://news.ycombinator.com"]', "target");
  if (hnHome !== "_blank") throw new Error("官网链接应在新标签页打开。");
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("无需凭据");
  await waitText("Hacker News");
  await page.waitForFunction(() => document.querySelector("#detail-body")?.textContent?.includes("14 个动作") || document.querySelector(".detail-meta")?.textContent?.includes("14 个动作"));
  await waitText("此 Provider 不需要凭据");
  await openTab("actions");
  await page.fill("#action-search", "item");
  await page.waitForSelector('[data-debug^="hackernews."]');
  await page.fill("#action-search", "no-such-action-zzz");
  await waitText("没有匹配的动作");
  await openTab("overview");
  await checkLinks("Hacker News 详情");
  // 禁用包保留虚拟连接；重新启用后恢复已连接。
  await page.click("#disable-package");
  await page.waitForSelector("#enable");
  await page.click("#enable");
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("无需凭据");
  pass("Hacker News 安装、官网、no-auth 免凭据、动作搜索空态、包启停保留连接、链接可点");

  // -------------------------------------------------------------------------
  // 3. 禅道：字段引导、校验成功/失败保留旧连接、真实调试、指南 schema、启停/卸载
  // -------------------------------------------------------------------------
  await backToList();
  await installBundledViaUi("zentao", "禅道");
  await page.waitForSelector('a[href="https://www.zentao.net"]');
  await waitText("禅道 URL + Token");
  await waitText("填写禅道站点根地址与可访问 REST 的 Token");
  const baseLabel = await page.textContent('label[for="cred-baseUrl"]');
  if (!baseLabel.includes("禅道 URL") || !baseLabel.includes("*")) throw new Error("必填字段标签缺少名称或必填标记。");
  const tokenLabel = await page.textContent('label[for="cred-token"]');
  if (!tokenLabel.includes("手动 Token") || !tokenLabel.includes("*")) throw new Error("Token 字段标签缺少名称或必填标记。");
  if ((await page.getAttribute("#cred-token", "type")) !== "password") throw new Error("Token 字段应为 secret/password。");
  await waitText("站点根地址；安装在子目录时带子目录");
  await waitText("保存前会测试，失败不会覆盖旧连接");
  await page.waitForSelector(".detail-head .badge.not_configured");
  await waitText("待配置");
  await checkLinks("禅道详情");
  await page.fill("#cred-baseUrl", fakeBaseUrl);
  await page.fill("#cred-token", fakeToken);
  await page.click("#save-connection");
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("已校验");
  await waitText("当前已保存一份本机连接");
  await assertNoText([fakeToken, wrongToken], "禅道已连接详情");
  pass("禅道字段引导、凭据校验成功与已校验标记");

  // 校验失败：脱敏可操作提示；旧连接保留；校验中按钮不可重复提交。
  await page.route("**/api/connectors/zentao/connection", async (route) => {
    if (route.request().method() === "PUT") await new Promise((resolve) => setTimeout(resolve, 400));
    return route.continue();
  });
  await page.fill("#cred-baseUrl", fakeBaseUrl);
  await page.fill("#cred-token", wrongToken);
  await page.click("#save-connection");
  await page.waitForFunction(() => {
    const button = document.querySelector("#save-connection");
    return button?.disabled === true && button.textContent.includes("校验中");
  }, undefined, { timeout: 3_000 });
  await page.waitForSelector("#connection-error:not([hidden])");
  await page.unroute("**/api/connectors/zentao/connection");
  const connectionError = await page.textContent("#connection-error");
  if (!/禅道|认证失败|检查|Token/.test(connectionError)) throw new Error(`校验失败提示不明确：${connectionError}`);
  if (connectionError.includes(wrongToken) || connectionError.includes(fakeToken) || connectionError.includes("ui-upstream")) throw new Error("校验失败提示泄露了凭据或上游正文。");
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("已校验");
  await page.waitForSelector("#delete-connection");
  await assertNoText([fakeToken, wrongToken], "禅道校验失败后");
  if (zentaoCalls.filter((call) => call.token === wrongToken).length < 1) throw new Error("假禅道未收到失败校验请求。");
  pass("凭据校验失败提示脱敏且保留旧连接");

  // 真实动作调试（成功），结果不展示审计 ID。
  await runAction({ search: "projects_list", actionId: "zentao.projects_list", input: {} });
  await page.waitForFunction(() => document.querySelector("#action-output")?.textContent?.includes("UI 假项目"), undefined, { timeout: 30_000 });
  await waitText("执行成功");
  await assertNoAuditIds("动作调试成功结果");
  // 输入/输出 schema 可查看；指南来自 agent.md 且含完整 schema。
  await waitText("输入 schema");
  await page.click("#open-guide");
  await page.waitForFunction(() => {
    const modal = document.querySelector("#modal-root .modal");
    const text = modal?.textContent || "";
    return text.includes("动作指南") && text.includes("## Input Schema") && text.includes("## Output Schema") && text.includes("zentao.projects_list");
  }, undefined, { timeout: 15_000 });
  await clearModal();
  // 无效输入（缺少必填 id）与上游 404：错误可诊断、带 details、脱敏、无审计 ID。
  await runAction({ search: "project_get", actionId: "zentao.project_get", input: "{}", exampleIncludes: '"id"' });
  await page.waitForFunction(() => {
    const text = document.querySelector("#action-output")?.textContent || "";
    return text.includes("invalid_input") && text.includes("Action input does not match");
  }, undefined, { timeout: 15_000 });
  await assertNoAuditIds("动作调试无效输入");
  const invalidOutput = await page.textContent("#action-output");
  if (!invalidOutput.includes("details") && !invalidOutput.includes("instanceLocation")) throw new Error("无效输入结果应包含可诊断 details。");
  await page.waitForSelector("#action-feedback.error");
  await clearModal();
  await runAction({ search: "project_get", actionId: "zentao.project_get", input: { id: "404" } });
  await page.waitForFunction(() => {
    const text = document.querySelector("#action-output")?.textContent || "";
    return text.includes('"success": false') || text.includes("error") || text.includes("失败");
  }, undefined, { timeout: 15_000 });
  await page.waitForSelector("#action-feedback.error");
  await assertNoAuditIds("动作调试失败结果");
  const failedOutput = await page.textContent("#action-output");
  if (failedOutput.includes("ui-upstream-404-body")) throw new Error("动作调试失败结果泄露了上游正文。");
  await clearModal();
  // 未知/已移除动作：加载失败时在动作页给出可诊断提示，而不是静默或白屏。
  await page.route("**/api/actions/zentao.project_get", async (route) => route.fulfill({
    status: 404,
    contentType: "application/json",
    body: JSON.stringify({ error: { code: "unknown_action", message: "Unknown action: zentao.project_get" } }),
  }));
  await openTab("actions");
  await page.fill("#action-search", "project_get");
  await page.waitForSelector('[data-debug="zentao.project_get"]');
  await page.click('[data-debug="zentao.project_get"]');
  await page.waitForSelector("#action-error:not([hidden])");
  const actionErrorText = await page.textContent("#action-error");
  if (!/加载动作失败/.test(actionErrorText) || !/Unknown action/.test(actionErrorText)) throw new Error(`未知动作提示不明确：${actionErrorText}`);
  await page.unroute("**/api/actions/zentao.project_get");
  // 动作搜索空态。
  await page.fill("#action-search", "no-such-action-zzz");
  await waitText("没有匹配的动作");
  await openTab("overview");
  pass("动作真实执行成功/无效输入/上游失败/未知动作提示脱敏、输入示例与 schema、指南、无审计 ID、搜索空态");

  // 连接删除失败：明确提示、保留连接；随后删除并重建。
  await page.route("**/api/connectors/zentao/connection", async (route) => {
    if (route.request().method() === "DELETE") {
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal_error", message: "删除连接暂时失败，请稍后重试。" } }) });
    }
    return route.continue();
  });
  await page.click("#delete-connection");
  await page.click(".modal [data-ok]");
  await waitToast("删除连接暂时失败");
  await page.waitForSelector(".detail-head .badge.connected");
  await page.unroute("**/api/connectors/zentao/connection");
  await page.click("#delete-connection");
  await page.click(".modal [data-ok]");
  await page.waitForSelector(".detail-head .badge.not_configured");
  await page.waitForSelector("#save-connection");
  await page.fill("#cred-baseUrl", fakeBaseUrl);
  await page.fill("#cred-token", fakeToken);
  await page.click("#save-connection");
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("已校验");

  // 禁用包保留连接，重新启用后连接与已校验状态仍在。
  await page.click("#disable-package");
  await page.waitForSelector("#enable");
  await waitText("Provider 包已禁用，连接与凭据仍保留");
  await page.click("#enable");
  await page.waitForSelector("#delete-connection");
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("已校验");
  // 卸载包删除本地连接。
  await page.click("#uninstall");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#install-package");
  if (await page.$('[data-service="zentao"]')) throw new Error("卸载后禅道卡片应消失。");
  const connectionsAfterUninstall = await authedJson("/api/connections");
  if (connectionsAfterUninstall.data.some((entry) => entry.service === "zentao" && entry.configured)) throw new Error("卸载 Provider 包应删除本地连接。");
  pass("连接删除/重建、禁用包保留连接、卸载包删除连接");

  // -------------------------------------------------------------------------
  // 4. 自定义 OAuth Provider（fixture）：OAuth 表单展示描述/帮助/注册步骤/授权选项/缺失配置
  // -------------------------------------------------------------------------
  await openInstall();
  await page.fill("#package-path", "test/fixtures/oauth_probe");
  await page.click("#install-path");
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "OAuth Probe", undefined, { timeout: 20_000 });
  await page.waitForSelector('a[href="https://docs.example.test/oauth-probe/start"]');
  await page.waitForSelector('a[href="https://docs.example.test/oauth-probe/register"]');
  await waitText("打开 Provider 控制台并创建 OAuth 应用。");
  await waitText("把控制台显示的回调地址登记到应用中。");
  await waitText("OAuth Probe 用于验证 OAuth 引导展示");
  await page.waitForSelector('#auth-fields a[href="https://docs.example.test/oauth-probe/auth"]');
  await page.waitForSelector('#auth-fields a[href="https://docs.example.test/oauth-probe/workspace"]');
  await waitText(`${origin}/oauth/callback`);
  await waitText("缺少 OAuth 客户端配置");
  await page.waitForSelector('[data-auth-option="extra"]');
  await waitText("扩展权限");
  await waitText("read");
  // 未配置时发起授权：明确提示先保存配置。
  await page.click("#start-oauth");
  await page.waitForSelector("#oauth-error:not([hidden])");
  const oauthMissingError = await page.textContent("#oauth-error");
  if (!/请先保存 OAuth 客户端配置|缺少/.test(oauthMissingError)) throw new Error(`缺失 OAuth 配置提示不明确：${oauthMissingError}`);
  // 保存配置（空 clientId 先提示）。
  await page.fill("#oauth-clientId", "");
  await page.click("#save-oauth-config");
  await page.waitForFunction(() => document.querySelector("#oauth-error")?.textContent?.includes("clientId"), undefined, { timeout: 5_000 });
  await page.fill("#oauth-clientId", "probe-client");
  await page.fill("#oauth-clientSecret", "probe-secret");
  await page.fill("#oauth-workspace", "ui-workspace");
  await page.click("#save-oauth-config");
  await waitToast("OAuth 客户端配置已保存");
  await page.waitForFunction(() => document.querySelector("#oauth-status")?.textContent?.includes("已配置"), undefined, { timeout: 10_000 });
  if (await page.$("#oauth-missing")) throw new Error("OAuth 配置保存后不应继续显示缺失配置提示。");
  if ((await page.inputValue("#oauth-clientSecret")) !== "") throw new Error("OAuth client secret 不应回显。");
  await assertNoText(["probe-secret"], "OAuth 配置保存后");
  // 选择授权选项并发起授权：授权 URL 携带选项 scope、回调地址与 client_id。
  await page.check('[data-auth-option="extra"]');
  await page.click("#start-oauth");
  await page.waitForSelector('.modal a[href^="https://auth.example.test/authorize"]');
  const probeAuthHref = await page.getAttribute('.modal a[href^="https://auth.example.test/authorize"]', "href");
  const probeAuthUrl = new URL(probeAuthHref);
  if (probeAuthUrl.searchParams.get("client_id") !== "probe-client") throw new Error("授权 URL 缺少 client_id。");
  if (probeAuthUrl.searchParams.get("redirect_uri") !== `${origin}/oauth/callback`) throw new Error("授权 URL 回调地址与配置不一致。");
  if (!probeAuthUrl.searchParams.get("scope")?.includes("extra")) throw new Error("授权选项未进入授权 URL scope。");
  await page.waitForSelector("#refresh-oauth");
  await page.click("#refresh-oauth");
  await waitText("尚未检测到授权完成");
  await clearModal();
  await checkLinks("OAuth Probe 详情");
  pass("OAuth 表单展示描述/帮助/注册步骤/回调/缺失配置/授权选项，保存与授权入口可达");

  // -------------------------------------------------------------------------
  // 5. GitHub：三种鉴权方式切换、缺失配置提示、OAuth 配置与授权 URL（假客户端，无真实授权）
  // -------------------------------------------------------------------------
  await backToList();
  await page.click("#install-package");
  await page.waitForSelector('[data-bundled="github"]');
  await page.click('[data-bundled="github"]');
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "GitHub", undefined, { timeout: 30_000 });
  await page.waitForSelector('a[href="https://github.com"]');
  await switchAuth("api_key");
  await page.waitForSelector("#cred-apiKey");
  if ((await page.getAttribute("#cred-apiKey", "type")) !== "password") throw new Error("GitHub PAT 字段应为 password。");
  await waitText("通过 Authorization Bearer 请求头使用 GitHub 个人访问令牌");
  await switchAuth("custom_credential");
  await page.waitForSelector("#cred-privateKey");
  if ((await page.evaluate(() => document.querySelector("#cred-privateKey").tagName)) !== "TEXTAREA") throw new Error("GitHub 私钥字段应为 textarea。");
  await switchAuth("oauth2");
  await page.waitForSelector("#start-oauth");
  await waitText(`${origin}/oauth/callback`);
  await waitText("缺少 OAuth 客户端配置");
  await page.waitForSelector('[data-auth-option="workflow"]');
  // 保存配置后：状态回显、无缺失提示、secret 不回显。
  await page.fill("#oauth-clientId", "ui-test-client");
  await page.fill("#oauth-clientSecret", "ui-test-secret");
  await page.click("#save-oauth-config");
  await waitToast("OAuth 客户端配置已保存");
  await page.waitForFunction(() => document.querySelector("#oauth-status")?.textContent?.includes("已配置"), undefined, { timeout: 10_000 });
  if (await page.$("#oauth-missing")) throw new Error("GitHub OAuth 配置保存后不应显示缺失提示。");
  if ((await page.inputValue("#oauth-clientSecret")) !== "") throw new Error("GitHub OAuth secret 不应回显。");
  await assertNoText(["ui-test-secret"], "GitHub OAuth 配置保存后");
  // 授权选项进入授权 URL。
  await page.check('[data-auth-option="workflow"]');
  await page.click("#start-oauth");
  await page.waitForSelector('.modal a[href*="github.com/login/oauth/authorize"]');
  const githubAuthHref = await page.getAttribute('.modal a[href*="github.com/login/oauth/authorize"]', "href");
  const githubAuthUrl = new URL(githubAuthHref);
  if (githubAuthUrl.searchParams.get("client_id") !== "ui-test-client") throw new Error("GitHub 授权 URL 缺少 client_id。");
  if (githubAuthUrl.searchParams.get("redirect_uri") !== `${origin}/oauth/callback`) throw new Error("GitHub 授权 URL 回调地址不正确。");
  if (!githubAuthUrl.searchParams.get("scope")?.split(" ").includes("workflow")) throw new Error("GitHub 授权选项 workflow 未进入 scope。");
  await page.waitForSelector("#refresh-oauth");
  await page.click("#refresh-oauth");
  await waitText("尚未检测到授权完成");
  await clearModal();
  await checkLinks("GitHub 详情");
  pass("GitHub 鉴权方式切换、字段引导、OAuth 缺失配置/配置保存/授权入口与选项");

  // -------------------------------------------------------------------------
  // 6. 企业微信：官网/帮助/字段链接、扫码入口、过期/失败/成功回退（浏览器层模拟官方响应）
  // -------------------------------------------------------------------------
  await backToList();
  await installBundledViaUi("wecom_bot", "企业微信机器人");
  await page.waitForSelector('a[href="https://work.weixin.qq.com"]');
  await page.waitForSelector('a[href="https://developer.work.weixin.qq.com/document/path/91770"]');
  await waitText("群机器人使用 webhook 密钥");
  await page.waitForSelector("#start-wecom-scan");
  await waitText("手动填写");
  await switchAuth("api_key");
  await page.waitForSelector('#auth-fields a[href*="developer.work.weixin.qq.com/document/path/91770"]');
  await switchAuth("custom_credential");
  await page.waitForSelector('#cred-botId');
  await page.waitForSelector('#auth-fields a[href*="open.work.weixin.qq.com/help2/pc/cat?doc_id=21677"]');
  if ((await page.getAttribute("#cred-secret", "type")) !== "password") throw new Error("企业微信机器人 Secret 应为 password。");
  // 模拟官方扫码端点：启动失败、过期、失败并回退手动填写、最后成功。
  let scanCounter = 0;
  let scanStartFail = true;
  const scanPolls = new Map();
  const scanSecret = "ui-scan-secret-should-not-appear";
  await page.route("**/api/connectors/wecom_bot/scan**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "POST") {
      if (scanStartFail) {
        return route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: { code: "wecom_scan_unavailable", message: "无法连接企业微信扫码服务，请检查网络后重试。" } }) });
      }
      scanCounter += 1;
      scanPolls.set(`ui-scan-${scanCounter}`, 0);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          scanId: `ui-scan-${scanCounter}`,
          qrImage: `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#111"/></svg>').toString("base64")}`,
          expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          pageUrl: "https://work.weixin.qq.com/ai/qc/gen?source=any_connectors&scode=ui",
        }),
      });
    }
    const scanId = url.pathname.split("/").pop();
    const count = (scanPolls.get(scanId) || 0) + 1;
    scanPolls.set(scanId, count);
    let payload;
    if (scanId === "ui-scan-1") payload = count === 1 ? { status: "waiting" } : { status: "expired" };
    else if (scanId === "ui-scan-2") payload = { status: "failed", message: "扫码连接失败，请手动填写 Bot ID 和 Secret。" };
    else payload = { status: "completed" };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) });
  });
  // 启动失败：入口给出明确可操作提示，并保留手动回退文案。
  await page.click("#start-wecom-scan");
  await page.waitForSelector("#wecom-scan-error:not([hidden])");
  const scanStartError = await page.textContent("#wecom-scan-error");
  if (!/生成二维码失败/.test(scanStartError) || !/手动填写|自定义凭据/.test(scanStartError)) throw new Error(`扫码启动失败提示不明确：${scanStartError}`);
  await waitText("手动填写");
  scanStartFail = false;
  // 过期流程：二维码本地渲染、有效期展示、过期后可重新生成或手动填写。
  await page.click("#start-wecom-scan");
  await page.waitForSelector("#wecom-scan-qr");
  const qrSrc = await page.getAttribute("#wecom-scan-qr", "src");
  if (!qrSrc.startsWith("data:image/svg+xml;base64,")) throw new Error("二维码应在本地生成为 data URL，不请求第三方图片服务。");
  await waitText("有效期至");
  await waitText("等待扫码");
  await page.waitForSelector("#wecom-scan-regenerate", { timeout: 12_000 });
  await waitText("已过期");
  await page.waitForSelector("#wecom-scan-manual");
  await page.click("#wecom-scan-manual");
  await page.waitForFunction(() => !document.querySelector("#modal-root .modal"), undefined, { timeout: 5_000 });
  if ((await page.inputValue("#auth-type")) !== "custom_credential") throw new Error("手动回退应切换到自定义凭据填写。");
  await page.waitForSelector("#cred-botId");
  await waitText("已切换到手动填写");
  // 失败流程：提示脱敏并给出回退；重新生成后完成。
  await page.click("#start-wecom-scan");
  await page.waitForSelector("#wecom-scan-qr");
  await page.waitForSelector("#wecom-scan-regenerate", { timeout: 12_000 });
  const scanFailedText = await page.textContent("#wecom-scan-status");
  if (!/扫码连接失败|手动填写 Bot ID 和 Secret/.test(scanFailedText)) throw new Error(`扫码失败提示不明确：${scanFailedText}`);
  if (scanFailedText.includes(scanSecret)) throw new Error("扫码失败提示不得包含 Secret。");
  await page.click("#wecom-scan-regenerate");
  await page.waitForFunction(() => !document.querySelector("#modal-root .modal"), undefined, { timeout: 5_000 });
  await waitToast("已通过扫码连接企业微信机器人", 12_000);
  await assertNoText([scanSecret, "ui-scan-secret"], "扫码流程");
  await page.unroute("**/api/connectors/wecom_bot/scan**");
  await clearModal();
  await checkLinks("企业微信机器人详情");
  pass("企业微信扫码入口、本地二维码、有效期/过期/失败回退与成功提示、Secret 不出现、字段链接可点");

  // 企业微信 MCP：不混用扫码入口，帮助链接可见。
  await backToList();
  await installBundledViaUi("wecom_mcp", "企业微信 MCP");
  await page.waitForSelector('a[href="https://open.work.weixin.qq.com/help2/pc/21676"]');
  await waitText("密 Streamable HTTP 地址");
  if (await page.$("#start-wecom-scan")) throw new Error("wecom_mcp 不应展示 wecom_bot 的扫码入口。");
  await page.waitForSelector("#cred-mcpUrl");
  if ((await page.getAttribute("#cred-mcpUrl", "type")) !== "password") throw new Error("wecom_mcp 的 MCP URL 应为 secret 字段。");
  pass("企业微信 MCP 帮助与单 MCP URL 字段，且不混用扫码入口");

  // -------------------------------------------------------------------------
  // 7. 自定义远端 MCP：添加（none/headers/oauth2）、改名、同步失败保留、启停保留、删除
  // -------------------------------------------------------------------------
  await backToList();
  await page.click("#add-mcp");
  await page.waitForSelector("#mcp-name");
  await page.waitForSelector("#mcp-auth option[value=\"oauth2\"]", { state: "attached" });
  await page.waitForSelector("#mcp-transport option[value=\"sse\"]", { state: "attached" });
  await page.fill("#mcp-name", "UI 假 MCP");
  await page.fill("#mcp-service", "ui_fake_mcp");
  await page.fill("#mcp-endpoint", fakeMcpEndpoint);
  await page.selectOption("#mcp-transport", "streamable_http");
  await page.selectOption("#mcp-auth", "none");
  await page.click("#create-mcp");
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "UI 假 MCP", undefined, { timeout: 20_000 });
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("/mcp");
  await waitText("远端 MCP 服务");
  // 动作已同步。
  await openTab("actions");
  await page.waitForSelector('[data-debug="ui_fake_mcp.echo"]');
  await page.waitForSelector('[data-debug="ui_fake_mcp.lookup"]');
  await openTab("overview");
  // 改名（PATCH /api/custom-mcp/:service）。
  await page.click("#rename-mcp");
  await page.waitForSelector("#mcp-rename-input");
  await page.fill("#mcp-rename-input", "改名后的 MCP");
  await page.click("#save-rename-mcp");
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "改名后的 MCP", undefined, { timeout: 15_000 });
  const renamedList = await authedJson("/api/connectors");
  if (renamedList.data.connectors.find((entry) => entry.service === "ui_fake_mcp")?.displayName !== "改名后的 MCP") throw new Error("MCP 改名未写入运行时目录。");
  // 同步失败：保留工具并显示 syncError，不泄露上游正文。
  fakeMcp.failTools = true;
  await page.click("#sync-mcp");
  await page.waitForSelector("#mcp-sync-error:not([hidden])", { timeout: 15_000 });
  const syncErrorText = await page.textContent("#mcp-sync-error");
  if (!/同步失败|保留|重试/.test(syncErrorText)) throw new Error(`同步失败提示不明确：${syncErrorText}`);
  if (syncErrorText.includes("ui-upstream-mcp-body")) throw new Error("同步失败提示泄露了上游正文。");
  await openTab("actions");
  await page.waitForSelector('[data-debug="ui_fake_mcp.echo"]');
  await page.waitForSelector('[data-debug="ui_fake_mcp.lookup"]');
  await openTab("overview");
  fakeMcp.failTools = false;
  await page.click("#sync-mcp");
  await waitToast("连接测试通过");
  await page.waitForFunction(() => !document.querySelector("#mcp-sync-error") || document.querySelector("#mcp-sync-error").hidden, undefined, { timeout: 15_000 });
  // 禁用服务保留连接与工具快照，列表显示已禁用；重新启用恢复。
  await page.click("#disable");
  await page.waitForSelector(".detail-head .badge.disabled");
  await page.click("#back");
  await page.waitForSelector('[data-service="ui_fake_mcp"] .badge.disabled');
  await page.click('[data-service="ui_fake_mcp"]');
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "改名后的 MCP", undefined, { timeout: 15_000 });
  await page.waitForSelector(".detail-head .badge.disabled");
  await openTab("actions");
  await waitText("服务已禁用");
  await openTab("overview");
  await page.click("#disable");
  await page.waitForSelector(".detail-head .badge.connected");
  await openTab("actions");
  await page.waitForSelector('[data-debug="ui_fake_mcp.echo"]');
  await openTab("overview");
  await checkLinks("自定义 MCP 详情");
  pass("自定义 MCP（no-auth）添加、改名、同步失败保留工具、启停与删除入口");

  // headers 鉴权：保存 Header 值、同步（带 Header）、未验证标记、禁用保留连接、删除。
  await backToList();
  await page.click("#add-mcp");
  await page.waitForSelector("#mcp-name");
  await page.fill("#mcp-name", "UI Headers MCP");
  await page.fill("#mcp-service", "ui_headers_mcp");
  await page.fill("#mcp-endpoint", fakeMcpEndpoint);
  await page.selectOption("#mcp-auth", "headers");
  await page.waitForSelector("#header-section:not([hidden])");
  await page.fill('[data-header-name]', "X-Api-Key");
  await page.fill('[data-header-prefix]', "");
  await page.click("#create-mcp");
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "UI Headers MCP", undefined, { timeout: 20_000 });
  await page.waitForSelector('[data-cred="X-Api-Key"]');
  if ((await page.getAttribute('[data-cred="X-Api-Key"]', "type")) !== "password") throw new Error("自定义 MCP Header 值应为 secret 字段。");
  const headerSecret = `ui-header-secret-${randomBytes(6).toString("hex")}`;
  await page.fill('[data-cred="X-Api-Key"]', headerSecret);
  await page.click("#save-connection");
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("未验证");
  await assertNoText([headerSecret], "headers MCP 已连接详情");
  await page.click("#sync-mcp");
  await page.waitForFunction(() => [...document.querySelectorAll(".toast")].some((node) => node.textContent.includes("连接测试通过")), undefined, { timeout: 15_000 });
  await openTab("actions");
  await page.waitForSelector('[data-debug="ui_headers_mcp.echo"]');
  await openTab("overview");
  if (!fakeMcp.requests.some((entry) => entry.apiKey === headerSecret)) throw new Error("同步请求未携带已保存的 Header 值。");
  await page.click("#disable");
  await page.waitForSelector(".detail-head .badge.disabled");
  await page.waitForSelector("#delete-connection");
  await waitText("当前已保存一份本机连接");
  await page.click("#disable");
  await page.waitForSelector(".detail-head .badge.connected");
  await openTab("actions");
  await page.waitForSelector('[data-debug="ui_headers_mcp.echo"]');
  await openTab("overview");
  // 删除服务：移除服务与本地连接。
  await page.click("#delete-mcp");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#install-package");
  if (await page.$('[data-service="ui_headers_mcp"]')) throw new Error("删除后 MCP 卡片应消失。");
  const connectionsAfterMcpDelete = await authedJson("/api/connections");
  if (connectionsAfterMcpDelete.data.some((entry) => entry.service === "ui_headers_mcp" && entry.configured)) throw new Error("删除 MCP 服务应移除本地连接。");
  // 删除 no-auth MCP 服务。
  await page.click('[data-service="ui_fake_mcp"]');
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "改名后的 MCP", undefined, { timeout: 15_000 });
  await page.click("#delete-mcp");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#install-package");
  if (await page.$('[data-service="ui_fake_mcp"]')) throw new Error("删除后 no-auth MCP 卡片应消失。");
  pass("自定义 MCP（headers）保存/未验证标记/同步带 Header/禁用保留连接/删除清理");

  // OAuth2 添加：自动发现失败给可操作提示；手动 OAuth 端点可创建、配置回显、授权入口可达。
  await page.click("#add-mcp");
  await page.waitForSelector("#mcp-name");
  await page.fill("#mcp-name", "UI 自动 OAuth");
  await page.fill("#mcp-service", "ui_oauth_auto");
  await page.fill("#mcp-endpoint", fakeMcpEndpoint);
  await page.selectOption("#mcp-auth", "oauth2");
  await page.waitForSelector("#mcp-oauth-section:not([hidden])");
  await page.click("#create-mcp");
  await page.waitForSelector("#mcp-error:not([hidden])", { timeout: 15_000 });
  const mcpErrorText = await page.textContent("#mcp-error");
  if (!/private|reserved|OAuth|endpoint/i.test(mcpErrorText)) throw new Error(`MCP OAuth 失败提示不可诊断：${mcpErrorText}`);
  if (mcpErrorText.includes("ui-upstream-mcp-body")) throw new Error("MCP OAuth 失败提示泄露上游正文。");
  await clearModal();
  await page.click("#add-mcp");
  await page.waitForSelector("#mcp-name");
  await page.fill("#mcp-name", "手动 OAuth MCP");
  await page.fill("#mcp-service", "ui_oauth_manual");
  await page.fill("#mcp-endpoint", fakeMcpEndpoint);
  await page.selectOption("#mcp-auth", "oauth2");
  await page.waitForSelector("#mcp-oauth-section:not([hidden])");
  await page.fill("#mcp-oauth-clientId", "ui-oauth-client");
  await page.fill("#mcp-oauth-clientSecret", "ui-oauth-secret");
  await page.fill("#mcp-oauth-authorizationUrl", "https://auth.example.test/authorize");
  await page.fill("#mcp-oauth-tokenUrl", "https://auth.example.test/token");
  await page.fill("#mcp-oauth-issuer", "https://auth.example.test");
  await page.fill("#mcp-oauth-scopes", "read");
  await page.selectOption("#mcp-oauth-method", "client_secret_post");
  await page.click("#create-mcp");
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "手动 OAuth MCP", undefined, { timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector("#oauth-status")?.textContent?.includes("已配置"), undefined, { timeout: 10_000 });
  await assertNoText(["ui-oauth-secret"], "手动 OAuth MCP 详情");
  await page.click("#start-oauth");
  await page.waitForSelector('.modal a[href^="https://auth.example.test/authorize"]');
  await clearModal();
  await page.click("#delete-mcp");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#install-package");
  pass("自定义 MCP（OAuth2）自动发现失败提示、手动端点创建、配置回显与授权入口");

  // -------------------------------------------------------------------------
  // 8. Agent 接入页：端点、Token、配置片段、4 工具与 /mcp/tools 一致、失败态、轮换
  // -------------------------------------------------------------------------
  const toolsResponse = await authedJson("/mcp/tools");
  const expectedTools = toolsResponse.data.tools;
  if (expectedTools.map((tool) => tool.name).join(",") !== "list_apps,search_actions,get_action_guide,execute_action") throw new Error("/mcp/tools 应恰为 4 个目标工具。");
  // 先模拟 /mcp/tools 失败与空清单：页面应显示错误/空态与重试入口，而不是空白或丢失端点/Token。
  let agentToolsMode = "fail";
  await page.route("**/mcp/tools", async (route) => {
    if (agentToolsMode === "fail") return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal_error", message: "工具清单暂时不可用。" } }) });
    if (agentToolsMode === "empty") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tools: [] }) });
    return route.continue();
  });
  await page.click('.nav-item[data-page="agent"]');
  await page.waitForSelector("#agent-error:not([hidden])", { timeout: 10_000 });
  const agentErrorText = await page.textContent("#agent-error");
  if (!/重试|工具清单/.test(agentErrorText)) throw new Error(`Agent 工具清单失败态不明确：${agentErrorText}`);
  // 工具清单失败时端点与 Token 仍可用，避免用户无法接入。
  if (!(await page.$("#mcp-endpoint")) || !(await page.$("#agent-token"))) throw new Error("工具清单失败时不应丢失端点与 Token 面板。");
  agentToolsMode = "empty";
  await page.click("#retry-agent");
  await waitText("没有返回可用工具");
  agentToolsMode = "real";
  await page.click("#retry-agent");
  await page.waitForSelector('[data-tool-name="list_apps"]', { timeout: 10_000 });
  const renderedTools = await page.evaluate(() => [...document.querySelectorAll("[data-tool-name]")].map((node) => ({
    name: node.getAttribute("data-tool-name"),
    text: node.textContent,
  })));
  if (renderedTools.map((tool) => tool.name).join(",") !== expectedTools.map((tool) => tool.name).join(",")) throw new Error("Agent 页工具顺序应与 /mcp/tools 一致。");
  for (const tool of expectedTools) {
    const rendered = renderedTools.find((entry) => entry.name === tool.name);
    if (!rendered.text.includes(tool.title) || !rendered.text.includes(tool.description)) throw new Error(`Agent 页工具 ${tool.name} 的 title/description 与 /mcp/tools 不一致。`);
  }
  const agentText = await bodyText();
  if (!/list_apps[\s\S]*search_actions[\s\S]*get_action_guide[\s\S]*execute_action/.test(agentText)) throw new Error("Agent 页应展示发现顺序 list_apps → search_actions → get_action_guide → execute_action。");
  if (!/默认连接/.test(agentText)) throw new Error("Agent 页应说明单连接默认连接行为。");
  if (agentText.includes("list_connections") || agentText.includes("connectionName")) throw new Error("Agent 页不应出现已移除的多连接参数。");
  if ((await page.textContent("#mcp-endpoint")).trim() !== `${origin}/mcp`) throw new Error("Agent 页 MCP 地址不正确。");
  if ((await page.textContent("#v1-endpoint")).trim() !== `${origin}/v1`) throw new Error("Agent 页 /v1 地址不正确。");
  const openapiHref = await page.getAttribute("#openapi-link", "href");
  if (openapiHref !== "/openapi.json" || (await page.getAttribute("#openapi-link", "target")) !== "_blank") throw new Error("Agent 页 OpenAPI 链接应在新标签页打开且指向 /openapi.json。");
  await waitText("仅需 MCP 地址与 Authorization: Bearer Token");
  const configText = await page.textContent("#mcp-config");
  if (!configText.includes(`${origin}/mcp`) || !configText.includes(`Bearer ${token}`)) throw new Error("MCP 配置片段应包含 MCP URL 与 Bearer Token。");
  if (configText.includes("connectionName") || configText.includes("list_connections")) throw new Error("MCP 配置片段不应包含不存在的参数。");
  if ((await page.getAttribute("#agent-token", "type")) !== "password") throw new Error("Agent Token 输入框默认应为 password。");
  await page.waitForSelector("#copy-token");
  await page.waitForSelector("#copy-config");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await page.click("#copy-token");
  await waitToast("Token 已复制");
  const copiedToken = await page.evaluate(() => navigator.clipboard.readText());
  if (copiedToken !== token) throw new Error("复制 Token 的内容不正确。");
  await page.click("#copy-config");
  await waitToast("MCP 配置已复制");
  const copiedConfig = await page.evaluate(() => navigator.clipboard.readText());
  if (!copiedConfig.includes(`${origin}/mcp`) || !copiedConfig.includes(`Bearer ${token}`)) throw new Error("复制 MCP 配置的内容不正确。");
  await checkLinks("Agent 接入页");
  await authedJson("/openapi.json");
  // Token 查看/轮换；轮换后配置片段更新，旧 Token 失效。
  await page.click("#toggle-token");
  await page.waitForSelector('#agent-token[type="text"]');
  const oldAgentToken = await page.inputValue("#agent-token");
  await page.click("#rotate-token");
  await page.click(".modal [data-ok]");
  await page.waitForFunction((oldToken) => document.querySelector("#agent-token")?.value && document.querySelector("#agent-token").value !== oldToken, oldAgentToken, { timeout: 15_000 });
  await waitToast("运行时 Token 已轮换");
  const newToken = await page.inputValue("#agent-token");
  token = newToken;
  const rotatedConfig = await page.textContent("#mcp-config");
  if (!rotatedConfig.includes(`Bearer ${newToken}`) || rotatedConfig.includes(oldAgentToken)) throw new Error("轮换后配置片段应使用新 Token。");
  const oldTokenCheck = await fetch(`${origin}/mcp/tools`, { headers: { authorization: `Bearer ${oldAgentToken}` } });
  if (oldTokenCheck.status !== 401) throw new Error("轮换后旧 Token 应立即失效（401）。");
  const newTokenCheck = await fetch(`${origin}/mcp/tools`, { headers: { authorization: `Bearer ${newToken}` } });
  if (newTokenCheck.status !== 200) throw new Error("轮换后新 Token 应可继续访问 Agent 入口。");
  await page.unroute("**/mcp/tools");
  pass("Agent 页端点、配置片段、4 工具与 /mcp/tools 一致、发现顺序/默认连接、失败/空态与重试、Token 查看/复制/轮换与旧 Token 失效");

  // -------------------------------------------------------------------------
  // 9. 设置页：版本/数据目录/公开地址/备份恢复/重置入口/日志脱敏/无死链
  // -------------------------------------------------------------------------
  await page.click('.nav-item[data-page="settings"]');
  await page.waitForSelector("#backup");
  await page.waitForSelector("#reset");
  await waitText("数据目录");
  await waitText("公开地址");
  await checkLinks("设置页");
  // 日志页不出现任何凭据、Token 或上游正文。
  await page.waitForSelector(".log-shell");
  await assertNoText([token, oldAgentToken, fakeToken, wrongToken, headerSecret, "ui-header-secret", "ui-oauth-secret", "ui-test-secret", "probe-secret", "ui-scan-secret", "ui-upstream"], "设置页与最小日志");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#backup")]);
  const backupPath = "data/acceptance-ui-backup.zip";
  await download.saveAs(backupPath);
  await page.setInputFiles("#restore-file", backupPath);
  await page.click("#restore");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#backup");
  await waitToast("恢复成功", 20_000);
  pass("设置页版本/数据目录/公开地址、备份恢复、重置入口、日志脱敏与无死链");

  // -------------------------------------------------------------------------
  // 10. 401 重新登录、截图与总检查
  // -------------------------------------------------------------------------
  await page.evaluate(() => localStorage.setItem("any-connectors-token", "expired-token"));
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#login:not([hidden])", { timeout: 10_000 });
  await page.fill("#token-input", token);
  await page.click("#login-form button[type=submit]");
  await page.waitForSelector("#view .page-head");
  await page.click('.nav-item[data-page="connectors"]');
  await page.waitForSelector('[data-service="hackernews"]');
  pass("401 后回到登录页并可用当前 Token 继续使用");

  await page.screenshot({ path: "data/acceptance-ui-result.png", fullPage: true });
  if (pageErrors.length) throw new Error(`页面脚本错误：${pageErrors.join(" | ")}`);
  if (consoleErrors.length) throw new Error(`控制台错误：${consoleErrors.join(" | ")}`);
  console.log(`UI 无头检查通过（${checked.length} 组）：\n- ${checked.join("\n- ")}`);
  if (resourceErrors.length) console.log(`已忽略 ${resourceErrors.length} 条预期失败请求的浏览器资源日志（用于校验失败/重试/错误态）。`);
} catch (error) {
  failed = true;
  console.error(error.message);
} finally {
  await browser?.close().catch(() => {});
  await rm("data/acceptance-ui-backup.zip", { force: true });
  await new Promise((resolve) => fakeServer.close(resolve));
  await new Promise((resolve) => fakeMcpServer.close(resolve));
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); resolve(); }, 5000);
    child.once("exit", () => { clearTimeout(timer); resolve(); });
  });
  await rm(dataDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
