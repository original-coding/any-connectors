// Measure the vendored OpenConnector runtime: vendor footprint, installed dependency tree,
// and cold-start behavior with the selected providers. Run after `npm install`:
//   node scripts/measure-runtime.mjs                        # default: KEEP providers
//   node scripts/measure-runtime.mjs --providers=a,b        # explicit subset (empty measures no providers)
import { readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createConnectorRuntime } from "@oomol-lab/open-connector";
import { getConnectorBuildOptions } from "@oomol-lab/open-connector/build";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const VENDOR = join(ROOT, "vendor", "open-connector");
const NODE_MODULES = join(ROOT, "node_modules");
const PACKAGES = join(ROOT, "packages");

async function readKeep() {
  const source = await readFile(new URL("./prune-runtime.mjs", import.meta.url), "utf8");
  const match = /const KEEP = \[([^\]]+)\];/s.exec(source);
  if (!match) throw new Error("scripts/prune-runtime.mjs is missing the KEEP list.");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((entry) => entry[1]);
}

async function directoryStats(directory) {
  let bytes = 0;
  let files = 0;
  let packageManifests = 0;
  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) {
        const info = await stat(full);
        bytes += info.size;
        files++;
        if (entry.name === "package.json") packageManifests++;
      }
    }
  }
  await walk(directory);
  return { bytes, files, packageManifests };
}

const keep = await readKeep();
const providersArg = process.argv.find((arg) => arg.startsWith("--providers="));
const selected = providersArg === undefined
  ? keep
  : providersArg.slice("--providers=".length).split(",").filter(Boolean);

const rootPackage = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
const vendorPackage = JSON.parse(await readFile(join(VENDOR, "package.json"), "utf8"));
const vendorStats = await directoryStats(VENDOR);
const nodeModulesStats = await directoryStats(NODE_MODULES);
const packageStats = await directoryStats(PACKAGES);
let providerFiles = 0;
for (const service of keep) {
  providerFiles += (await directoryStats(join(VENDOR, "src", "providers", service))).files;
}
const catalogApps = (await readdir(join(VENDOR, "assets", "open-connector", "catalog", "apps"))).filter((name) => name.endsWith(".json")).length;
const bundled = [];
const custom = [];
for (const entry of await readdir(PACKAGES, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const manifest = JSON.parse(await readFile(join(PACKAGES, entry.name, "connector.json"), "utf8"));
  (manifest.builtinService ? bundled : custom).push(manifest.service);
}

const dataDir = join(tmpdir(), `any-connectors-measure-${process.pid}-${Date.now()}`);
const prepared = await getConnectorBuildOptions({ providers: selected });
let runtime;
const before = process.memoryUsage();
const started = performance.now();
try {
  runtime = await createConnectorRuntime({
    dataDir,
    publicOrigin: "http://127.0.0.1:4599",
    runtimeToken: "measure-only-token",
    adminToken: "measure-only-token",
    assets: {
      catalogDir: `${prepared.assets[0]}/catalog/apps`,
      catalogIndexFile: `${prepared.assets[0]}/catalog/apps-index.json`,
      migrationDirectory: `${prepared.assets[0]}/migrations`,
    },
    network: { allowPrivateNetwork: false },
    runLimit: 0,
    lazySchemas: true,
    logger: { error() {}, info() {}, warn() {} },
  });
  const startMs = Math.round(performance.now() - started);
  const startRss = process.memoryUsage().rss;
  const providersResponse = await runtime.fetch(new Request("http://127.0.0.1:4599/api/providers", { headers: { authorization: "Bearer measure-only-token" } }));
  const providerList = await providersResponse.json();
  const afterCatalogRss = process.memoryUsage().rss;
  const actions = providerList.reduce((sum, provider) => sum + (provider.actions?.length || 0), 0);
  console.log(JSON.stringify({
    node: process.version,
    providers: selected,
    vendor: {
      path: "vendor/open-connector",
      upstream: `@oomol-lab/open-connector@${vendorPackage.version}`,
      keep,
      bytes: vendorStats.bytes,
      mib: +(vendorStats.bytes / 1048576).toFixed(2),
      files: vendorStats.files,
      providerFiles,
      catalogApps,
      declaredDependencies: Object.keys(vendorPackage.dependencies || {}).length,
    },
    packages: {
      path: "packages",
      bytes: packageStats.bytes,
      mib: +(packageStats.bytes / 1048576).toFixed(2),
      files: packageStats.files,
      bundled: bundled.sort(),
      custom: custom.sort(),
    },
    dependencies: {
      direct: Object.keys(rootPackage.dependencies || {}),
      directCount: Object.keys(rootPackage.dependencies || {}).length,
      vendorDeclared: Object.keys(vendorPackage.dependencies || {}).length,
      installedPackages: nodeModulesStats.packageManifests,
      nodeModulesBytes: nodeModulesStats.bytes,
      nodeModulesMib: +(nodeModulesStats.bytes / 1048576).toFixed(1),
    },
    runtime: {
      startMs,
      rssBeforeMb: +(before.rss / 1048576).toFixed(1),
      rssStartMb: +(startRss / 1048576).toFixed(1),
      rssAfterCatalogMb: +(afterCatalogRss / 1048576).toFixed(1),
      providerCount: providerList.length,
      actionCount: actions,
      actionsByProvider: Object.fromEntries(providerList.map((provider) => [provider.service, provider.actions?.length ?? 0])),
    },
  }));
} finally {
  if (runtime) await runtime.close();
  await prepared.dispose();
  await rm(dataDir, { recursive: true, force: true });
}
