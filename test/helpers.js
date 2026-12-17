import { mkdtemp, rm, readFile, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { networkInterfaces } from "node:os";
import { createApp } from "../src/app.js";

export const TOKEN = "test-runtime-token-0123456789";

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
  const request = async (path, { method = "GET", body, token = TOKEN, headers = {} } = {}) => {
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
  const cleanup = async () => {
    await app.close();
    await rm(dataDir, { recursive: true, force: true });
  };
  return { app, config, dataDir, request, json, cleanup };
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

export { readFile, writeFile, mkdir, rm, join, resolve };
