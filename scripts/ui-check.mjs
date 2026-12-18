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
  console.log("跳过 UI 无头检查：没有可用于假禅道 REST 的非回环 IPv4 地址。");
  process.exit(0);
}
const fakeToken = `ui-fake-token-${randomBytes(8).toString("hex")}`;
const fakeServer = createServer((request, response) => {
  const url = new URL(request.url, "http://x");
  if (request.headers.token !== fakeToken) {
    response.writeHead(401, { "content-type": "application/json" });
    response.end(JSON.stringify({ status: "error", message: "Not allowed" }));
    return;
  }
  if (url.pathname === "/api.php/v2/projects") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ status: "success", projects: [{ id: "101", name: "UI 假项目" }], pager: { pageID: 1, recTotal: 1, recPerPage: 1, pageTotal: 1 } }));
    return;
  }
  response.writeHead(404, { "content-type": "application/json" });
  response.end(JSON.stringify({ status: "fail", message: "not found" }));
});
await new Promise((resolve) => fakeServer.listen(0, fakeAddress, resolve));
const fakeBaseUrl = `http://${fakeAddress}:${fakeServer.address().port}`;

const port = 4516;
const dataDir = join(process.cwd(), "data", "acceptance-ui");
await rm(dataDir, { recursive: true, force: true });
await mkdir(dataDir, { recursive: true, mode: 0o700 });
const token = `ac_${randomBytes(24).toString("hex")}`;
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
let browser;
let failed = false;
try {
  await waitForHealth();
  browser = await chromium.launch({ executablePath, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${port}`, { waitUntil: "load" });
  await page.fill("#token-input", token);
  await page.click("#login-form button[type=submit]");
  await page.waitForSelector("#view .page-head");
  await page.click("#install-package");
  await page.click('[data-bundled="hackernews"]');
  await page.waitForSelector(".detail-head h1");
  if ((await page.textContent(".detail-head h1")) !== "Hacker News") throw new Error("安装后未进入 Provider 详情。");
  // Package disable/enable.
  await page.click("#disable-package");
  await page.waitForSelector("#enable");
  await page.click("#enable");
  await page.waitForSelector(".detail-head h1");
  // Install a custom Provider package, save a validated single connection, delete it and re-create it.
  await page.click("#back");
  await page.waitForSelector("#install-package");
  await page.click("#install-package");
  await page.click('[data-bundled="zentao"]');
  await page.waitForSelector(".detail-head h1");
  await page.fill("#cred-baseUrl", fakeBaseUrl);
  await page.fill("#cred-token", fakeToken);
  await page.click("#save-connection");
  await page.waitForSelector(".detail-head .badge.connected");
  await page.waitForFunction(() => document.querySelector("#view")?.textContent?.includes("已校验"));
  // Real action debug path using the fake ZenTao REST service.
  await page.click('[data-tab="actions"]');
  await page.fill("#action-search", "projects_list");
  await page.waitForSelector('[data-debug="zentao.projects_list"]');
  await page.click('[data-debug="zentao.projects_list"]');
  await page.waitForSelector("#action-input");
  await page.fill("#action-input", "{}");
  await page.click("#run-action");
  await page.waitForFunction(() => document.querySelector("#action-output")?.textContent?.includes("UI 假项目"), undefined, { timeout: 30_000 });
  // Action guide comes from /api/actions/:id/agent.md (same source as MCP get_action_guide).
  await page.click("#open-guide");
  await page.waitForFunction(() => {
    const modal = document.querySelector("#modal-root .modal");
    const text = modal?.textContent || "";
    return modal?.querySelector("h2")?.textContent?.includes("指南") && text.includes("## Input Schema") && text.includes("zentao.projects_list");
  }, undefined, { timeout: 15_000 });
  await page.evaluate(() => { document.querySelector("#modal-root").innerHTML = ""; });
  // Single connection delete and re-save (credential provider).
  await page.click('[data-tab="overview"]');
  await page.click("#delete-connection");
  await page.click(".modal [data-ok]");
  await page.waitForSelector(".detail-head .badge.not_configured");
  await page.waitForSelector("#save-connection");
  await page.fill("#cred-baseUrl", fakeBaseUrl);
  await page.fill("#cred-token", fakeToken);
  await page.click("#save-connection");
  await page.waitForSelector(".detail-head .badge.connected");
  // GitHub OAuth configuration and authorization link (no real consent in automation).
  await page.click("#back");
  await page.waitForSelector("#install-package");
  await page.click("#install-package");
  await page.click('[data-bundled="github"]');
  await page.waitForSelector(".detail-head h1");
  await page.selectOption("#auth-type", "oauth2");
  await page.fill("#oauth-clientId", "ui-test-client");
  await page.fill("#oauth-clientSecret", "ui-test-secret");
  await page.click("#save-oauth-config");
  await page.waitForFunction(() => [...document.querySelectorAll(".toast")].some((node) => node.textContent.includes("OAuth 客户端配置已保存")));
  await page.click("#start-oauth");
  await page.waitForSelector('.modal a[href*="github.com/login/oauth/authorize"]');
  await page.evaluate(() => { document.querySelector("#modal-root").innerHTML = ""; });
  // WeCom bot package exposes homepage and documentation links in the setup guidance.
  await page.click("#back");
  await page.waitForSelector("#install-package");
  await page.click("#install-package");
  await page.click('[data-bundled="wecom_bot"]');
  await page.waitForSelector(".detail-head h1");
  await page.waitForSelector('a[href="https://work.weixin.qq.com"]');
  await page.waitForSelector('a[href*="developer.work.weixin.qq.com/document/path/91770"]');
  await page.waitForSelector('#start-wecom-scan');
  // WeCom MCP package exposes the official setup help link.
  await page.click("#back");
  await page.waitForSelector("#install-package");
  await page.click("#install-package");
  await page.click('[data-bundled="wecom_mcp"]');
  await page.waitForSelector(".detail-head h1");
  await page.waitForSelector('a[href="https://work.weixin.qq.com"]');
  await page.waitForSelector('a[href="https://open.work.weixin.qq.com/help2/pc/21676"]');
  // Agent token reveal and rotation.
  await page.click('.nav-item[data-page="agent"]');
  await page.waitForSelector("#agent-token");
  // Agent page documents the 4 native MCP tools (no retired list_connectors name).
  await page.waitForFunction(() => {
    const text = document.querySelector("#view")?.textContent || "";
    return ["list_apps", "search_actions", "get_action_guide", "execute_action"].every((name) => text.includes(name))
      && !text.includes("list_connectors");
  });
  await page.click("#toggle-token");
  await page.waitForSelector('#agent-token[type="text"]');
  const oldAgentToken = await page.inputValue("#agent-token");
  await page.click("#rotate-token");
  await page.click(".modal [data-ok]");
  await page.waitForFunction((oldToken) => document.querySelector("#agent-token")?.value && document.querySelector("#agent-token").value !== oldToken, oldAgentToken, { timeout: 15_000 });
  await page.waitForFunction(() => [...document.querySelectorAll(".toast")].some((node) => node.textContent.includes("运行时 Token 已轮换")), undefined, { timeout: 15_000 });
  // Backup and restore through their confirmation flow.
  await page.click('.nav-item[data-page="settings"]');
  await page.waitForSelector("#backup");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#backup")]);
  const backupPath = "data/acceptance-ui-backup.zip";
  await download.saveAs(backupPath);
  await page.setInputFiles("#restore-file", backupPath);
  await page.click("#restore");
  await page.click(".modal [data-ok]");
  await page.waitForSelector('#backup');
  await page.waitForFunction(() => [...document.querySelectorAll(".toast")].some((node) => node.textContent.includes("恢复成功")), undefined, { timeout: 20_000 });
  await page.screenshot({ path: "data/acceptance-ui-result.png", fullPage: true });
  if (errors.length) throw new Error(`页面错误：${errors.join(" | ")}`);
  console.log("UI 无头检查通过：登录、安装/禁用/启用包、凭据连接保存/删除、已校验标记、GitHub OAuth 配置/授权入口、企业微信官网/帮助链接与扫码入口、动作调试真实执行与指南、Agent 页 4 工具、Token 轮换、备份恢复。");
} catch (error) {
  failed = true;
  console.error(error.message);
} finally {
  await browser?.close().catch(() => {});
  await new Promise((resolve) => fakeServer.close(resolve));
  await rm("data/acceptance-ui-backup.zip", { force: true });
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); resolve(); }, 5000);
    child.once("exit", () => { clearTimeout(timer); resolve(); });
  });
  await rm(dataDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
