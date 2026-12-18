import test from "node:test";
import assert from "node:assert/strict";
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { strToU8, zipSync } from "fflate";
import { adminJson, makeApp } from "./helpers.js";

const VENDOR = "vendor/open-connector";

function rawProviderSource({ service, marker, credential }) {
  const action = {
    id: `${service}.echo`,
    service,
    name: "echo",
    description: "Return a marker and the given text.",
    operationType: "read",
    requiredScopes: [],
    providerPermissions: [],
    inputSchema: { type: "object", properties: { text: { type: "string" } }, required: [], additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: { marker: { type: "string" }, text: { type: "string" } },
      required: ["marker", "text"],
      additionalProperties: false,
    },
  };
  const definition = {
    service,
    displayName: `Test ${service}`,
    description: "Package manager test provider.",
    categories: ["Test"],
    authTypes: credential ? ["custom_credential"] : ["no_auth"],
    auth: credential
      ? [{
        type: "custom_credential",
        label: "Test token",
        description: "Test credential.",
        fields: [{
          key: "token", label: "Token", inputType: "password", required: true, secret: true,
          description: "Test token.",
        }],
      }]
      : [{ type: "no_auth" }],
    actions: [action],
  };
  return `
const action = ${JSON.stringify(action, null, 2)};
const executors = {
  ${JSON.stringify(`${service}.echo`)}: async (input) => ({
    ok: true,
    output: { marker: ${JSON.stringify(marker)}, text: input?.text ?? "" },
  }),
};
export const provider = {
  definition: ${JSON.stringify(definition, null, 2)},
  load: async () => ({
    executors,
    ${credential ? "credentialValidators: { customCredential: async () => ({}) }," : ""}
  }),
};
`;
}

function rawPackageFiles({
  service, version = "1.0.0", marker = "v1", credential = false, manifest = {},
} = {}) {
  const manifestJson = {
    service,
    displayName: `Test ${service}`,
    version,
    entry: "index.js",
    source: "test fixture",
    providerReference: "hand-written CustomProvider for package manager tests",
    license: "MIT",
    ...(credential ? { credentialValidation: true } : {}),
    ...manifest,
  };
  return {
    "connector.json": `${JSON.stringify(manifestJson, null, 2)}\n`,
    "index.js": rawProviderSource({ service, marker, credential }),
  };
}

function builtinPackageFiles({ service, builtinService, extra = {} }) {
  const manifest = {
    service,
    displayName: `Test ${service}`,
    version: "1.0.0",
    builtinService,
    source: "test fixture",
    providerReference: "test builtin package",
    license: "MIT",
    ...extra,
  };
  return { "connector.json": `${JSON.stringify(manifest, null, 2)}\n` };
}

function vendorApiPackageFiles({ service, marker = "vendored", version = "1.0.0" }) {
  const action = {
    id: `${service}.echo`,
    service,
    name: "echo",
    description: "Return a marker and the resolved Provider API URL.",
    operationType: "read",
    requiredScopes: [],
    providerPermissions: [],
    inputSchema: { type: "object", properties: { text: { type: "string" } }, required: [], additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: { marker: { type: "string" }, text: { type: "string" }, providerApiUrl: { type: "string" } },
      required: ["marker", "text", "providerApiUrl"],
      additionalProperties: false,
    },
  };
  const definition = {
    service,
    displayName: "Vendored API test",
    description: "Uses the vendored @oomol-lab/open-connector/provider module.",
    categories: ["Test"],
    authTypes: ["no_auth"],
    auth: [{ type: "no_auth" }],
    actions: [action],
  };
  const manifest = {
    service,
    displayName: "Vendored API test",
    version,
    entry: "index.js",
    source: "test fixture",
    providerReference: "hand-written CustomProvider importing @oomol-lab/open-connector/provider",
    license: "MIT",
  };
  return {
    "connector.json": `${JSON.stringify(manifest, null, 2)}\n`,
    "index.js": `
import { defineProviderAction, defineProviderExecutors, s } from "@oomol-lab/open-connector/provider";
const providerApiUrl = import.meta.resolve("@oomol-lab/open-connector/provider");
const service = ${JSON.stringify(service)};
const action = ${JSON.stringify(action, null, 2)};
export const provider = {
  definition: ${JSON.stringify(definition, null, 2)},
  load: async () => ({
    executors: defineProviderExecutors({
      service,
      handlers: {
        echo: async (input) => ({ marker: ${JSON.stringify(marker)}, text: input?.text ?? "", providerApiUrl }),
      },
      createContext: async () => ({}),
    }),
  }),
};
`,
  };
}

async function writeFiles(directory, files) {
  for (const [name, content] of Object.entries(files)) {
    const target = join(directory, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }
}

async function withTempDirs(fn) {
  const dirs = [];
  try {
    return await fn(async (files = {}) => {
      const directory = await mkdtemp(join(tmpdir(), "any-connectors-pkg-"));
      dirs.push(directory);
      await writeFiles(directory, files);
      return directory;
    });
  } finally {
    await Promise.all(dirs.map((directory) => rm(directory, { recursive: true, force: true })));
  }
}

function zipBuffer(files) {
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([name, content]) => [name, strToU8(content)]))));
}

async function installZipFiles(ctx, files) {
  const form = new FormData();
  form.append("file", new File([zipBuffer(files)], "package.zip", { type: "application/zip" }));
  return ctx.json("/api/packages/install", { method: "POST", body: form });
}

async function installZipBuffer(ctx, buffer, name = "package.zip") {
  const form = new FormData();
  form.append("file", new File([buffer], name, { type: "application/zip" }));
  return ctx.json("/api/packages/install", { method: "POST", body: form });
}

async function executeEcho(ctx, service, text = "hello") {
  return ctx.json(`/v1/actions/${service}.echo`, { method: "POST", body: { input: { text } } });
}

async function installedPackages(ctx) {
  const packages = await ctx.json("/api/packages");
  assert.equal(packages.response.status, 200, JSON.stringify(packages.data));
  return packages.data;
}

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
    const bundledModules = await lstat(join(ctx.dataDir, "packages", "bundled_test", "node_modules"));
    assert.equal(bundledModules.isSymbolicLink(), false, "包自带 node_modules 不应被替换为宿主符号链接");
    assert.equal(bundledModules.isDirectory(), true);
    const first = await ctx.json("/v1/actions/bundled_test.echo", { method: "POST", body: { input: { text: "before" } } });
    assert.equal(first.response.status, 200, JSON.stringify(first.data));
    assert.equal(first.data.data.marker, "bundled-dependency-present");
    assert.equal(first.data.data.text, "before");

    // Disabling and re-enabling the package rebuilds the runtime without touching its bundled dependencies.
    assert.equal((await ctx.json("/api/packages/bundled_test/disable", { method: "POST", body: {} })).response.status, 200);
    assert.equal((await ctx.json("/v1/actions/bundled_test.echo", { method: "POST", body: { input: { text: "blocked" } } })).response.status, 404);
    assert.equal((await ctx.json("/api/packages/bundled_test/enable", { method: "POST", body: {} })).response.status, 200);
    const reenabled = await ctx.json("/v1/actions/bundled_test.echo", { method: "POST", body: { input: { text: "reenabled" } } });
    assert.equal(reenabled.response.status, 200, JSON.stringify(reenabled.data));
    assert.equal(reenabled.data.data.marker, "bundled-dependency-present");
    assert.equal((await lstat(join(ctx.dataDir, "packages", "bundled_test", "node_modules"))).isSymbolicLink(), false);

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

test("内置可选包：安装、元数据可见，启停与卸载即时重建 runtime", async () => {
  const ctx = await makeApp();
  try {
    const expected = {
      github: { actions: 147, credentialValidation: true },
      hackernews: { actions: 14, credentialValidation: false },
      wecom_bot: { actions: 54, credentialValidation: true },
      wecom_mcp: { actions: 2, credentialValidation: true },
    };
    const checksums = new Map();
    for (const [service, facts] of Object.entries(expected)) {
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { service } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));
      assert.equal(installed.data.service, service);
      assert.equal(installed.data.enabled, true);
      assert.equal(installed.data.version, "1.0.0");
      assert.match(installed.data.checksum, /^[0-9a-f]{64}$/);
      assert.ok(installed.data.source, "包来源应可见");
      assert.ok(installed.data.providerReference, "providerReference 应可见");
      assert.ok(installed.data.installedAt, "安装时间应可见");
      checksums.set(service, installed.data.checksum);

      const metadataPath = join(ctx.dataDir, "packages", service, ".installed.json");
      const metadata = JSON.parse(await readFile(metadataPath, "utf8"));
      assert.equal(metadata.enabled, true);
      assert.equal(metadata.checksum, installed.data.checksum);
      assert.ok(metadata.installedAt);
      assert.equal(metadata.source, installed.data.source);
      assert.equal((await stat(metadataPath)).mode & 0o777, 0o600);
    }

    const listed = await installedPackages(ctx);
    assert.deepEqual(listed.installed.map((entry) => entry.service).sort(), Object.keys(expected).sort());
    assert.equal(listed.installed.every((entry) => entry.enabled && /^[0-9a-f]{64}$/.test(entry.checksum)), true);
    assert.deepEqual(listed.available.map((entry) => entry.service).sort(), ["github", "hackernews", "wecom_bot", "wecom_mcp", "zentao"]);

    for (const [service, facts] of Object.entries(expected)) {
      const detail = await ctx.json(`/api/connectors/${service}`);
      assert.equal(detail.response.status, 200, `${service}: ${JSON.stringify(detail.data)}`);
      assert.equal(detail.data.actionCount, facts.actions);
      assert.equal(detail.data.credentialValidation, facts.credentialValidation);
      assert.equal(detail.data.package.checksum, checksums.get(service));
      assert.equal(detail.data.package.version, "1.0.0");
      assert.ok(detail.data.homepageUrl, `${service} 官网应可见`);
      if (service === "wecom_bot" || service === "wecom_mcp") {
        assert.match(detail.data.help.docsUrl, /^https:\/\//);
      }
    }
    const connectors = await ctx.json("/api/connectors");
    assert.equal(connectors.data.connectors.length, 4);

    // Reinstalling the same built-in package is an update with a deterministic checksum.
    const reinstalled = await ctx.json("/api/packages/install", { method: "POST", body: { service: "hackernews" } });
    assert.equal(reinstalled.response.status, 200, JSON.stringify(reinstalled.data));
    assert.equal(reinstalled.data.checksum, checksums.get("hackernews"));

    // Disable: package files and connection metadata remain, runtime drops its actions immediately.
    const disabled = await ctx.json("/api/packages/hackernews/disable", { method: "POST", body: {} });
    assert.equal(disabled.response.status, 200, JSON.stringify(disabled.data));
    assert.equal(disabled.data.enabled, false);
    const disabledDetail = await ctx.json("/api/connectors/hackernews");
    assert.equal(disabledDetail.response.status, 200, JSON.stringify(disabledDetail.data));
    assert.equal(disabledDetail.data.disabledPackage, true);
    assert.equal(disabledDetail.data.package.enabled, false);
    const blocked = await ctx.json("/v1/actions/hackernews.get_item", { method: "POST", body: { input: { id: 1 } } });
    assert.equal(blocked.response.status, 404);
    assert.equal(blocked.data.errorCode, "unknown_action");
    assert.equal((await readdir(join(ctx.dataDir, "packages", "hackernews"))).includes("connector.json"), true);
    assert.equal((await installedPackages(ctx)).installed.find((entry) => entry.service === "hackernews").enabled, false);

    // Enable: actions are available again without reinstall.
    const enabled = await ctx.json("/api/packages/hackernews/enable", { method: "POST", body: {} });
    assert.equal(enabled.response.status, 200, JSON.stringify(enabled.data));
    assert.equal(enabled.data.enabled, true);
    const restoredDetail = await ctx.json("/api/connectors/hackernews");
    assert.equal(restoredDetail.data.actionCount, 14);
    assert.equal(restoredDetail.data.disabledPackage, undefined);
    const search = await ctx.json("/v1/actions/search?service=hackernews&query=item");
    assert.equal(search.response.status, 200);
    assert.equal(search.data.data.some((action) => action.id.startsWith("hackernews.")), true);

    // Uninstall: package directory and actions are removed.
    const removed = await ctx.json("/api/packages/hackernews", { method: "DELETE" });
    assert.equal(removed.response.status, 200, JSON.stringify(removed.data));
    assert.equal(removed.data.removed, true);
    await assert.rejects(() => stat(join(ctx.dataDir, "packages", "hackernews")));
    assert.equal((await installedPackages(ctx)).installed.some((entry) => entry.service === "hackernews"), false);
    const afterRemoval = await ctx.json("/v1/actions/hackernews.get_item", { method: "POST", body: { input: { id: 1 } } });
    assert.equal(afterRemoval.response.status, 404);
    assert.equal((await ctx.json("/api/connectors")).data.connectors.length, 3);

    // Missing built-in selection is reported as not found by the bundled-package request path.
    const unknownBuiltin = await ctx.json("/api/packages/install", { method: "POST", body: { service: "slack" } });
    assert.equal(unknownBuiltin.response.status, 404);
    assert.equal(unknownBuiltin.data.error.code, "package_not_found");
  } finally {
    await ctx.cleanup();
  }
});

test("非 KEEP 内置 Provider 与不一致的 builtinService 不可安装", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const slack = await make(builtinPackageFiles({ service: "slack", builtinService: "slack" }));
      const rejected = await ctx.json("/api/packages/install", { method: "POST", body: { path: slack } });
      assert.equal(rejected.response.status, 400, JSON.stringify(rejected.data));
      assert.equal(rejected.data.error.code, "unknown_bundled_provider");
      assert.match(rejected.data.error.message, /slack/);

      const zentaoBuiltin = await make(builtinPackageFiles({ service: "zentao", builtinService: "zentao" }));
      const rejectedZentao = await ctx.json("/api/packages/install", { method: "POST", body: { path: zentaoBuiltin } });
      assert.equal(rejectedZentao.response.status, 400, JSON.stringify(rejectedZentao.data));
      assert.equal(rejectedZentao.data.error.code, "unknown_bundled_provider");

      const mismatch = await make(builtinPackageFiles({ service: "github_alias", builtinService: "github" }));
      const rejectedMismatch = await ctx.json("/api/packages/install", { method: "POST", body: { path: mismatch } });
      assert.equal(rejectedMismatch.response.status, 400, JSON.stringify(rejectedMismatch.data));
      assert.equal(rejectedMismatch.data.error.code, "invalid_package");

      const both = await make(builtinPackageFiles({ service: "github", builtinService: "github", extra: { entry: "index.js" } }));
      const rejectedBoth = await ctx.json("/api/packages/install", { method: "POST", body: { path: both } });
      assert.equal(rejectedBoth.response.status, 400, JSON.stringify(rejectedBoth.data));
      assert.equal(rejectedBoth.data.error.code, "invalid_package");
    });
    const packages = await installedPackages(ctx);
    assert.equal(packages.installed.length, 0);
    assert.equal((await ctx.json("/api/connectors")).data.connectors.length, 0);
  } finally {
    await ctx.cleanup();
  }
});

test("本机目录安装：相对/绝对路径、清单校验与入口逃逸拒绝", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const relativePackage = await make(rawPackageFiles({ service: "dir_relative_test", marker: "relative" }));
      const relativePath = relative(process.cwd(), relativePackage);
      const installedRelative = await ctx.json("/api/packages/install", { method: "POST", body: { path: relativePath } });
      assert.equal(installedRelative.response.status, 200, JSON.stringify(installedRelative.data));
      assert.equal(installedRelative.data.service, "dir_relative_test");
      const first = await executeEcho(ctx, "dir_relative_test");
      assert.equal(first.response.status, 200, JSON.stringify(first.data));
      assert.equal(first.data.data.marker, "relative");

      const absolutePackage = await make(rawPackageFiles({ service: "dir_absolute_test", marker: "absolute" }));
      const installedAbsolute = await ctx.json("/api/packages/install", { method: "POST", body: { path: absolutePackage } });
      assert.equal(installedAbsolute.response.status, 200, JSON.stringify(installedAbsolute.data));
      const second = await executeEcho(ctx, "dir_absolute_test");
      assert.equal(second.data.data.marker, "absolute");

      const empty = await make({});
      const missingManifest = await ctx.json("/api/packages/install", { method: "POST", body: { path: empty } });
      assert.equal(missingManifest.response.status, 400);
      assert.equal(missingManifest.data.error.code, "invalid_package");

      const invalidJson = await make({ "connector.json": "{not-json" });
      const badJson = await ctx.json("/api/packages/install", { method: "POST", body: { path: invalidJson } });
      assert.equal(badJson.response.status, 400);
      assert.equal(badJson.data.error.code, "invalid_package");

      const missingReference = await make(rawPackageFiles({ service: "missing_ref_test", manifest: { providerReference: "" } }));
      const badReference = await ctx.json("/api/packages/install", { method: "POST", body: { path: missingReference } });
      assert.equal(badReference.response.status, 400);
      assert.equal(badReference.data.error.code, "invalid_package");

      const badService = await make(rawPackageFiles({ service: "Bad Service", manifest: {} }));
      const badServiceResult = await ctx.json("/api/packages/install", { method: "POST", body: { path: badService } });
      assert.equal(badServiceResult.response.status, 400);
      assert.equal(badServiceResult.data.error.code, "invalid_package");

      const escaping = await make(rawPackageFiles({ service: "escape_test", manifest: { entry: "../outside.js" } }));
      const escaped = await ctx.json("/api/packages/install", { method: "POST", body: { path: escaping } });
      assert.equal(escaped.response.status, 400);
      assert.equal(escaped.data.error.code, "invalid_package");

      const missingEntry = await make(rawPackageFiles({ service: "missing_entry_test", manifest: { entry: "missing.js" } }));
      const noEntry = await ctx.json("/api/packages/install", { method: "POST", body: { path: missingEntry } });
      assert.equal(noEntry.response.status, 400);
      assert.equal(noEntry.data.error.code, "invalid_package");

      const target = await make(rawPackageFiles({ service: "symlink_escape_test", marker: "outside" }));
      const linked = await make(rawPackageFiles({ service: "symlink_escape_test", marker: "inside", manifest: { entry: "entry.js" } }));
      await symlink(join(target, "index.js"), join(linked, "entry.js"));
      const escapedSymlink = await ctx.json("/api/packages/install", { method: "POST", body: { path: linked } });
      assert.equal(escapedSymlink.response.status, 400, JSON.stringify(escapedSymlink.data));
      assert.equal(escapedSymlink.data.error.code, "invalid_package");
    });

    const packages = await installedPackages(ctx);
    assert.deepEqual(packages.installed.map((entry) => entry.service).sort(), ["dir_absolute_test", "dir_relative_test"]);
    const leftovers = (await readdir(join(ctx.dataDir, "packages"))).filter((name) => name.startsWith(".install-"));
    assert.deepEqual(leftovers, []);
  } finally {
    await ctx.cleanup();
  }
});

test("zip 安装：根目录与唯一顶层目录可用，不安全路径与非法 zip 被拒绝", async () => {
  const ctx = await makeApp();
  try {
    const root = await installZipFiles(ctx, rawPackageFiles({ service: "zip_root_test", marker: "zip-root" }));
    assert.equal(root.response.status, 200, JSON.stringify(root.data));
    assert.equal(root.data.service, "zip_root_test");
    const rootResult = await executeEcho(ctx, "zip_root_test");
    assert.equal(rootResult.response.status, 200, JSON.stringify(rootResult.data));
    assert.equal(rootResult.data.data.marker, "zip-root");

    const nestedFiles = rawPackageFiles({ service: "zip_nested_test", marker: "zip-nested" });
    const wrapped = Object.fromEntries(Object.entries(nestedFiles).map(([name, content]) => [`bundle/${name}`, content]));
    const nested = await installZipFiles(ctx, wrapped);
    assert.equal(nested.response.status, 200, JSON.stringify(nested.data));
    const nestedResult = await executeEcho(ctx, "zip_nested_test");
    assert.equal(nestedResult.data.data.marker, "zip-nested");

    const unsafeCases = [
      ["absolute path", { "/tmp/evil.js": "x", "connector.json": "{}" }],
      ["parent path", { "../evil.js": "x", "connector.json": "{}" }],
      ["nested parent path", { "bundle/../evil.js": "x", "bundle/connector.json": "{}" }],
      ["windows drive path", { "C:/evil.js": "x", "connector.json": "{}" }],
      ["backslash path", { "bundle\\evil.js": "x", "bundle\\connector.json": "{}" }],
    ];
    for (const [label, files] of unsafeCases) {
      const result = await installZipFiles(ctx, files);
      assert.equal(result.response.status, 400, `${label}: ${JSON.stringify(result.data)}`);
      assert.equal(result.data.error.code, "unsafe_zip", label);
    }

    const invalidZip = await installZipBuffer(ctx, Buffer.from("this is not a zip archive"));
    assert.equal(invalidZip.response.status, 400);
    assert.equal(invalidZip.data.error.code, "invalid_zip");

    const noManifest = await installZipFiles(ctx, { "index.js": "export {};", "readme.txt": "hi" });
    assert.equal(noManifest.response.status, 400);
    assert.equal(noManifest.data.error.code, "invalid_package");

    const ambiguous = await installZipFiles(ctx, {
      "a/connector.json": rawPackageFiles({ service: "zip_a_test" })["connector.json"],
      "a/index.js": rawPackageFiles({ service: "zip_a_test" })["index.js"],
      "b/connector.json": rawPackageFiles({ service: "zip_b_test" })["connector.json"],
      "b/index.js": rawPackageFiles({ service: "zip_b_test" })["index.js"],
    });
    assert.equal(ambiguous.response.status, 400);
    assert.equal(ambiguous.data.error.code, "invalid_package");

    const deep = rawPackageFiles({ service: "zip_deep_test" });
    const deepFiles = Object.fromEntries(Object.entries(deep).map(([name, content]) => [`bundle/inner/${name}`, content]));
    const nestedTooDeep = await installZipFiles(ctx, deepFiles);
    assert.equal(nestedTooDeep.response.status, 400);
    assert.equal(nestedTooDeep.data.error.code, "invalid_package");

    const packages = await installedPackages(ctx);
    assert.deepEqual(packages.installed.map((entry) => entry.service).sort(), ["zip_nested_test", "zip_root_test"]);
    const leftovers = (await readdir(join(ctx.dataDir, "packages"))).filter((name) => name.startsWith(".install-"));
    assert.deepEqual(leftovers, []);
  } finally {
    await ctx.cleanup();
  }
});

test("重复安装即更新：版本、校验和、旧文件与动作即时切换", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const v1 = await make(rawPackageFiles({
        service: "update_test", version: "1.0.0", marker: "v1", manifest: { source: "test fixture v1" },
      }));
      await writeFile(join(v1, "stale.txt"), "stale-file\n");
      const first = await ctx.json("/api/packages/install", { method: "POST", body: { path: v1 } });
      assert.equal(first.response.status, 200, JSON.stringify(first.data));
      assert.equal(first.data.version, "1.0.0");
      const firstChecksum = first.data.checksum;
      assert.equal((await executeEcho(ctx, "update_test")).data.data.marker, "v1");
      assert.equal((await readdir(join(ctx.dataDir, "packages", "update_test"))).includes("stale.txt"), true);

      const v2 = await make(rawPackageFiles({
        service: "update_test", version: "2.0.0", marker: "v2", manifest: { source: "test fixture v2" },
      }));
      const second = await ctx.json("/api/packages/install", { method: "POST", body: { path: v2 } });
      assert.equal(second.response.status, 200, JSON.stringify(second.data));
      assert.equal(second.data.version, "2.0.0");
      assert.equal(second.data.source, "test fixture v2");
      assert.notEqual(second.data.checksum, firstChecksum);
      const installedDirectory = join(ctx.dataDir, "packages", "update_test");
      assert.equal((await readdir(installedDirectory)).includes("stale.txt"), false, "更新后旧包文件应被替换");
      const afterUpdate = await executeEcho(ctx, "update_test", "new");
      assert.equal(afterUpdate.response.status, 200, JSON.stringify(afterUpdate.data));
      assert.equal(afterUpdate.data.data.marker, "v2");
      assert.equal(afterUpdate.data.data.text, "new");

      // Reinstalling identical content is deterministic and still keeps a single installed entry.
      const third = await ctx.json("/api/packages/install", { method: "POST", body: { path: v2 } });
      assert.equal(third.response.status, 200, JSON.stringify(third.data));
      assert.equal(third.data.checksum, second.data.checksum);
      const packages = await installedPackages(ctx);
      assert.equal(packages.installed.filter((entry) => entry.service === "update_test").length, 1);
      assert.equal(packages.installed.find((entry) => entry.service === "update_test").version, "2.0.0");
      const metadata = JSON.parse(await readFile(join(installedDirectory, ".installed.json"), "utf8"));
      assert.equal(metadata.source, "test fixture v2");
      assert.equal(metadata.checksum, second.data.checksum);
    });
    const leftovers = (await readdir(join(ctx.dataDir, "packages"))).filter((name) => name.startsWith(".install-"));
    assert.deepEqual(leftovers, []);
  } finally {
    await ctx.cleanup();
  }
});

test("启停与卸载：runtime 即时生效，卸载删除包与本地连接", async () => {
  const ctx = await makeApp();
  const secret = "package-manager-test-secret";
  try {
    await withTempDirs(async (make) => {
      const source = await make(rawPackageFiles({ service: "state_test", credential: true, marker: "state" }));
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));
      assert.equal(installed.data.credentialValidation, true);

      const saved = await ctx.json("/api/connectors/state_test/connection", {
        method: "PUT", body: { authType: "custom_credential", values: { token: secret } },
      });
      assert.equal(saved.response.status, 200, JSON.stringify(saved.data));
      assert.equal(JSON.stringify(saved.data).includes(secret), false);
      assert.equal((await executeEcho(ctx, "state_test")).data.data.marker, "state");

      // Disable: actions unavailable immediately; package files and connection remain.
      const disabled = await ctx.json("/api/packages/state_test/disable", { method: "POST", body: {} });
      assert.equal(disabled.response.status, 200, JSON.stringify(disabled.data));
      const blocked = await executeEcho(ctx, "state_test");
      assert.equal(blocked.response.status, 404);
      assert.equal(blocked.data.errorCode, "unknown_action");
      assert.equal((await readdir(join(ctx.dataDir, "packages", "state_test"))).includes("connector.json"), true);

      // Enable: actions and the preserved connection return immediately without reinstalling.
      const enabled = await ctx.json("/api/packages/state_test/enable", { method: "POST", body: {} });
      assert.equal(enabled.response.status, 200, JSON.stringify(enabled.data));
      const resumed = await executeEcho(ctx, "state_test");
      assert.equal(resumed.response.status, 200, JSON.stringify(resumed.data));
      assert.equal(resumed.data.data.marker, "state");
      assert.equal((await adminJson(ctx.app, "/api/connections")).some((entry) => entry.service === "state_test"), true);

      // Uninstall: package directory, actions and the local connection are removed.
      const removed = await ctx.json("/api/packages/state_test", { method: "DELETE" });
      assert.equal(removed.response.status, 200, JSON.stringify(removed.data));
      assert.equal(removed.data.removed, true);
      await assert.rejects(() => stat(join(ctx.dataDir, "packages", "state_test")));
      assert.equal((await installedPackages(ctx)).installed.some((entry) => entry.service === "state_test"), false);
      assert.equal((await adminJson(ctx.app, "/api/connections")).some((entry) => entry.service === "state_test"), false);
      const gone = await executeEcho(ctx, "state_test");
      assert.equal(gone.response.status, 404);
      const detail = await ctx.json("/api/connectors/state_test");
      assert.equal(detail.response.status, 404);
      const logs = await ctx.json("/api/logs");
      assert.equal(JSON.stringify(logs.data).includes(secret), false);
    });
  } finally {
    await ctx.cleanup();
  }
});

test("未自带依赖时链接宿主 node_modules，Provider 解析到 vendored API", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const source = await make(vendorApiPackageFiles({ service: "vendor_api_test", marker: "vendored-v1" }));
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));

      const packageDir = join(ctx.dataDir, "packages", "vendor_api_test");
      const nodeModules = join(packageDir, "node_modules");
      const link = await lstat(nodeModules);
      assert.equal(link.isSymbolicLink(), true, "未自带依赖的包应创建指向宿主 node_modules 的符号链接");
      assert.equal(await realpath(nodeModules), await realpath(join(process.cwd(), "node_modules")));
      assert.equal(
        await realpath(join(nodeModules, "@oomol-lab", "open-connector")),
        await realpath(VENDOR),
        "包内 @oomol-lab/open-connector 应解析到 vendored runtime",
      );

      const executed = await executeEcho(ctx, "vendor_api_test", "vendor");
      assert.equal(executed.response.status, 200, JSON.stringify(executed.data));
      assert.equal(executed.data.data.marker, "vendored-v1");
      assert.equal(executed.data.data.text, "vendor");
      const resolvedApi = await realpath(fileURLToPath(executed.data.data.providerApiUrl));
      assert.equal(resolvedApi, await realpath(join(VENDOR, "src", "provider.js")));

      // Updating keeps the dependency link and routes to the new package files.
      const updated = await make(vendorApiPackageFiles({ service: "vendor_api_test", marker: "vendored-v2", version: "2.0.0" }));
      const reinstalled = await ctx.json("/api/packages/install", { method: "POST", body: { path: updated } });
      assert.equal(reinstalled.response.status, 200, JSON.stringify(reinstalled.data));
      const updatedExecuted = await executeEcho(ctx, "vendor_api_test", "again");
      assert.equal(updatedExecuted.response.status, 200, JSON.stringify(updatedExecuted.data));
      assert.equal(updatedExecuted.data.data.marker, "vendored-v2");
      assert.equal(await realpath(nodeModules), await realpath(join(process.cwd(), "node_modules")));
      assert.equal(
        await realpath(fileURLToPath(updatedExecuted.data.data.providerApiUrl)),
        await realpath(join(VENDOR, "src", "provider.js")),
      );
    });
  } finally {
    await ctx.cleanup();
  }
});

test("自定义入口加载失败不替换现有包，runtime 保持可用", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const v1 = await make(rawPackageFiles({ service: "load_fail_test", version: "1.0.0", marker: "stable-v1" }));
      const first = await ctx.json("/api/packages/install", { method: "POST", body: { path: v1 } });
      assert.equal(first.response.status, 200, JSON.stringify(first.data));
      const stableChecksum = first.data.checksum;

      const syntaxBroken = rawPackageFiles({ service: "load_fail_test", version: "2.0.0", marker: "broken" });
      syntaxBroken["index.js"] = "export const provider = {\n";
      const brokenDirectory = await make(syntaxBroken);
      const broken = await ctx.json("/api/packages/install", { method: "POST", body: { path: brokenDirectory } });
      assert.equal(broken.response.status, 400, JSON.stringify(broken.data));
      assert.equal(broken.data.error.code, "package_load_failed");
      assert.match(broken.data.error.message, /加载失败/);

      const missingExport = rawPackageFiles({ service: "load_fail_test", version: "3.0.0", marker: "broken" });
      missingExport["index.js"] = "export const notAProvider = {};\n";
      const missingExportDirectory = await make(missingExport);
      const noExport = await ctx.json("/api/packages/install", { method: "POST", body: { path: missingExportDirectory } });
      assert.equal(noExport.response.status, 400, JSON.stringify(noExport.data));
      assert.equal(noExport.data.error.code, "package_load_failed");

      const packages = await installedPackages(ctx);
      const current = packages.installed.find((entry) => entry.service === "load_fail_test");
      assert.equal(current.version, "1.0.0");
      assert.equal(current.checksum, stableChecksum);
      assert.equal(current.enabled, true);
      const executed = await executeEcho(ctx, "load_fail_test");
      assert.equal(executed.response.status, 200, JSON.stringify(executed.data));
      assert.equal(executed.data.data.marker, "stable-v1");
      const leftovers = (await readdir(join(ctx.dataDir, "packages"))).filter((name) => name.startsWith(".install-"));
      assert.deepEqual(leftovers, []);
    });
  } finally {
    await ctx.cleanup();
  }
});
