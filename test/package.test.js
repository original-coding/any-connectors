import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { strFromU8, unzipSync } from "fflate";
import { PackageManager } from "../src/package-manager.js";
import { adminJson, installZipBuffer, installZipFiles, listFilesRecursive, makeApp } from "./helpers.js";

const VENDOR = "vendor/open-connector";

function rawProviderSource({ service, marker, credential, mutateDefinition }) {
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
  if (mutateDefinition) mutateDefinition(definition);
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
  service, version = "1.0.0", marker = "v1", credential = false, manifest = {}, mutateDefinition,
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
    "index.js": rawProviderSource({ service, marker, credential, mutateDefinition }),
  };
}

function nestedModulePackageFiles({ service, version = "1.0.0", marker = "v1" }) {
  const files = rawPackageFiles({ service, version, marker });
  return {
    ...files,
    "index.js": 'export { provider } from "./provider.js";\n',
    "provider.js": files["index.js"],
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

// Reads entry order and DOS timestamps straight from the ZIP central directory,
// independent of fflate's unzip helper (which does not expose metadata).
function zipCentralDirectory(buffer) {
  let eocd = -1;
  for (let index = buffer.length - 22; index >= 0; index -= 1) {
    if (buffer.readUInt32LE(index) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  assert.notEqual(eocd, -1, "zip 缺少 EOCD 记录");
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries = [];
  for (let index = 0; index < count; index += 1) {
    assert.equal(buffer.readUInt32LE(offset), 0x02014b50, "zip 中央目录记录损坏");
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    entries.push({
      name: buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8"),
      time: buffer.readUInt16LE(offset + 12),
      date: buffer.readUInt16LE(offset + 14),
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

const FIXED_ZIP_DATE = ((2000 - 1980) << 9) | (1 << 5) | 1;
const QUIET_LOGGER = { info() {}, warn() {}, error() {} };

function fixtureManifest(overrides = {}) {
  return JSON.stringify({
    service: "fixture_service",
    displayName: "Fixture service",
    version: "1.0.0",
    entry: "index.js",
    source: "test fixture",
    providerReference: "hand-written fixture for export tests",
    license: "MIT",
    ...overrides,
  }, null, 2);
}

async function assertPackageError(promise, status, code, messagePattern) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.status, status);
    assert.equal(error.code, code);
    if (messagePattern) assert.match(error.message, messagePattern);
    return true;
  });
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
      gitlab: { actions: 20, credentialValidation: true },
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
    assert.deepEqual(listed.available.map((entry) => entry.service).sort(), ["github", "gitlab", "hackernews", "wecom_bot", "wecom_mcp", "zentao"]);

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
    assert.equal(connectors.data.connectors.length, 5);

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
    assert.equal((await ctx.json("/api/connectors")).data.connectors.length, 4);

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

test("重新安装嵌套模块包时重新加载本地模块，不使用 Node ESM 旧缓存", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const v1 = await make(nestedModulePackageFiles({ service: "nested_cache_test", version: "1.0.0", marker: "nested-v1" }));
      const first = await ctx.json("/api/packages/install", { method: "POST", body: { path: v1 } });
      assert.equal(first.response.status, 200, JSON.stringify(first.data));
      assert.equal((await executeEcho(ctx, "nested_cache_test")).data.data.marker, "nested-v1");

      const v2 = await make(nestedModulePackageFiles({ service: "nested_cache_test", version: "1.1.0", marker: "nested-v2" }));
      const second = await ctx.json("/api/packages/install", { method: "POST", body: { path: v2 } });
      assert.equal(second.response.status, 200, JSON.stringify(second.data));
      assert.equal(second.data.version, "1.1.0");
      const updated = await executeEcho(ctx, "nested_cache_test");
      assert.equal(updated.response.status, 200, JSON.stringify(updated.data));
      assert.equal(updated.data.data.marker, "nested-v2", "嵌套模块必须随重新安装切换，不能命中 Node 模块缓存");
    });
  } finally {
    await ctx.cleanup();
  }
});

test("包列表暴露随包版本/校验和与可更新状态，重新安装随包版本后清除更新提示", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const old = await make(rawPackageFiles({ service: "zentao", version: "1.0.0", marker: "old-zentao" }));
      const installedOld = await ctx.json("/api/packages/install", { method: "POST", body: { path: old } });
      assert.equal(installedOld.response.status, 200, JSON.stringify(installedOld.data));

      const before = await installedPackages(ctx);
      const installedBefore = before.installed.find((entry) => entry.service === "zentao");
      assert.equal(installedBefore.version, "1.0.0");
      assert.equal(installedBefore.bundledVersion, "1.1.0");
      assert.match(installedBefore.bundledChecksum, /^[0-9a-f]{64}$/);
      assert.equal(installedBefore.updateAvailable, true);
      assert.equal(before.available.every((entry) => /^[0-9a-f]{64}$/.test(entry.checksum)), true);

      const detailBefore = await ctx.json("/api/connectors/zentao");
      assert.equal(detailBefore.data.package.bundledVersion, "1.1.0");
      assert.equal(detailBefore.data.package.updateAvailable, true);

      const synced = await ctx.json("/api/packages/install", { method: "POST", body: { service: "zentao" } });
      assert.equal(synced.response.status, 200, JSON.stringify(synced.data));
      assert.equal(synced.data.version, "1.1.0");

      const after = await installedPackages(ctx);
      const installedAfter = after.installed.find((entry) => entry.service === "zentao");
      assert.equal(installedAfter.version, "1.1.0");
      assert.equal(installedAfter.bundledVersion, "1.1.0");
      assert.equal(installedAfter.bundledChecksum, installedAfter.checksum);
      assert.equal(installedAfter.updateAvailable, false);

      const detailAfter = await ctx.json("/api/connectors/zentao");
      assert.equal(detailAfter.data.actionCount, 54);
      assert.equal(detailAfter.data.package.updateAvailable, false);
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

test("安装期校验自定义 Provider 定义契约：归属/重复/保留名/内置冲突被拒绝且不替换现有包", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const service = "definition_guard_test";
      const v1 = await make(rawPackageFiles({ service, version: "1.0.0", marker: "stable-v1" }));
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: v1 } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));
      const stableChecksum = installed.data.checksum;
      const executeStable = () => ctx.json(`/v1/actions/${service}.echo`, { method: "POST", body: { input: { text: "still-here" } } });
      assert.equal((await executeStable()).data.data.marker, "stable-v1");
      const countRuntimeStarts = async () => {
        const logText = await readFile(join(ctx.dataDir, "logs", "app.log"), "utf8");
        return logText.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
          .filter((event) => event.event === "runtime_started").length;
      };
      const runtimeStartsBefore = await countRuntimeStarts();

      const assertRejected = async ({ mutateDefinition, label, pattern }) => {
        const source = await make(rawPackageFiles({ service, version: "9.9.9", marker: "rejected", mutateDefinition }));
        const result = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
        assert.equal(result.response.status, 400, `${label}: ${JSON.stringify(result.data)}`);
        assert.equal(result.data.error.code, "invalid_package", label);
        assert.match(result.data.error.message, /[\u4e00-\u9fff]/, label);
        assert.match(result.data.error.message, pattern, label);
        assert.equal(result.data.error.message.includes(ctx.dataDir), false, label);
        assert.equal(result.data.error.message.includes("/tmp"), false, label);
        assert.equal(/\n\s+at\s/.test(result.data.error.message), false, label);

        // 拒绝发生在替换之前：现有包版本、校验和与动作保持可用。
        const packages = await installedPackages(ctx);
        const current = packages.installed.find((entry) => entry.service === service);
        assert.equal(current.version, "1.0.0", label);
        assert.equal(current.checksum, stableChecksum, label);
        assert.equal(current.enabled, true, label);
        const executed = await executeStable();
        assert.equal(executed.response.status, 200, `${label}: ${JSON.stringify(executed.data)}`);
        assert.equal(executed.data.data.marker, "stable-v1", label);
      };

      await assertRejected({
        label: "action.service 归属错误",
        pattern: /actions\[0\].*归属/,
        mutateDefinition: (definition) => { definition.actions[0].service = "other_service"; },
      });
      await assertRejected({
        label: "action.id 前缀错误",
        pattern: /actions\[0\].*归属/,
        mutateDefinition: (definition) => { definition.actions[0].id = "other_service.echo"; },
      });
      await assertRejected({
        label: "重复 action id",
        pattern: /actions\[1\].*重复/,
        mutateDefinition: (definition) => { definition.actions.push({ ...definition.actions[0] }); },
      });
      await assertRejected({
        label: "action 非对象",
        pattern: /actions\[1\].*对象/,
        mutateDefinition: (definition) => { definition.actions.push("not-an-object"); },
      });
      await assertRejected({
        label: "triggers 非数组",
        pattern: /triggers 必须是数组/,
        mutateDefinition: (definition) => { definition.triggers = {}; },
      });
      await assertRejected({
        label: "trigger 非对象",
        pattern: /triggers\[0\].*对象/,
        mutateDefinition: (definition) => { definition.triggers = [null]; },
      });
      await assertRejected({
        label: "trigger.provider 归属错误",
        pattern: /triggers\[0\].*归属/,
        mutateDefinition: (definition) => { definition.triggers = [{ provider: "other_service", key: `${service}.changed` }]; },
      });
      await assertRejected({
        label: "trigger.key 前缀错误",
        pattern: /triggers\[0\].*归属/,
        mutateDefinition: (definition) => { definition.triggers = [{ provider: service, key: "other_service.changed" }]; },
      });
      await assertRejected({
        label: "triggerPermissions 非数组",
        pattern: /triggerPermissions 必须是数组/,
        mutateDefinition: (definition) => { definition.triggerPermissions = "all"; },
      });
      await assertRejected({
        label: "triggerPermission 非对象",
        pattern: /triggerPermissions\[0\].*对象/,
        mutateDefinition: (definition) => { definition.triggerPermissions = [null]; },
      });
      await assertRejected({
        label: "triggerPermission 归属错误",
        pattern: /triggerPermissions\[0\].*归属/,
        mutateDefinition: (definition) => { definition.triggerPermissions = [{ id: "other_service.read" }]; },
      });

      // 定义校验失败不触发 runtime 重启，也不残留安装暂存目录。
      assert.equal(await countRuntimeStarts(), runtimeStartsBefore);
      assert.deepEqual((await readdir(join(ctx.dataDir, "packages"))).filter((name) => name.startsWith(".install-")), []);

      // 合法 trigger/triggerPermission 归属不误拒。
      const triggerOk = await make(rawPackageFiles({
        service: "trigger_ok_test",
        version: "1.0.0",
        marker: "trigger-ok",
        mutateDefinition: (definition) => {
          definition.triggers = [{ provider: "trigger_ok_test", key: "trigger_ok_test.changed" }];
          definition.triggerPermissions = [{ id: "trigger_ok_test.read" }];
        },
      }));
      const triggerInstalled = await ctx.json("/api/packages/install", { method: "POST", body: { path: triggerOk } });
      assert.equal(triggerInstalled.response.status, 200, JSON.stringify(triggerInstalled.data));
      assert.equal((await executeEcho(ctx, "trigger_ok_test")).data.data.marker, "trigger-ok");

      // 保留 service 名被拒绝：不安装、不触碰现有包、应用继续可用。
      for (const reserved of ["__proto__", "constructor", "prototype"]) {
        const source = await make(rawPackageFiles({ service: reserved, version: "1.0.0", marker: "reserved" }));
        const result = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
        assert.equal(result.response.status, 400, `${reserved}: ${JSON.stringify(result.data)}`);
        assert.equal(result.data.error.code, "invalid_package", reserved);
        assert.match(result.data.error.message, /保留名/, reserved);
        assert.equal(result.data.error.message.includes(ctx.dataDir), false, reserved);
        await assert.rejects(() => stat(join(ctx.dataDir, "packages", reserved)), `${reserved} 不应安装到包目录`);
        assert.equal(
          (await installedPackages(ctx)).installed.some((entry) => entry.service === reserved),
          false,
          reserved,
        );
      }

      // 自定义入口不能占用运行时内置 Provider 的 service，避免注册冲突打断启动。
      const builtinConflict = await make(rawPackageFiles({ service: "hackernews", version: "1.0.0", marker: "conflict" }));
      const conflictResult = await ctx.json("/api/packages/install", { method: "POST", body: { path: builtinConflict } });
      assert.equal(conflictResult.response.status, 400, JSON.stringify(conflictResult.data));
      assert.equal(conflictResult.data.error.code, "invalid_package");
      assert.match(conflictResult.data.error.message, /内置|冲突/);
      await assert.rejects(() => stat(join(ctx.dataDir, "packages", "hackernews")));

      // 应用继续可用、无残留 staging、旧包仍为稳定版本。
      assert.equal((await ctx.request("/health")).status, 200);
      assert.equal((await executeStable()).data.data.marker, "stable-v1");
      const finalPackages = await installedPackages(ctx);
      assert.equal(finalPackages.installed.find((entry) => entry.service === service).checksum, stableChecksum);
      assert.deepEqual((await readdir(join(ctx.dataDir, "packages"))).filter((name) => name.startsWith(".install-")), []);
    });
  } finally {
    await ctx.cleanup();
  }
});

test("导出已安装 custom entry 包：含清单与入口、不含安装元数据，SHA-256 与文件名正确", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const files = rawPackageFiles({ service: "export_installed_test", version: "1.2.3", marker: "export-v1" });
      files["assets/notes.txt"] = "resource file\n";
      files["lib/nested/helper.txt"] = "nested resource\n";
      const source = await make(files);
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));

      const exported = await ctx.app.packages.exportPackage("export_installed_test", "installed");
      assert.equal(Buffer.isBuffer(exported.buffer), true);
      assert.equal(exported.filename, "export_installed_test-1.2.3.zip");
      assert.equal(exported.service, "export_installed_test");
      assert.equal(exported.version, "1.2.3");
      assert.match(exported.sha256, /^[0-9a-f]{64}$/);
      assert.equal(exported.sha256, createHash("sha256").update(exported.buffer).digest("hex"));

      const entries = unzipSync(new Uint8Array(exported.buffer));
      const names = Object.keys(entries);
      assert.ok(names.includes("export_installed_test/connector.json"));
      assert.ok(names.includes("export_installed_test/index.js"));
      assert.ok(names.includes("export_installed_test/assets/notes.txt"));
      assert.ok(names.includes("export_installed_test/lib/nested/helper.txt"));
      assert.equal(names.some((name) => name.includes(".installed.json")), false);
      assert.equal(names.some((name) => name.includes("node_modules")), false);
      assert.equal(names.some((name) => name.includes(".sha256")), false);
      assert.equal(names.every((name) => name.startsWith("export_installed_test/")), true);
      assert.equal(strFromU8(entries["export_installed_test/index.js"]), files["index.js"]);
      assert.equal(strFromU8(entries["export_installed_test/connector.json"]), files["connector.json"]);
      assert.equal(strFromU8(entries["export_installed_test/assets/notes.txt"]), "resource file\n");
    });
  } finally {
    await ctx.cleanup();
  }
});

test("重复导出逐字节一致：固定时间戳与稳定条目顺序，跨 PackageManager 实例 SHA-256 稳定", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const files = rawPackageFiles({ service: "export_stable_test", version: "1.0.0", marker: "stable" });
      files["zeta.txt"] = "z\n";
      files["assets.txt"] = "root file\n";
      files["assets/a.txt"] = "a\n";
      files["assets/nested/b.txt"] = "b\n";
      const source = await make(files);
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));

      const first = await ctx.app.packages.exportPackage("export_stable_test", "installed");
      // Cross a 2-second DOS timestamp boundary so a wall-clock timestamp would show up in the bytes.
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 2100));
      const second = await ctx.app.packages.exportPackage("export_stable_test", "installed");
      const fresh = new PackageManager({
        dataDir: ctx.dataDir,
        logger: ctx.app.logger,
        bundledDir: ctx.app.packages.bundledDir,
      });
      const third = await fresh.exportPackage("export_stable_test", "installed");

      assert.equal(first.sha256, second.sha256);
      assert.equal(first.sha256, third.sha256);
      assert.equal(Buffer.compare(first.buffer, second.buffer), 0, "同一来源重复导出的 zip 应逐字节一致");
      assert.equal(Buffer.compare(first.buffer, third.buffer), 0, "不同 PackageManager 实例导出的 zip 应逐字节一致");

      const entries = zipCentralDirectory(first.buffer);
      assert.deepEqual(entries.map((entry) => entry.name), [
        "export_stable_test/assets.txt",
        "export_stable_test/assets/a.txt",
        "export_stable_test/assets/nested/b.txt",
        "export_stable_test/connector.json",
        "export_stable_test/index.js",
        "export_stable_test/zeta.txt",
      ]);
      for (const entry of entries) {
        assert.equal(entry.time, 0, `${entry.name} 时间应为固定值`);
        assert.equal(entry.date, FIXED_ZIP_DATE, `${entry.name} 日期应为固定值`);
      }
      assert.deepEqual(Object.keys(unzipSync(new Uint8Array(first.buffer))), entries.map((entry) => entry.name));
    });
  } finally {
    await ctx.cleanup();
  }
});

test("导出随包 custom entry：zentao 含清单与 Provider 入口、无安装元数据", async () => {
  const ctx = await makeApp();
  try {
    const exported = await ctx.app.packages.exportPackage("zentao", "bundled");
    assert.equal(Buffer.isBuffer(exported.buffer), true);
    assert.equal(exported.filename, "zentao-1.1.0.zip");
    assert.equal(exported.service, "zentao");
    assert.equal(exported.version, "1.1.0");
    assert.equal(exported.sha256, createHash("sha256").update(exported.buffer).digest("hex"));

    const entries = unzipSync(new Uint8Array(exported.buffer));
    const names = Object.keys(entries);
    assert.ok(names.includes("zentao/connector.json"));
    assert.ok(names.includes("zentao/index.js"));
    assert.ok(names.includes("zentao/provider.js"));
    assert.equal(names.every((name) => name.startsWith("zentao/")), true);
    assert.equal(names.some((name) => name.includes(".installed.json")), false);
    assert.equal(names.some((name) => name.includes(".sha256")), false);
    assert.equal(names.some((name) => name.includes("node_modules")), false);
    assert.equal(strFromU8(entries["zentao/connector.json"]), await readFile(join(process.cwd(), "packages", "zentao", "connector.json"), "utf8"));
    // 随包导出不依赖安装，也不在数据目录中留下安装痕迹。
    await assert.rejects(() => stat(join(ctx.dataDir, "packages", "zentao")));
  } finally {
    await ctx.cleanup();
  }
});

test("导出文件名与版本安全：正常版本保持原样，路径分隔符与控制字符被净化，非法 service/source 被拒绝", async () => {
  await withTempDirs(async (make) => {
    const dataDir = await make({
      "outside/connector.json": fixtureManifest({ service: "outside" }),
      "outside/index.js": "export const provider = {};\n",
    });
    const bundledDir = await make({
      "version_safe_test/connector.json": fixtureManifest({ service: "version_safe_test", version: "2.0.0-rc.1+build5" }),
      "version_safe_test/index.js": "export const provider = {};\n",
      "version_weird_test/connector.json": fixtureManifest({
        service: "version_weird_test",
        version: "1.0.0/../../evil\n\t\\x:y",
      }),
      "version_weird_test/index.js": "export const provider = {};\n",
    });
    const manager = new PackageManager({ dataDir, bundledDir, logger: QUIET_LOGGER });

    const safe = await manager.exportPackage("version_safe_test", "bundled");
    assert.equal(safe.filename, "version_safe_test-2.0.0-rc.1+build5.zip");
    assert.equal(safe.filename, `${safe.service}-${safe.version}.zip`);

    const weird = await manager.exportPackage("version_weird_test", "bundled");
    assert.equal(/[\\/\x00-\x1f\x7f]/.test(weird.filename), false, `文件名不应含路径分隔符或控制字符：${JSON.stringify(weird.filename)}`);
    assert.equal(weird.filename.includes(".."), false, `文件名不应含 ..：${weird.filename}`);
    assert.equal(weird.filename.startsWith("version_weird_test-"), true);
    assert.equal(weird.filename.endsWith(".zip"), true);
    assert.ok(weird.filename.slice("version_weird_test-".length, -".zip".length).length > 0);
    const weirdEntries = Object.keys(unzipSync(new Uint8Array(weird.buffer)));
    assert.equal(weirdEntries.every((name) => name.startsWith("version_weird_test/")), true);
    assert.ok(weirdEntries.includes("version_weird_test/connector.json"));

    const invalidServices = [undefined, null, "", "Bad Service", "a/b", "..", "x".repeat(101), "version_weird_test\n", "../outside"];
    for (const service of invalidServices) {
      await assertPackageError(manager.exportPackage(service, "installed"), 400, "invalid_input");
      await assertPackageError(manager.exportPackage(service, "bundled"), 400, "invalid_input");
    }
    for (const source of ["other", "", null, undefined, "INSTALLED", "bundled "]) {
      await assertPackageError(manager.exportPackage("version_safe_test", source), 400, "invalid_input");
    }
    // 越界 service 参数不会读取包目录之外的清单内容。
    await assert.rejects(manager.exportPackage("../outside", "installed"), (error) => {
      assert.equal(error.status, 400);
      assert.equal(error.code, "invalid_input");
      assert.equal(error.message.includes("test fixture"), false);
      return true;
    });
  });
});

test("内置 Provider 包不可导出：400 package_not_exportable 且不泄露包内容", async () => {
  const ctx = await makeApp();
  try {
    const bundled = await ctx.app.packages.exportPackage("github", "bundled").then(() => undefined, (error) => error);
    assert.ok(bundled instanceof Error, "随包内置包导出应抛错");
    assert.equal(bundled.status, 400);
    assert.equal(bundled.code, "package_not_exportable");
    assert.match(bundled.message, /内置/);
    assert.match(bundled.message, /自定义入口|custom entry/);
    assert.equal(bundled.buffer, undefined);
    assert.equal(bundled.message.includes("connector.json"), false);
    assert.equal(bundled.message.includes("catalog"), false);

    const installed = await ctx.json("/api/packages/install", { method: "POST", body: { service: "github" } });
    assert.equal(installed.response.status, 200, JSON.stringify(installed.data));
    const error = await ctx.app.packages.exportPackage("github", "installed").then(() => undefined, (thrown) => thrown);
    assert.equal(error.status, 400);
    assert.equal(error.code, "package_not_exportable");
    assert.match(error.message, /github/);
    assert.equal(error.buffer, undefined);

    const allFiles = await listFilesRecursive(ctx.dataDir);
    assert.equal(allFiles.some((name) => name.endsWith(".sha256")), false);
  } finally {
    await ctx.cleanup();
  }
});

test("导出错误映射：未安装 404、清单缺失/损坏/不一致 400、随包不存在 404", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const dataDir = await make({
        "packages/partial_install/index.js": "export const provider = {};\n",
      });
      const bundledDir = await make({
        "missing_manifest_bundle/index.js": "export const provider = {};\n",
        "bad_json_bundle/connector.json": "{not-json",
        "bad_json_bundle/index.js": "export const provider = {};\n",
        "missing_field_bundle/connector.json": JSON.stringify({ service: "missing_field_bundle", version: "1.0.0" }),
        "escape_entry_bundle/connector.json": fixtureManifest({ service: "escape_entry_bundle", entry: "../outside.js" }),
        "escape_entry_bundle/index.js": "export const provider = {};\n",
        "mismatch_bundle/connector.json": fixtureManifest({ service: "declared_elsewhere" }),
        "mismatch_bundle/index.js": "export const provider = {};\n",
        "bad_service_bundle/connector.json": fixtureManifest({ service: "Bad Service" }),
        "bad_service_bundle/index.js": "export const provider = {};\n",
      });
      const manager = new PackageManager({ dataDir, bundledDir, logger: QUIET_LOGGER });

      // 已安装来源：从未安装、仅有残余目录、随包不存在都返回 404。
      await assertPackageError(manager.exportPackage("never_installed_test", "installed"), 404, "package_not_found");
      await assertPackageError(manager.exportPackage("partial_install", "installed"), 404, "package_not_found");
      await assertPackageError(manager.exportPackage("missing_bundle", "bundled"), 404, "package_not_found");

      // 随包存在但清单缺失或损坏：400 invalid_package。
      await assertPackageError(manager.exportPackage("missing_manifest_bundle", "bundled"), 400, "invalid_package");
      await assertPackageError(manager.exportPackage("bad_json_bundle", "bundled"), 400, "invalid_package");
      await assertPackageError(manager.exportPackage("missing_field_bundle", "bundled"), 400, "invalid_package");
      await assertPackageError(manager.exportPackage("escape_entry_bundle", "bundled"), 400, "invalid_package");
      await assertPackageError(manager.exportPackage("bad_service_bundle", "bundled"), 400, "invalid_package");
      await assertPackageError(manager.exportPackage("mismatch_bundle", "bundled"), 400, "invalid_package");

      // 已安装来源：清单损坏返回 invalid_package；清单被删后与 readInstalled 一致视为未安装返回 404。
      const source = await make(rawPackageFiles({ service: "manifest_error_test", marker: "manifest" }));
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));
      const packageDirectory = join(ctx.dataDir, "packages", "manifest_error_test");
      await writeFile(join(packageDirectory, "connector.json"), "{not-json");
      await assertPackageError(ctx.app.packages.exportPackage("manifest_error_test", "installed"), 400, "invalid_package");
      await rm(join(packageDirectory, "connector.json"));
      await assertPackageError(ctx.app.packages.exportPackage("manifest_error_test", "installed"), 404, "package_not_found");
      await assertPackageError(ctx.app.packages.exportPackage("missing_manifest_bundle", "installed"), 404, "package_not_found");
    });
  } finally {
    await ctx.cleanup();
  }
});

test("导出包自带真实 node_modules：zip 含依赖文件，导出 zip 可往返安装并执行动作", async () => {
  const source = await bundledPackage();
  const ctx = await makeApp();
  try {
    const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
    assert.equal(installed.response.status, 200, JSON.stringify(installed.data));
    const installedModules = await lstat(join(ctx.dataDir, "packages", "bundled_test", "node_modules"));
    assert.equal(installedModules.isSymbolicLink(), false);
    assert.equal(installedModules.isDirectory(), true);

    const exported = await ctx.app.packages.exportPackage("bundled_test", "installed");
    assert.equal(exported.filename, "bundled_test-1.0.0.zip");
    const entries = unzipSync(new Uint8Array(exported.buffer));
    const names = Object.keys(entries);
    assert.ok(names.includes("bundled_test/connector.json"));
    assert.ok(names.includes("bundled_test/index.js"));
    assert.ok(names.includes("bundled_test/node_modules/bundled-dep/package.json"));
    assert.ok(names.includes("bundled_test/node_modules/bundled-dep/index.js"));
    assert.equal(names.some((name) => name.includes(".installed.json")), false);
    assert.equal(strFromU8(entries["bundled_test/node_modules/bundled-dep/index.js"]), "export const marker = 'bundled-dependency-present';\n");
    assert.equal(strFromU8(entries["bundled_test/node_modules/bundled-dep/package.json"]).includes("\"bundled-dep\""), true);

    // 卸载原包后，使用导出的 zip 重新安装并执行动作。
    const removed = await ctx.json("/api/packages/bundled_test", { method: "DELETE" });
    assert.equal(removed.response.status, 200, JSON.stringify(removed.data));
    const reinstalled = await installZipBuffer(ctx, exported.buffer, exported.filename);
    assert.equal(reinstalled.response.status, 200, JSON.stringify(reinstalled.data));
    assert.equal(reinstalled.data.service, "bundled_test");
    const restoredModules = await lstat(join(ctx.dataDir, "packages", "bundled_test", "node_modules"));
    assert.equal(restoredModules.isSymbolicLink(), false, "往返安装后包内依赖仍为真实目录");
    assert.equal(restoredModules.isDirectory(), true);
    const executed = await executeEcho(ctx, "bundled_test", "roundtrip");
    assert.equal(executed.response.status, 200, JSON.stringify(executed.data));
    assert.equal(executed.data.data.marker, "bundled-dependency-present");
    assert.equal(executed.data.data.text, "roundtrip");
  } finally {
    await rm(source, { recursive: true, force: true });
    await ctx.cleanup();
  }
});

test("导出排除宿主 node_modules 链接与孤立符号链接，不读取包外文件", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const outside = await make({ "secret.txt": "OUTSIDE-SECRET-MARKER\n" });
      const files = rawPackageFiles({ service: "export_exclude_test", version: "1.0.0", marker: "exclude" });
      files["readme.txt"] = "included resource\n";
      const source = await make(files);
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));
      const packageDirectory = join(ctx.dataDir, "packages", "export_exclude_test");
      assert.equal((await lstat(join(packageDirectory, "node_modules"))).isSymbolicLink(), true, "安装后应生成宿主 node_modules 链接");

      // 包内孤立符号链接（包外文件与包内文件）以及任意层级的 .installed.json 都不应导出。
      await symlink(join(outside, "secret.txt"), join(packageDirectory, "outside-link.txt"));
      await symlink(join(packageDirectory, "index.js"), join(packageDirectory, "inside-link.js"));
      await mkdir(join(packageDirectory, "nested"), { recursive: true });
      await writeFile(join(packageDirectory, "nested", ".installed.json"), '{"marker":"nested-installed"}\n');

      const exported = await ctx.app.packages.exportPackage("export_exclude_test", "installed");
      assert.equal(exported.filename, "export_exclude_test-1.0.0.zip");
      const entries = unzipSync(new Uint8Array(exported.buffer));
      const names = Object.keys(entries);
      assert.deepEqual(names, [
        "export_exclude_test/connector.json",
        "export_exclude_test/index.js",
        "export_exclude_test/readme.txt",
      ]);
      assert.equal(names.some((name) => name.includes("node_modules")), false);
      assert.equal(names.some((name) => name.includes(".installed.json")), false);
      for (const content of Object.values(entries)) {
        const text = Buffer.from(content).toString("utf8");
        assert.equal(text.includes("OUTSIDE-SECRET-MARKER"), false, "导出不得读取包外符号链接目标");
        assert.equal(text.includes("nested-installed"), false, "导出不得包含任意层级的 .installed.json");
      }
    });
  } finally {
    await ctx.cleanup();
  }
});

test("已禁用 Provider 包仍可完整导出，且不改变启用状态与包文件", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const files = rawPackageFiles({ service: "export_disabled_test", version: "1.0.0", marker: "disabled" });
      files["extra.txt"] = "extra\n";
      const source = await make(files);
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));
      const disabled = await ctx.app.packages.setEnabled("export_disabled_test", false);
      assert.equal(disabled.enabled, false);
      const packageDirectory = join(ctx.dataDir, "packages", "export_disabled_test");
      const beforeFiles = await listFilesRecursive(packageDirectory);

      const exported = await ctx.app.packages.exportPackage("export_disabled_test", "installed");
      const names = Object.keys(unzipSync(new Uint8Array(exported.buffer)));
      assert.deepEqual(names, [
        "export_disabled_test/connector.json",
        "export_disabled_test/extra.txt",
        "export_disabled_test/index.js",
      ]);
      const after = await ctx.app.packages.readInstalled("export_disabled_test");
      assert.equal(after.enabled, false, "导出不应改变启用状态");
      assert.equal(after.checksum, disabled.checksum, "导出不应改变包 checksum");
      assert.deepEqual(await listFilesRecursive(packageDirectory), beforeFiles);
    });
  } finally {
    await ctx.cleanup();
  }
});

test("入口损坏或缺失仍可导出并带上包内现状文件，不加载入口", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const files = rawPackageFiles({ service: "export_broken_entry_test", version: "1.0.0", marker: "broken-init" });
      files["notes.txt"] = "kept\n";
      const source = await make(files);
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));
      const packageDirectory = join(ctx.dataDir, "packages", "export_broken_entry_test");

      const brokenSource = "export const provider = {\n";
      await writeFile(join(packageDirectory, "index.js"), brokenSource);
      const withBrokenEntry = await ctx.app.packages.exportPackage("export_broken_entry_test", "installed");
      const brokenEntries = unzipSync(new Uint8Array(withBrokenEntry.buffer));
      assert.equal(strFromU8(brokenEntries["export_broken_entry_test/index.js"]), brokenSource);
      assert.ok(brokenEntries["export_broken_entry_test/connector.json"]);
      assert.ok(brokenEntries["export_broken_entry_test/notes.txt"]);

      await rm(join(packageDirectory, "index.js"));
      const withMissingEntry = await ctx.app.packages.exportPackage("export_broken_entry_test", "installed");
      const missingEntries = Object.keys(unzipSync(new Uint8Array(withMissingEntry.buffer)));
      assert.deepEqual(missingEntries, [
        "export_broken_entry_test/connector.json",
        "export_broken_entry_test/notes.txt",
      ]);
      assert.notEqual(withBrokenEntry.sha256, withMissingEntry.sha256);
      assert.equal(withMissingEntry.service, "export_broken_entry_test");
      assert.equal(withMissingEntry.filename, "export_broken_entry_test-1.0.0.zip");
      // 导出不加载入口、不触发 runtime 变更，运行中的服务继续可用。
      assert.equal((await executeEcho(ctx, "export_broken_entry_test")).response.status, 200);
    });
  } finally {
    await ctx.cleanup();
  }
});

test("导出不产生 .sha256 或临时文件，也不改写包目录与数据目录", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const files = rawPackageFiles({ service: "export_side_effect_test", version: "1.0.0", marker: "side-effect" });
      files["assets/data.bin"] = "binary-ish\n";
      const source = await make(files);
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));

      const packageDirectory = join(ctx.dataDir, "packages", "export_side_effect_test");
      const zentaoDirectory = join(ctx.app.packages.bundledDir, "zentao");
      const beforePackageFiles = await listFilesRecursive(packageDirectory);
      const beforePackageContent = new Map();
      for (const name of beforePackageFiles) beforePackageContent.set(name, await readFile(join(packageDirectory, name)));
      const beforeDataFiles = await listFilesRecursive(ctx.dataDir);
      const beforeZentaoFiles = await listFilesRecursive(zentaoDirectory);

      const installedExport = await ctx.app.packages.exportPackage("export_side_effect_test", "installed");
      const bundledExport = await ctx.app.packages.exportPackage("zentao", "bundled");

      const afterPackageFiles = await listFilesRecursive(packageDirectory);
      assert.deepEqual(afterPackageFiles, beforePackageFiles, "导出不应在包目录新增或删除文件");
      for (const name of afterPackageFiles) {
        assert.equal(Buffer.compare(await readFile(join(packageDirectory, name)), beforePackageContent.get(name)), 0, `${name} 不应被导出改写`);
      }
      const afterDataFiles = await listFilesRecursive(ctx.dataDir);
      assert.deepEqual(afterDataFiles, beforeDataFiles, "导出不应在数据目录生成 .sha256 或临时文件");
      assert.deepEqual(await listFilesRecursive(zentaoDirectory), beforeZentaoFiles, "随包导出不应改写随包目录");
      assert.equal(afterDataFiles.some((name) => name.endsWith(".sha256")), false);
      assert.equal(afterDataFiles.some((name) => name.includes(".install-") || name.endsWith(".tmp")), false);
      for (const exported of [installedExport, bundledExport]) {
        const names = Object.keys(unzipSync(new Uint8Array(exported.buffer)));
        assert.equal(names.some((name) => name.endsWith(".sha256")), false, "zip 中不应包含 .sha256 条目");
      }
    });
  } finally {
    await ctx.cleanup();
  }
});

test("导出条目与 treeChecksum 排除规则一致：符号链接与任意层级 .installed.json 均不计入", async () => {
  const ctx = await makeApp();
  try {
    await withTempDirs(async (make) => {
      const outside = await make({ "secret.txt": "checksum-outside-secret\n" });
      const files = rawPackageFiles({ service: "export_checksum_test", version: "1.0.0", marker: "checksum" });
      files["notes.txt"] = "notes\n";
      const source = await make(files);
      const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
      assert.equal(installed.response.status, 200, JSON.stringify(installed.data));
      const storedChecksum = installed.data.checksum;
      assert.match(storedChecksum, /^[0-9a-f]{64}$/);
      const packageDirectory = join(ctx.dataDir, "packages", "export_checksum_test");
      assert.equal((await lstat(join(packageDirectory, "node_modules"))).isSymbolicLink(), true);

      const first = await ctx.app.packages.exportPackage("export_checksum_test", "installed");
      const entries = unzipSync(new Uint8Array(first.buffer));
      const expectedChecksum = createHash("sha256");
      for (const name of Object.keys(entries)) {
        assert.equal(name.startsWith("export_checksum_test/"), true);
        const relativePath = name.slice("export_checksum_test/".length);
        expectedChecksum.update(relativePath);
        expectedChecksum.update("\0");
        expectedChecksum.update(Buffer.from(entries[name]));
        expectedChecksum.update("\0");
      }
      assert.equal(expectedChecksum.digest("hex"), storedChecksum, "导出条目应等于 checksum 覆盖的包文件集合");

      // 加入符号链接与任意层级 .installed.json 后，checksum 与导出结果都不应变化。
      await symlink(join(packageDirectory, "index.js"), join(packageDirectory, "alias-link.js"));
      await symlink(join(outside, "secret.txt"), join(packageDirectory, "outside-link.txt"));
      await mkdir(join(packageDirectory, "nested"), { recursive: true });
      await writeFile(join(packageDirectory, "nested", ".installed.json"), '{"nested":true}\n');

      const reexported = await ctx.app.packages.exportPackage("export_checksum_test", "installed");
      assert.equal(reexported.sha256, first.sha256);
      assert.equal(Buffer.compare(reexported.buffer, first.buffer), 0);
      const stored = JSON.parse(await readFile(join(packageDirectory, ".installed.json"), "utf8"));
      assert.equal(stored.checksum, storedChecksum, "加入被排除条目不应改变包 checksum");

      // 重新安装相同内容仍得到相同 checksum，说明导出未改写已安装包。
      const reinstalled = await ctx.json("/api/packages/install", { method: "POST", body: { path: source } });
      assert.equal(reinstalled.response.status, 200, JSON.stringify(reinstalled.data));
      assert.equal(reinstalled.data.checksum, storedChecksum);
    });
  } finally {
    await ctx.cleanup();
  }
});
