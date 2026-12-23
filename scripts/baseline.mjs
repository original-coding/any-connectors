#!/usr/bin/env node
// 原生 OpenConnector 1.12.1 基线捕获脚本（T01）。
//
// 从完整 1.12.1 tarball 解出原生包（不使用被 prune 的 node_modules 副本），按上游 package.json
// 在解出目录内安装/复用隔离依赖，再用真实 MCP 客户端与 HTTP 调用记录脱敏基线，输出：
//   - test/fixtures/native-baseline-1.12.1.json（稳定、可断言的 fixture）
//   - tmp/baseline/samples.json（完整脱敏样例）
// 临时数据目录与假服务在结束时清理；任何捕获/校验失败都会以非 0 退出码结束。
//
// 用法：
//   node scripts/baseline.mjs [--tarball=<path>] [--package=<dir>]
// 环境变量：BASELINE_NATIVE_TARBALL、BASELINE_NATIVE_PACKAGE
// 默认 tarball：tmp/phase0/oomol-lab-open-connector-1.12.1.tgz（也会向上级目录查找，便于 worktree 运行）。

import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { constants as fsConstants, existsSync, readFileSync } from "node:fs";
import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import { networkInterfaces, tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_TARBALL_REL = "tmp/phase0/oomol-lab-open-connector-1.12.1.tgz";
const EXPECTED_PACKAGE = "@oomol-lab/open-connector";
const EXPECTED_VERSION = "1.12.1";
const EXPECTED_TARBALL_SHA256 = "265c43d2e97914cbc717bbbbd41dce9af1f28a2ec691eb9d32b1f045d6232e44";
const BUILTIN_PROVIDERS = ["github", "hackernews", "wecom_bot", "wecom_mcp"];
const CUSTOM_PROVIDERS = ["baseline_echo", "zentao"];
const TARGET_PROVIDER_SET = [...BUILTIN_PROVIDERS, "zentao"];
const FIXTURE_PATH = join(REPO_ROOT, "test/fixtures/native-baseline-1.12.1.json");
const BASELINE_DIR = join(REPO_ROOT, "tmp/baseline");
const NATIVE_DIR = join(BASELINE_DIR, "native");
const NATIVE_MODULES_STASH = join(BASELINE_DIR, ".native-node_modules-reuse");
const DEFAULT_NPM_CACHE = join(REPO_ROOT, "tmp/npm-cache");
const SAMPLES_PATH = join(BASELINE_DIR, "samples.json");
const PUBLIC_ORIGIN = "http://127.0.0.1:4599";
const MCP_CLIENT_INFO = { name: "baseline-client", version: "1.0.0" };
const FAKE_ZENTAO_TOKEN = "fake-zentao-token";
const FAKE_ZENTAO_ACCOUNT = "fake-zentao-account";
const FAKE_ZENTAO_PASSWORD = "fake-zentao-password";
const WRONG_ZENTAO_PASSWORD = "wrong-zentao-password";
const OAUTH_CLIENT_ID = "fake-github-client-id";
const OAUTH_CLIENT_SECRET = "fake-github-client-secret";
const EXPECTED_TOOLS = ["list_apps", "list_connections", "search_actions", "get_action_guide", "execute_action"];
const MCP_CLIENT_PACKAGE = "@modelcontextprotocol/client";
const MCP_CLIENT_VERSION = readMcpClientVersion();

function readMcpClientVersion() {
  try {
    const require = createRequire(import.meta.url);
    let current = dirname(require.resolve(MCP_CLIENT_PACKAGE));
    for (let depth = 0; depth < 4; depth += 1) {
      const packagePath = join(current, "package.json");
      if (existsSync(packagePath)) {
        const packageJson = JSON.parse(readFileSync(packagePath, "utf8"));
        if (packageJson.name === MCP_CLIENT_PACKAGE) return packageJson.version;
      }
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  } catch { /* fall through */ }
  return "unknown";
}

function usage() {
  console.log(`用法：node scripts/baseline.mjs [--tarball=<path>] [--package=<dir>]

  --tarball=<path>  完整 OpenConnector 1.12.1 tarball；默认 ${DEFAULT_TARBALL_REL}（或 BASELINE_NATIVE_TARBALL）
  --package=<dir>   已解压的原生包目录（跳过解压；仍需 tarball 以记录 SHA-256，或同时传 --tarball）
  --help, -h        显示本帮助

首次运行（或依赖缺失时）会在解出目录内执行 npm install（仅安装上游生产依赖，首次需网络）；
后续运行复用已安装的 node_modules。npm cache 默认使用仓库 tmp/npm-cache，可用 npm_config_cache 覆盖。

运行后在仓库根输出：
  test/fixtures/native-baseline-1.12.1.json   稳定基线 fixture（T03/T04 测试锚点）
  tmp/baseline/samples.json                   完整脱敏调用样例
  tmp/baseline/native/package/                解压后的原生 1.12.1 包与隔离依赖`);
}

function parseArgs(argv) {
  const options = { tarball: undefined, packageDir: undefined, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("--tarball=")) options.tarball = arg.slice("--tarball=".length);
    else if (arg === "--tarball") options.tarball = argv[++index];
    else if (arg.startsWith("--package=")) options.packageDir = arg.slice("--package=".length);
    else if (arg === "--package") options.packageDir = argv[++index];
    else throw new Error(`未知参数：${arg}（使用 --help 查看用法）`);
  }
  if (options.tarball === "") throw new Error("--tarball 不能为空。");
  if (options.packageDir === "") throw new Error("--package 不能为空。");
  return options;
}

async function exists(path) {
  try {
    await access(path, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function findTarball(explicit) {
  if (explicit) return resolve(explicit);
  if (process.env.BASELINE_NATIVE_TARBALL) return resolve(process.env.BASELINE_NATIVE_TARBALL);
  const candidates = [];
  let directory = REPO_ROOT;
  for (let depth = 0; depth < 4; depth += 1) {
    candidates.push(join(directory, DEFAULT_TARBALL_REL));
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  for (const candidate of candidates) {
    if (await exists(candidate)) return candidate;
  }
  throw new Error(
    `未找到原生 1.12.1 tarball。已查找：\n${candidates.map((candidate) => `  - ${candidate}`).join("\n")}\n` +
    `请用 --tarball=<路径> 或 BASELINE_NATIVE_TARBALL=<路径> 指定完整 tarball（默认 tmp/phase0/oomol-lab-open-connector-1.12.1.tgz）。`,
  );
}

async function sha256File(path) {
  const hash = createHash("sha256");
  const content = await readFile(path);
  hash.update(content);
  return hash.digest("hex");
}

function assertNodeSupported() {
  const [major, minor, patch] = process.versions.node.split(".").map(Number);
  const supported = (major === 22 && (minor > 23 || (minor === 23 && patch >= 4))) ||
    (major === 24 && (minor > 22 || (minor === 22 && patch >= 1))) ||
    (major === 26 && (minor > 12 || (minor === 12 && patch >= 1))) ||
    major > 26;
  if (!supported) {
    throw new Error(
      `当前 Node ${process.version} 不满足 OpenConnector 1.12.1 要求（^22.23.4 || ^24.22.1 || >=26.12.1）。` +
      "请先执行 bash scripts/setup-env.sh，并使用 ./scripts/run.sh node scripts/baseline.mjs 运行。",
    );
  }
}

async function prepareNativePackage(tarballPath, packageOverride) {
  let packageDir;
  if (packageOverride) {
    packageDir = resolve(packageOverride);
    if (!(await exists(join(packageDir, "package.json")))) {
      throw new Error(`--package 不是有效的原生包目录（缺少 package.json）：${packageDir}`);
    }
  } else {
    // 每次从 tarball 干净解包；已安装的隔离依赖暂存后放回，避免重复联网安装。
    const modulesPath = join(NATIVE_DIR, "package", "node_modules");
    const hadModules = await exists(modulesPath);
    if (hadModules) {
      await rm(NATIVE_MODULES_STASH, { recursive: true, force: true });
      await mkdir(dirname(NATIVE_MODULES_STASH), { recursive: true });
      await rename(modulesPath, NATIVE_MODULES_STASH);
    }
    await rm(NATIVE_DIR, { recursive: true, force: true });
    await mkdir(NATIVE_DIR, { recursive: true });
    const extracted = spawnSync("tar", ["-xzf", tarballPath, "-C", NATIVE_DIR], { encoding: "utf8" });
    if (extracted.error) {
      throw new Error(`无法执行 tar 解压原生包：${extracted.error.message}`);
    }
    if (extracted.status !== 0) {
      throw new Error(`解压原生包失败（tar exit ${extracted.status}）：${(extracted.stderr || "").trim()}`);
    }
    packageDir = join(NATIVE_DIR, "package");
    if (hadModules && !(await exists(join(packageDir, "node_modules")))) {
      await rename(NATIVE_MODULES_STASH, join(packageDir, "node_modules"));
    }
  }
  const packageJson = JSON.parse(await readFile(join(packageDir, "package.json"), "utf8"));
  if (packageJson.name !== EXPECTED_PACKAGE || packageJson.version !== EXPECTED_VERSION) {
    throw new Error(`原生包版本不符：期望 ${EXPECTED_PACKAGE}@${EXPECTED_VERSION}，实际 ${packageJson.name}@${packageJson.version}。`);
  }
  for (const required of ["src/server/connector-runtime.js", "src/server/connector-build.js", "src/provider.js", "assets/open-connector/catalog/apps"]) {
    if (!(await exists(join(packageDir, required)))) {
      throw new Error(`原生包缺少必需文件/目录：${required}`);
    }
  }
  await ensureNativeDependencies(packageDir, packageJson);
  return packageDir;
}

// 原生 1.12.1 模块（oauth/saas/文件等）依赖完整上游生产依赖；仓库裁剪后的根 node_modules 不包含这些包，
// 因此必须在解出的原生包目录内保留一份隔离依赖。首次缺失时联网安装，之后复用。
async function ensureNativeDependencies(packageDir, packageJson) {
  const modulesDir = join(packageDir, "node_modules");
  if (await nativeDependenciesReady(packageDir, packageJson)) return;
  const cacheDir = process.env.npm_config_cache || DEFAULT_NPM_CACHE;
  await mkdir(cacheDir, { recursive: true });
  const npmBin = resolveNpmCommand();
  const args = ["install", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline"];
  console.log(`[baseline] 原生包缺少完整上游依赖，正在 ${relative(REPO_ROOT, packageDir) || packageDir} 安装（首次需网络访问 npm registry；cache=${cacheDir}）…`);
  const env = { ...process.env, npm_config_cache: cacheDir, npm_config_update_notifier: "false" };
  const nodeBinDir = dirname(process.execPath);
  env.PATH = env.PATH ? `${nodeBinDir}:${env.PATH}` : nodeBinDir;
  const installed = spawnSync(npmBin, args, { cwd: packageDir, env, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (installed.error) {
    throw new Error(
      `无法执行 npm 安装原生包依赖（${npmBin}）：${installed.error.message}。` +
      `请在 ${packageDir} 手动执行 npm install --omit=dev --ignore-scripts；或确认 Node 24 的 npm 在 PATH 中。`,
    );
  }
  if (installed.status !== 0) {
    const tail = `${installed.stderr || ""}\n${installed.stdout || ""}`.trim().split(/\r?\n/).slice(-12).join("\n");
    throw new Error(
      `原生包依赖安装失败（npm exit ${installed.status}，目录 ${packageDir}；cache=${cacheDir}）。` +
      `首次运行需要网络访问 npm registry；请检查网络/代理后重试，或在可联网环境先手动执行 ` +
      `npm install --omit=dev --ignore-scripts --no-audit --no-fund。\n${tail}`,
    );
  }
  if (!(await nativeDependenciesReady(packageDir, packageJson))) {
    throw new Error(`原生包依赖安装后仍不完整（${packageDir}）；请删除 ${modulesDir} 后重试，或手动执行 npm install --omit=dev --ignore-scripts。`);
  }
}

async function nativeDependenciesReady(packageDir, packageJson) {
  const modulesDir = join(packageDir, "node_modules");
  if (!(await exists(modulesDir))) return false;
  for (const name of Object.keys(packageJson.dependencies ?? {})) {
    if (!(await exists(join(modulesDir, name, "package.json")))) return false;
  }
  // 若存在 npm 隐藏锁文件（node_modules/.package-lock.json），核对其中记录的每个包仍在位，避免半途中断的安装被复用。
  try {
    const hiddenLock = JSON.parse(await readFile(join(modulesDir, ".package-lock.json"), "utf8"));
    const entries = Object.keys(hiddenLock.packages ?? {}).filter((key) => key.startsWith("node_modules/"));
    if (entries.length === 0) return false;
    for (const key of entries) {
      if (!(await exists(join(packageDir, key, "package.json")))) return false;
    }
  } catch {
    // 没有隐藏锁文件时，直接依赖齐全即视为可用（下次安装会补齐传递依赖）。
  }
  return true;
}

function resolveNpmCommand() {
  // 优先使用与当前 Node 同目录的 npm（保证 Node 24 与 npm 版本匹配）；否则交给 PATH。
  const besideNode = join(dirname(process.execPath), "npm");
  if (existsSync(besideNode)) return besideNode;
  return "npm";
}

function findFakeHost() {
  const override = process.env.BASELINE_FAKE_HOST;
  if (override) return override;
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal && !address.address.startsWith("169.254.")) return address.address;
    }
  }
  throw new Error("未找到可用的非回环 IPv4 地址。OpenConnector 网络策略始终阻止回环/链路本地地址，假服务需要 LAN 地址（可用 BASELINE_FAKE_HOST 指定）。");
}

function parseMcpBody(text, contentType = "") {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  if (contentType.includes("text/event-stream")) {
    const dataLines = trimmed.split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trim())
      .filter(Boolean);
    for (const line of dataLines.reverse()) {
      try { return JSON.parse(line); } catch { /* try the previous event */ }
    }
    return undefined;
  }
  try { return JSON.parse(trimmed); } catch { return undefined; }
}

function headingsOf(markdown) {
  return (markdown.match(/^#{1,6} .+$/gm) || []).map((line) => line.trim());
}

function createRedactor(replacements) {
  const ordered = [...replacements]
    .filter(([from]) => typeof from === "string" && from.length > 0)
    .sort((left, right) => right[0].length - left[0].length);
  function redactString(value) {
    let output = value;
    for (const [from, to] of ordered) output = output.split(from).join(to);
    output = output.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<uuid>");
    output = output.replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g, "<timestamp>");
    return output;
  }
  function redact(value) {
    if (typeof value === "string") return redactString(value);
    if (Array.isArray(value)) return value.map(redact);
    if (value && typeof value === "object") {
      const output = {};
      for (const [key, entry] of Object.entries(value)) output[key] = redact(entry);
      return output;
    }
    return value;
  }
  return { redact, redactString };
}

function authFieldSummary(field) {
  return {
    key: field.key,
    inputType: field.inputType ?? null,
    required: Boolean(field.required),
    secret: Boolean(field.secret),
    hasPlaceholder: "placeholder" in field,
    hasDescription: Boolean(field.description),
  };
}

function summarizeAuth(auth) {
  if (auth.type === "no_auth") return { type: "no_auth" };
  const summary = { type: auth.type, keys: Object.keys(auth) };
  if (auth.fields) {
    summary.fieldKeys = auth.fields.map((field) => field.key);
    summary.fieldProperties = [...new Set(auth.fields.flatMap((field) => Object.keys(field)))].sort();
    summary.fields = auth.fields.map(authFieldSummary);
  }
  if (auth.clientFields) {
    summary.clientFieldKeys = auth.clientFields.map((field) => field.key);
    summary.clientFields = auth.clientFields.map(authFieldSummary);
  }
  if (auth.scopes !== undefined) summary.scopes = auth.scopes;
  if (auth.requiredScopes !== undefined) summary.requiredScopes = auth.requiredScopes;
  if (auth.supportsScopeSelection !== undefined) summary.supportsScopeSelection = auth.supportsScopeSelection;
  if (auth.authorizationOptions !== undefined) {
    summary.authorizationOptions = auth.authorizationOptions.map((option) => ({
      id: option.id,
      risk: option.risk,
      required: option.required,
      defaultSelected: option.defaultSelected,
    }));
  }
  return summary;
}

function summarizeOAuthClient(oauthClient) {
  return {
    keys: Object.keys(oauthClient),
    configured: oauthClient.configured,
    customClientAvailable: oauthClient.customClientAvailable,
    expectedRedirectUri: oauthClient.expectedRedirectUri,
    missingFields: oauthClient.missingFields,
  };
}

function summarizeSetupResponse(data) {
  return {
    status: 200,
    dataKeys: Object.keys(data),
    service: data.service,
    auth: data.auth.map(summarizeAuth),
    ...(data.oauthClient ? { oauthClient: summarizeOAuthClient(data.oauthClient) } : {}),
  };
}

function summarizeActionForFixture(action) {
  return {
    keys: Object.keys(action),
    id: action.id,
    service: action.service,
    name: action.name,
    description: action.description,
    operationType: action.operationType,
    requiredScopes: action.requiredScopes,
    providerPermissions: action.providerPermissions,
    inputSchema: action.inputSchema,
    outputSchema: action.outputSchema,
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    usage();
    return;
  }

  assertNodeSupported();

  const tarballPath = await findTarball(options.tarball);
  const tarballSha256 = await sha256File(tarballPath);
  if (tarballSha256 !== EXPECTED_TARBALL_SHA256) {
    console.warn(`[提示] tarball SHA-256 与已知 1.12.1 记录不同：期望 ${EXPECTED_TARBALL_SHA256}，实际 ${tarballSha256}。基线仍按实际内容捕获。`);
  }
  const packageOverride = options.packageDir ?? process.env.BASELINE_NATIVE_PACKAGE;
  const nativeRoot = await prepareNativePackage(tarballPath, packageOverride);

  const nativeProviderUrl = pathToFileURL(join(nativeRoot, "src/provider.js")).href;
  const zentaoRootUrl = pathToFileURL(join(REPO_ROOT, "packages/zentao/")).href;
  // packages/zentao 以 bare specifier 引用 @oomol-lab/open-connector/provider；把它映射到本次解出的
  // 原生态模块，保证错误类/网络策略上下文与原生态 runtime 是同一实例。
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "@oomol-lab/open-connector/provider" && context.parentURL?.startsWith(zentaoRootUrl)) {
        return { url: nativeProviderUrl, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
  });

  const { createConnectorRuntime } = await import(pathToFileURL(join(nativeRoot, "src/server/connector-runtime.js")).href);
  const { getConnectorBuildOptions } = await import(pathToFileURL(join(nativeRoot, "src/server/connector-build.js")).href);
  const { defineProviderAction, defineProviderExecutors, s } = await import(nativeProviderUrl);
  const { provider: zentaoProvider } = await import(pathToFileURL(join(REPO_ROOT, "packages/zentao/index.js")).href);

  const fakeHost = findFakeHost();
  const runtimeToken = `baseline-runtime-${randomBytes(16).toString("hex")}`;
  const adminToken = `baseline-admin-${randomBytes(16).toString("hex")}`;
  const encryptionKey = randomBytes(32).toString("hex");

  // 本地假禅道 REST：实现账号密码登录、projects_list 用到的 /api.php/v2/projects。
  const zentaoHits = [];
  const zentaoServer = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://fake-zentao");
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString("utf8");
    let auth = {};
    try { auth = text ? JSON.parse(text) : {}; } catch { auth = {}; }
    zentaoHits.push({ method: request.method, path: url.pathname, authorized: request.headers.token === FAKE_ZENTAO_TOKEN });
    if (request.method === "POST" && url.pathname === "/api.php/v1/tokens") {
      if (auth.account !== FAKE_ZENTAO_ACCOUNT || auth.password !== FAKE_ZENTAO_PASSWORD) {
        response.writeHead(400, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "login failed" }));
        return;
      }
      response.writeHead(201, { "content-type": "application/json" });
      response.end(JSON.stringify({ token: FAKE_ZENTAO_TOKEN }));
      return;
    }
    if (request.method === "GET" && url.pathname === "/api.php/v2/projects") {
      if (request.headers.token !== FAKE_ZENTAO_TOKEN) {
        response.writeHead(401, { "content-type": "application/json" });
        response.end(JSON.stringify({ status: "failed", message: "auth failed" }));
        return;
      }
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ projects: [{ id: 1, name: "Demo" }], pager: { pageID: 1, recPerPage: 100, recTotal: 1 } }));
      return;
    }
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "not found" }));
  });
  await new Promise((resolveListen) => zentaoServer.listen(0, fakeHost, resolveListen));
  const zentaoBase = `http://${fakeHost}:${zentaoServer.address().port}`;

  // 本地假远端 MCP：Streamable HTTP，两个工具（无 annotations 与 readOnlyHint）覆盖 operationType 映射。
  const mcpControl = { failTools: false };
  const fakeMcpHits = [];
  const fakeMcpServer = createServer(async (request, response) => {
    fakeMcpHits.push({ method: request.method, path: new URL(request.url ?? "/", "http://fake-mcp").pathname });
    if (request.method !== "POST") {
      response.writeHead(405);
      response.end();
      return;
    }
    let raw = "";
    for await (const chunk of request) raw += chunk;
    let message;
    try { message = JSON.parse(raw); } catch {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
      return;
    }
    if (message.method === "notifications/initialized" || message.method?.startsWith("notifications/")) {
      response.writeHead(202);
      response.end();
      return;
    }
    const send = (result) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
    };
    if (message.method === "initialize") {
      send({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "baseline-fake-mcp", version: "1.0.0" } });
      return;
    }
    if (message.method === "tools/list") {
      if (mcpControl.failTools) {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: "simulated discovery failure" } }));
        return;
      }
      send({
        tools: [
          {
            name: "echo",
            description: "Echo text back for baseline.",
            inputSchema: { type: "object", properties: { text: { type: "string", description: "Text to echo." } }, required: ["text"], additionalProperties: false },
          },
          {
            name: "lookup",
            description: "Look up a record (read-only).",
            annotations: { readOnlyHint: true },
            inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
          },
        ],
      });
      return;
    }
    if (message.method === "tools/call") {
      const toolName = message.params?.name;
      const args = message.params?.arguments ?? {};
      const text = toolName === "lookup" ? `lookup:${args.id ?? ""}` : `echo:${args.text ?? ""}`;
      send({ content: [{ type: "text", text }], isError: false });
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } }));
  });
  await new Promise((resolveListen) => fakeMcpServer.listen(0, fakeHost, resolveListen));
  const fakeMcpBase = `http://${fakeHost}:${fakeMcpServer.address().port}`;

  const echoProvider = {
    definition: {
      service: "baseline_echo",
      displayName: "Baseline Echo",
      description: "Local fake provider for baseline capture.",
      categories: ["Developer Tools"],
      authTypes: ["no_auth"],
      auth: [{ type: "no_auth" }],
      homepageUrl: "https://example.invalid/echo",
      actions: [
        defineProviderAction("baseline_echo", {
          name: "echo",
          description: "Echo an object back unchanged.",
          operationType: "read",
          inputSchema: s.object("Echo input.", {
            message: s.string("Message to echo.", { minLength: 1 }),
            count: s.integer("Optional counter.", { minimum: 0 }),
          }, { required: ["message"], additionalProperties: false }),
          outputSchema: s.object("Echo output.", {
            echo: s.object("Echoed input object.", {
              message: s.string("Echoed message."),
              count: s.integer("Echoed counter."),
            }, { required: ["message"], additionalProperties: false }),
          }, { required: ["echo"], additionalProperties: false }),
        }),
      ],
    },
    load: async () => ({
      executors: defineProviderExecutors({
        service: "baseline_echo",
        handlers: {
          echo(input) {
            return { echo: input };
          },
        },
        createContext() {
          return {};
        },
      }),
    }),
  };

  const prepared = await getConnectorBuildOptions({ providers: BUILTIN_PROVIDERS });
  const dataDir = await mkdtemp(join(tmpdir(), "any-connectors-baseline-"));
  const runtime = await createConnectorRuntime({
    dataDir,
    publicOrigin: PUBLIC_ORIGIN,
    runtimeToken,
    adminToken,
    encryptionKey,
    assets: {
      catalogDir: `${prepared.assets[0]}/catalog/apps`,
      catalogIndexFile: `${prepared.assets[0]}/catalog/apps-index.json`,
      migrationDirectory: `${prepared.assets[0]}/migrations`,
    },
    customProviders: [echoProvider, zentaoProvider],
    network: { allowPrivateNetwork: true, trustedHosts: [] },
    runLimit: 0,
    logger: { error() {}, info() {}, warn() {} },
  });

  const calls = [];
  const samples = {
    generatedBy: "scripts/baseline.mjs",
    environment: {
      node: process.version,
      package: `${EXPECTED_PACKAGE}@${EXPECTED_VERSION}`,
      tarballFile: tarballPath.split("/").pop(),
      tarballSha256,
      mcpClient: `${MCP_CLIENT_PACKAGE}@${MCP_CLIENT_VERSION}`,
      placeholders: {
        publicOrigin: "<public-origin>",
        zentao: "<zentao-base-url>",
        fakeMcp: "<fake-mcp-endpoint>",
        tokens: "<runtime-token> / <admin-token> / <zentao-token> / <oauth-client-id> / <oauth-client-secret>",
        dynamic: "<uuid> / <timestamp>",
      },
    },
    calls,
  };

  function tokenRoleOf(token) {
    if (token === null || token === undefined) return "none";
    if (token === runtimeToken) return "runtime";
    if (token === adminToken) return "admin";
    return "wrong";
  }

  async function httpCall(id, { surface = "http", method = "GET", path, token = adminToken, body, headers = {}, record = true, parse = true } = {}) {
    const requestHeaders = new Headers(headers);
    if (token !== null && token !== undefined) requestHeaders.set("authorization", `Bearer ${token}`);
    if (body !== undefined && !requestHeaders.has("content-type")) requestHeaders.set("content-type", "application/json");
    const response = await runtime.fetch(new Request(`${PUBLIC_ORIGIN}${path}`, {
      method,
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    const text = await response.text();
    const contentType = response.headers.get("content-type") ?? "";
    let parsed;
    if (parse) {
      try { parsed = text ? JSON.parse(text) : undefined; } catch { parsed = undefined; }
    }
    if (record) {
      calls.push({
        id,
        surface,
        request: { method, path, tokenRole: tokenRoleOf(token), ...(body === undefined ? {} : { body }) },
        response: {
          status: response.status,
          contentType: contentType || null,
          ...(parsed !== undefined ? { body: parsed } : { text }),
        },
      });
    }
    return { status: response.status, contentType, text, json: parsed, headers: response.headers };
  }

  async function rawMcpCall(id, { token = runtimeToken, bodyText, body, headers = {} } = {}) {
    const requestHeaders = new Headers({ accept: "application/json, text/event-stream", ...headers });
    if (token !== null && token !== undefined) requestHeaders.set("authorization", `Bearer ${token}`);
    if (body !== undefined || bodyText !== undefined) requestHeaders.set("content-type", "application/json");
    const response = await runtime.fetch(new Request(`${PUBLIC_ORIGIN}/mcp`, {
      method: "POST",
      headers: requestHeaders,
      body: bodyText ?? JSON.stringify(body),
    }));
    const text = await response.text();
    const contentType = response.headers.get("content-type") ?? "";
    const parsed = parseMcpBody(text, contentType);
    calls.push({
      id,
      surface: "mcp-raw",
      request: {
        method: "POST",
        path: "/mcp",
        tokenRole: tokenRoleOf(token),
        ...(body !== undefined ? { body } : {}),
        ...(bodyText !== undefined ? { rawBody: bodyText } : {}),
      },
      response: { status: response.status, contentType: contentType || null, ...(parsed !== undefined ? { body: parsed } : { text }) },
    });
    return { status: response.status, contentType, text, parsed };
  }

  function recordClientCall(id, name, args, response) {
    calls.push({
      id,
      surface: "mcp-client",
      request: { method: "tools/call", name, arguments: args },
      response: { result: response },
    });
  }

  // 回环 HTTP 代理：让真实 MCP 客户端通过 127.0.0.1 访问 runtime.fetch，并抓取 initialize 原始握手。
  let initializeExchange;
  const loopbackServer = createServer(async (request, response) => {
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const requestBody = chunks.length ? Buffer.concat(chunks) : undefined;
      const requestHeaders = new Headers();
      for (const [key, value] of Object.entries(request.headers)) {
        if (value === undefined) continue;
        if (["host", "connection", "content-length", "transfer-encoding"].includes(key.toLowerCase())) continue;
        requestHeaders.set(key, Array.isArray(value) ? value.join(", ") : value);
      }
      const targetUrl = new URL(request.url ?? "/", PUBLIC_ORIGIN);
      const forwarded = await runtime.fetch(new Request(targetUrl, { method: request.method, headers: requestHeaders, body: requestBody }));
      const responseBody = Buffer.from(await forwarded.arrayBuffer());
      if (!initializeExchange && request.method === "POST" && targetUrl.pathname === "/mcp" && requestBody) {
        try {
          const message = JSON.parse(requestBody.toString("utf8"));
          if (message.method === "initialize") {
            const parsed = parseMcpBody(responseBody.toString("utf8"), forwarded.headers.get("content-type") ?? "");
            initializeExchange = { request: message.params, response: parsed?.result };
          }
        } catch { /* not a JSON-RPC initialize request */ }
      }
      const responseHeaders = {};
      forwarded.headers.forEach((value, key) => { responseHeaders[key] = value; });
      response.writeHead(forwarded.status, responseHeaders);
      response.end(responseBody);
    } catch (error) {
      response.writeHead(500, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "baseline loopback proxy failed", message: error instanceof Error ? error.message : String(error) }));
    }
  });
  await new Promise((resolveListen) => loopbackServer.listen(0, "127.0.0.1", resolveListen));
  const loopbackOrigin = `http://127.0.0.1:${loopbackServer.address().port}`;

  // 屏蔽 @modelcontextprotocol/server 在 JSON responseMode 下每次请求打印的已知提示，保持捕获输出可读。
  const originalConsoleWarn = console.warn;
  console.warn = (...args) => {
    if (typeof args[0] === "string" && args[0].startsWith("responseMode: 'json' drops mid-call notifications")) return;
    originalConsoleWarn(...args);
  };

  const fixture = {};
  let mcpClient;
  let mcpTransport;
  let exitError;
  try {
    console.log(`[baseline] 原生包：${relative(REPO_ROOT, nativeRoot) || nativeRoot}（${EXPECTED_PACKAGE}@${EXPECTED_VERSION}）`);
    console.log(`[baseline] 假服务：zentao=${fakeHost}:${zentaoServer.address().port}，mcp=${fakeHost}:${fakeMcpServer.address().port}；运行数据目录为临时目录，结束后清理。`);
    console.log(`[baseline] 目标 Provider：内置 ${BUILTIN_PROVIDERS.join(",")} + 自定义 ${CUSTOM_PROVIDERS.join(",")}`);

    // ---------- 目录 / setup / 动作 / 指南 ----------
    const health = await httpCall("http.v1.health", { path: "/v1/health", token: runtimeToken });
    const v1Providers = await httpCall("http.v1.providers", { path: "/v1/providers", token: runtimeToken });
    const setupResponses = {};
    for (const service of BUILTIN_PROVIDERS) {
      setupResponses[service] = await httpCall(`http.v1.setup.${service}`, { path: `/v1/providers/${service}/setup?locale=zh-CN` });
    }
    const setupRuntimeToken = await httpCall("http.v1.setup.github.runtimeToken", { path: "/v1/providers/github/setup?locale=zh-CN", token: runtimeToken });
    const apiProviders = await httpCall("http.api.providers", { path: "/api/providers?locale=zh-CN" });
    const apiProviderGithub = await httpCall("http.api.provider.github", { path: "/api/providers/github?locale=zh-CN" });
    const apiActionDetail = await httpCall("http.api.action.github", { path: "/api/actions/github.get_current_user" });
    const apiActionGuide = await httpCall("http.api.actionGuide.github", { path: "/api/actions/github.get_current_user/agent.md", parse: false });
    const apiActionGuideRuntimeToken = await httpCall("http.api.actionGuide.github.runtimeToken", { path: "/api/actions/github.get_current_user/agent.md", token: runtimeToken, record: false, parse: false });

    // ---------- OAuth 配置与授权 URL ----------
    const oauthBeforeConfig = await httpCall("http.oauth.authorize.beforeConfig", { method: "POST", path: "/api/oauth/authorizations", body: { service: "github" } });
    const oauthConfigSave = await httpCall("http.oauth.config.save.github", { method: "PUT", path: "/api/oauth/configs/github", body: { clientId: OAUTH_CLIENT_ID, clientSecret: OAUTH_CLIENT_SECRET } });
    const oauthConfigList = await httpCall("http.oauth.config.list", { path: "/api/oauth/configs" });
    const setupGithubAfterOAuth = await httpCall("http.v1.setup.github.afterOAuthConfig", { path: "/v1/providers/github/setup?locale=zh-CN" });
    const oauthAuthorization = await httpCall("http.oauth.authorize.savedConfig", { method: "POST", path: "/api/oauth/authorizations", body: { service: "github" } });
    const oauthInlineConfig = await httpCall("http.oauth.authorize.inlineConfig", { method: "POST", path: "/api/oauth/authorizations", body: { service: "github", clientId: OAUTH_CLIENT_ID, clientSecret: OAUTH_CLIENT_SECRET } });
    const oauthNonOAuthProvider = await httpCall("http.oauth.authorize.nonOAuthProvider", { method: "POST", path: "/api/oauth/authorizations", body: { service: "hackernews" } });
    const authorizationUrl = new URL(oauthAuthorization.json.authorizationUrl);

    // ---------- 真实 MCP 客户端 ----------
    mcpTransport = new StreamableHTTPClientTransport(new URL(`${loopbackOrigin}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${runtimeToken}` } },
    });
    mcpClient = new Client(MCP_CLIENT_INFO, { capabilities: {} });
    await mcpClient.connect(mcpTransport);
    if (!initializeExchange?.response) throw new Error("未能捕获 MCP initialize 握手。");
    calls.push({
      id: "mcp.initialize",
      surface: "mcp-client",
      request: initializeExchange.request,
      response: initializeExchange.response,
    });
    const negotiatedProtocolVersion = mcpClient.getNegotiatedProtocolVersion();
    const protocolEra = mcpClient.getProtocolEra();
    const serverCapabilities = mcpClient.getServerCapabilities();
    const serverVersion = mcpClient.getServerVersion();
    const instructions = mcpClient.getInstructions();

    const toolsResponse = await mcpClient.listTools();
    calls.push({
      id: "mcp.tools.list",
      surface: "mcp-client",
      request: { method: "tools/list", params: {} },
      response: { tools: toolsResponse.tools },
    });
    const mcpToolsPreview = await httpCall("http.mcp.tools", { path: "/mcp/tools", token: runtimeToken });
    const mcpGet = await httpCall("http.mcp.get", { method: "GET", path: "/mcp", token: runtimeToken, parse: false });
    const mcpDelete = await httpCall("http.mcp.delete", { method: "DELETE", path: "/mcp", token: runtimeToken, parse: false });

    async function mcpCall(id, name, args) {
      const response = await mcpClient.callTool({ name, arguments: args });
      recordClientCall(id, name, args, response);
      return response;
    }

    const listApps = await mcpCall("mcp.list_apps", "list_apps", {});
    const listConnectionsGithub = await mcpCall("mcp.list_connections.github", "list_connections", { service: "github" });
    const searchEcho = await mcpCall("mcp.search_actions.echo", "search_actions", { query: "echo", limit: 5 });
    const searchHackernews = await mcpCall("mcp.search_actions.hackernews", "search_actions", { query: "news", service: "hackernews", limit: 5 });
    const guideEcho = await mcpCall("mcp.get_action_guide.echo", "get_action_guide", { actionId: "baseline_echo.echo" });
    const guideUnknown = await mcpCall("mcp.get_action_guide.unknown", "get_action_guide", { actionId: "nope.missing" });
    const guideGithubUnconnected = await mcpCall("mcp.get_action_guide.github.unconnected", "get_action_guide", { actionId: "github.get_current_user" });
    const executeEchoSuccess = await mcpCall("mcp.execute_action.echo.success", "execute_action", { actionId: "baseline_echo.echo", input: { message: "hi" } });
    const executeUnknown = await mcpCall("mcp.execute_action.unknown", "execute_action", { actionId: "nope.missing", input: {} });
    const executeMissingRequired = await mcpCall("mcp.execute_action.echo.missingRequired", "execute_action", { actionId: "baseline_echo.echo", input: {} });
    const executeExtraProperty = await mcpCall("mcp.execute_action.echo.extraProperty", "execute_action", { actionId: "baseline_echo.echo", input: { message: "hi", extra: true } });
    const executeGithubUnconnected = await mcpCall("mcp.execute_action.github.unconnected", "execute_action", { actionId: "github.get_current_user", input: {} });
    const executeZentaoUnconnected = await mcpCall("mcp.execute_action.zentao.unconnected", "execute_action", { actionId: "zentao.projects_list", input: {} });

    // 真实客户端对非对象 input 的行为（SDK 在部分调用序列可能抛 TypeError）；以原始 JSON-RPC 记录为准。
    let clientNonObjectOutcome;
    try {
      const result = await mcpClient.callTool({ name: "execute_action", arguments: { actionId: "baseline_echo.echo", input: "not-an-object" } });
      clientNonObjectOutcome = { threw: false, result };
      recordClientCall("mcp.execute_action.echo.nonObject.client", "execute_action", { actionId: "baseline_echo.echo", input: "not-an-object" }, result);
    } catch (error) {
      clientNonObjectOutcome = { threw: true, errorName: error?.constructor?.name ?? "Error", errorMessage: error?.message ?? String(error) };
      calls.push({
        id: "mcp.execute_action.echo.nonObject.client",
        surface: "mcp-client",
        request: { method: "tools/call", name: "execute_action", arguments: { actionId: "baseline_echo.echo", input: "not-an-object" } },
        response: { threw: true, errorName: clientNonObjectOutcome.errorName, errorMessage: clientNonObjectOutcome.errorMessage },
      });
    }

    // ---------- 原始 MCP 错误路径 ----------
    const rawMalformedJson = await rawMcpCall("mcp.raw.malformedJson", { bodyText: "{not json" });
    const rawNonObjectInput = await rawMcpCall("mcp.raw.execute_action.nonObjectInput", {
      body: { jsonrpc: "2.0", id: 9001, method: "tools/call", params: { name: "execute_action", arguments: { actionId: "baseline_echo.echo", input: "not-an-object" } } },
    });
    const rawUnauthorized = await rawMcpCall("mcp.raw.unauthorized", { token: null, body: { jsonrpc: "2.0", id: 9002, method: "tools/list", params: {} } });
    const rawWrongToken = await rawMcpCall("mcp.raw.wrongToken", { token: "wrong-token", body: { jsonrpc: "2.0", id: 9003, method: "tools/list", params: {} } });
    const rawAdminToken = await rawMcpCall("mcp.raw.adminToken", { token: adminToken, body: { jsonrpc: "2.0", id: 9004, method: "tools/list", params: {} } });

    // ---------- 连接：zentao 成功 / 校验失败保留旧连接 ----------
    const zentaoSave = await httpCall("http.connections.zentao.save", {
      method: "PUT",
      path: "/api/connections/zentao",
      body: { authType: "custom_credential", values: { baseUrl: zentaoBase, account: FAKE_ZENTAO_ACCOUNT, password: FAKE_ZENTAO_PASSWORD } },
    });
    const listConnectionsZentao = await mcpCall("mcp.list_connections.zentao", "list_connections", { service: "zentao" });
    const searchZentao = await mcpCall("mcp.search_actions.zentao", "search_actions", { query: "project", service: "zentao", limit: 5 });
    const executeZentaoSuccess = await mcpCall("mcp.execute_action.zentao.success", "execute_action", { actionId: "zentao.projects_list", input: {} });
    const connectionsAfterSave = await httpCall("http.connections.list.afterSave", { path: "/api/connections" });
    const zentaoConnectionIdAfterSave = (connectionsAfterSave.json ?? []).find((entry) => entry.service === "zentao")?.id;
    const zentaoSaveInvalid = await httpCall("http.connections.zentao.validationFailure", {
      method: "PUT",
      path: "/api/connections/zentao",
      body: { authType: "custom_credential", values: { baseUrl: zentaoBase, account: FAKE_ZENTAO_ACCOUNT, password: WRONG_ZENTAO_PASSWORD } },
    });
    const connectionsAfterFailure = await httpCall("http.connections.list.afterFailure", { path: "/api/connections" });
    const zentaoConnectionIdAfterFailure = (connectionsAfterFailure.json ?? []).find((entry) => entry.service === "zentao")?.id;
    const executeZentaoAfterFailure = await mcpCall("mcp.execute_action.zentao.afterFailure", "execute_action", { actionId: "zentao.projects_list", input: {} });

    // ---------- /v1 动作等价路径 ----------
    const v1ActionsList = await httpCall("http.v1.actions.list", { path: "/v1/actions?service=baseline_echo", token: runtimeToken });
    const v1ActionsSearch = await httpCall("http.v1.actions.search", { path: "/v1/actions/search?query=echo&limit=2", token: runtimeToken });
    const v1ExecuteSuccess = await httpCall("http.v1.actions.execute.success", { method: "POST", path: "/v1/actions/baseline_echo.echo", token: runtimeToken, body: { input: { message: "hi" } } });
    const v1ExecuteInvalid = await httpCall("http.v1.actions.execute.invalid", { method: "POST", path: "/v1/actions/baseline_echo.echo", token: runtimeToken, body: { input: {} } });
    const v1ExecuteNonObject = await httpCall("http.v1.actions.execute.nonObject", { method: "POST", path: "/v1/actions/baseline_echo.echo", token: runtimeToken, body: { input: "not-an-object" } });
    const v1ExecuteUnknown = await httpCall("http.v1.actions.execute.unknown", { method: "POST", path: "/v1/actions/nope.missing", token: runtimeToken, body: { input: {} } });
    const v1ExecuteGithubUnconnected = await httpCall("http.v1.actions.execute.github.unconnected", { method: "POST", path: "/v1/actions/github.get_current_user", token: runtimeToken, body: { input: {} } });

    // ---------- 自定义远端 MCP：增 / 同步 / 同步失败 / 执行 / 删除 ----------
    const customMcpAdd = await httpCall("http.customMcp.add", {
      method: "POST",
      path: "/api/custom-mcp",
      body: { service: "baseline_mcp", displayName: "Baseline MCP", endpoint: `${fakeMcpBase}/mcp`, auth: { type: "none" } },
    });
    const customMcpAddRevision = customMcpAdd.json?.revision;
    const customMcpAddActions = customMcpAdd.json?.actions;
    const customMcpSync = await httpCall("http.customMcp.sync", { method: "POST", path: "/api/custom-mcp/baseline_mcp/sync", body: {} });
    const customMcpSyncRevision = customMcpSync.json?.revision;
    mcpControl.failTools = true;
    const customMcpSyncFailure = await httpCall("http.customMcp.syncFailure", { method: "POST", path: "/api/custom-mcp/baseline_mcp/sync", body: {} });
    const customMcpAfterFailure = await httpCall("http.customMcp.get.afterFailure", { path: "/api/custom-mcp/baseline_mcp" });
    mcpControl.failTools = false;
    const customMcpExecute = await httpCall("http.v1.actions.execute.customMcp", { method: "POST", path: "/v1/actions/baseline_mcp.lookup", token: runtimeToken, body: { input: { id: "x" } } });
    const customMcpList = await httpCall("http.customMcp.list", { path: "/api/custom-mcp" });
    const customMcpDelete = await httpCall("http.customMcp.delete", { method: "DELETE", path: "/api/custom-mcp/baseline_mcp" });
    const customMcpListAfterDelete = await httpCall("http.customMcp.list.afterDelete", { path: "/api/custom-mcp" });

    // ---------- OpenAPI 路径集 ----------
    const openapiAdmin = await httpCall("http.openapi.admin", { path: "/openapi.json" });
    const openapiPaths = Object.keys(openapiAdmin.json?.paths ?? {}).sort();
    const openapiRuntimeToken = await httpCall("http.openapi.runtimeToken", { path: "/openapi.json", token: runtimeToken });
    const openapiNoToken = await httpCall("http.openapi.noToken", { path: "/openapi.json", token: null });

    // ---------- 鉴权矩阵（带 Token 的允许/拒绝与公开路径） ----------
    const authRows = [];
    async function authProbe(id, { method = "GET", path, token = null, body }) {
      const result = await httpCall(`http.auth.${id}`, { method, path, token, body, record: true });
      const bodyJson = result.json;
      const errorCode = bodyJson?.errorCode ?? bodyJson?.error?.code ?? null;
      authRows.push({ id, method, path, token: tokenRoleOf(token), status: result.status, errorCode });
      return result;
    }
    await authProbe("health.public", { path: "/health" });
    await authProbe("v1.health.noToken", { path: "/v1/health" });
    await authProbe("v1.health.adminToken", { path: "/v1/health", token: adminToken });
    await authProbe("v1.health.runtimeToken", { path: "/v1/health", token: runtimeToken });
    await authProbe("mcp.noToken", { method: "POST", path: "/mcp", token: null, body: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} } });
    await authProbe("mcp.wrongToken", { method: "POST", path: "/mcp", token: "wrong-token", body: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} } });
    await authProbe("mcp.adminToken", { method: "POST", path: "/mcp", token: adminToken, body: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} } });
    await authProbe("mcpTools.noToken", { path: "/mcp/tools" });
    await authProbe("mcpTools.runtimeToken", { path: "/mcp/tools", token: runtimeToken });
    await authProbe("mcpTools.adminToken", { path: "/mcp/tools", token: adminToken });
    await authProbe("openapi.adminToken", { path: "/openapi.json", token: adminToken });
    await authProbe("openapi.runtimeToken", { path: "/openapi.json", token: runtimeToken });
    await authProbe("openapi.noToken", { path: "/openapi.json" });
    await authProbe("api.providers.adminToken", { path: "/api/providers", token: adminToken });
    await authProbe("api.providers.runtimeToken", { path: "/api/providers", token: runtimeToken });
    await authProbe("api.providers.noToken", { path: "/api/providers" });
    await authProbe("v1.setup.adminToken", { path: "/v1/providers/github/setup?locale=zh-CN", token: adminToken });
    await authProbe("v1.setup.runtimeToken", { path: "/v1/providers/github/setup?locale=zh-CN", token: runtimeToken });
    await authProbe("api.actionGuide.adminToken", { path: "/api/actions/github.get_current_user/agent.md", token: adminToken });
    await authProbe("api.actionGuide.runtimeToken", { path: "/api/actions/github.get_current_user/agent.md", token: runtimeToken });
    await authProbe("v1.action.get.runtimeToken", { path: "/v1/actions/baseline_echo.echo", token: runtimeToken });
    await authProbe("v1.action.get.adminToken", { path: "/v1/actions/baseline_echo.echo", token: adminToken });
    await authProbe("v1.action.post.runtimeToken", { method: "POST", path: "/v1/actions/baseline_echo.echo", token: runtimeToken, body: { input: { message: "hi" } } });
    await authProbe("v1.action.post.adminToken", { method: "POST", path: "/v1/actions/baseline_echo.echo", token: adminToken, body: { input: { message: "hi" } } });
    await authProbe("api.connections.adminToken", { path: "/api/connections", token: adminToken });
    await authProbe("api.connections.runtimeToken", { path: "/api/connections", token: runtimeToken });

    await mcpClient.close();
    mcpClient = undefined;
    mcpTransport = undefined;

    // ---------- 组装 fixture ----------
    const guideMarkdown = guideEcho.structuredContent?.data?.markdown ?? "";
    const guideCapability = guideEcho.structuredContent?.data?.capability ?? {};
    const guideGithubMarkdown = guideGithubUnconnected.structuredContent?.data?.markdown ?? "";
    const httpGuideMarkdown = apiActionGuide.text;
    const connectionsAfterFailureList = connectionsAfterFailure.json ?? [];
    const customMcpAfterFailureJson = customMcpAfterFailure.json ?? {};
    const syncFailureActions = customMcpSyncFailure.json?.actions ?? [];
    const revisionChangedOnSync = Boolean(customMcpAddRevision && customMcpSyncRevision && customMcpAddRevision !== customMcpSyncRevision);
    const actionsPreservedOnFailure = JSON.stringify(customMcpAfterFailureJson.actions ?? []) === JSON.stringify(customMcpSync.json?.actions ?? []);

    const fixtureData = {
      schemaVersion: 1,
      capturedFrom: {
        package: EXPECTED_PACKAGE,
        version: EXPECTED_VERSION,
        tarballFile: tarballPath.split("/").pop(),
        tarballSha256,
      },
      scenario: {
        builtinProviders: BUILTIN_PROVIDERS,
        customProviders: CUSTOM_PROVIDERS,
        targetProviderSet: TARGET_PROVIDER_SET,
        mcpClient: `${MCP_CLIENT_PACKAGE}@${MCP_CLIENT_VERSION}`,
        notes: [
          "基线脚本注册本地假自定义 Provider baseline_echo（no-auth echo，带对象输入/输出 schema），仅用于捕获成功/无效输入语义；它不属于目标 Provider 集。",
          "zentao 来自仓库 packages/zentao，通过 customProviders 注册；假 REST 服务使用非回环 LAN 地址、假账号密码与自动登录 Token，不使用真实凭据或外网。",
          "自定义远端 MCP 与禅道假 REST 绑定 LAN 地址并启用 allowPrivateNetwork；回环/链路本地地址被 OpenConnector 网络策略始终阻止。",
        ],
      },
      commandSet: {
        mcpTools: EXPECTED_TOOLS,
        mcpToolsPreviewPath: "/mcp/tools",
        mcpToolsPreviewNames: (mcpToolsPreview.json?.tools ?? []).map((tool) => tool.name),
        openapiPathCount: openapiPaths.length,
      },
      mcp: {
        endpoint: "/mcp",
        transport: "stateless POST JSON-RPC; Streamable HTTP compatible; default compatible output mode",
        initialize: {
          request: initializeExchange.request,
          response: initializeExchange.response,
          negotiated: {
            protocolVersion: negotiatedProtocolVersion,
            era: protocolEra ?? "legacy",
            serverCapabilities,
            serverVersion,
            instructions,
          },
        },
        tools: toolsResponse.tools,
        toolsPreview: mcpToolsPreview.json?.tools ?? [],
        instructions: initializeExchange.response.instructions,
        results: {
          list_apps: listApps.structuredContent,
          list_connections_unconnected: listConnectionsGithub.structuredContent,
          list_connections_connected: listConnectionsZentao.structuredContent,
          search_actions: {
            echo: searchEcho.structuredContent,
            hackernews_news: searchHackernews.structuredContent,
            zentao_project: searchZentao.structuredContent,
          },
          get_action_guide_success: {
            ok: guideEcho.structuredContent?.ok,
            data: {
              capability: guideCapability,
              capabilityKeys: Object.keys(guideCapability),
              markdown: {
                headings: headingsOf(guideMarkdown),
                containsConnectionNameHint: guideMarkdown.includes("connectionName"),
                containsExecutionPolicySection: guideMarkdown.includes("## Execution Policy"),
                containsInputParametersSection: guideMarkdown.includes("## Input Parameters"),
                includesFullInputSchema: false,
                includesOutputSchema: /output\s+schema|##\s+Output/i.test(guideMarkdown),
                notesForAgents: guideMarkdown.includes("## Notes For Agents"),
              },
            },
          },
          get_action_guide_unconnected: {
            ok: guideGithubUnconnected.structuredContent?.ok,
            capabilityConnectionPresent: guideGithubUnconnected.structuredContent?.data?.capability?.connection !== undefined,
            markdownContainsNotConnected: guideGithubMarkdown.includes("This provider is not connected in the local runtime."),
          },
          get_action_guide_unknown: guideUnknown.structuredContent,
          execute_action_success_no_auth: executeEchoSuccess.structuredContent,
          execute_action_success_credential: executeZentaoSuccess.structuredContent,
          execute_action_unknown: executeUnknown.structuredContent,
          execute_action_invalid_schema: executeMissingRequired.structuredContent,
          execute_action_extra_property: executeExtraProperty.structuredContent,
          execute_action_unconnected_credential: executeGithubUnconnected.structuredContent,
          execute_action_unconnected_custom_provider: executeZentaoUnconnected.structuredContent,
          execute_action_invalid_non_object: {
            source: "raw JSON-RPC POST /mcp (Accept: application/json, text/event-stream)",
            httpStatus: rawNonObjectInput.status,
            result: rawNonObjectInput.parsed?.result,
            note: "非对象 input 由 MCP 工具参数 zod 校验拒绝：返回仅含 content 的 isError 结果（无 structuredContent）；真实 MCP 客户端在部分调用序列下会抛出 TypeError，自动化断言建议走原始 JSON-RPC 或检查 isError。",
          },
        },
        errors: {
          malformedJson: { httpStatus: rawMalformedJson.status, body: rawMalformedJson.parsed },
          nonObjectInput: { httpStatus: rawNonObjectInput.status, body: rawNonObjectInput.parsed },
          unauthorized: { httpStatus: rawUnauthorized.status, body: rawUnauthorized.parsed },
          wrongToken: { httpStatus: rawWrongToken.status, body: rawWrongToken.parsed },
          adminTokenRejected: { httpStatus: rawAdminToken.status, body: rawAdminToken.parsed },
        },
        clientNonObjectBehavior: {
          threw: clientNonObjectOutcome.threw,
          ...(clientNonObjectOutcome.threw
            ? { errorName: clientNonObjectOutcome.errorName, errorMessage: clientNonObjectOutcome.errorMessage }
            : { isError: clientNonObjectOutcome.result?.isError }),
        },
      },
      http: {
        v1Health: { status: health.status, body: health.json },
        v1Providers: {
          status: v1Providers.status,
          envelopeKeys: Object.keys(v1Providers.json ?? {}),
          dataCount: v1Providers.json?.data?.length ?? 0,
          services: (v1Providers.json?.data ?? []).map((entry) => entry.service),
          providerKeys: Object.keys(v1Providers.json?.data?.[0] ?? {}),
        },
        v1ProviderSetup: {
          token: "admin",
          runtimeTokenStatus: setupRuntimeToken.status,
          runtimeTokenErrorCode: setupRuntimeToken.json?.errorCode ?? null,
          runtimeTokenMessage: setupRuntimeToken.json?.message ?? null,
          providers: Object.fromEntries(BUILTIN_PROVIDERS.map((service) => [service, summarizeSetupResponse(setupResponses[service].json?.data ?? {})])),
          githubAfterOAuthConfig: {
            oauthClient: summarizeOAuthClient(setupGithubAfterOAuth.json?.data?.oauthClient ?? {}),
          },
        },
        apiProviders: {
          status: apiProviders.status,
          count: apiProviders.json?.length ?? 0,
          services: (apiProviders.json ?? []).map((entry) => entry.service),
          itemHasSetup: Boolean((apiProviders.json ?? []).find((entry) => entry.service === "github")?.setup),
          githubItemKeys: Object.keys((apiProviders.json ?? []).find((entry) => entry.service === "github") ?? {}),
          githubItemHasSetup: Boolean((apiProviders.json ?? []).find((entry) => entry.service === "github")?.setup),
          githubItemSetupAuthTypes: ((apiProviders.json ?? []).find((entry) => entry.service === "github")?.setup ?? []).map((auth) => auth.type),
          githubItemActionCount: ((apiProviders.json ?? []).find((entry) => entry.service === "github")?.actions ?? []).length,
        },
        apiProviderDetail: {
          status: apiProviderGithub.status,
          keys: Object.keys(apiProviderGithub.json ?? {}),
          hasSetup: Object.hasOwn(apiProviderGithub.json ?? {}, "setup"),
          authTypes: apiProviderGithub.json?.authTypes,
          auth: (apiProviderGithub.json?.auth ?? []).map((auth) => ({ type: auth.type, keys: Object.keys(auth) })),
          actionCount: apiProviderGithub.json?.actions?.length ?? 0,
          triggersCount: apiProviderGithub.json?.triggers?.length ?? 0,
          triggerPermissionsCount: apiProviderGithub.json?.triggerPermissions?.length ?? 0,
          scenario: apiProviderGithub.json?.scenario,
          execution: apiProviderGithub.json?.execution,
        },
        actionDetail: {
          status: apiActionDetail.status,
          keys: Object.keys(apiActionDetail.json ?? {}),
          id: apiActionDetail.json?.id,
          service: apiActionDetail.json?.service,
          operationType: apiActionDetail.json?.operationType,
          authTypes: apiActionDetail.json?.authTypes,
          requiredScopes: apiActionDetail.json?.requiredScopes,
          inputSchema: apiActionDetail.json?.inputSchema,
          outputSchemaKeys: Object.keys(apiActionDetail.json?.outputSchema ?? {}),
          hasOutputSchema: Boolean(apiActionDetail.json?.outputSchema),
          execution: apiActionDetail.json?.execution,
        },
        actionGuide: {
          status: apiActionGuide.status,
          contentType: apiActionGuide.contentType,
          headings: headingsOf(httpGuideMarkdown),
          startsWith: httpGuideMarkdown.split("\n")[0],
          containsConnectionNameHint: httpGuideMarkdown.includes("connectionName"),
          containsExecutionPolicySection: httpGuideMarkdown.includes("## Execution Policy"),
          containsInputParametersSection: httpGuideMarkdown.includes("## Input Parameters"),
          includesFullInputSchema: false,
          includesOutputSchema: /output\s+schema|##\s+Output/i.test(httpGuideMarkdown),
          notesForAgents: httpGuideMarkdown.includes("## Notes For Agents"),
          runtimeTokenStatus: apiActionGuideRuntimeToken.status,
        },
        connections: {
          zentaoSaveSuccess: {
            status: zentaoSave.status,
            keys: Object.keys(zentaoSave.json ?? {}),
            normalized: zentaoSave.json,
          },
          validationFailure: {
            status: zentaoSaveInvalid.status,
            body: zentaoSaveInvalid.json,
          },
          oldConnectionPreserved: {
            sameConnectionId: Boolean(zentaoConnectionIdAfterSave && zentaoConnectionIdAfterSave === zentaoConnectionIdAfterFailure),
            listServices: connectionsAfterFailureList.map((entry) => entry.service).sort(),
            executeAfterFailure: {
              ok: executeZentaoAfterFailure.structuredContent?.ok === true,
              data: executeZentaoAfterFailure.structuredContent?.data,
            },
          },
        },
        v1Actions: {
          list: {
            status: v1ActionsList.status,
            service: "baseline_echo",
            actionIds: (v1ActionsList.json?.data ?? []).map((action) => action.id),
            itemKeys: Object.keys(v1ActionsList.json?.data?.[0] ?? {}),
          },
          search: {
            status: v1ActionsSearch.status,
            envelopeKeys: Object.keys(v1ActionsSearch.json ?? {}),
            items: (v1ActionsSearch.json?.data ?? []).map((item) => ({
              id: item.id,
              service: item.service,
              name: item.name,
              description: item.description,
              operationType: item.operationType,
              authenticated: item.authenticated,
              hasInputSchema: Boolean(item.inputSchema),
              hasOutputSchema: Boolean(item.outputSchema),
            })),
          },
          executeSuccess: { status: v1ExecuteSuccess.status, body: v1ExecuteSuccess.json },
          executeInvalid: { status: v1ExecuteInvalid.status, body: v1ExecuteInvalid.json },
          executeNonObject: { status: v1ExecuteNonObject.status, body: v1ExecuteNonObject.json },
          executeUnknown: { status: v1ExecuteUnknown.status, body: v1ExecuteUnknown.json },
          executeGithubUnconnected: { status: v1ExecuteGithubUnconnected.status, body: v1ExecuteGithubUnconnected.json },
        },
        oauth: {
          beforeConfig: { status: oauthBeforeConfig.status, body: oauthBeforeConfig.json },
          configSave: {
            status: oauthConfigSave.status,
            keys: Object.keys(oauthConfigSave.json ?? {}),
            configured: oauthConfigSave.json?.configured,
            missingFields: oauthConfigSave.json?.missingFields,
            expectedRedirectUri: oauthConfigSave.json?.expectedRedirectUri,
            hasClientSecret: Object.hasOwn(oauthConfigSave.json ?? {}, "clientSecret"),
          },
          configList: {
            status: oauthConfigList.status,
            count: oauthConfigList.json?.length ?? 0,
            itemKeys: Object.keys(oauthConfigList.json?.[0] ?? {}),
          },
          authorization: {
            status: oauthAuthorization.status,
            responseKeys: Object.keys(oauthAuthorization.json ?? {}),
            urlShape: {
              origin: authorizationUrl.origin,
              pathname: authorizationUrl.pathname,
              queryKeys: [...authorizationUrl.searchParams.keys()],
              query: Object.fromEntries(authorizationUrl.searchParams.entries()),
            },
          },
          inlineClientConfig: { status: oauthInlineConfig.status, body: oauthInlineConfig.json },
          nonOAuthProvider: { status: oauthNonOAuthProvider.status, body: oauthNonOAuthProvider.json },
        },
        customMcp: {
          add: {
            status: customMcpAdd.status,
            keys: Object.keys(customMcpAdd.json ?? {}),
            normalized: customMcpAdd.json,
          },
          sync: {
            status: customMcpSync.status,
            revisionChanged: revisionChangedOnSync,
            sameActions: JSON.stringify(customMcpAddActions ?? []) === JSON.stringify(customMcpSync.json?.actions ?? []),
          },
          syncFailure: {
            status: customMcpSyncFailure.status,
            revisionChanged: Boolean(customMcpSyncRevision && customMcpSyncFailure.json?.revision && customMcpSyncRevision !== customMcpSyncFailure.json.revision),
            actionsPreserved: actionsPreservedOnFailure,
            syncError: customMcpSyncFailure.json?.syncError ?? null,
            actionIds: syncFailureActions.map((action) => action.id),
          },
          list: {
            status: customMcpList.status,
            count: customMcpList.json?.length ?? 0,
            services: (customMcpList.json ?? []).map((entry) => entry.service),
          },
          execute: { status: customMcpExecute.status, body: customMcpExecute.json },
          delete: { status: customMcpDelete.status, body: customMcpDelete.json },
          listAfterDelete: { status: customMcpListAfterDelete.status, count: customMcpListAfterDelete.json?.length ?? 0 },
        },
        mcpMethods: {
          get: { status: mcpGet.status, contentType: mcpGet.contentType, body: mcpGet.json ?? mcpGet.text.slice(0, 300) },
          delete: { status: mcpDelete.status, contentType: mcpDelete.contentType, body: mcpDelete.json ?? mcpDelete.text.slice(0, 300) },
        },
        openapi: {
          status: openapiAdmin.status,
          pathCount: openapiPaths.length,
          paths: openapiPaths,
          requiresAdminToken: openapiRuntimeToken.status === 401 && openapiNoToken.status === 401,
        },
        auth: authRows,
      },
      behaviorNotes: {
        mcpTransport: "POST /mcp 为无状态 JSON-RPC，每次请求创建临时 MCP server；默认 compatible 输出（content[0].text 为完整 JSON，structuredContent 同 payload）。",
        mcpAcceptHeader: "原始 JSON-RPC 请求需带 Accept: application/json, text/event-stream；否则 406 Not Acceptable。",
        mcpCapabilities: "initialize 返回 tools 与 resources 能力；resources 来自自定义 MCP 资源处理器，不属于目标组成，T03 需移除。",
        mcpToolErrors: "业务错误以工具结果返回 isError:true 与 structuredContent {ok:false,error:{code,message}}；execute_action 执行失败保留 executionId/auditPersisted，unknown_action 不返回 executionId。",
        mcpInputValidation: "动作输入 schema 校验失败返回 invalid_input，error.details[] 给出 JSON Schema 校验明细；MCP 工具参数（非对象 input）由 zod 拒绝，返回仅含 content 的 isError 结果（无 structuredContent）。",
        setupAuth: "原生 1.12.1 中 /v1/providers/:service/setup 属连接管理/admin 范围，需要 admin token；/api/* 与 /openapi.json 同样需要 admin token。目标运行时管理面与 Agent 共用单一本地 Token。",
        v1Envelope: "/v1/* 使用 {success,message,data,meta,errorCode?} envelope；/mcp* 与 /openapi.json 错误使用 {error:{code,message}}；/api/connections 等管理错误使用 {error:{code,message}}，连接管理类 /v1 路径仍用 /v1 envelope。",
        oauth: "PUT /api/oauth/configs/:service 保存客户端配置（不回显 clientSecret）；POST /api/oauth/authorizations 仅传 {service} 时使用已保存配置生成授权 URL；在授权请求内联 clientId/clientSecret 需 allowedCustomOAuth 开启，否则 oauth_custom_app_not_allowed。",
        guide: "原生 guide 的 capability 含 policy 与 connection，不含 inputSchema/outputSchema；markdown 含 Execution Policy、Current Connection、Notes For Agents，但不含输出 schema；MCP 传输示例提示 connectionName，HTTP 传输示例不提示。",
        customMcp: "无认证远端 MCP 服务在创建时发现工具；工具无 annotations 时 operationType=destructive，annotations.readOnlyHint=true 时为 read；同步失败保留上次工具集合并返回 syncError。",
        listConnections: "list_connections 只返回安全账户摘要（connectionName/accountLabel/default/available），不返回凭据；虚拟 no-auth 连接不出现在列表。",
        connectionValidation: "PUT /api/connections/:service 先执行 Provider 凭据校验器；zentao 校验失败返回 400 credential_verification_failed，且旧连接保留可用。",
        audit: "原生动作执行响应含 executionId/auditPersisted；MCP execute_action 还含 connection 元数据，/v1 动作响应 meta 含 executionId/actionId/auditPersisted。目标为无审计执行面，T03 移除。",
        providerMetadata: "原生 /api/providers/:service 暴露 catalog 的 triggers/triggerPermissions/scenario/execution 字段；/api/providers 摘要含 setup 字段，/api/providers/:service 不含 setup 键。",
        network: "假服务绑定非回环 LAN IPv4 并启用 allowPrivateNetwork:true；OpenConnector 网络策略始终阻止回环/链路本地/云元数据地址。",
        zentaoCustomProvider: "packages/zentao 通过 customProviders 注册；凭据校验器请求假 REST /api.php/v2/projects；执行 projects_list 返回 {projects,pager}。",
      },
    };

    // ---------- 脱敏 ----------
    const replacements = [
      [REPO_ROOT, "<repo-root>"],
      [dataDir, "<data-dir>"],
      [nativeRoot, "<native-package>"],
      [tarballPath, "<tarball>"],
      [PUBLIC_ORIGIN, "<public-origin>"],
      [encodeURIComponent(PUBLIC_ORIGIN), "<public-origin>"],
      [loopbackOrigin, "<mcp-client-origin>"],
      [encodeURIComponent(loopbackOrigin), "<mcp-client-origin>"],
      [zentaoBase, "<zentao-base-url>"],
      [encodeURIComponent(zentaoBase), "<zentao-base-url>"],
      [fakeMcpBase, "<fake-mcp-endpoint>"],
      [encodeURIComponent(fakeMcpBase), "<fake-mcp-endpoint>"],
      [runtimeToken, "<runtime-token>"],
      [adminToken, "<admin-token>"],
      [encryptionKey, "<encryption-key>"],
      [FAKE_ZENTAO_TOKEN, "<zentao-token>"],
      [FAKE_ZENTAO_PASSWORD, "<zentao-password>"],
      [WRONG_ZENTAO_PASSWORD, "<wrong-password>"],
      [OAUTH_CLIENT_ID, "<oauth-client-id>"],
      [OAUTH_CLIENT_SECRET, "<oauth-client-secret>"],
    ];
    const redactor = createRedactor(replacements);
    const redactedFixture = redactor.redact(fixtureData);
    const samplesData = {
      ...samples,
      serviceHits: {
        zentaoRequests: zentaoHits.length,
        zentaoAuthorizedRequests: zentaoHits.filter((hit) => hit.authorized).length,
        fakeMcpRequests: fakeMcpHits.length,
      },
    };
    const redactedSamples = redactor.redact(samplesData);

    // ---------- 自检与写出 ----------
    validateFixture(redactedFixture);
    assertNoLeaks(redactedFixture, "fixture", replacements, { repoRoot: REPO_ROOT, fakeHost, publicOrigin: PUBLIC_ORIGIN, loopbackOrigin });
    assertNoLeaks(redactedSamples, "samples", replacements, { repoRoot: REPO_ROOT, fakeHost, publicOrigin: PUBLIC_ORIGIN, loopbackOrigin });

    await mkdir(dirname(FIXTURE_PATH), { recursive: true });
    await mkdir(BASELINE_DIR, { recursive: true });
    await writeFile(FIXTURE_PATH, `${JSON.stringify(redactedFixture, null, 2)}\n`);
    await writeFile(SAMPLES_PATH, `${JSON.stringify(redactedSamples, null, 2)}\n`);

    const fixtureRelative = relative(REPO_ROOT, FIXTURE_PATH);
    const samplesRelative = relative(REPO_ROOT, SAMPLES_PATH);
    console.log(`[baseline] 完成：${fixtureRelative}（${openapiPaths.length} OpenAPI 路径，${redactedFixture.mcp.tools.length} 个 MCP 工具）`);
    console.log(`[baseline] 完整脱敏样例：${samplesRelative}（${calls.length} 次调用）`);
    console.log(`[baseline] tarball SHA-256：${tarballSha256}`);
  } catch (error) {
    exitError = error;
    throw error;
  } finally {
    console.warn = originalConsoleWarn;
    if (mcpClient) {
      try { await mcpClient.close(); } catch { /* already closed */ }
    }
    if (mcpTransport) {
      try { await mcpTransport.close?.(); } catch { /* already closed */ }
    }
    try { await runtime.close(); } catch { /* already closed */ }
    try { await prepared.dispose(); } catch { /* temp assets already gone */ }
    loopbackServer.closeAllConnections?.();
    await new Promise((resolveClose) => loopbackServer.close(resolveClose));
    zentaoServer.closeAllConnections?.();
    await new Promise((resolveClose) => zentaoServer.close(resolveClose));
    fakeMcpServer.closeAllConnections?.();
    await new Promise((resolveClose) => fakeMcpServer.close(resolveClose));
    await rm(dataDir, { recursive: true, force: true });
    if (exitError) {
      // 清理阶段不覆盖原始错误；错误由 main 的调用方打印并非 0 退出。
    }
  }
}

function validateFixture(fixture) {
  const fail = (message) => { throw new Error(`fixture 自检失败：${message}`); };
  if (fixture.capturedFrom?.package !== EXPECTED_PACKAGE || fixture.capturedFrom?.version !== EXPECTED_VERSION) fail("版本信息不符");
  if (!/^[0-9a-f]{64}$/.test(fixture.capturedFrom?.tarballSha256 ?? "")) fail("缺少 tarball SHA-256");
  const toolNames = (fixture.mcp?.tools ?? []).map((tool) => tool.name);
  if (JSON.stringify(toolNames) !== JSON.stringify(EXPECTED_TOOLS)) fail(`MCP 工具集不符：${toolNames.join(",")}`);
  const previewNames = (fixture.mcp?.toolsPreview ?? []).map((tool) => tool.name);
  if (JSON.stringify(previewNames) !== JSON.stringify(EXPECTED_TOOLS)) fail(`/mcp/tools 工具集不符：${previewNames.join(",")}`);
  if (!fixture.mcp?.initialize?.response?.protocolVersion) fail("缺少 initialize.protocolVersion");
  if (!fixture.mcp?.initialize?.response?.instructions) fail("缺少 initialize.instructions");
  if (!fixture.mcp?.results?.get_action_guide_unknown?.error) fail("缺少未知动作错误样例");
  if (!fixture.mcp?.results?.execute_action_invalid_non_object?.result?.isError) fail("缺少非对象 input 错误样例");
  if (!fixture.http?.openapi?.paths?.length) fail("缺少 OpenAPI 路径集");
  const sortedPaths = [...fixture.http.openapi.paths].sort();
  if (JSON.stringify(sortedPaths) !== JSON.stringify(fixture.http.openapi.paths)) fail("OpenAPI 路径未排序");
  if (fixture.http.openapi.pathCount !== fixture.http.openapi.paths.length) fail("OpenAPI pathCount 不一致");
  for (const service of BUILTIN_PROVIDERS) {
    if (!fixture.http?.v1ProviderSetup?.providers?.[service]) fail(`缺少 ${service} setup 摘要`);
  }
  if (!fixture.http?.oauth?.authorization?.urlShape?.origin) fail("缺少 OAuth 授权 URL 形状");
  if (!fixture.http?.customMcp?.syncFailure?.actionsPreserved) fail("缺少自定义 MCP 同步失败保留样例");
  if (!fixture.behaviorNotes || Object.keys(fixture.behaviorNotes).length === 0) fail("缺少行为说明");
}

function assertNoLeaks(value, label, replacements, context) {
  const text = JSON.stringify(value);
  const forbidden = [
    ["仓库绝对路径", context.repoRoot],
    ["Bearer 真实 Token", "Bearer baseline-"],
    ["Bearer 占位 Token", "Bearer <runtime-token>"],
    ["Bearer 占位 Token", "Bearer <admin-token>"],
    ["Bearer 占位 Token", "Bearer <zentao-token>"],
    ["publicOrigin 端口", context.publicOrigin],
    ["MCP 客户端回环地址", context.loopbackOrigin],
    ["假服务主机", context.fakeHost],
    ...replacements
      .filter(([from, to]) => to.startsWith("<") && to !== "<public-origin>" && to !== "<uuid>" && from !== context.repoRoot && !to.includes(from))
      .map(([from]) => ["未脱敏值", from]),
  ];
  for (const [kind, needle] of forbidden) {
    if (needle && text.includes(needle)) {
      throw new Error(`${label} 自检失败：仍包含${kind}（${needle}）。`);
    }
  }
  const homePathPattern = /(?:^|[\s"'(=])(?:\/(?:home|Users)\/[^/\s"']+|[A-Za-z]:\\Users\\[^\\\s"']+)/;
  if (homePathPattern.test(text)) {
    throw new Error(`${label} 自检失败：仍包含通用 home 路径。`);
  }
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(text)) {
    throw new Error(`${label} 自检失败：仍包含 UUID。`);
  }
  if (/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(text)) {
    throw new Error(`${label} 自检失败：仍包含 ISO 时间戳。`);
  }
  if (/\/home\/|\/Users\/|\/private\/var\/folders\//.test(text)) {
    throw new Error(`${label} 自检失败：仍包含绝对路径。`);
  }
}

main().catch((error) => {
  console.error(`[baseline] 失败：${error instanceof Error ? error.message : String(error)}`);
  if (process.env.BASELINE_DEBUG === "1" && error instanceof Error && error.stack) console.error(error.stack);
  process.exitCode = 1;
});
