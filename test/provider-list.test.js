import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { access, readdir, readFile, realpath, stat } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const VENDOR = "vendor/open-connector";
const EXPECTED_KEEP = ["github", "hackernews", "wecom_bot", "wecom_mcp"];

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

async function readKeep() {
  const source = await readFile("scripts/prune-runtime.mjs", "utf8");
  const match = /const KEEP = \[([^\]]+)\];/s.exec(source);
  assert.ok(match, "prune-runtime.mjs 缺少 KEEP 列表");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((entry) => entry[1]);
}

async function builtinServices() {
  const services = [];
  for (const entry of await readdir("packages", { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifest = JSON.parse(await readFile(join("packages", entry.name, "connector.json"), "utf8"));
    if (manifest.builtinService) services.push(manifest.builtinService);
  }
  return services.sort();
}

async function walk(directory, root = directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full, root));
    else if (entry.isFile()) files.push(relative(root, full).split(sep).join("/"));
  }
  return files.sort();
}

async function sha256(path) {
  return createHash("sha256").update(await readFile(path)).digest("hex");
}

async function vendorProviderFiles(keep) {
  const files = [];
  for (const service of keep) {
    for (const file of await walk(join(VENDOR, "src", "providers", service))) {
      files.push(join("src", "providers", service, file));
    }
    files.push(join("assets", "open-connector", "catalog", "apps", `${service}.json`));
  }
  return files.sort();
}

function upstreamManifest(markdown) {
  const section = markdown.split(/^## /m).find((part) => part.split("\n")[0].includes("保留文件校验和"));
  assert.ok(section, "UPSTREAM.md 缺少“保留文件校验和”章节");
  const entries = new Map();
  for (const line of section.split("\n")) {
    const match = /^\|\s*`([^`]+)`\s*\|\s*`([0-9a-f]{64})`\s*\|\s*$/.exec(line.trim());
    if (match) entries.set(match[1], match[2]);
  }
  return entries;
}

test("内置 Provider 包与默认裁剪列表一致，且代码/目录只包含 KEEP", async () => {
  const keep = await readKeep();
  assert.deepEqual([...keep].sort(), EXPECTED_KEEP);
  assert.deepEqual(await builtinServices(), [...keep].sort());

  const vendor = join(VENDOR);
  for (const file of ["LICENSE.txt", "LICENSE-APACHE-2.0.txt", "NOTICE.md", "README.md", "package.json", "UPSTREAM.md"]) {
    assert.ok(await exists(join(vendor, file)), `vendored runtime 缺少 ${file}`);
  }
  const providerDirs = (await readdir(join(vendor, "src", "providers"), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  assert.deepEqual(providerDirs, [...keep].sort(), "vendor 中存在非 KEEP Provider 目录");
  const catalogApps = (await readdir(join(vendor, "assets", "open-connector", "catalog", "apps")))
    .filter((name) => name !== "empty").sort();
  assert.deepEqual(catalogApps, keep.map((service) => `${service}.json`).sort(), "vendor 中存在非 KEEP catalog 应用");

  for (const service of keep) {
    await access(join(vendor, "assets", "open-connector", "catalog", "apps", `${service}.json`));
    await access(join(vendor, "src", "providers", service, "executors.js"));
  }
  const registry = await readFile(join(vendor, "src", "providers", "registry.generated.js"), "utf8");
  const registered = [...registry.matchAll(/"([^"]+)": \(\) => import\("\.\/([^/]+)\/executors\.js"\)/g)];
  assert.deepEqual(registered.map((entry) => entry[1]).sort(), [...keep].sort());
  assert.ok(registered.every((entry) => entry[1] === entry[2]));

  const index = JSON.parse(await readFile(join(vendor, "assets", "open-connector", "catalog", "apps-index.json"), "utf8"));
  assert.equal(index.version, 1);
  assert.deepEqual(index.providers.map((entry) => entry.file).sort(), keep.map((service) => `${service}.json`).sort());
  for (const entry of index.providers) {
    const bytes = (await stat(join(vendor, "assets", "open-connector", "catalog", "apps", entry.file))).size;
    assert.equal(entry.bytes, bytes, `${entry.file} 的 apps-index 字节数与文件不符`);
  }
});

test("Provider 文件与 UPSTREAM.md 校验和清单逐字节一致", async () => {
  const keep = await readKeep();
  const manifest = upstreamManifest(await readFile(join(VENDOR, "UPSTREAM.md"), "utf8"));
  const files = await vendorProviderFiles(keep);
  assert.deepEqual([...manifest.keys()].sort(), files, "UPSTREAM.md 校验和清单与 KEEP Provider 文件集合不一致");
  for (const file of files) {
    assert.equal(await sha256(join(VENDOR, file)), manifest.get(file), `${file} 与上游校验和不一致`);
  }
});

test("npm file: 依赖链接到 vendored runtime，且 packages/zentao 可解析 provider API", async () => {
  const link = join("node_modules", "@oomol-lab", "open-connector");
  assert.equal(await realpath(link), await realpath(VENDOR), "node_modules/@oomol-lab/open-connector 未链接到 vendor");
  const zentao = await import(pathToFileURL(resolve("packages/zentao/provider.js")).href);
  assert.equal(zentao.provider.definition.service, "zentao");
  assert.equal(typeof zentao.provider.load, "function");
});

test("prune-runtime 幂等：重复执行不改变 vendor 内容，也不改动 KEEP Provider 文件", async () => {
  const keep = await readKeep();
  const vendor = join(VENDOR);
  const before = new Map();
  for (const file of await walk(vendor)) before.set(file, await sha256(join(vendor, file)));

  for (let run = 0; run < 2; run++) {
    await execFileAsync(process.execPath, ["scripts/prune-runtime.mjs"], { cwd: resolve(".") });
  }

  const after = new Map();
  for (const file of await walk(vendor)) after.set(file, await sha256(join(vendor, file)));
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort(), "prune-runtime 改变了 vendor 文件集合");
  for (const [file, hash] of before) assert.equal(after.get(file), hash, `prune-runtime 改变了 ${file}`);

  const manifest = upstreamManifest(await readFile(join(vendor, "UPSTREAM.md"), "utf8"));
  for (const file of await vendorProviderFiles(keep)) {
    assert.equal(await sha256(join(vendor, file)), manifest.get(file), `${file} 被改写`);
  }
});
