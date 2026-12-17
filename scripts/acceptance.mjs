import { spawn } from "node:child_process";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const port = 4515;
const dataDir = join(process.cwd(), "data", "acceptance");
await rm(dataDir, { recursive: true, force: true });
await mkdirp(dataDir);
const token = `ac_${randomBytes(24).toString("hex")}`;
const child = spawn(process.execPath, ["src/server.js"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    ANY_CONNECTORS_DATA_DIR: dataDir,
    ANY_CONNECTORS_PORT: String(port),
    ANY_CONNECTORS_HOST: "127.0.0.1",
    ANY_CONNECTORS_TOKEN: token,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let stderr = "";
child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });

async function mkdirp(path) {
  const { mkdir } = await import("node:fs/promises");
  await mkdir(path, { recursive: true, mode: 0o700 });
}
async function waitForHealth() {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`);
      if (response.ok) return;
    } catch { /* not ready */ }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("验收服务未在 20 秒内启动。");
}
async function call(path, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    ...options,
    headers: { authorization: `Bearer ${token}`, ...(options.headers || {}) },
  });
  if (!response.ok) throw new Error(`${path} 返回 ${response.status}`);
  return response;
}

let failed = false;
try {
  await waitForHealth();
  const unauthorized = await fetch(`http://127.0.0.1:${port}/api/status`);
  if (unauthorized.status !== 401) throw new Error("未授权管理请求没有被拒绝。");
  const install = await fetch(`http://127.0.0.1:${port}/api/packages/install`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ service: "hackernews" }),
  });
  if (!install.ok) throw new Error(`Provider 包安装失败 (${install.status})。`);
  const connectors = await (await call("/api/connectors")).json();
  if (connectors.connectors?.[0]?.service !== "hackernews") throw new Error("连接器列表未包含目标 Provider。");
  const search = await (await call("/v1/actions/search?query=item&limit=2")).json();
  if (search.data?.length !== 2) throw new Error("Agent 动作搜索失败。");
  const mcp = await (await call("/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  })).json();
  const names = mcp.result?.tools?.map((tool) => tool.name) || [];
  if (JSON.stringify(names) !== JSON.stringify(["list_connectors", "search_actions", "get_action_guide", "execute_action"])) {
    throw new Error("MCP 工具面不符合固定 4 元工具。");
  }
  console.log("独立验收环境通过：健康检查、管理鉴权、Provider 包、Agent 搜索、MCP 4 元工具。");
} catch (error) {
  failed = true;
  console.error(error.message);
  if (stderr.trim()) console.error("服务诊断输出已省略（可能包含运行时内部信息）。");
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); resolve(); }, 5000);
    child.once("exit", () => { clearTimeout(timer); resolve(); });
  });
  await rm(dataDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
