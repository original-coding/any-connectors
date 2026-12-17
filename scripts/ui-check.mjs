import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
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
  await page.click('[data-tab="actions"]');
  await page.fill("#action-search", "get_item");
  await page.waitForSelector('[data-debug="hackernews.get_item"]');
  await page.click('[data-debug="hackernews.get_item"]');
  await page.waitForSelector("#action-input");
  await page.fill("#action-input", JSON.stringify({ id: 8863 }, null, 2));
  await page.click("#run-action");
  await page.waitForFunction(() => document.querySelector("#action-output")?.textContent?.includes('"id": 8863'), undefined, { timeout: 30_000 });
  await page.screenshot({ path: "data/acceptance-ui-result.png", fullPage: true });
  if (errors.length) throw new Error(`页面错误：${errors.join(" | ")}`);
  console.log("UI 无头检查通过：登录、安装包、Provider 详情、动作调试真实执行。");
} catch (error) {
  failed = true;
  console.error(error.message);
} finally {
  await browser?.close().catch(() => {});
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); resolve(); }, 5000);
    child.once("exit", () => { clearTimeout(timer); resolve(); });
  });
  await rm(dataDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
