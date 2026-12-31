import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { join, resolve } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { unzipSync } from "fflate";

const projectRequire = createRequire(new URL("../package.json", import.meta.url));
let chromium;
try {
  ({ chromium } = projectRequire("./tmp/ui-deps/node_modules/playwright-core"));
} catch {
  try {
    ({ chromium } = await import("playwright-core"));
  } catch {
    try {
      const require = createRequire("/opt/dsh-e2e/package.json");
      ({ chromium } = require("playwright-core"));
    } catch {
      console.log("跳过 UI 无头检查：未找到 playwright-core；请先执行 bash scripts/setup-env.sh 准备 tmp/ui-deps 依赖。");
      process.exit(0);
    }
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

// Values that must never appear in archived screenshots or page evidence.
// Filled incrementally as fake credentials and runtime tokens are generated.
const sensitiveValues = new Set();
const addSensitive = (...values) => {
  for (const value of values) if (typeof value === "string" && value.length >= 6) sensitiveValues.add(value);
};

// Optional screenshot archive: only write when explicitly requested so verify stays clean.
const screenshotDir = process.env.UI_SCREENSHOT_DIR ? resolve(process.env.UI_SCREENSHOT_DIR) : "";
const shotFiles = [];

// ---------------------------------------------------------------------------
// Fake ZenTao REST service (LAN only, account/password login -> fixed token).
// ---------------------------------------------------------------------------
const fakeToken = `ui-fake-token-${randomBytes(8).toString("hex")}`;
const fakeAccount = "ui-zentao-account";
const fakePassword = `ui-fake-password-${randomBytes(8).toString("hex")}`;
const wrongPassword = `ui-wrong-password-${randomBytes(8).toString("hex")}`;
const fakeGitlabToken = `ui-fake-gitlab-token-${randomBytes(8).toString("hex")}`;
const fakeGitlabWrongToken = `ui-wrong-gitlab-token-${randomBytes(8).toString("hex")}`;
addSensitive(fakeToken, fakePassword, wrongPassword, fakeGitlabToken, fakeGitlabWrongToken);
const zentaoCalls = [];
const zentaoAuthAttempts = [];
const gitlabCalls = [];
const fakeServer = createServer(async (request, response) => {
  const url = new URL(request.url, "http://x");
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  let auth = {};
  try { auth = text ? JSON.parse(text) : {}; } catch { auth = {}; }
  zentaoCalls.push({ method: request.method, path: url.pathname, token: request.headers.token });
  const send = (status, body) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  if (url.pathname === "/api.php/v1/tokens" && request.method === "POST") {
    const ok = auth.account === fakeAccount && auth.password === fakePassword;
    zentaoAuthAttempts.push({ account: auth.account, ok });
    if (!ok) return send(400, { error: "login failed" });
    return send(201, { token: fakeToken });
  }
  if (url.pathname.startsWith("/api/v4/")) {
    gitlabCalls.push({ method: request.method, path: url.pathname, query: Object.fromEntries(url.searchParams), authorization: request.headers.authorization });
    if (request.headers.authorization !== `Bearer ${fakeGitlabToken}`) return send(401, { message: "401 Unauthorized" });
    if (url.pathname === "/api/v4/user" && request.method === "GET") {
      return send(200, { id: 9001, username: "ui-gitlab-bot", name: "UI GitLab Bot", web_url: "http://gitlab.example.test/ui-gitlab-bot" });
    }
    if (url.pathname === "/api/v4/projects" && request.method === "GET") {
      response.writeHead(200, { "content-type": "application/json", "x-total": "1", "x-next-page": "" });
      response.end(JSON.stringify([{ id: 7, path_with_namespace: "ui-team/app", name: "UI 假项目" }]));
      return;
    }
    if (url.pathname === "/api/v4/projects/7/issues" && request.method === "GET") {
      response.writeHead(200, { "content-type": "application/json", "x-total": "0", "x-next-page": "" });
      response.end("[]");
      return;
    }
    return send(404, { message: "404 Not Found" });
  }
  if (request.headers.token !== fakeToken) return send(401, { status: "error", message: "Not allowed" });
  if (url.pathname === "/api.php/v2/projects") {
    return send(200, { status: "success", projects: [{ id: "101", name: "UI 假项目" }], pager: { pageID: 1, recTotal: 1, recPerPage: 1, pageTotal: 1 } });
  }
  if (url.pathname === "/api.php/v2/projects/404") return send(404, { status: "fail", message: "ui-upstream-404-body" });
  return send(404, { status: "fail", message: "not found" });
});
await new Promise((resolve) => fakeServer.listen(0, fakeAddress, resolve));
const fakeBaseUrl = `http://${fakeAddress}:${fakeServer.address().port}`;
addSensitive(fakeBaseUrl);

// ---------------------------------------------------------------------------
// Fake remote MCP service (Streamable HTTP, LAN only) with tool-failure toggle.
// ---------------------------------------------------------------------------
const fakeMcp = { failTools: false, requests: [] };
const fakeMcpHandler = async (request, response) => {
  if (request.method !== "POST") { response.writeHead(405); response.end(); return; }
  let raw = "";
  for await (const chunk of request) raw += chunk;
  let message;
  try { message = JSON.parse(raw); } catch { response.writeHead(400); response.end(); return; }
  fakeMcp.requests.push({ method: message.method, apiKey: request.headers["x-api-key"], authorization: request.headers.authorization });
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
        {
          name: "get-item",
          description: "Get one item (hyphen tool name).",
          annotations: { readOnlyHint: true },
          inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
        },
        {
          name: "sum.v1",
          description: "Sum one number (dot tool name).",
          annotations: { readOnlyHint: true },
          inputSchema: { type: "object", properties: { a: { type: "number" } }, required: ["a"], additionalProperties: false },
        },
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
};
const fakeMcpServer = createServer(fakeMcpHandler);
await new Promise((resolve) => fakeMcpServer.listen(0, fakeAddress, resolve));
const fakeMcpEndpoint = `http://${fakeAddress}:${fakeMcpServer.address().port}/mcp`;
addSensitive(fakeMcpEndpoint);
const fakeLoopbackMcpServer = createServer(fakeMcpHandler);
await new Promise((resolve) => fakeLoopbackMcpServer.listen(0, "127.0.0.1", resolve));
const fakeLoopbackMcpEndpoint = `http://127.0.0.1:${fakeLoopbackMcpServer.address().port}/mcp`;

const port = 4516;
const origin = `http://127.0.0.1:${port}`;
const dataDir = join(process.cwd(), "data", "acceptance-ui");
await rm(dataDir, { recursive: true, force: true });
await mkdir(dataDir, { recursive: true, mode: 0o700 });
let token = `ac_${randomBytes(24).toString("hex")}`;
addSensitive(token);
const child = spawn(process.execPath, ["src/server.js"], {
  cwd: process.cwd(),
  env: { ...process.env, ANY_CONNECTORS_DATA_DIR: dataDir, ANY_CONNECTORS_PORT: String(port), ANY_CONNECTORS_HOST: "127.0.0.1", ANY_CONNECTORS_TOKEN: token, NODE_USE_ENV_PROXY: "0" },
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
  const clearToasts = () => page.evaluate(() => { document.querySelector("#toast-root").innerHTML = ""; });
  const waitClipboard = async (expected, timeout = 5_000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const value = await page.evaluate(() => navigator.clipboard.readText());
      if (value === expected) return value;
      await page.waitForTimeout(100);
    }
    return page.evaluate(() => navigator.clipboard.readText());
  };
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
  const mcpCall = async (method, params, authToken = token, id = 1) => {
    const response = await fetch(`${origin}/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${authToken}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    const text = await response.text();
    let body;
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("text/event-stream")) {
      const dataLines = text.trim().split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice("data:".length).trim()).filter(Boolean);
      for (const line of dataLines.reverse()) {
        try { body = JSON.parse(line); break; } catch { /* try previous event */ }
      }
    } else {
      try { body = text ? JSON.parse(text) : undefined; } catch { body = undefined; }
    }
    return { status: response.status, body, text };
  };
  const checkLinks = async (label) => {
    const links = await page.evaluate(() => [...document.querySelectorAll("a[href]")].map((anchor) => ({ href: anchor.getAttribute("href"), target: anchor.getAttribute("target") })).filter((entry) => entry.href));
    if (!links.length) return;
    for (const link of links) {
      if (link.href === "#" || link.href.startsWith("javascript:")) throw new Error(`${label} 存在空/非法链接：${link.href}`);
      if (link.href.startsWith("#")) {
        if (!/^#\/(connectors|agent|settings)(\/[^/?#]+)?(\?[^#]*)?$/.test(link.href)) throw new Error(`${label} 存在非法 hash 链接：${link.href}`);
        continue;
      }
      let targetUrl;
      try { targetUrl = new URL(link.href, origin); } catch { throw new Error(`${label} 存在非法链接：${link.href}`); }
      if (targetUrl.origin !== origin) continue;
      const response = await fetch(`${targetUrl.origin}${targetUrl.pathname}${targetUrl.search}`);
      if (!response.ok) throw new Error(`${label} 站内链接不可达：${link.href}（${response.status}）。`);
    }
  };
  const screenshotPath = (name) => join(screenshotDir, name);
  const assertScreenshotClean = async (name) => {
    if (!screenshotDir || !sensitiveValues.size) return;
    const evidence = await page.evaluate(() => {
      const inputs = [...document.querySelectorAll("input, textarea")].map((node) => ({ type: node.type, value: node.value || "" }));
      return {
        text: document.body.innerText,
        tree: document.body.textContent || "",
        inputs,
        url: location.href,
        title: document.title,
      };
    });
    const serialized = JSON.stringify(evidence);
    for (const value of sensitiveValues) {
      if (serialized.includes(value)) throw new Error(`截图 ${name} 脱敏检查失败：页面仍包含敏感值（长度 ${value.length}）。`);
    }
  };
  const captureScreenshot = async (name, { fullPage = false } = {}) => {
    if (!screenshotDir) return;
    await mkdir(screenshotDir, { recursive: true });
    await clearToasts();
    const masks = [];
    if (fakeBaseUrl) masks.push([fakeBaseUrl, "http://zentao.example.test"]);
    if (fakeMcpEndpoint) masks.push([fakeMcpEndpoint, "http://mcp.example.test/mcp"]);
    // 设置页展示的数据目录含本机绝对路径（含工作区/用户名），入档截图统一替换为验收环境相对路径。
    masks.push([dataDir, "data/acceptance-ui"]);
    await page.evaluate((entries) => {
      for (const selector of ["#action-output", "#action-result pre"]) {
        const node = document.querySelector(selector);
        if (node && node.textContent) node.textContent = "[响应正文已脱敏]";
      }
      window.__shotRestore = [];
      for (const [from, to] of entries) {
        if (!from) continue;
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (node.nodeValue && node.nodeValue.includes(from)) {
            window.__shotRestore.push({ kind: "text", node, value: node.nodeValue });
            node.nodeValue = node.nodeValue.split(from).join(to);
          }
        }
        for (const input of document.querySelectorAll("input, textarea")) {
          if (input.value && input.value.includes(from)) {
            window.__shotRestore.push({ kind: "input", node: input, value: input.value });
            input.value = input.value.split(from).join(to);
          }
        }
      }
    }, masks);
    try {
      await assertScreenshotClean(name);
      const target = screenshotPath(name);
      await page.screenshot({ path: target, fullPage });
      const info = await stat(target);
      if (info.size > 500 * 1024) throw new Error(`截图 ${name} 过大（${Math.round(info.size / 1024)}KB），请调整视口或裁剪。`);
      shotFiles.push(`${name}（${Math.round(info.size / 1024)}KB）`);
    } finally {
      await page.evaluate(() => {
        for (const entry of window.__shotRestore || []) {
          if (entry.kind === "input") entry.node.value = entry.value;
          else entry.node.nodeValue = entry.value;
        }
        delete window.__shotRestore;
      });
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
  const openDebugModal = async ({ search, actionId }) => {
    await openTab("actions");
    await page.fill("#action-search", search);
    await page.waitForSelector(`[data-debug="${actionId}"]`);
    await page.click(`[data-debug="${actionId}"]`);
    await page.waitForSelector("#action-input");
  };
  const runAction = async ({ search, actionId, input, exampleIncludes }) => {
    await openDebugModal({ search, actionId });
    const modal = "#modal-root .modal";
    if (exampleIncludes !== undefined) {
      const exampleText = await page.inputValue("#action-input");
      if (!exampleText.includes(exampleIncludes)) throw new Error(`动作 ${actionId} 的输入示例缺少 ${exampleIncludes}。`);
    }
    if (input !== undefined) await page.fill("#action-input", typeof input === "string" ? input : JSON.stringify(input));
    await page.click(`${modal} #run-action`);
  };

  // -------------------------------------------------------------------------
  // 1. 登录、空态与 401/404 基础状态
  // -------------------------------------------------------------------------
  await page.goto(origin, { waitUntil: "load" });
  await page.waitForSelector("#login-form");
  if ((await page.getAttribute("#token-input", "type")) !== "password") throw new Error("登录 Token 输入框默认应为 password。");
  await page.fill("#token-input", "ui-invalid-token");
  await page.click("#login-form button[type=submit]");
  await page.waitForSelector("#login-error:not([hidden])");
  if (!(await page.textContent("#login-error")).includes("Token 无效")) throw new Error("错误 Token 登录应显示明确提示。");
  await page.fill("#token-input", token);
  await page.click("#login-form button[type=submit]");
  await page.waitForSelector("#view .page-head");
  await waitText("还没有连接器");
  await waitText("安装 Provider 包，或添加一个远端 MCP 服务开始");
  const navItems = await page.evaluate(() => [...document.querySelectorAll(".nav-item")].map((node) => ({ page: node.dataset.page, label: node.textContent.trim() })));
  if (navItems.map((item) => item.page).join(",") !== "connectors,agent,settings") throw new Error(`导航应仅包含连接器/Agent 接入/设置三页：${JSON.stringify(navItems)}`);
  if (!navItems[0].label.endsWith("连接器") || !navItems[1].label.endsWith("Agent 接入") || !navItems[2].label.endsWith("设置")) throw new Error("导航标签应为基础三页。");
  if (!(await page.$("#add-mcp")) || !(await page.$("#install-package")) || !(await page.$("#connector-search")) || !(await page.$("#filters"))) throw new Error("连接器页缺少搜索/筛选/添加 MCP/安装包入口。");
  pass("登录、错误 Token 提示、三页导航白名单与连接器空态/入口");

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
  // Provider 包面板：版本/来源可见；安装入口展示内置可选包状态（已安装/可安装）、版本、目录/zip 导入入口。
  await waitText("Provider 包");
  await waitText("Provider 参考");
  await waitText("vendored OpenConnector 1.12.1 bundled provider (no-auth public Firebase/Algolia API)");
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
  // 2.1 GitLab：自建实例 URL + Personal access token 的字段引导、校验与动作
  // -------------------------------------------------------------------------
  await backToList();
  await installBundledViaUi("gitlab", "GitLab");
  await page.waitForSelector('a[href="https://gitlab.com"]');
  await switchAuth("api_key");
  await page.waitForSelector("#cred-apiKey");
  if ((await page.getAttribute("#cred-apiKey", "type")) !== "password") throw new Error("GitLab Personal access token 字段应为 password。");
  await waitText("Personal access token");
  await waitText("Instance URL");
  await waitText("保存前会测试，失败不会覆盖旧连接");
  await page.fill("#cred-apiKey", fakeGitlabWrongToken);
  await page.fill("#cred-baseUrl", fakeBaseUrl);
  await page.click("#save-connection");
  await page.waitForSelector("#connection-error:not([hidden])");
  const gitlabError = await page.textContent("#connection-error");
  if (!/gitlab|GitLab|认证失败|检查|令牌|Token/i.test(gitlabError)) throw new Error(`GitLab 校验失败提示不明确：${gitlabError}`);
  await assertNoText([fakeGitlabWrongToken, fakeGitlabToken], "GitLab 校验失败后");
  await page.fill("#cred-apiKey", fakeGitlabToken);
  await page.fill("#cred-baseUrl", fakeBaseUrl);
  await page.click("#save-connection");
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("已校验");
  await waitText("同一连接器可配置多个命名连接");
  await assertNoText([fakeGitlabToken, fakeGitlabWrongToken], "GitLab 已连接详情");
  if (!gitlabCalls.some((call) => call.path === "/api/v4/user")) throw new Error("假 GitLab 未收到 /api/v4/user 校验请求。");

  // 同一连接器多命名连接：新增 work，连接名称可独立修改，默认连接可切换，删除非默认连接保留默认连接。
  await switchAuth("api_key");
  await page.fill("#connection-name", "work");
  await page.fill("#cred-apiKey", fakeGitlabToken);
  await page.fill("#cred-baseUrl", fakeBaseUrl);
  await page.click("#save-connection");
  await page.waitForSelector('[data-connection="work"]');
  const gitlabConnections = await authedJson("/api/connections");
  const defaultName = gitlabConnections.data.find((entry) => entry.service === "gitlab" && entry.default)?.connectionName;
  if (!defaultName) throw new Error("GitLab 首个连接应自动成为默认连接。");
  if (gitlabConnections.data.filter((entry) => entry.service === "gitlab").length !== 2) throw new Error("GitLab 应保存默认连接与 work 两个连接。");

  const waitGitlabDefault = async (expected) => {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const list = await authedJson("/api/connections");
      if (list.data.find((entry) => entry.service === "gitlab" && entry.default)?.connectionName === expected) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`等待 GitLab 默认连接 ${expected} 超时。`);
  };

  // 名称可独立修改，不需要重新输入凭据。
  await page.click('[data-edit-name="work"]');
  await page.waitForSelector("#connection-rename-input");
  await page.fill("#connection-rename-input", "work2");
  await page.click("#save-connection-name");
  await page.waitForSelector('[data-connection="work2"]');
  if ((await authedJson("/api/connections")).data.some((entry) => entry.service === "gitlab" && entry.connectionName === "work")) throw new Error("连接改名后旧名称不应存在。");

  // 任意现有连接都可设为默认；未指定连接名称时使用默认连接。
  await page.click('[data-edit-name="work2"]');
  await page.waitForSelector("#connection-default-input");
  await page.check("#connection-default-input");
  await page.click("#save-connection-name");
  await waitGitlabDefault("work2");
  await page.click(`[data-edit-name="${defaultName}"]`);
  await page.check("#connection-default-input");
  await page.click("#save-connection-name");
  await waitGitlabDefault(defaultName);

  // 停用默认连接：凭据保留、服务仍可由 work2 使用，但 MCP 不应再返回该连接。
  await page.click(`[data-toggle-connection="${defaultName}"]`);
  await page.waitForSelector(`[data-toggle-connection="${defaultName}"][data-enabled="false"]`, { timeout: 10_000 });
  await waitText("已停用");
  const gitlabDisabled = await authedJson("/api/connections");
  if (gitlabDisabled.data.find((entry) => entry.service === "gitlab" && entry.connectionName === defaultName)?.enabled !== false) throw new Error("默认连接停用后后台状态应为 enabled=false。");
  await page.click(`[data-toggle-connection="${defaultName}"]`);
  await page.waitForSelector(`[data-toggle-connection="${defaultName}"][data-enabled="true"]`, { timeout: 10_000 });
  if ((await authedJson("/api/connections")).data.find((entry) => entry.service === "gitlab" && entry.connectionName === defaultName)?.enabled !== true) throw new Error("默认连接重新启用后后台状态应为 enabled=true。");

  await page.click('[data-delete-connection="work2"]');
  await page.click(".modal [data-ok]");
  await page.waitForFunction(() => !document.querySelector('[data-connection="work2"]'));
  const afterDeletingWork = await authedJson("/api/connections");
  const remainingGitlab = afterDeletingWork.data.filter((entry) => entry.service === "gitlab");
  if (remainingGitlab.length !== 1 || remainingGitlab[0].connectionName !== defaultName) throw new Error("删除 work2 后应保留默认连接。");
  await runAction({ search: "get_current_user", actionId: "gitlab.get_current_user", input: {} });
  await page.waitForFunction(() => document.querySelector("#action-output")?.textContent?.includes("ui-gitlab-bot"), undefined, { timeout: 30_000 });
  await waitText("执行成功");
  await assertNoAuditIds("GitLab 动作调试成功结果");
  await clearModal();
  await checkLinks("GitLab 详情");
  pass("GitLab 自建实例 URL + PAT 字段引导、校验失败脱敏、校验保存、连接名称独立修改、默认连接选择与多连接启停、真实动作执行");
  await page.click("#uninstall");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#install-package");
  if (await page.$('[data-service="gitlab"]')) throw new Error("卸载后 GitLab 卡片应消失。");
  await backToList();

  // -------------------------------------------------------------------------
  // 3. 禅道：字段引导、校验成功/失败保留旧连接、真实调试、指南、启停/卸载
  // -------------------------------------------------------------------------
  await backToList();
  await installBundledViaUi("zentao", "禅道");
  await page.waitForSelector('a[href="https://www.zentao.net"]');
  await waitText("禅道 URL + 账号密码");
  await waitText("填写禅道站点根地址与只读账号密码");
  const baseLabel = await page.textContent('label[for="cred-baseUrl"]');
  if (!baseLabel.includes("禅道 URL") || !baseLabel.includes("*")) throw new Error("必填字段标签缺少名称或必填标记。");
  const accountLabel = await page.textContent('label[for="cred-account"]');
  if (!accountLabel.includes("禅道账号") || !accountLabel.includes("*")) throw new Error("账号字段标签缺少名称或必填标记。");
  const passwordLabel = await page.textContent('label[for="cred-password"]');
  if (!passwordLabel.includes("禅道密码") || !passwordLabel.includes("*")) throw new Error("密码字段标签缺少名称或必填标记。");
  if ((await page.getAttribute("#cred-password", "type")) !== "password") throw new Error("密码字段应为 secret/password。");
  await waitText("站点根地址；安装在子目录时带子目录");
  await waitText("保存前会测试，失败不会覆盖旧连接");
  await page.waitForSelector(".detail-head .badge.not_configured");
  await waitText("待配置");
  await checkLinks("禅道详情");
  await page.fill("#cred-baseUrl", fakeBaseUrl);
  await page.fill("#cred-account", fakeAccount);
  await page.fill("#cred-password", fakePassword);
  await page.click("#save-connection");
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("已校验");
  await waitText("同一连接器可配置多个命名连接");
  await waitText("上次检查");
  await waitText("Provider 包");
  await waitText("OpenConnector 兼容 REST Provider 包；禅道 21.7.9 只读接口");
  await assertNoText([fakeToken, fakePassword, wrongPassword], "禅道已连接详情");
  await captureScreenshot("03-connector-detail-zentao.png", { fullPage: true });

  // 编辑凭据复用正常接入表单：仅预填名称和非敏感字段，密码不读浏览器缓存。
  const zentaoDefault = (await authedJson("/api/connections")).data.find((entry) => entry.service === "zentao" && entry.default);
  if (!zentaoDefault) throw new Error("禅道应有默认连接。");
  await page.click(`[data-edit-connection="${zentaoDefault.connectionName}"]`);
  await page.waitForSelector("#cred-baseUrl");
  if ((await page.inputValue("#connection-name")) !== zentaoDefault.connectionName) throw new Error("编辑凭据应预填当前连接名称。");
  if ((await page.inputValue("#cred-baseUrl")) !== fakeBaseUrl) throw new Error("编辑凭据应预填非敏感字段 baseUrl。");
  if ((await page.inputValue("#cred-account")) !== fakeAccount) throw new Error("编辑凭据应预填非敏感字段 account。");
  if ((await page.inputValue("#cred-password")) !== "") throw new Error("编辑凭据不应预填密码，也不能读取浏览器保存的密码。");
  await page.click("#new-connection");
  await page.waitForFunction((name) => document.querySelector("#connection-name")?.value !== name, zentaoDefault.connectionName, { timeout: 5_000 });
  pass("禅道字段引导、凭据校验成功与已校验标记、编辑凭据预填充、包版本与来源可见");

  // 校验失败：脱敏可操作提示；旧连接保留；校验中按钮不可重复提交。
  await page.route("**/api/connectors/zentao/connection", async (route) => {
    if (route.request().method() === "PUT") await new Promise((resolve) => setTimeout(resolve, 400));
    return route.continue();
  });
  await page.fill("#cred-baseUrl", fakeBaseUrl);
  await page.fill("#cred-account", fakeAccount);
  await page.fill("#cred-password", wrongPassword);
  await page.click("#save-connection");
  await page.waitForFunction(() => {
    const button = document.querySelector("#save-connection");
    return button?.disabled === true && button.textContent.includes("校验中");
  }, undefined, { timeout: 3_000 });
  await page.waitForSelector("#connection-error:not([hidden])");
  await page.unroute("**/api/connectors/zentao/connection");
  const connectionError = await page.textContent("#connection-error");
  if (!/禅道|认证失败|检查|账号|密码/.test(connectionError)) throw new Error(`校验失败提示不明确：${connectionError}`);
  if (connectionError.includes(wrongPassword) || connectionError.includes(fakePassword) || connectionError.includes(fakeToken) || connectionError.includes("ui-upstream")) throw new Error("校验失败提示泄露了凭据或上游正文。");
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("已校验");
  await page.waitForSelector("#delete-connection");
  await assertNoText([fakeToken, fakePassword, wrongPassword], "禅道校验失败后");
  if (!zentaoAuthAttempts.some((attempt) => attempt.account === fakeAccount && !attempt.ok)) throw new Error("假禅道未收到账号密码校验请求。");
  pass("凭据校验失败提示脱敏且保留旧连接");

  // 真实动作调试（成功），结果不展示审计 ID。
  await runAction({ search: "projects_list", actionId: "zentao.projects_list", input: {} });
  await page.waitForFunction(() => document.querySelector("#action-output")?.textContent?.includes("UI 假项目"), undefined, { timeout: 30_000 });
  await waitText("执行成功");
  await assertNoAuditIds("动作调试成功结果");
  // 输入/输出 schema 可从动作详情查看；指南来自 agent.md，按上游形态不包含原始 schema。
  await waitText("输入 schema");
  await page.click("#open-guide");
  await page.waitForFunction(() => {
    const modal = document.querySelector("#modal-root .modal");
    const text = modal?.textContent || "";
    return text.includes("动作指南") && text.includes("## Execute") && text.includes("## Input Parameters") && text.includes("zentao.projects_list") && !text.includes("## Input Schema");
  }, undefined, { timeout: 15_000 });
  await captureScreenshot("06-action-guide.png");
  await clearModal();
  // 动作调试弹窗（执行前）：输入示例、输入/输出 schema；不截取任何响应正文。
  await openDebugModal({ search: "project_get", actionId: "zentao.project_get" });
  await captureScreenshot("05-action-debug.png");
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
  await page.fill("#cred-account", fakeAccount);
  await page.fill("#cred-password", fakePassword);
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
  await page.waitForSelector('#auth-fields a[href^="https://docs.example.test/oauth-probe/start"]');
  await page.waitForSelector('#auth-fields a[href="https://docs.example.test/oauth-probe/register"]');
  await waitText("打开 Provider 控制台并创建 OAuth 应用。");
  await waitText("把控制台显示的回调地址登记到应用中。");
  await waitText("OAuth Probe 用于验证 OAuth 引导展示");
  await page.waitForSelector('#auth-fields a[href^="https://docs.example.test/oauth-probe/auth"]');
  await page.waitForSelector('#auth-fields a[href^="https://docs.example.test/oauth-probe/workspace"]');
  // 含 `&` 的字段说明/帮助链接：href 恰好一次转义、文本不出现 `&amp;`，可点击（http/https + 新窗口）。
  const ampLinks = [
    {
      selector: '#auth-fields a[href^="https://docs.example.test/oauth-probe/workspace"]',
      href: "https://docs.example.test/oauth-probe/workspace?source=console&lang=zh",
      text: "https://docs.example.test/oauth-probe/workspace?source=console&lang=zh",
    },
    {
      selector: '#auth-fields a[href^="https://docs.example.test/oauth-probe/start"]',
      href: "https://docs.example.test/oauth-probe/start?ref=console&lang=zh",
      text: "查看官方接入说明",
    },
    {
      selector: '#provider-help a[href^="https://docs.example.test/oauth-probe/start"]',
      href: "https://docs.example.test/oauth-probe/start?ref=console&lang=zh",
      text: "查看官方接入说明",
    },
  ];
  for (const link of ampLinks) {
    const anchor = await page.$(link.selector);
    if (!anchor) throw new Error(`缺少含 & 的引导链接：${link.selector}`);
    if ((await page.getAttribute(link.selector, "href")) !== link.href) throw new Error(`含 & 的链接 href 不正确：${link.selector}`);
    const label = (await anchor.textContent()) || "";
    if (!label.includes(link.text)) throw new Error(`含 & 的链接文本不正确：${label}`);
    const outer = await page.evaluate((selector) => document.querySelector(selector)?.outerHTML || "", link.selector);
    if (outer.includes("&amp;amp;")) throw new Error(`链接出现双重转义：${outer}`);
    if (!outer.includes('target="_blank"') || !outer.includes("noopener")) throw new Error(`引导链接应在新窗口打开：${outer}`);
    const clickable = await anchor.evaluate((node) => {
      const style = getComputedStyle(node);
      return node.tagName === "A" && style.pointerEvents !== "none" && style.visibility !== "hidden";
    });
    if (!clickable) throw new Error(`引导链接不可点击：${link.selector}`);
  }
  const oauthText = await bodyText();
  if (oauthText.includes("&amp;")) throw new Error("OAuth 引导文本出现重复转义的 &amp;。");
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
  addSensitive("probe-client", "probe-client-2", "probe-secret", "probe-secret-2", "ui-workspace", "ui-workspace-2", "ui-signing-secret");
  await page.fill("#oauth-clientId", "probe-client");
  await page.fill("#oauth-clientSecret", "probe-secret");
  await page.fill("#oauth-workspace", "ui-workspace");
  await page.fill("#oauth-signingSecret", "ui-signing-secret");
  await page.click("#save-oauth-config");
  await waitToast("OAuth 客户端配置已保存");
  await page.waitForFunction(() => document.querySelector("#oauth-status")?.textContent?.includes("已配置"), undefined, { timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector("#oauth-workspace")?.value === "ui-workspace", undefined, { timeout: 20_000 });
  if (await page.$("#oauth-missing")) throw new Error("OAuth 配置保存后不应继续显示缺失配置提示。");
  if ((await page.inputValue("#oauth-clientSecret")) !== "") throw new Error("OAuth client secret 不应回显。");
  if ((await page.inputValue("#oauth-signingSecret")) !== "") throw new Error("OAuth secretExtra 字段不应回显。");
  if ((await page.inputValue("#oauth-clientId")) !== "probe-client") throw new Error("OAuth clientId 应回显。");
  await assertNoText(["probe-secret", "ui-signing-secret"], "OAuth 配置保存后");
  // 仅改非 secret 的 workspace 并保存：不重填任何 secret，workspace 更新且 secret 不回显。
  await page.fill("#oauth-workspace", "ui-workspace-2");
  await clearToasts();
  await page.click("#save-oauth-config");
  await waitToast("OAuth 客户端配置已保存");
  await page.waitForFunction(() => document.querySelector("#oauth-workspace")?.value === "ui-workspace-2", undefined, { timeout: 20_000 });
  if ((await page.inputValue("#oauth-clientId")) !== "probe-client") throw new Error("仅改 workspace 后 clientId 应保留。");
  if ((await page.inputValue("#oauth-clientSecret")) !== "" || (await page.inputValue("#oauth-signingSecret")) !== "") throw new Error("仅改 workspace 后 secret 不应回显。");
  // 仅改 clientId（重填 clientSecret）并保存：不重填 workspace，保存后 workspace 仍保留。
  await page.fill("#oauth-clientId", "probe-client-2");
  await page.fill("#oauth-clientSecret", "probe-secret-2");
  await clearToasts();
  await page.click("#save-oauth-config");
  await waitToast("OAuth 客户端配置已保存");
  await page.waitForFunction(() => document.querySelector("#oauth-clientId")?.value === "probe-client-2", undefined, { timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector("#oauth-status")?.textContent?.includes("probe-client-2"), undefined, { timeout: 20_000 });
  if ((await page.inputValue("#oauth-workspace")) !== "ui-workspace-2") throw new Error("更新 clientId 后已有 workspace 应保留并回显。");
  if ((await page.inputValue("#oauth-clientSecret")) !== "" || (await page.inputValue("#oauth-signingSecret")) !== "") throw new Error("更新 clientId 后 secret 不应回显。");
  await assertNoText(["probe-secret", "probe-secret-2", "ui-signing-secret"], "OAuth 更新保存后");
  // 选择授权选项并发起授权：授权 URL 携带选项 scope、回调地址与更新后的 client_id。
  await page.check('[data-auth-option="extra"]');
  await page.click("#start-oauth");
  await page.waitForSelector('.modal a[href^="https://auth.example.test/authorize"]');
  const probeAuthHref = await page.getAttribute('.modal a[href^="https://auth.example.test/authorize"]', "href");
  const probeAuthUrl = new URL(probeAuthHref);
  if (probeAuthUrl.searchParams.get("client_id") !== "probe-client-2") throw new Error("授权 URL 缺少更新后的 client_id。");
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
  await captureScreenshot("04-github-oauth-onboarding.png", { fullPage: true });
  // 保存配置后：状态回显、无缺失提示、secret 不回显。
  addSensitive("ui-test-client", "ui-test-secret");
  await page.fill("#oauth-clientId", "ui-test-client");
  await page.fill("#oauth-clientSecret", "ui-test-secret");
  await page.click("#save-oauth-config");
  await waitToast("OAuth 客户端配置已保存");
  await page.waitForFunction(() => document.querySelector("#oauth-status")?.textContent?.includes("已配置"), undefined, { timeout: 20_000 });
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
  addSensitive(scanSecret, "ui-scan-secret");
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
  await page.waitForSelector('[data-debug="ui_fake_mcp.get-item"]');
  await page.waitForSelector('[data-debug="ui_fake_mcp.sum.v1"]');
  // 含 `-`/`.` 的合法 Action ID：调试加载、指南与真实执行均可用。
  await openDebugModal({ search: "get-item", actionId: "ui_fake_mcp.get-item" });
  await page.click("#open-guide");
  await page.waitForFunction(() => {
    const text = document.querySelector("#modal-root .modal")?.textContent || "";
    return text.includes("ui_fake_mcp.get-item") && text.includes("## Execute") && text.includes("## Input Parameters") && !text.includes("## Input Schema");
  }, undefined, { timeout: 15_000 });
  await clearModal();
  await runAction({ search: "get-item", actionId: "ui_fake_mcp.get-item", input: { id: "42" }, exampleIncludes: '"id"' });
  await page.waitForFunction(() => (document.querySelector("#action-output")?.textContent || "").includes("item:42"), undefined, { timeout: 15_000 });
  await page.waitForSelector("#action-feedback.ok");
  await clearModal();
  await runAction({ search: "sum.v1", actionId: "ui_fake_mcp.sum.v1", input: { a: 2 }, exampleIncludes: '"a"' });
  await page.waitForFunction(() => (document.querySelector("#action-output")?.textContent || "").includes("sum:2"), undefined, { timeout: 15_000 });
  await page.waitForSelector("#action-feedback.ok");
  await clearModal();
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
  await page.waitForSelector(".detail-head .badge.error");
  await openTab("actions");
  await page.waitForSelector('[data-debug="ui_fake_mcp.echo"]');
  await page.waitForSelector('[data-debug="ui_fake_mcp.lookup"]');
  await openTab("overview");
  await page.click("#back");
  await page.waitForSelector('[data-service="ui_fake_mcp"] .badge.error');
  await page.click('[data-filter="error"]');
  await page.waitForSelector('[data-service="ui_fake_mcp"] .badge.error');
  await page.click('[data-filter="all"]');
  await page.click('[data-service="ui_fake_mcp"]');
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "改名后的 MCP", undefined, { timeout: 15_000 });
  await page.waitForSelector(".detail-head .badge.error");
  fakeMcp.failTools = false;
  await page.click("#sync-mcp");
  await waitToast("连接测试通过");
  await page.waitForSelector(".detail-head .badge.connected", { timeout: 15_000 });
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
  pass("自定义 MCP（no-auth）添加、改名、同步失败保留工具、连接异常状态与恢复、启停与删除入口");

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
  addSensitive(headerSecret, "ui-header-secret");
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
  await waitText("同一连接器可配置多个命名连接");
  await page.click("#disable");
  await page.waitForSelector(".detail-head .badge.connected");
  await openTab("actions");
  await page.waitForSelector('[data-debug="ui_headers_mcp.echo"]');
  await openTab("overview");
  // 删除服务：移除服务与本地连接；Esc 取消不应删除。
  await page.click("#delete-mcp");
  await page.waitForSelector(".modal");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".modal"));
  if (!(await page.$("#delete-mcp"))) throw new Error("按 Esc 取消删除后应保留 MCP 服务。");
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

  // 粘贴 MCP JSON：解析 mcpServers 后跳转到手动表单，确认添加并保存 Authorization Bearer 请求头。
  const jsonSecret = `ui-json-secret-${randomBytes(6).toString("hex")}`;
  addSensitive(jsonSecret, "ui-json-secret");
  await page.click("#add-mcp");
  await page.click('[data-mcp-tab="json"]');
  await page.waitForSelector("#mcp-json");
  if (!(await page.$eval("#parse-mcp-json", (node) => node.disabled))) throw new Error("JSON 为空时解析按钮应禁用。");
  await page.fill("#mcp-json", JSON.stringify({ mcpServers: { local_stdio: { command: "npx", args: ["-y", "fake-mcp"] } } }));
  if (await page.$eval("#parse-mcp-json", (node) => node.disabled)) throw new Error("填写 JSON 后解析按钮应可用。");
  await page.click("#parse-mcp-json");
  await page.waitForSelector("#mcp-json-error:not([hidden])");
  const stdioError = await page.textContent("#mcp-json-error");
  if (!/stdio/.test(stdioError)) throw new Error(`stdio 配置应被明确拒绝：${stdioError}`);
  if (await page.$eval("#mcp-json-panel", (node) => node.hidden)) throw new Error("stdio 解析失败时应停留在 JSON 页。");
  await page.fill("#mcp-json", JSON.stringify({ mcpServers: {
    ui_json_mcp: { url: fakeMcpEndpoint, headers: { Authorization: `Bearer ${jsonSecret}` } },
    local_stdio: { command: "npx", args: ["-y", "fake-mcp"] },
  } }));
  await page.click("#parse-mcp-json");
  await page.waitForFunction(() => document.querySelector("#mcp-name")?.value === "ui_json_mcp", undefined, { timeout: 20_000 });
  const importNote = await page.textContent("#mcp-import-note");
  if (!/stdio/.test(importNote)) throw new Error(`批量解析应提示已跳过 stdio：${importNote}`);
  if ((await page.inputValue("#mcp-service")) !== "ui_json_mcp") throw new Error("JSON 解析后 service 未填入表单。");
  if ((await page.inputValue("#mcp-endpoint")) !== fakeMcpEndpoint) throw new Error("JSON 解析后 URL 未填入表单。");
  if ((await page.inputValue("#mcp-auth")) !== "headers") throw new Error("JSON 解析后鉴权方式未填入表单。");
  if ((await page.inputValue("[data-header-name]")) !== "Authorization") throw new Error("JSON 解析后请求头名称未填入表单。");
  if ((await page.inputValue("[data-header-prefix]")) !== "Bearer ") throw new Error("JSON 解析后请求头前缀未填入表单。");
  if ((await page.inputValue("[data-header-value]")) !== jsonSecret) throw new Error("JSON 解析后请求头值未填入表单。");
  if (await page.$eval("#mcp-json-panel", (node) => !node.hidden)) throw new Error("JSON 解析后应跳转到手动填写表单。");
  await page.click("#create-mcp");
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "ui_json_mcp", undefined, { timeout: 20_000 });
  await page.waitForSelector(".detail-head .badge.connected");
  await waitText("远端 MCP 服务");
  if (!fakeMcp.requests.some((entry) => entry.authorization === `Bearer ${jsonSecret}`)) throw new Error("JSON 解析的 Authorization Bearer 请求头未用于远端 MCP 连接。");
  await assertNoText([jsonSecret], "JSON 解析填充后的 MCP 详情");
  await openTab("actions");
  await page.waitForSelector('[data-debug="ui_json_mcp.echo"]');
  await openTab("overview");
  // 清理 JSON 解析添加的服务与连接。
  await page.click("#delete-mcp");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#install-package");
  if (await page.$('[data-service="ui_json_mcp"]')) throw new Error("删除后 JSON 解析添加的 MCP 卡片应消失。");

  // 回环权限：JSON 解析只提示、不自动授权；手动勾选后才能添加；详情可撤销。
  await page.click("#add-mcp");
  await page.click('[data-mcp-tab="json"]');
  await page.waitForSelector("#mcp-json");
  await page.fill("#mcp-json", JSON.stringify({ mcpServers: { ui_loopback_mcp: { url: fakeLoopbackMcpEndpoint } } }));
  await page.click("#parse-mcp-json");
  await page.waitForFunction(() => document.querySelector("#mcp-name")?.value === "ui_loopback_mcp", undefined, { timeout: 20_000 });
  if (await page.$eval("#mcp-allow-loopback", (node) => node.checked)) throw new Error("JSON 解析不应自动授予回环权限。");
  const loopbackNote = await page.textContent("#mcp-import-note");
  if (!/回环/.test(loopbackNote)) throw new Error(`JSON 解析回环端点应显示手动许可提示：${loopbackNote}`);
  await page.click("#create-mcp");
  await page.waitForSelector("#mcp-error:not([hidden])");
  const loopbackError = await page.textContent("#mcp-error");
  if (!/回环/.test(loopbackError)) throw new Error(`未许可回环端点应提示：${loopbackError}`);
  await page.check("#mcp-allow-loopback");
  await page.click("#create-mcp");
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "ui_loopback_mcp", undefined, { timeout: 20_000 });
  await page.waitForSelector(".detail-head .badge.connected");
  await openTab("actions");
  await page.waitForSelector('[data-debug="ui_loopback_mcp.echo"]');
  await openTab("overview");
  await waitText("已许可");
  await page.click("#toggle-loopback-mcp");
  await page.click(".modal [data-ok]");
  await page.waitForFunction(() => document.querySelector("#toggle-loopback-mcp")?.textContent.includes("允许回环访问"), undefined, { timeout: 15_000 });
  await waitText("未许可");
  await page.click("#delete-mcp");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#install-package");
  if (await page.$('[data-service="ui_loopback_mcp"]')) throw new Error("删除后回环 MCP 卡片应消失。");
  pass("自定义 MCP（JSON 解析）：mcpServers 字段提取、跳转手动表单、Bearer 请求头保存与连接；回环权限手动许可与撤销");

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
  addSensitive("ui-oauth-client", "ui-oauth-secret");
  await page.fill("#mcp-oauth-clientId", "ui-oauth-client");
  await page.fill("#mcp-oauth-clientSecret", "ui-oauth-secret");
  await page.fill("#mcp-oauth-authorizationUrl", "https://auth.example.test/authorize");
  await page.fill("#mcp-oauth-tokenUrl", "https://auth.example.test/token");
  await page.fill("#mcp-oauth-issuer", "https://auth.example.test");
  await page.fill("#mcp-oauth-scopes", "read");
  await page.selectOption("#mcp-oauth-method", "client_secret_post");
  await page.click("#create-mcp");
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "手动 OAuth MCP", undefined, { timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector("#oauth-status")?.textContent?.includes("已配置"), undefined, { timeout: 20_000 });
  await assertNoText(["ui-oauth-secret"], "手动 OAuth MCP 详情");
  await page.click("#start-oauth");
  await page.waitForSelector('.modal a[href^="https://auth.example.test/authorize"]');
  await clearModal();
  await page.click("#delete-mcp");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#install-package");
  pass("自定义 MCP（OAuth2）自动发现失败提示、手动端点创建、配置回显与授权入口");

  // -------------------------------------------------------------------------
  // 8. Agent 接入页：端点、Token、配置片段、5 工具与 /mcp/tools 一致、失败态、轮换
  // -------------------------------------------------------------------------
  const toolsResponse = await authedJson("/mcp/tools");
  const expectedTools = toolsResponse.data.tools;
  if (expectedTools.map((tool) => tool.name).join(",") !== "list_apps,list_connections,search_actions,get_action_guide,execute_action") throw new Error("/mcp/tools 应恰为 5 个目标工具。");
  // 先模拟核心信息失败，再模拟 /mcp/tools 失败与空清单：页面应显示错误/空态与重试入口，而不是空白或丢失端点/Token。
  let agentToolsMode = "fail";
  await page.route("**/mcp/tools", async (route) => {
    if (agentToolsMode === "fail") return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal_error", message: "工具清单暂时不可用。" } }) });
    if (agentToolsMode === "empty") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tools: [] }) });
    return route.continue();
  });
  let coreTokenFail = true;
  await page.route("**/api/agent/token", async (route) => {
    if (coreTokenFail) {
      coreTokenFail = false;
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal_error", message: "Token 信息暂时不可用。" } }) });
    }
    return route.continue();
  });
  await page.click('.nav-item[data-page="agent"]');
  await page.waitForSelector("#agent-error:not([hidden])", { timeout: 20_000 });
  const agentCoreErrorText = await page.textContent("#agent-error");
  if (!/加载 Agent 接入信息失败/.test(agentCoreErrorText) || !(await page.$("#retry-agent"))) throw new Error(`Agent 核心信息失败态不明确：${agentCoreErrorText}`);
  await page.unroute("**/api/agent/token");
  await page.click("#retry-agent");
  await page.waitForFunction(() => document.querySelector("#agent-error")?.textContent?.includes("工具清单"), undefined, { timeout: 20_000 });
  const agentErrorText = await page.textContent("#agent-error");
  if (!/重试|工具清单/.test(agentErrorText)) throw new Error(`Agent 工具清单失败态不明确：${agentErrorText}`);
  // 工具清单失败时端点与 Token 仍可用，避免用户无法接入。
  if (!(await page.$("#mcp-endpoint")) || !(await page.$("#agent-token"))) throw new Error("工具清单失败时不应丢失端点与 Token 面板。");
  agentToolsMode = "empty";
  await page.click("#retry-agent");
  await waitText("没有返回可用工具");
  agentToolsMode = "real";
  await page.click("#retry-agent");
  await page.waitForSelector('[data-tool-name="list_apps"]', { timeout: 20_000 });
  const renderedTools = await page.evaluate(() => [...document.querySelectorAll("[data-tool-name]")].map((node) => ({
    name: node.getAttribute("data-tool-name"),
    text: node.textContent,
  })));
  if (renderedTools.map((tool) => tool.name).join(",") !== expectedTools.map((tool) => tool.name).join(",")) throw new Error("Agent 页工具顺序应与 /mcp/tools 一致。");
  for (const tool of expectedTools) {
    const rendered = renderedTools.find((entry) => entry.name === tool.name);
    if (!rendered.text.includes(tool.title) || !rendered.text.includes(tool.description)) throw new Error(`Agent 页工具 ${tool.name} 的 title/description 与 /mcp/tools 不一致。`);
  }
  // 与真实 tools/list 对照：名称、顺序、title/description 必须与 /mcp/tools 及页面一致。
  const initResult = await mcpCall("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "ui-check", version: "1.0.0" } }, token, 1);
  if (initResult.status !== 200 || !initResult.body?.result?.instructions?.includes("default connection")) throw new Error("MCP initialize 应成功并说明默认连接。");
  const listResult = await mcpCall("tools/list", {}, token, 2);
  if (listResult.status !== 200 || !Array.isArray(listResult.body?.result?.tools)) throw new Error("MCP tools/list 应返回工具清单。");
  const listTools = listResult.body.result.tools;
  if (listTools.map((tool) => tool.name).join(",") !== expectedTools.map((tool) => tool.name).join(",")) throw new Error("tools/list 与 /mcp/tools 的工具名称或顺序不一致。");
  for (const tool of expectedTools) {
    const actual = listTools.find((entry) => entry.name === tool.name);
    const rendered = renderedTools.find((entry) => entry.name === tool.name);
    if (!actual || actual.title !== tool.title || actual.description !== tool.description) throw new Error(`tools/list 与 /mcp/tools 的 ${tool.name} 说明不一致。`);
    if (!rendered || !rendered.text.includes(actual.title) || !rendered.text.includes(actual.description)) throw new Error(`Agent 页 ${tool.name} 的说明与 tools/list 不一致。`);
  }
  const agentText = await bodyText();
  if (!/list_apps[\s\S]*search_actions[\s\S]*get_action_guide[\s\S]*execute_action/.test(agentText)) throw new Error("Agent 页应展示发现顺序 list_apps → search_actions → get_action_guide → execute_action。");
  if (!/默认连接/.test(agentText)) throw new Error("Agent 页应说明默认连接行为。");
  if (!agentText.includes("list_connections") || !agentText.includes("connectionName")) throw new Error("Agent 页应说明多连接参数。");
  if ((await page.textContent("#mcp-endpoint")).trim() !== `${origin}/mcp`) throw new Error("Agent 页 MCP 地址不正确。");
  if ((await page.textContent("#v1-endpoint")).trim() !== `${origin}/v1`) throw new Error("Agent 页 /v1 地址不正确。");
  const openapiHref = await page.getAttribute("#openapi-link", "href");
  if (openapiHref !== `${origin}/openapi.json` || (await page.getAttribute("#openapi-link", "target")) !== "_blank") throw new Error("Agent 页 OpenAPI 链接应在新标签页打开并与公开地址一致。");
  await waitText("仅需 MCP 地址与 Authorization: Bearer Token");
  // 配置片段严格等于 URL + Authorization: Bearer Token，不包含其它参数。
  const configText = await page.textContent("#mcp-config");
  if (!configText.includes(`${origin}/mcp`) || !configText.includes(`Bearer ${token}`)) throw new Error("MCP 配置片段应包含 MCP URL 与 Bearer Token。");
  if (configText.includes("connectionName") || configText.includes("list_connections")) throw new Error("MCP 配置片段不应包含连接选择参数。");
  const configJson = await page.evaluate(() => document.querySelector("#mcp-config")?.firstChild?.nodeValue || "");
  let parsedConfig;
  try { parsedConfig = JSON.parse(configJson); } catch { throw new Error("MCP 配置片段应为合法 JSON。"); }
  if (!parsedConfig?.mcpServers || Object.keys(parsedConfig.mcpServers).join(",") !== "any_connectors") throw new Error("MCP 服务名应使用 any_connectors。");
  const configServer = parsedConfig.mcpServers.any_connectors;
  if (!configServer || Object.keys(configServer).sort().join(",") !== "headers,url") throw new Error("MCP 配置片段应仅包含 url 与 headers。");
  if (configServer.url !== `${origin}/mcp`) throw new Error("MCP 配置片段的 URL 与页面端点不一致。");
  if (Object.keys(configServer.headers || {}).join(",") !== "Authorization" || configServer.headers.Authorization !== `Bearer ${token}`) throw new Error("MCP 配置片段应仅含 Authorization: Bearer Token。");
  if ((await page.getAttribute("#agent-token", "type")) !== "password") throw new Error("Agent Token 输入框默认应为 password。");
  if ((await page.evaluate(() => location.href)).includes(token)) throw new Error("Token 不应出现在地址栏中。");
  // 端点与实际暴露一致：/v1/health、/openapi.json 公开可达，OpenAPI 在新标签页可打开。
  const openapiResponse = await fetch(`${origin}/openapi.json`);
  if (!openapiResponse.ok) throw new Error(`OpenAPI 文档不可公开访问（${openapiResponse.status}）。`);
  const openapiDoc = await openapiResponse.json();
  if (!openapiDoc.paths?.["/mcp"] || !openapiDoc.paths?.["/v1/health"] || !JSON.stringify(openapiDoc).includes("list_connections")) throw new Error("OpenAPI 文档应与实际暴露的 MCP 与 /v1 一致。");
  const healthResponse = await fetch(`${origin}/v1/health`, { headers: { authorization: `Bearer ${token}` } });
  if (healthResponse.status !== 200) throw new Error(`Agent 页展示的 /v1 地址不可用（${healthResponse.status}）。`);
  const [openapiPage] = await Promise.all([page.context().waitForEvent("page"), page.click("#openapi-link")]);
  await openapiPage.waitForLoadState("domcontentloaded");
  await openapiPage.waitForFunction(() => document.body.innerText.includes('"/mcp"'), undefined, { timeout: 20_000 });
  const openapiPageText = await openapiPage.evaluate(() => document.body.innerText);
  await openapiPage.close();
  if (!openapiPageText.includes('"/v1/health"') || !openapiPageText.includes("list_connections")) throw new Error("新标签页中的 OpenAPI 文档内容不正确。");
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
  // Token 查看/轮换；轮换后配置片段更新，旧 Token 失效。
  await page.click("#toggle-token");
  await page.waitForSelector('#agent-token[type="text"]');
  const oldAgentToken = await page.inputValue("#agent-token");
  addSensitive(oldAgentToken);
  await page.click("#rotate-token");
  await page.click(".modal [data-ok]");
  await page.waitForFunction((oldToken) => document.querySelector("#agent-token")?.value && document.querySelector("#agent-token").value !== oldToken, oldAgentToken, { timeout: 15_000 });
  await waitToast("运行时 Token 已轮换");
  const newToken = await page.inputValue("#agent-token");
  addSensitive(newToken);
  token = newToken;
  await assertNoText([oldAgentToken], "Agent 轮换后");
  const rotatedConfigNode = await page.evaluate(() => document.querySelector("#mcp-config")?.firstChild?.nodeValue || "");
  let rotatedConfig;
  try { rotatedConfig = JSON.parse(rotatedConfigNode); } catch { throw new Error("轮换后的 MCP 配置片段应为合法 JSON。"); }
  if (!rotatedConfig?.mcpServers || Object.keys(rotatedConfig.mcpServers).join(",") !== "any_connectors") throw new Error("轮换后 MCP 服务名应保持 any_connectors。");
  const rotatedServer = rotatedConfig.mcpServers.any_connectors;
  if (!rotatedServer || rotatedServer.url !== `${origin}/mcp` || Object.keys(rotatedServer.headers || {}).join(",") !== "Authorization" || rotatedServer.headers.Authorization !== `Bearer ${newToken}`) throw new Error("轮换后配置片段应使用新 Token 且仅含 URL + Bearer Token。");
  if (rotatedConfigNode.includes(oldAgentToken)) throw new Error("轮换后配置片段不应保留旧 Token。");
  const oldTokenCheck = await fetch(`${origin}/mcp/tools`, { headers: { authorization: `Bearer ${oldAgentToken}` } });
  if (oldTokenCheck.status !== 401) throw new Error("轮换后旧 Token 应立即失效（401）。");
  const newTokenCheck = await fetch(`${origin}/mcp/tools`, { headers: { authorization: `Bearer ${newToken}` } });
  if (newTokenCheck.status !== 200) throw new Error("轮换后新 Token 应可继续访问 Agent 入口。");
  const oldStatusCheck = await fetch(`${origin}/api/status`, { headers: { authorization: `Bearer ${oldAgentToken}` } });
  if (oldStatusCheck.status !== 401) throw new Error("轮换后旧 Token 对控制面也应立即失效（401）。");
  // 脱敏截图：Token 输入切换为 password 并替换配置片段中的 Token，截图后恢复。
  const agentShotOriginal = await page.evaluate((currentToken) => {
    const input = document.querySelector("#agent-token");
    const config = document.querySelector("#mcp-config");
    const saved = { type: input?.type ?? "", value: input?.value ?? "", configText: config?.firstChild?.nodeValue ?? null };
    if (input) { input.type = "password"; input.value = "ac_••••••••••••"; }
    if (config) {
      const walker = document.createTreeWalker(config, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (walker.currentNode.nodeValue.includes(currentToken)) walker.currentNode.nodeValue = walker.currentNode.nodeValue.split(currentToken).join("<RUNTIME_TOKEN>");
      }
    }
    return saved;
  }, newToken);
  await captureScreenshot("07-agent-access.png", { fullPage: true });
  await page.evaluate(({ saved, currentToken }) => {
    const input = document.querySelector("#agent-token");
    const config = document.querySelector("#mcp-config");
    if (input) { input.type = saved.type || "text"; input.value = saved.value || ""; }
    if (config && saved.configText !== null) {
      const walker = document.createTreeWalker(config, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (walker.currentNode.nodeValue.includes("<RUNTIME_TOKEN>")) walker.currentNode.nodeValue = walker.currentNode.nodeValue.split("<RUNTIME_TOKEN>").join(currentToken);
      }
    }
  }, { saved: agentShotOriginal, currentToken: newToken });
  await page.unroute("**/mcp/tools");
  pass("Agent 页端点/OpenAPI 新窗口、配置片段仅 URL+Token、5 工具与 /mcp/tools 及 tools/list 一致、发现顺序/默认连接、失败/空态/重试、Token 查看/复制/轮换与旧 Token 失效");

  // -------------------------------------------------------------------------
  // 9. 设置页：版本/数据目录/公开地址、运行时 Token（遮蔽/复制/轮换）、备份恢复、重置入口、日志脱敏与无死链
  // -------------------------------------------------------------------------
  // 设置页渲染不请求完整 Token；复制时才按需读取。监听 /api/agent/token 的请求。
  const agentTokenRequests = [];
  const trackAgentToken = (request) => {
    try {
      if (new URL(request.url()).pathname === "/api/agent/token") agentTokenRequests.push(request.method());
    } catch { /* ignore */ }
  };
  page.on("request", trackAgentToken);
  const settingsTokenBefore = token;
  addSensitive(settingsTokenBefore);
  await page.click('.nav-item[data-page="settings"]');
  await page.waitForSelector("#backup");
  await page.waitForSelector("#reset");
  await page.waitForSelector("#settings-token-masked");
  await waitText("数据目录");
  await waitText("公开地址");
  await waitText("运行时 Token");
  await waitText("重置全部本地状态");
  if (agentTokenRequests.some((method) => method === "GET")) throw new Error("设置页渲染不应请求完整 Token。");
  await assertNoText([settingsTokenBefore], "设置页渲染");
  // Token 仅以遮蔽形式展示：页面/日志不出现完整 Token；复制与轮换可用。
  const maskedValue = await page.inputValue("#settings-token-masked");
  if (maskedValue === settingsTokenBefore || !maskedValue.includes("•") || !maskedValue.startsWith(settingsTokenBefore.slice(0, 3))) throw new Error(`设置页 Token 应仅为遮蔽值：${maskedValue}`);
  const settingsLink = await page.getAttribute("#settings-agent-link", "href");
  if (settingsLink !== "#/agent") throw new Error("设置页应提供前往 Agent 接入页查看/复制 Token 与配置的入口。");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await clearToasts();
  await page.click("#copy-settings-token");
  await waitToast("Token 已复制");
  const copiedSettingsToken = await waitClipboard(settingsTokenBefore);
  if (copiedSettingsToken !== settingsTokenBefore) throw new Error("设置页复制 Token 的内容不正确。");
  if (agentTokenRequests.filter((method) => method === "GET").length !== 1) throw new Error("设置页复制 Token 应按需请求一次完整 Token。");
  await assertNoText([settingsTokenBefore], "设置页复制后");
  await clearToasts();
  await page.click("#rotate-settings-token");
  await page.click(".modal [data-ok]");
  await waitToast("运行时 Token 已轮换");
  await page.waitForFunction((previous) => localStorage.getItem("any-connectors-token") !== previous, settingsTokenBefore, { timeout: 15_000 });
  const settingsRotatedToken = await page.evaluate(() => localStorage.getItem("any-connectors-token"));
  if (!settingsRotatedToken || settingsRotatedToken === settingsTokenBefore) throw new Error("设置页轮换后应生成新 Token 并更新当前会话。");
  addSensitive(settingsRotatedToken);
  token = settingsRotatedToken;
  await waitText("runtime_token_rotated", 15_000);
  const oldSettingsTokenCheck = await fetch(`${origin}/api/status`, { headers: { authorization: `Bearer ${settingsTokenBefore}` } });
  if (oldSettingsTokenCheck.status !== 401) throw new Error("设置页轮换后旧 Token 应立即失效（401）。");
  const newSettingsTokenCheck = await fetch(`${origin}/api/status`, { headers: { authorization: `Bearer ${settingsRotatedToken}` } });
  if (newSettingsTokenCheck.status !== 200) throw new Error("设置页轮换后新 Token 应可继续使用。");
  const maskedAfterRotate = await page.inputValue("#settings-token-masked");
  if (maskedAfterRotate === settingsRotatedToken || !maskedAfterRotate.includes("•")) throw new Error("设置页轮换后 Token 仍应以遮蔽形式展示。");
  if (agentTokenRequests.filter((method) => method === "GET").length !== 1) throw new Error("设置页轮换重渲染不应再次请求完整 Token。");
  await checkLinks("设置页");
  await page.waitForSelector(".log-shell");
  await assertNoText([token, settingsTokenBefore, oldAgentToken, fakeToken, fakePassword, wrongPassword, headerSecret, "ui-header-secret", "ui-oauth-secret", "ui-test-secret", "probe-secret", "ui-scan-secret", "ui-upstream"], "设置页与最小日志");
  // 备份/恢复：备份后删除测试包，恢复后包与连接状态回来（仅使用 data/acceptance-ui 隔离数据）。
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#backup")]);
  const backupPath = "data/acceptance-ui-backup.zip";
  await download.saveAs(backupPath);
  const removeProbe = await authedJson("/api/packages/oauth_probe", { method: "DELETE" });
  if (removeProbe.status !== 200) throw new Error(`备份后删除测试包失败（${removeProbe.status}）。`);
  const beforeRestore = await authedJson("/api/connectors");
  if (beforeRestore.data.connectors.some((entry) => entry.service === "oauth_probe")) throw new Error("删除后 oauth_probe 应暂时消失，以验证恢复。");
  await page.setInputFiles("#restore-file", backupPath);
  await page.click("#restore");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#backup");
  await waitToast("恢复成功", 20_000);
  await waitText("backup_restored", 20_000);
  const afterRestore = await authedJson("/api/connectors");
  if (!afterRestore.data.connectors.some((entry) => entry.service === "oauth_probe")) throw new Error("恢复备份后 oauth_probe 应重新出现。");
  if (afterRestore.data.connectors.find((entry) => entry.service === "hackernews")?.status !== "connected") throw new Error("恢复备份后 Hacker News 连接状态应保留。");
  if (agentTokenRequests.filter((method) => method === "GET").length !== 1) throw new Error("设置页恢复重渲染不应再次请求完整 Token。");
  await captureScreenshot("08-settings.png", { fullPage: true });
  page.off("request", trackAgentToken);
  pass("设置页版本/数据目录/公开地址、运行时 Token 遮蔽/复制/轮换与旧 Token 失效、备份恢复状态还原、重置入口、日志脱敏与无死链");

  // -------------------------------------------------------------------------
  // 10. 401 重新登录、截图与总检查
  // -------------------------------------------------------------------------
  await page.evaluate(() => localStorage.setItem("any-connectors-token", "expired-token"));
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#login:not([hidden])", { timeout: 20_000 });
  await page.fill("#token-input", token);
  await page.click("#login-form button[type=submit]");
  await page.waitForSelector("#view .page-head");
  await page.click('.nav-item[data-page="connectors"]');
  await page.waitForSelector('[data-service="hackernews"]');
  pass("401 后回到登录页并可用当前 Token 继续使用");

  // -------------------------------------------------------------------------
  // 11. 三页导航/刷新、hash 深链、筛选/返回状态、页面错误与重试
  // -------------------------------------------------------------------------
  // 清理自动化 OAuth fixture，使存档截图只展示产品内置 Provider（恢复验证已在设置页完成）。
  const removeProbeBeforeShots = await authedJson("/api/packages/oauth_probe", { method: "DELETE" });
  if (removeProbeBeforeShots.status !== 200) throw new Error(`清理 OAuth fixture 失败（${removeProbeBeforeShots.status}）。`);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector('[data-service="hackernews"]');
  if (await page.$('[data-service="oauth_probe"]')) throw new Error("清理后列表不应保留 OAuth fixture。");
  await waitText("已连接");
  await checkLinks("连接器列表");
  await captureScreenshot("01-connectors-list.png", { fullPage: true });
  await page.click("#install-package");
  await page.waitForSelector(".modal [data-bundled]");
  const packageModalListText = await page.textContent("#modal-root .modal");
  for (const service of ["github", "gitlab", "hackernews", "wecom_bot", "wecom_mcp", "zentao"]) {
    if (!packageModalListText.includes(service)) throw new Error(`安装 Provider 包弹窗缺少内置可选包 ${service}。`);
  }
  if (!packageModalListText.includes("已安装") || !packageModalListText.includes("内置可选包") || !packageModalListText.includes("v1.0.0")) throw new Error("安装 Provider 包弹窗应显示已安装状态、版本与内置可选包分区。");
  if (!packageModalListText.includes("本地目录路径") || !packageModalListText.includes("或上传 zip")) throw new Error("安装 Provider 包弹窗应保留目录与 zip 导入入口。");
  if (await page.$('[data-bundled="github"]') || await page.$('[data-bundled="hackernews"]') || await page.$('[data-bundled="wecom_bot"]') || await page.$('[data-bundled="wecom_mcp"]')) throw new Error("已安装的内置包不应继续显示安装按钮。");
  if (!(await page.$('[data-bundled="zentao"]'))) throw new Error("未安装的禅道包应显示安装入口。");
  if (!(await page.$("#package-path")) || !(await page.$("#package-file")) || !(await page.$("#install-zip"))) throw new Error("安装 Provider 包弹窗缺少目录/zip 入口。");
  await captureScreenshot("02-packages-modal.png");
  await page.click(".modal [data-close]");
  await page.waitForFunction(() => !document.querySelector("#modal-root .modal"));

  const activePage = () => page.evaluate(() => document.querySelector(".nav-item.active")?.dataset.page || "");
  await page.click('.nav-item[data-page="agent"]');
  await page.waitForSelector("#mcp-endpoint");
  if ((await activePage()) !== "agent") throw new Error("点击 Agent 接入后导航应高亮 Agent 接入。");
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#mcp-endpoint");
  if ((await activePage()) !== "agent" || !(await page.evaluate(() => location.hash)).includes("#/agent")) throw new Error("刷新后应停留在 Agent 接入页。");
  await page.click('.nav-item[data-page="settings"]');
  await page.waitForSelector("#backup");
  if ((await activePage()) !== "settings") throw new Error("点击设置后导航应高亮设置。");
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#backup");
  if ((await activePage()) !== "settings" || !(await page.evaluate(() => location.hash)).includes("#/settings")) throw new Error("刷新后应停留在设置页。");

  // hash 深链：连接器详情、详情页签（?tab=）在刷新后保持。
  await page.goto(`${origin}/#/connectors/hackernews`, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "Hacker News");
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "Hacker News");
  if (!(await page.evaluate(() => location.hash)).includes("#/connectors/hackernews")) throw new Error("刷新后应停留在连接器详情深链。");
  await page.goto(`${origin}/#/connectors/hackernews?tab=actions`, { waitUntil: "load" });
  await page.waitForSelector('[data-debug^="hackernews."]');
  if ((await page.evaluate(() => document.querySelector(".tab.active")?.dataset.tab)) !== "actions") throw new Error("深链 ?tab=actions 应激活动作页签。");
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector('[data-debug^="hackernews."]');
  if ((await page.evaluate(() => document.querySelector(".tab.active")?.dataset.tab)) !== "actions") throw new Error("刷新后应保持动作页签。");
  await page.click('[data-tab="overview"]');
  await page.waitForSelector("#onboarding-panel");
  if ((await page.evaluate(() => document.querySelector(".tab.active")?.dataset.tab)) !== "overview") throw new Error("切回概览后页签高亮应更新。");
  if ((await page.evaluate(() => location.hash)).includes("tab=")) throw new Error("切回概览后 hash 不应保留 tab 参数。");
  await page.click('[data-tab="actions"]');
  await page.waitForSelector('[data-debug^="hackernews."]');
  if ((await page.evaluate(() => location.hash)) !== "#/connectors/hackernews?tab=actions") throw new Error("切换页签应同步 hash 深链。");
  // 页签加载失败：内联错误 + 重试，不白屏、不产生未处理异常。
  await page.route("**/api/logs?limit=300", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal_error", message: "日志暂时不可用。" } }) }));
  await page.click('[data-tab="logs"]');
  await page.waitForSelector("#detail-error:not([hidden])", { timeout: 20_000 });
  const detailErrorText = await page.textContent("#detail-error");
  if (!/日志暂时不可用/.test(detailErrorText) || !(await page.$("#retry-detail"))) throw new Error(`页签加载失败提示不明确：${detailErrorText}`);
  if ((await page.evaluate(() => document.querySelector(".tab.active")?.dataset.tab)) !== "logs") throw new Error("页签加载失败时仍应高亮当前页签。");
  await page.unroute("**/api/logs?limit=300");
  await page.click("#retry-detail");
  await page.waitForSelector(".log-shell", { timeout: 20_000 });
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector(".log-shell");
  if ((await page.evaluate(() => document.querySelector(".tab.active")?.dataset.tab)) !== "logs") throw new Error("刷新后应保持日志页签。");
  await page.click('[data-tab="overview"]');
  await page.waitForSelector("#onboarding-panel");

  // 列表搜索/筛选 + hash 深链、刷新保留、详情返回与浏览器前进/后退恢复。
  await page.click('.nav-item[data-page="connectors"]');
  await page.waitForSelector("#install-package");
  await page.click('[data-filter="connected"]');
  await page.waitForFunction(() => location.hash.includes("status=connected"));
  await page.fill("#connector-search", "hacker");
  await page.waitForFunction(() => {
    const hash = location.hash;
    return hash.includes("q=hacker") && hash.includes("status=connected");
  });
  await page.waitForFunction(() => document.querySelectorAll("#connector-list .card").length === 1);
  if ((await page.getAttribute("#connector-list .card", "data-service")) !== "hackernews") throw new Error("筛选/搜索应只保留 Hacker News。");
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#connector-list .card");
  if ((await page.inputValue("#connector-search")) !== "hacker") throw new Error("刷新后搜索词应保留。");
  if ((await page.evaluate(() => document.querySelector("#filters .filter.active")?.dataset.filter)) !== "connected") throw new Error("刷新后状态筛选应保留。");
  if ((await page.getAttribute("#connector-list .card", "data-service")) !== "hackernews") throw new Error("刷新后筛选结果应保留。");
  await page.click("#connector-list .card");
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "Hacker News");
  await page.click("#back");
  await page.waitForSelector("#install-package");
  if ((await page.inputValue("#connector-search")) !== "hacker" || (await page.evaluate(() => document.querySelector("#filters .filter.active")?.dataset.filter)) !== "connected") throw new Error("从详情返回后应恢复搜索与筛选状态。");
  if (!(await page.evaluate(() => location.hash)).includes("q=hacker")) throw new Error("从详情返回后 hash 应保留搜索参数。");
  await page.click("#connector-list .card");
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "Hacker News");
  await page.goBack();
  await page.waitForSelector("#install-package");
  if ((await page.inputValue("#connector-search")) !== "hacker" || (await page.getAttribute("#connector-list .card", "data-service")) !== "hackernews") throw new Error("浏览器后退应恢复筛选列表。");
  await page.goForward();
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "Hacker News");
  await page.goBack();
  await page.waitForSelector("#install-package");
  if ((await page.inputValue("#connector-search")) !== "hacker") throw new Error("浏览器前进/后退后筛选状态应保持。");
  await page.fill("#connector-search", "");
  await page.click('[data-filter="all"]');
  await page.waitForFunction(() => location.hash === "#/connectors");
  await page.waitForSelector('[data-service="github"]');
  await page.goto(`${origin}/#/connectors?status=not_configured`, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector("#filters .filter.active")?.dataset.filter === "not_configured");
  await page.waitForSelector("#connector-list .card");
  if (await page.$('[data-service="hackernews"]')) throw new Error("已连接连接器不应出现在待配置筛选中。");
  await page.goto(`${origin}/#/connectors`, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector("#filters .filter.active")?.dataset.filter === "all");
  await page.waitForSelector('[data-service="hackernews"]');
  // 畸形 hash 安全回退到连接器列表，不产生脚本错误。
  await page.evaluate(() => { location.hash = "#/connectors/%E0%A4%A"; });
  await page.waitForFunction(() => location.hash === "#/connectors");
  await page.waitForSelector("#install-package");
  // 坏数据与 500：页面错误态 + 重试，而不是白屏。
  await page.route("**/api/connectors", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ connectors: "broken" }) }));
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#page-error:not([hidden])", { timeout: 20_000 });
  const badDataError = await page.textContent("#page-error");
  if (!/数据格式异常/.test(badDataError) || !(await page.$("#retry-page"))) throw new Error(`坏数据错误态不明确：${badDataError}`);
  await page.unroute("**/api/connectors");
  await page.click("#retry-page");
  await page.waitForSelector('[data-service="hackernews"]');
  await page.route("**/api/connectors", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal_error", message: "连接器列表暂时不可用。" } }) }));
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#page-error:not([hidden])", { timeout: 20_000 });
  const serverErrorText = await page.textContent("#page-error");
  if (!/连接器列表暂时不可用/.test(serverErrorText) || !(await page.$("#retry-page"))) throw new Error(`500 页面错误态不明确：${serverErrorText}`);
  await page.unroute("**/api/connectors");
  await page.click("#retry-page");
  await page.waitForSelector('[data-service="hackernews"]');
  // 加载态：重新加载列表时先显示加载占位，再进入列表。
  await page.route("**/api/connectors", async (route) => {
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 600));
    return route.continue();
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.innerText.includes("加载中"), undefined, { timeout: 5_000 });
  await page.waitForSelector('[data-service="hackernews"]');
  await page.unroute("**/api/connectors");
  pass("三页导航/刷新、hash 深链（详情/页签/筛选）、返回与前进后退状态、畸形 hash/坏数据/500/日志页签错误重试与加载态");

  // -------------------------------------------------------------------------
  // 12. Provider 资源包导出：内置包无导出、随包/已安装/禁用/加载失败导出、下载与 SHA-256 对话框
  // -------------------------------------------------------------------------
  const exportRequests = [];
  const sha256Requests = [];
  const exportDownloads = [];
  const trackExportRequests = (request) => {
    try {
      const path = new URL(request.url()).pathname;
      if (/^\/api\/packages\/(?:bundled\/)?[^/]+\/export$/.test(path)) exportRequests.push(path);
      if (/\.sha256(?:\?|$)/i.test(path)) sha256Requests.push(path);
    } catch { /* ignore */ }
  };
  const trackExportDownload = (download) => {
    try { exportDownloads.push(download.suggestedFilename()); } catch { /* ignore */ }
  };
  page.on("request", trackExportRequests);
  page.on("download", trackExportDownload);
  const sha256File = async (path) => createHash("sha256").update(await readFile(path)).digest("hex");
  const assertNoSha256Links = async (label) => {
    const links = await page.evaluate(() => [...document.querySelectorAll("a[href]")].map((anchor) => anchor.getAttribute("href") || ""));
    if (links.some((href) => /\.sha256(?:\?|#|$)/i.test(href))) throw new Error(`${label} 不应提供 .sha256 下载链接。`);
  };
  const closeExportResult = async () => {
    await page.click("#close-export-result");
    await page.waitForFunction(() => !document.querySelector("#modal-root .modal"), undefined, { timeout: 5_000 });
  };
  const assertExportResult = async ({
    download, response, expectedPath, expectedFilename, expectedService, label, requiredFiles = ["connector.json", "index.js"],
  }) => {
    if (response.status() !== 200) throw new Error(`${label} 导出响应应为 200（实际 ${response.status()}）。`);
    const responsePath = new URL(response.url()).pathname;
    if (responsePath !== expectedPath) throw new Error(`${label} 导出请求路径不正确：${responsePath}`);
    const headers = response.headers();
    const headerSha = (headers["x-package-sha256"] || "").trim();
    if (!/^[0-9a-f]{64}$/.test(headerSha)) throw new Error(`${label} 响应头 X-Package-SHA256 应为 64 位小写 hex：${headerSha}`);
    if (!(headers["content-type"] || "").includes("application/zip")) throw new Error(`${label} 导出响应 Content-Type 应为 application/zip。`);
    if (!(headers["content-disposition"] || "").includes(`filename="${expectedFilename}"`)) throw new Error(`${label} Content-Disposition 文件名不正确：${headers["content-disposition"]}`);
    if (download.suggestedFilename() !== expectedFilename) throw new Error(`${label} 下载文件名应为 ${expectedFilename}，实际 ${download.suggestedFilename()}。`);
    const downloadPath = await download.path();
    if (!downloadPath) throw new Error(`${label} 未获得下载文件。`);
    const fileSha = await sha256File(downloadPath);
    if (fileSha !== headerSha) throw new Error(`${label} 下载文件 SHA-256 与响应头不一致（${fileSha} ≠ ${headerSha}）。`);
    await page.waitForSelector("#export-result-sha256", { timeout: 20_000 });
    if (!(await page.$('#modal-root .modal[role="dialog"]'))) throw new Error(`${label} 导出结果应为 role=dialog 对话框。`);
    const modalText = await page.textContent("#modal-root .modal");
    if (!modalText.includes("资源包已导出") || !modalText.includes(expectedFilename) || !modalText.includes("SHA-256")) throw new Error(`${label} 导出结果对话框缺少标题、文件名或 SHA-256 说明。`);
    if (!(await page.$("#copy-export-sha256")) || !(await page.$("#close-export-result"))) throw new Error(`${label} 导出结果对话框缺少复制/关闭按钮。`);
    const dialogSha = await page.inputValue("#export-result-sha256");
    if (dialogSha !== headerSha) throw new Error(`${label} 对话框 SHA-256 与响应头不一致（${dialogSha} ≠ ${headerSha}）。`);
    if (!/^[0-9a-f]{64}$/.test(dialogSha)) throw new Error(`${label} 对话框未显示完整 64 位 SHA-256。`);
    if ((await page.getAttribute("#export-result-sha256", "readonly")) === null) throw new Error(`${label} 对话框 SHA-256 应为只读。`);
    const dialogHasShaLink = await page.evaluate(() => [...document.querySelectorAll("#modal-root a[href]")].some((anchor) => /\.sha256(?:\?|#|$)/i.test(anchor.getAttribute("href") || "")));
    if (dialogHasShaLink) throw new Error(`${label} 导出结果对话框不应提供 .sha256 链接。`);
    const files = unzipSync(new Uint8Array(await readFile(downloadPath)));
    const names = Object.keys(files).sort();
    if (names.some((name) => !name.startsWith(`${expectedService}/`))) throw new Error(`${label} 导出 zip 应只有 ${expectedService}/ 顶层目录：${names.join(",")}`);
    const missingEntries = requiredFiles.map((file) => `${expectedService}/${file}`).filter((name) => !names.includes(name));
    if (missingEntries.length) throw new Error(`${label} 导出 zip 缺少必要文件：${missingEntries.join(",")}（实际 ${names.join(",")}）`);
    if (names.some((name) => name.includes(".installed.json"))) throw new Error(`${label} 导出 zip 不应包含 .installed.json。`);
    if (names.some((name) => name.endsWith(".sha256"))) throw new Error(`${label} 导出 zip 不应包含 .sha256 文件。`);
    return { headerSha, fileSha, dialogSha, names, files };
  };
  const runExport = async ({ selector, expectedPath, expectedFilename, expectedService, label, beforeClose }) => {
    const downloadsBefore = exportDownloads.length;
    const downloadPromise = page.waitForEvent("download");
    const responsePromise = page.waitForResponse((response) => {
      try { return new URL(response.url()).pathname === expectedPath; } catch { return false; }
    }, { timeout: 20_000 });
    await page.click(selector);
    const [download, response] = await Promise.all([downloadPromise, responsePromise]);
    const result = await assertExportResult({ download, response, expectedPath, expectedFilename, expectedService, label });
    if (beforeClose) await beforeClose(result);
    await closeExportResult();
    await page.waitForTimeout(250);
    if (exportDownloads.length !== downloadsBefore + 1) throw new Error(`${label} 应恰好触发一次下载（实际 ${exportDownloads.length - downloadsBefore} 次）。`);
    await assertNoSha256Links(label);
    return result;
  };
  const packageModalRows = () => page.evaluate(() => [...document.querySelectorAll("#modal-root .package-row")].map((row) => {
    const meta = row.querySelector(".meta")?.textContent || "";
    return {
      service: meta.split(" · ")[0].trim(),
      text: row.textContent || "",
      install: Boolean(row.querySelector("[data-bundled]")),
      reinstall: Boolean(row.querySelector("[data-reinstall-bundled]")),
      exportBundled: row.querySelector("[data-export-bundled]")?.getAttribute("data-export-bundled") || "",
    };
  }));
  const assertRow = (rows, service, { install, reinstall, exportBundled, includes = [], excludes = [] }, label) => {
    const row = rows.find((entry) => entry.service === service);
    if (!row) throw new Error(`${label} 缺少 ${service} 行。`);
    if (row.install !== install) throw new Error(`${label} ${service} 行安装按钮状态不正确。`);
    if (reinstall !== undefined && row.reinstall !== reinstall) throw new Error(`${label} ${service} 行重新安装按钮状态不正确。`);
    if (row.exportBundled !== exportBundled) throw new Error(`${label} ${service} 行导出按钮状态不正确（实际 ${row.exportBundled || "无"}）。`);
    for (const needle of includes) if (!row.text.includes(needle)) throw new Error(`${label} ${service} 行缺少文案 ${needle}。`);
    for (const needle of excludes) if (row.text.includes(needle)) throw new Error(`${label} ${service} 行不应出现文案 ${needle}。`);
  };

  // 12.1 内置 builtinService 不显示导出：已安装详情、弹窗已安装行/未安装内置行、禁用详情。
  await page.waitForSelector('[data-service="github"]');
  if (await page.$('[data-service="zentao"]')) throw new Error("导出检查开始前禅道应未安装。");
  await page.click('[data-service="github"]');
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "GitHub", undefined, { timeout: 15_000 });
  if (await page.$("#export-package")) throw new Error("已安装的 GitHub（builtinService）详情不应显示导出按钮。");
  if (!(await page.$("#disable-package")) || !(await page.$("#uninstall"))) throw new Error("GitHub 详情应保留禁用包与卸载包入口。");
  if (!(await page.$("#reinstall-package"))) throw new Error("GitHub 详情应提供重新安装入口。");
  if ((await bodyText()).includes("导出资源包")) throw new Error("GitHub 详情不应出现导出资源包文案。");
  await backToList();

  await openInstall();
  let rows = await packageModalRows();
  for (const service of ["github", "hackernews", "wecom_bot", "wecom_mcp"]) {
    assertRow(rows, service, { install: false, reinstall: true, exportBundled: "", includes: ["已安装"], excludes: ["导出"] }, "已安装内置包弹窗行");
  }
  assertRow(rows, "zentao", { install: true, reinstall: false, exportBundled: "zentao", includes: ["安装", "导出"] }, "未安装禅道弹窗行");
  await page.click(".modal [data-close]");
  await page.waitForFunction(() => !document.querySelector("#modal-root .modal"));

  // 卸载内置包 wecom_mcp 后：其弹窗行仅显示安装、无导出；随后重新安装恢复。
  await page.click('[data-service="wecom_mcp"]');
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "企业微信 MCP", undefined, { timeout: 15_000 });
  await page.click("#uninstall");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#install-package", { timeout: 20_000 });
  if (await page.$('[data-service="wecom_mcp"]')) throw new Error("卸载后企业微信 MCP 卡片应消失。");
  await openInstall();
  rows = await packageModalRows();
  assertRow(rows, "wecom_mcp", { install: true, exportBundled: "", includes: ["安装"], excludes: ["导出"] }, "未安装内置包弹窗行");
  assertRow(rows, "zentao", { install: true, exportBundled: "zentao", includes: ["导出"] }, "未安装禅道弹窗行");
  await page.click('[data-bundled="wecom_mcp"]');
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "企业微信 MCP", undefined, { timeout: 20_000 });
  await backToList();

  // 禁用内置包 wecom_bot 后：禁用详情不显示导出；重新启用恢复。
  await page.click('[data-service="wecom_bot"]');
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "企业微信机器人", undefined, { timeout: 15_000 });
  await page.click("#disable-package");
  await page.waitForSelector("#enable", { timeout: 20_000 });
  await waitText("Provider 包已禁用");
  if (await page.$("#export-package")) throw new Error("已禁用的企业微信机器人（builtinService）详情不应显示导出按钮。");
  if ((await bodyText()).includes("导出资源包")) throw new Error("内置包禁用详情不应出现导出资源包文案。");
  await page.click("#enable");
  await page.waitForSelector("#disable-package", { timeout: 20_000 });
  await backToList();

  // 12.2 未安装随包 custom entry（zentao）从弹窗导出：下载、三方 SHA-256、对话框、复制、关闭、无 .sha256。
  await openInstall();
  let releaseBundledGate;
  const bundledGate = new Promise((resolveGate) => { releaseBundledGate = resolveGate; });
  const bundledPattern = "**/api/packages/bundled/zentao/export";
  await page.route(bundledPattern, async (route) => {
    await bundledGate;
    return route.continue();
  });
  const bundledDownloadPromise = page.waitForEvent("download");
  const bundledResponsePromise = page.waitForResponse((response) => {
    try { return new URL(response.url()).pathname === "/api/packages/bundled/zentao/export"; } catch { return false; }
  }, { timeout: 20_000 });
  await page.click('[data-export-bundled="zentao"]');
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-export-bundled="zentao"]');
    return button?.disabled === true && button.textContent.includes("导出中");
  }, undefined, { timeout: 5_000 });
  releaseBundledGate();
  const [bundledDownload, bundledResponse] = await Promise.all([bundledDownloadPromise, bundledResponsePromise]);
  await page.unroute(bundledPattern);
  const bundledResult = await assertExportResult({ download: bundledDownload, response: bundledResponse, expectedPath: "/api/packages/bundled/zentao/export", expectedFilename: "zentao-1.1.0.zip", expectedService: "zentao", label: "随包禅道导出" });
  if (!bundledResult.names.includes("zentao/provider.js")) throw new Error("随包禅道导出 zip 应包含 provider.js。");
  // 复制完整 SHA-256（真实剪贴板权限）并出现成功 toast；随后关闭对话框。
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await clearToasts();
  await page.click("#copy-export-sha256");
  await waitToast("SHA-256 已复制");
  const copiedExportSha = await waitClipboard(bundledResult.headerSha);
  if (copiedExportSha !== bundledResult.headerSha) throw new Error("复制按钮写入剪贴板的 SHA-256 不正确。");
  await assertNoSha256Links("随包禅道导出对话框");
  await closeExportResult();
  await page.waitForTimeout(250);
  if (exportDownloads.length !== 1) throw new Error(`随包禅道导出应恰好触发一次下载（实际 ${exportDownloads.length} 次）。`);

  // 12.3 安装 zentao 后，正常详情页导出已安装版本。
  await openInstall();
  assertRow(await packageModalRows(), "zentao", { install: true, exportBundled: "zentao", includes: ["导出"] }, "安装前禅道弹窗行");
  await page.click('[data-bundled="zentao"]');
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "禅道", undefined, { timeout: 20_000 });
  await page.waitForSelector("#export-package", { timeout: 15_000 });
  await waitText("导出资源包");
  if (await page.$eval("#export-package", (button) => button.disabled)) throw new Error("正常详情页导出按钮不应禁用。");
  if (!(await page.$("#disable-package")) || !(await page.$("#uninstall"))) throw new Error("禅道详情应保留禁用包与卸载包入口。");
  const installedExport = await runExport({
    selector: "#export-package",
    expectedPath: "/api/packages/zentao/export",
    expectedFilename: "zentao-1.1.0.zip",
    expectedService: "zentao",
    label: "已安装禅道导出",
    beforeClose: async () => { await captureScreenshot("09-package-export.png"); },
  });
  if (!installedExport.names.includes("zentao/provider.js")) throw new Error("已安装禅道导出 zip 应包含 provider.js。");
  const zentaoDirEntries = await readdir(join(dataDir, "packages", "zentao"));
  if (zentaoDirEntries.some((name) => name.endsWith(".sha256"))) throw new Error("导出不应在包目录生成 .sha256 文件。");
  if (!(await page.$("#export-package"))) throw new Error("关闭导出结果后应仍在禅道详情页。");

  // 已安装的 custom entry 行只显示「已安装」徽章，不在弹窗重复提供导出；返回详情继续禁用/失败流程。
  await backToList();
  await page.click("#install-package");
  await page.waitForSelector("#modal-root .modal .package-row");
  assertRow(await packageModalRows(), "zentao", { install: false, reinstall: true, exportBundled: "", includes: ["已安装"], excludes: ["导出"] }, "已安装禅道弹窗行");
  await page.click(".modal [data-close]");
  await page.waitForFunction(() => !document.querySelector("#modal-root .modal"));
  await page.click('[data-service="zentao"]');
  await page.waitForFunction(() => document.querySelector(".detail-head h1")?.textContent === "禅道", undefined, { timeout: 15_000 });
  await page.waitForSelector("#export-package");

  // 12.4 禁用包详情分支导出（仍为已安装版本，按钮不因禁用而禁用）。
  await clearToasts();
  await page.click("#disable-package");
  await page.waitForSelector("#enable", { timeout: 20_000 });
  await waitText("Provider 包已禁用，连接与凭据仍保留");
  await page.waitForSelector("#export-package");
  if (await page.$eval("#export-package", (button) => button.disabled)) throw new Error("禁用包详情导出按钮不应禁用。");
  if (!(await page.$("#uninstall"))) throw new Error("禁用包详情应保留卸载包入口。");
  await runExport({ selector: "#export-package", expectedPath: "/api/packages/zentao/export", expectedFilename: "zentao-1.1.0.zip", expectedService: "zentao", label: "禁用禅道导出" });
  if (!(await page.$("#enable"))) throw new Error("禁用包导出后应仍处于禁用详情。");

  // 12.5 加载失败包详情分支导出：破坏入口 → 启用 → 失败详情（错误脱敏/导出/禁用/卸载）→ 导出 → 恢复并卸载清理。
  const originalZentaoEntry = await readFile(join(dataDir, "packages", "zentao", "index.js"), "utf8");
  const brokenEntry = "export const provider = {\n";
  await writeFile(join(dataDir, "packages", "zentao", "index.js"), brokenEntry);
  await clearToasts();
  await page.click("#enable");
  await page.waitForSelector("#load-failure", { timeout: 20_000 });
  await page.waitForSelector("#export-package");
  if (await page.$eval("#export-package", (button) => button.disabled)) throw new Error("加载失败详情导出按钮不应禁用。");
  if (!(await page.$("#disable-package")) || !(await page.$("#uninstall"))) throw new Error("加载失败详情应保留禁用包与卸载包入口。");
  const failureText = await bodyText();
  if (!failureText.includes("加载失败") || !failureText.includes("Provider 包加载失败")) throw new Error("加载失败详情应显示加载失败说明。");
  const loadErrorText = await page.textContent("#load-error");
  if (!loadErrorText.includes("package_load_failed") || !loadErrorText.includes("加载失败")) throw new Error(`加载失败详情错误提示不明确：${loadErrorText}`);
  if (loadErrorText.includes(dataDir) || failureText.includes(dataDir) || failureText.includes("data/acceptance-ui")) throw new Error("加载失败详情不应泄露数据目录绝对路径。");
  if ((await page.$("#save-connection")) || (await page.$("#onboarding-panel")) || (await page.$(".tabs"))) throw new Error("加载失败详情不应展示接入表单、动作页签或正常连接面板。");
  await captureScreenshot("10-package-load-failed.png", { fullPage: true });
  const failedExport = await runExport({ selector: "#export-package", expectedPath: "/api/packages/zentao/export", expectedFilename: "zentao-1.1.0.zip", expectedService: "zentao", label: "加载失败禅道导出" });
  if (Buffer.from(failedExport.files["zentao/index.js"]).toString("utf8") !== brokenEntry) throw new Error("加载失败包导出应包含当前（损坏的）入口文件。");
  if (!(await page.$("#load-failure"))) throw new Error("导出不应改变加载失败详情状态。");
  await writeFile(join(dataDir, "packages", "zentao", "index.js"), originalZentaoEntry);
  await page.click("#uninstall");
  await page.click(".modal [data-ok]");
  await page.waitForSelector("#install-package", { timeout: 20_000 });
  if (await page.$('[data-service="zentao"]')) throw new Error("清理后禅道卡片应消失。");
  const packagesAfterExport = await authedJson("/api/packages");
  const installedAfterExport = packagesAfterExport.data.installed.map((entry) => entry.service).sort().join(",");
  if (installedAfterExport !== "github,hackernews,wecom_bot,wecom_mcp") throw new Error(`导出检查清理后已安装包应只剩四个内置包：${installedAfterExport}`);

  // 12.6 汇总：导出请求路径/次数、无 .sha256 请求与下载、无额外下载，恢复请求监听。
  await page.waitForTimeout(250);
  if (exportRequests.join(",") !== [
    "/api/packages/bundled/zentao/export",
    "/api/packages/zentao/export",
    "/api/packages/zentao/export",
    "/api/packages/zentao/export",
  ].join(",")) throw new Error(`导出请求序列不正确：${exportRequests.join(",")}`);
  if (sha256Requests.length) throw new Error(`导出不应发起 .sha256 请求：${sha256Requests.join(",")}`);
  if (exportDownloads.join(",") !== "zentao-1.1.0.zip,zentao-1.1.0.zip,zentao-1.1.0.zip,zentao-1.1.0.zip") throw new Error(`导出下载序列不正确：${exportDownloads.join(",")}`);
  page.off("request", trackExportRequests);
  page.off("download", trackExportDownload);
  pass("Provider 资源包导出：内置包无导出（详情/弹窗/禁用）、随包禅道弹窗导出、已安装/禁用/加载失败详情导出、文件名与响应头/下载文件/对话框 SHA-256 三方一致、完整 64 位可复制与关闭、无 .sha256 请求/文件/链接与额外下载、加载失败详情脱敏与清理");

  // -------------------------------------------------------------------------
  // 13. 重置全部本地状态：确认文本 RESET、旧 Token 失效、新 Token 生效、页面状态恢复
  // -------------------------------------------------------------------------
  await page.click('.nav-item[data-page="settings"]');
  await page.waitForSelector("#reset");
  await page.waitForSelector("#settings-token-masked");
  await page.click("#reset");
  await page.waitForSelector("#confirm-text");
  if (!(await page.$eval(".modal [data-ok]", (node) => node.disabled))) throw new Error("未输入 RESET 时重置按钮应禁用。");
  await page.fill("#confirm-text", "reset");
  if (!(await page.$eval(".modal [data-ok]", (node) => node.disabled))) throw new Error("输入错误确认文本时重置按钮应保持禁用。");
  await page.fill("#confirm-text", "RESET");
  if (await page.$eval(".modal [data-ok]", (node) => node.disabled)) throw new Error("输入 RESET 后重置按钮应可用。");
  await page.click(".modal [data-cancel]");
  await page.waitForFunction(() => !document.querySelector("#modal-root .modal"));
  const beforeCancelReset = await authedJson("/api/connectors");
  if (!beforeCancelReset.data.connectors.length) throw new Error("取消重置不应清空本地状态。");
  const tokenBeforeReset = token;
  addSensitive(tokenBeforeReset);
  await page.click("#reset");
  await page.waitForSelector("#confirm-text");
  await page.fill("#confirm-text", "RESET");
  await page.click(".modal [data-ok]");
  await waitToast("本地状态已重置", 20_000);
  await page.waitForFunction((previous) => localStorage.getItem("any-connectors-token") !== previous, tokenBeforeReset, { timeout: 20_000 });
  const tokenAfterReset = await page.evaluate(() => localStorage.getItem("any-connectors-token"));
  if (!tokenAfterReset || tokenAfterReset === tokenBeforeReset) throw new Error("重置后应生成新的运行时 Token。");
  addSensitive(tokenAfterReset);
  token = tokenAfterReset;
  await waitText("local_state_reset", 20_000);
  const oldResetTokenStatus = await fetch(`${origin}/api/status`, { headers: { authorization: `Bearer ${tokenBeforeReset}` } });
  if (oldResetTokenStatus.status !== 401) throw new Error("重置后旧 Token 对控制面应立即失效（401）。");
  for (const path of ["/mcp/tools", "/v1/health"]) {
    const oldAgent = await fetch(`${origin}${path}`, { headers: { authorization: `Bearer ${tokenBeforeReset}` } });
    if (oldAgent.status !== 401) throw new Error(`重置后旧 Token 访问 ${path} 应 401。`);
    const freshAgent = await fetch(`${origin}${path}`, { headers: { authorization: `Bearer ${tokenAfterReset}` } });
    if (freshAgent.status !== 200) throw new Error(`重置后新 Token 访问 ${path} 应 200。`);
  }
  await assertNoText([tokenBeforeReset, tokenAfterReset], "重置后的设置页");
  await page.click('.nav-item[data-page="connectors"]');
  await waitText("还没有连接器");
  if (!(await page.evaluate(() => location.hash)).includes("#/connectors")) throw new Error("重置后连接器页应回到空列表。");
  const emptyFilters = await page.evaluate(() => [...document.querySelectorAll("#filters .filter")].map((node) => node.textContent.replace(/\s+/g, "")));
  if (emptyFilters.join("|") !== "全部0|已连接0|连接异常0|待配置0|已禁用0") throw new Error(`重置后筛选计数应归零：${emptyFilters.join("|")}`);
  await page.click('.nav-item[data-page="agent"]');
  await page.waitForSelector("#mcp-endpoint");
  await page.waitForSelector('[data-tool-name="list_apps"]');
  if ((await page.inputValue("#agent-token")) !== tokenAfterReset) throw new Error("重置后 Agent 页应展示新 Token。");
  const resetConfigNode = await page.evaluate(() => document.querySelector("#mcp-config")?.firstChild?.nodeValue || "");
  if (!resetConfigNode.includes(`Bearer ${tokenAfterReset}`) || resetConfigNode.includes(tokenBeforeReset)) throw new Error("重置后 MCP 配置片段应使用新 Token。");
  await assertNoText([tokenBeforeReset], "重置后的 Agent 页");
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#mcp-endpoint");
  await page.waitForSelector('[data-tool-name="list_apps"]');
  if ((await page.evaluate(() => localStorage.getItem("any-connectors-token"))) !== tokenAfterReset) throw new Error("重置后刷新应保持新 Token 登录状态。");
  if ((await page.inputValue("#agent-token")) !== tokenAfterReset) throw new Error("重置后刷新应继续展示新 Token。");
  await page.click('.nav-item[data-page="connectors"]');
  await waitText("还没有连接器");
  const resetLogs = await authedJson("/api/logs?limit=300");
  const resetLogJson = JSON.stringify(resetLogs.data);
  for (const needle of [tokenBeforeReset, tokenAfterReset, fakeToken, fakePassword, wrongPassword, headerSecret, "package_installed", "connection_saved", "runtime_token_rotated", "backup_restored"]) {
    if (resetLogJson.includes(needle)) throw new Error("重置后日志不应保留旧 Token、凭据或旧事件。");
  }
  await page.click('.nav-item[data-page="settings"]');
  await page.waitForSelector("#settings-token-masked");
  await page.waitForSelector(".log-shell");
  const resetMasked = await page.inputValue("#settings-token-masked");
  if (resetMasked.includes(tokenAfterReset) || !resetMasked.includes("•")) throw new Error("重置后设置页 Token 仍应仅显示遮蔽值。");
  await checkLinks("重置后的设置页");
  pass("重置全部本地状态：确认文本 RESET（禁用/启用/取消）、旧 Token 失效、新 Token 生效、页面状态清空与刷新后恢复");

  await page.screenshot({ path: "data/acceptance-ui-result.png", fullPage: true });
  if (pageErrors.length) throw new Error(`页面脚本错误：${pageErrors.join(" | ")}`);
  if (consoleErrors.length) throw new Error(`控制台错误：${consoleErrors.join(" | ")}`);
  console.log(`UI 无头检查通过（${checked.length} 组）：\n- ${checked.join("\n- ")}`);
  if (screenshotDir) console.log(`脱敏截图已写入 ${screenshotDir}（${shotFiles.length} 张）：\n- ${shotFiles.join("\n- ")}`);
  if (resourceErrors.length) console.log(`已忽略 ${resourceErrors.length} 条预期失败请求的浏览器资源日志（用于校验失败/重试/错误态）。`);
} catch (error) {
  failed = true;
  console.error(error.stack || error.message);
} finally {
  await browser?.close().catch(() => {});
  await rm("data/acceptance-ui-backup.zip", { force: true });
  await new Promise((resolve) => fakeServer.close(resolve));
  await new Promise((resolve) => fakeMcpServer.close(resolve));
  await new Promise((resolve) => fakeLoopbackMcpServer.close(resolve));
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); resolve(); }, 5000);
    child.once("exit", () => { clearTimeout(timer); resolve(); });
  });
  await rm(dataDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
