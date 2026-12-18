import test from "node:test";
import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

test("内置 Provider 包与默认裁剪列表一致，且代码/目录存在", async () => {
  const source = await readFile("scripts/prune-runtime.mjs", "utf8");
  const match = /const KEEP = \[([^\]]+)\];/s.exec(source);
  assert.ok(match, "prune-runtime.mjs 缺少 KEEP 列表");
  const keep = [...match[1].matchAll(/"([^"]+)"/g)].map((entry) => entry[1]).sort();
  const builtin = [];
  for (const entry of await readdir("packages", { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifest = JSON.parse(await readFile(join("packages", entry.name, "connector.json"), "utf8"));
    if (manifest.builtinService) builtin.push(manifest.builtinService);
  }
  assert.deepEqual(builtin.sort(), keep);
  for (const service of keep) {
    await access(join("node_modules", "@oomol-lab", "open-connector", "assets", "open-connector", "catalog", "apps", `${service}.json`));
    await access(join("node_modules", "@oomol-lab", "open-connector", "src", "providers", service, "executors.js"));
  }
});
