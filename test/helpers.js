import { mkdtemp, rm, readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { networkInterfaces } from "node:os";
import { strToU8, zipSync } from "fflate";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createApp } from "../src/app.js";

export const TOKEN = "test-runtime-token-0123456789";

/** Authenticated loopback requester for an App instance (used by makeApp and cold-start rebuild tests). */
export function createRequester(app, config, defaultToken = TOKEN) {
  const request = async (path, { method = "GET", body, token = defaultToken, headers = {} } = {}) => {
    const h = new Headers(headers);
    if (token !== null) h.set("authorization", `Bearer ${token}`);
    if (body !== undefined && !(body instanceof FormData)) h.set("content-type", "application/json");
    return app.fetch(new Request(`${config.publicOrigin}${path}`, {
      method, headers: h, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    }));
  };
  const json = async (path, options) => {
    const response = await request(path, options);
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : undefined; } catch { data = text; }
    return { response, data };
  };
  return { request, json };
}

export async function makeApp(overrides = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), "any-connectors-test-"));
  const config = {
    port: 4521,
    host: "127.0.0.1",
    dataDir,
    publicOrigin: "http://127.0.0.1:4521",
    runtimeToken: TOKEN,
    allowPrivateNetwork: true,
    trustedHosts: [],
    version: "0.1.0",
    openConnectorVersion: "1.12.1",
    maxBodyBytes: 64 * 1024 * 1024,
    ...overrides,
  };
  const app = createApp(config);
  await app.start();
  const { request, json } = createRequester(app, config);
  const cleanup = async () => {
    await app.close();
    await rm(dataDir, { recursive: true, force: true });
  };
  return { app, config, dataDir, request, json, cleanup };
}

/**
 * Mount an App on an ephemeral loopback HTTP port.
 *
 * The incoming request URL uses the ephemeral port while the App forwards to
 * its configured publicOrigin, so tests prove the edge never trusts the
 * request URL's origin.
 */
export async function mountApp(app) {
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (value === undefined) continue;
        if (Array.isArray(value)) for (const item of value) headers.append(name, item);
        else headers.set(name, value);
      }
      const origin = `http://127.0.0.1:${server.address().port}`;
      const body = req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks);
      const response = await app.fetch(new Request(`${origin}${req.url || "/"}`, { method: req.method, headers, body }));
      res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      if (req.method === "HEAD" || response.status === 204 || response.status === 304) {
        res.end();
        return;
      }
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { code: "mount_failed", message: "Test mount failed." } }));
      } else {
        res.end();
      }
    }
  });
  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolveClose, rejectClose) => server.close((error) => (error ? rejectClose(error) : resolveClose()))),
  };
}

/**
 * Connect a real MCP client to /mcp over Streamable HTTP.
 */
export async function connectMcpClient(baseUrl, token = TOKEN, { headers = {} } = {}) {
  const authHeaders = token === null ? {} : { authorization: `Bearer ${token}` };
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: { headers: { ...authHeaders, ...headers } },
  });
  const client = new Client({ name: "any-connectors-test-client", version: "1.0.0" }, { capabilities: {} });
  await client.connect(transport);
  return {
    client,
    transport,
    close: async () => {
      await client.close().catch(() => {});
      await transport.close().catch(() => {});
    },
  };
}

/**
 * Read an MCP HTTP response: the runtime may answer with JSON or an SSE event
 * stream depending on the negotiated transport, so tests accept both.
 */
export async function parseMcpResponse(response) {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  let body;
  if (contentType.includes("text/event-stream")) {
    const dataLines = text.trim().split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trim())
      .filter(Boolean);
    for (const line of dataLines.reverse()) {
      try { body = JSON.parse(line); break; } catch { /* try previous event */ }
    }
  } else {
    try { body = text ? JSON.parse(text) : undefined; } catch { body = undefined; }
  }
  return { response, status: response.status, contentType, text, body };
}

export async function mcpRaw(ctx, method, params, { id = 1, token = TOKEN, headers = {} } = {}) {
  const response = await ctx.request("/mcp", {
    method: "POST",
    token,
    headers: { accept: "application/json, text/event-stream", ...headers },
    body: { jsonrpc: "2.0", id, method, params },
  });
  return parseMcpResponse(response);
}

const TEST_PROVIDER_MANIFEST = {
  version: "1.0.0",
  entry: "index.js",
  source: "test fixture",
  providerReference: "hand-written CustomProvider for edge access tests",
  license: "MIT",
};

function rawTestProviderSource({ service, displayName, description, credential }) {
  const action = credential
    ? {
      id: `${service}.whoami`,
      service,
      name: "whoami",
      description: "Report whether an API key credential was resolved, echoing a message.",
      operationType: "read",
      requiredScopes: [],
      providerPermissions: [],
      inputSchema: {
        type: "object",
        properties: { message: { type: "string", minLength: 1, description: "Message to echo." } },
        required: ["message"],
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: { hasKey: { type: "boolean" }, message: { type: "string" } },
        required: ["hasKey", "message"],
        additionalProperties: false,
      },
    }
    : {
      id: `${service}.echo`,
      service,
      name: "echo",
      description: "Echo an object back unchanged.",
      operationType: "read",
      requiredScopes: [],
      providerPermissions: [],
      inputSchema: {
        type: "object",
        properties: {
          message: { type: "string", minLength: 1, description: "Message to echo." },
          count: { type: "integer", minimum: 0, description: "Optional counter." },
        },
        required: ["message"],
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: {
          echo: {
            type: "object",
            properties: { message: { type: "string" }, count: { type: "integer" } },
            required: ["message"],
            additionalProperties: false,
          },
        },
        required: ["echo"],
        additionalProperties: false,
      },
    };
  const auth = credential
    ? [{ type: "api_key", label: "API Key", description: "Probe credential for edge access tests." }]
    : [{ type: "no_auth" }];
  const definition = `{
    service: ${JSON.stringify(service)},
    displayName: ${JSON.stringify(displayName)},
    description: ${JSON.stringify(description)},
    categories: ["Test"],
    authTypes: ${JSON.stringify(credential ? ["api_key"] : ["no_auth"])},
    auth: ${JSON.stringify(auth, null, 2)},
    actions: [action],
  }`;
  const load = credential
    ? `import { defineApiKeyProviderExecutors } from "@oomol-lab/open-connector/provider";
const action = ${JSON.stringify(action, null, 2)};
export const provider = {
  definition: ${definition},
  load: async () => ({
    executors: defineApiKeyProviderExecutors(${JSON.stringify(service)}, {
      whoami(input, context) {
        return { hasKey: Boolean(context.apiKey), message: input.message };
      },
    }),
  }),
};
`
    : `const action = ${JSON.stringify(action, null, 2)};
export const provider = {
  definition: ${definition},
  load: async () => ({
    executors: {
      ${JSON.stringify(action.id)}: async (input) => ({ ok: true, output: { echo: input } }),
    },
  }),
};
`;
  return {
    "connector.json": `${JSON.stringify({
      service,
      displayName,
      ...TEST_PROVIDER_MANIFEST,
    }, null, 2)}\n`,
    "index.js": load,
  };
}

export const ECHO_PROVIDER = { service: "echo_probe", displayName: "Echo Probe" };
export const CREDENTIAL_PROVIDER = { service: "probe_cred", displayName: "Probe Cred" };

export function testProviderPackageFiles(kind) {
  if (kind === "echo") {
    return rawTestProviderSource({
      service: ECHO_PROVIDER.service,
      displayName: ECHO_PROVIDER.displayName,
      description: "Local no-auth echo provider used by edge access tests.",
      credential: false,
    });
  }
  if (kind === "credential") {
    return rawTestProviderSource({
      service: CREDENTIAL_PROVIDER.service,
      displayName: CREDENTIAL_PROVIDER.displayName,
      description: "Local API-key provider used by edge access tests.",
      credential: true,
    });
  }
  throw new Error(`Unknown test provider: ${kind}`);
}

export async function installTestProvider(ctx, kind) {
  const files = testProviderPackageFiles(kind);
  const directory = await mkdtemp(join(tmpdir(), "any-connectors-provider-"));
  try {
    for (const [name, content] of Object.entries(files)) {
      const target = join(directory, name);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content);
    }
    const response = await ctx.request("/api/packages/install", { method: "POST", body: { path: directory } });
    if (!response.ok) throw new Error(`install test provider failed: ${response.status} ${await response.text()}`);
    return await response.json();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function installBundled(app, request, service) {
  const response = await request("/api/packages/install", { method: "POST", body: { service } });
  if (!response.ok) throw new Error(`install failed: ${response.status} ${await response.text()}`);
  return response.json();
}

export async function installPath(app, request, path) {
  const response = await request("/api/packages/install", { method: "POST", body: { path: resolve(path) } });
  if (!response.ok) throw new Error(`install failed: ${response.status} ${await response.text()}`);
  return response.json();
}

export async function adminJson(app, path, options = {}) {
  return app.runtime.json(path, options);
}

export function lanAddress() {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal && !address.address.startsWith("169.254.")) return address.address;
    }
  }
  return undefined;
}

export async function saveConnection(request, service, body) {
  return request(`/api/connectors/${service}/connection`, { method: "PUT", body });
}

/** List regular files under a directory as sorted `/`-joined relative paths; symlinks are not followed or listed. */
export async function listFilesRecursive(directory, prefix = "") {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await listFilesRecursive(join(directory, entry.name), relativePath));
    else if (entry.isFile()) files.push(relativePath);
  }
  return files.sort();
}

export function zipBuffer(files) {
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([name, content]) => [name, strToU8(content)]))));
}

export async function installZipFiles(ctx, files) {
  const form = new FormData();
  form.append("file", new File([zipBuffer(files)], "package.zip", { type: "application/zip" }));
  return ctx.json("/api/packages/install", { method: "POST", body: form });
}

export async function installZipBuffer(ctx, buffer, name = "package.zip") {
  const form = new FormData();
  form.append("file", new File([buffer], name, { type: "application/zip" }));
  return ctx.json("/api/packages/install", { method: "POST", body: form });
}

export { readFile, writeFile, mkdir, rm, join, resolve };
