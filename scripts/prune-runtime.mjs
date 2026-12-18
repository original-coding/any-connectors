// Keep the vendored OpenConnector runtime limited to the optional providers this product ships.
//
// `vendor/open-connector/` is the source of truth. The root package depends on it through
// `file:vendor/open-connector`, so npm links `node_modules/@oomol-lab/open-connector` to the
// vendor directory. This script normalizes that linked target in place and is safe to run
// after every install (postinstall) or repeatedly: it only removes providers outside KEEP,
// never touches the KEEP provider sources/catalog, and rebuilds the executor registry and
// catalog index deterministically.
import { access, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const KEEP = ["github", "hackernews", "wecom_bot", "wecom_mcp"];
const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const installedRoot = fileURLToPath(new URL("../node_modules/@oomol-lab/open-connector/", import.meta.url));
const vendorRoot = resolve(repoRoot, "vendor", "open-connector");

async function resolveInstalledVendor() {
  let installed;
  try {
    installed = await realpath(installedRoot);
  } catch {
    throw new Error("OpenConnector runtime is not installed; run `npm install` before pruning.");
  }
  let vendor;
  try {
    vendor = await realpath(vendorRoot);
  } catch {
    throw new Error("vendor/open-connector is missing; restore the vendored runtime before pruning.");
  }
  // Never prune an npm-registry copy or any other path: only the linked vendor directory is editable here.
  if (installed !== vendor) {
    throw new Error(
      `Refusing to prune ${installed}: node_modules/@oomol-lab/open-connector must link to vendor/open-connector.`,
    );
  }
  for (const service of KEEP) {
    await access(join(vendor, "src", "providers", service, "executors.js"));
    await access(join(vendor, "assets", "open-connector", "catalog", "apps", `${service}.json`));
  }
  return vendor;
}

const root = await resolveInstalledVendor();
const providersDir = join(root, "src", "providers");
const catalogApps = join(root, "assets", "open-connector", "catalog", "apps");
const catalogIndex = join(root, "assets", "open-connector", "catalog", "apps-index.json");

let removedProviders = 0;
for (const entry of await readdir(providersDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  if (KEEP.includes(entry.name)) continue;
  await rm(join(providersDir, entry.name), { recursive: true, force: true });
  removedProviders++;
}

const registryPath = join(providersDir, "registry.generated.js");
const registry = `/** Generated lazy imports for provider executors. Default build: selected optional packages only. */
export const executorModules = {
${KEEP.map((service) => `    ${JSON.stringify(service)}: () => import("./${service}/executors.js"),`).join("\n")}
};
`;
await writeFile(registryPath, registry);

const keepCatalog = new Set(KEEP.map((service) => `${service}.json`));
let removedCatalog = 0;
for (const entry of await readdir(catalogApps, { withFileTypes: true })) {
  if (entry.name === "empty") continue;
  if (keepCatalog.has(entry.name)) continue;
  await rm(join(catalogApps, entry.name), { recursive: true, force: true });
  removedCatalog++;
}

const { createCatalogIndex } = await import(pathToFileURL(join(root, "src", "catalog-index.js")).href);
const sources = [];
for (const service of KEEP) {
  const file = `${service}.json`;
  const content = await readFile(join(catalogApps, file), "utf8");
  const provider = JSON.parse(content);
  if (provider.service !== service) throw new Error(`Catalog service does not match ${file}`);
  sources.push({ file, bytes: Buffer.byteLength(content), provider });
}
await writeFile(catalogIndex, JSON.stringify(createCatalogIndex(sources)));
console.log(
  `Pruned vendored OpenConnector runtime to optional providers: ${KEEP.join(", ")}`
  + ` (removed ${removedProviders} provider dirs, ${removedCatalog} catalog entries).`,
);
