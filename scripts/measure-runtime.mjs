import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createConnectorRuntime } from "@oomol-lab/open-connector";
import { getConnectorBuildOptions } from "@oomol-lab/open-connector/build";

const providers = (process.argv.find((arg) => arg.startsWith("--providers=")) || "--providers=").slice("--providers=".length);
const selected = providers ? providers.split(",").filter(Boolean) : [];
const dataDir = join(tmpdir(), `any-connectors-measure-${process.pid}-${Date.now()}`);
const prepared = await getConnectorBuildOptions({ providers: selected });
const before = process.memoryUsage();
const started = performance.now();
const runtime = await createConnectorRuntime({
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
  logger: { error() {}, info() {}, warn() {} },
});
const startMs = Math.round(performance.now() - started);
const startRss = process.memoryUsage().rss;
let providersResponse = await runtime.fetch(new Request("http://127.0.0.1:4599/api/providers", { headers: { authorization: "Bearer measure-only-token" } }));
const providerList = await providersResponse.json();
const afterCatalogRss = process.memoryUsage().rss;
const actions = providerList.reduce((sum, provider) => sum + (provider.actions?.length || 0), 0);
console.log(JSON.stringify({
  providers: selected,
  startMs,
  rssBeforeMb: +(before.rss / 1048576).toFixed(1),
  rssStartMb: +(startRss / 1048576).toFixed(1),
  rssAfterCatalogMb: +(afterCatalogRss / 1048576).toFixed(1),
  providerCount: providerList.length,
  actionCount: actions,
}));
await runtime.close();
await prepared.dispose();
await rm(dataDir, { recursive: true, force: true });
