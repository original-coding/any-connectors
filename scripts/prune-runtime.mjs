// Default build keeps only providers that this product ships optional packages for.
// The full OpenConnector npm dependency still contains all provider sources before
// this step; run it after install (postinstall) so the default runtime does not
// register or catalog the other ~1,780 providers.
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const KEEP = ["github", "hackernews", "wecom_bot", "wecom_mcp"];
const root = fileURLToPath(new URL("../node_modules/@oomol-lab/open-connector/", import.meta.url));
const providersDir = join(root, "src", "providers");
const catalogApps = join(root, "assets", "open-connector", "catalog", "apps");
const catalogIndex = join(root, "assets", "open-connector", "catalog", "apps-index.json");

const providerEntries = await readdir(providersDir, { withFileTypes: true });
for (const entry of providerEntries) {
  if (!entry.isDirectory()) continue;
  if (KEEP.includes(entry.name)) continue;
  await rm(join(providersDir, entry.name), { recursive: true, force: true });
}

const registryPath = join(providersDir, "registry.generated.js");
const registry = `/** Generated lazy imports for provider executors. Default build: selected optional packages only. */
export const executorModules = {
${KEEP.map((service) => `    ${JSON.stringify(service)}: () => import("./${service}/executors.js"),`).join("\n")}
};
`;
await writeFile(registryPath, registry);

const catalogEntries = await readdir(catalogApps, { withFileTypes: true });
for (const entry of catalogEntries) {
  if (!entry.isFile()) continue;
  if (entry.name === "empty") continue;
  const service = entry.name.endsWith(".json") ? entry.name.slice(0, -5) : undefined;
  if (service && KEEP.includes(service)) continue;
  await rm(join(catalogApps, entry.name), { force: true });
}

const { createCatalogIndex } = await import(pathToFileURL(join(root, "src", "catalog-index.js")).href);
const sources = [];
for (const service of KEEP) {
  const file = `${service}.json`;
  const content = await readFile(join(catalogApps, file), "utf8");
  sources.push({ file, bytes: Buffer.byteLength(content), provider: JSON.parse(content) });
}
await writeFile(catalogIndex, JSON.stringify(createCatalogIndex(sources)));
console.log(`Pruned OpenConnector runtime to optional providers: ${KEEP.join(", ")}`);
