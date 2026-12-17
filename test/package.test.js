import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeApp } from "./helpers.js";

async function bundledPackage() {
  const directory = await mkdtemp(join(tmpdir(), "any-connectors-bundled-"));
  await mkdir(join(directory, "node_modules", "bundled-dep"), { recursive: true });
  await writeFile(join(directory, "connector.json"), JSON.stringify({
    service: "bundled_test",
    displayName: "Bundled test",
    version: "1.0.0",
    entry: "index.js",
    source: "test fixture",
    providerReference: "hand-written CustomProvider with a bundled dependency",
    license: "MIT",
  }, null, 2));
  await writeFile(join(directory, "node_modules", "bundled-dep", "package.json"), JSON.stringify({
    name: "bundled-dep", type: "module", exports: "./index.js",
  }));
  await writeFile(join(directory, "node_modules", "bundled-dep", "index.js"), "export const marker = 'bundled-dependency-present';\n");
  await writeFile(join(directory, "index.js"), `
import { marker } from "bundled-dep";
const action = {
  id: "bundled_test.echo",
  service: "bundled_test",
  name: "echo",
  description: "Return a marker read from the package's bundled dependency.",
  operationType: "read",
  requiredScopes: [],
  providerPermissions: [],
  inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false },
  outputSchema: { type: "object", properties: { marker: { type: "string" }, text: { type: "string" } }, required: ["marker", "text"] },
};
export const provider = {
  definition: {
    service: "bundled_test",
    displayName: "Bundled test",
    categories: ["Test"],
    authTypes: ["no_auth"],
    auth: [{ type: "no_auth" }],
    actions: [action],
  },
  load: async () => ({
    executors: {
      "bundled_test.echo": async (input) => ({ ok: true, output: { marker, text: input.text } }),
    },
  }),
};
`);
  return directory;
}

test("Provider 包自带 node_modules 在安装、备份、恢复后仍可用", async () => {
  const source = await bundledPackage();
  const ctx = await makeApp();
  try {
    const installed = await ctx.request("/api/packages/install", { method: "POST", body: { path: source } });
    assert.equal(installed.status, 200, await installed.text());
    const first = await ctx.json("/v1/actions/bundled_test.echo", { method: "POST", body: { input: { text: "before" } } });
    assert.equal(first.response.status, 200, JSON.stringify(first.data));
    assert.equal(first.data.data.marker, "bundled-dependency-present");
    assert.equal(first.data.data.text, "before");

    const backup = await ctx.request("/api/backup", { method: "POST" });
    assert.equal(backup.status, 200);
    const buffer = Buffer.from(await backup.arrayBuffer());
    await ctx.request("/api/packages/bundled_test", { method: "DELETE" });
    const form = new FormData();
    form.append("file", new File([buffer], "backup.zip", { type: "application/zip" }));
    const restored = await ctx.json("/api/restore", { method: "POST", body: form });
    assert.equal(restored.response.status, 200, JSON.stringify(restored.data));
    const second = await ctx.json("/v1/actions/bundled_test.echo", { method: "POST", body: { input: { text: "after" } } });
    assert.equal(second.response.status, 200, JSON.stringify(second.data));
    assert.equal(second.data.data.marker, "bundled-dependency-present");
    assert.equal(second.data.data.text, "after");
  } finally {
    await rm(source, { recursive: true, force: true });
    await ctx.cleanup();
  }
});
