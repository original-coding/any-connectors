import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { MCP_TOOLS, OPENAPI_PATHS } from "./runtime-contract.mjs";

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
    // Fake LAN services must not be routed through a user's HTTP proxy.
    NODE_USE_ENV_PROXY: "0",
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
async function parseMcpResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  const text = await response.text();
  if (contentType.includes("text/event-stream")) {
    const dataLines = text.trim().split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trim())
      .filter(Boolean);
    for (const line of dataLines.reverse()) {
      try { return JSON.parse(line); } catch { /* try previous event */ }
    }
    throw new Error("MCP 响应不是合法的 SSE JSON-RPC 消息。");
  }
  try { return JSON.parse(text); } catch { throw new Error("MCP 响应不是合法的 JSON。"); }
}
async function mcpCall(payload) {
  const response = await call("/mcp", {
    method: "POST",
    headers: { accept: "application/json, text/event-stream", "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseMcpResponse(response);
}

let failed = false;
try {
  await waitForHealth();
  // 公开路径：健康检查与发现文档无需 Token；受保护入口无 Token 一律 401。
  const publicDoc = await fetch(`http://127.0.0.1:${port}/openapi.json`);
  if (publicDoc.status !== 200) throw new Error("公开 /openapi.json 不可访问。");
  const document = await publicDoc.json();
  const openapiPaths = Object.keys(document.paths || {});
  if (JSON.stringify([...openapiPaths].sort()) !== JSON.stringify([...OPENAPI_PATHS].sort()) || JSON.stringify(document).includes("list_connections")) {
    throw new Error("OpenAPI 裁剪结果不符合目标 23 条路径。");
  }
  for (const path of ["/api/status", "/api/providers", "/api/actions/search?query=item", "/v1/health", "/mcp/tools"]) {
    const unauthorized = await fetch(`http://127.0.0.1:${port}${path}`);
    if (unauthorized.status !== 401) throw new Error(`未授权访问 ${path} 没有被拒绝。`);
  }

  const install = await fetch(`http://127.0.0.1:${port}/api/packages/install`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ service: "hackernews" }),
  });
  if (!install.ok) throw new Error(`Provider 包安装失败 (${install.status})。`);
  const connectors = await (await call("/api/connectors")).json();
  if (connectors.connectors?.[0]?.service !== "hackernews") throw new Error("连接器列表未包含目标 Provider。");

  const providers = await (await call("/v1/providers")).json();
  if (!providers.data?.some((provider) => provider.service === "hackernews")) throw new Error("/v1/providers 未包含目标 Provider。");
  const search = await (await call("/v1/actions/search?query=item&limit=2")).json();
  if (search.data?.length !== 2 || !search.data.every((action) => action.id.startsWith("hackernews.") && action.inputSchema)) {
    throw new Error("Agent 动作搜索失败或缺少原生 HTTP schema。");
  }
  // OpenAPI 列出的控制面路径在边缘鉴权后可达（不是 404）。
  for (const path of [
    "/api/providers",
    "/api/providers/hackernews",
    "/api/actions",
    "/api/actions/search?query=item",
    "/api/actions/hackernews.get_item",
    "/api/actions/hackernews.get_item/agent.md",
    "/api/connections",
    "/api/oauth/configs",
    "/api/custom-mcp",
  ]) {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { headers: { authorization: `Bearer ${token}` } });
    if (response.status === 404) throw new Error(`OpenAPI 控制面路径 ${path} 不可达。`);
    if (!response.ok) throw new Error(`OpenAPI 控制面路径 ${path} 返回 ${response.status}。`);
  }

  const toolsPreview = await (await call("/mcp/tools")).json();
  const expectedTools = MCP_TOOLS;
  if (JSON.stringify(toolsPreview.tools?.map((tool) => tool.name)) !== JSON.stringify(expectedTools)) {
    throw new Error("/mcp/tools 工具面不符合目标 4 工具。");
  }
  const listed = await mcpCall({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  if (JSON.stringify(listed.result?.tools?.map((tool) => tool.name)) !== JSON.stringify(expectedTools)) {
    throw new Error("MCP tools/list 工具面不符合目标 4 工具。");
  }
  const apps = await mcpCall({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_apps", arguments: {} } });
  if (!apps.result?.structuredContent?.data?.some((app) => app.service === "hackernews")) {
    throw new Error("MCP list_apps 未找到目标连接器。");
  }
  const actions = await mcpCall({
    jsonrpc: "2.0", id: 3, method: "tools/call",
    params: { name: "search_actions", arguments: { query: "item", limit: 2 } },
  });
  const compactActions = actions.result?.structuredContent?.data;
  if (!Array.isArray(compactActions) || compactActions.length !== 2 || "inputSchema" in compactActions[0]) {
    throw new Error("MCP search_actions 未返回紧凑摘要。");
  }
  const runs = await fetch(`http://127.0.0.1:${port}/api/runs`, { headers: { authorization: `Bearer ${token}` } });
  if (runs.status !== 404) throw new Error("审计 runs 路由未被边缘拒绝。");
  console.log("独立验收环境通过：健康检查、公开发现文档、管理/Agent 鉴权、Provider 包、/v1 搜索、OpenAPI 控制面路径、MCP 4 工具与 list_apps/search_actions。");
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
