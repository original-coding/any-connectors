import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadConfig } from "../src/config.js";
import { connectMcpClient, makeApp, mountApp, TOKEN } from "./helpers.js";
import { assertReleaseVersion } from "../scripts/release-version.mjs";

test("应用版本号来自 package.json，并传递到健康检查、MCP 与 Windows 安装版本", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8"));
  assert.match(manifest.version, /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/);
  assert.equal(loadConfig({}).version, manifest.version);
  assert.equal(loadConfig({}).healthCheckIntervalMs, 60_000);
  assert.equal(loadConfig({ ANY_CONNECTORS_HEALTH_CHECK_INTERVAL_MS: "0" }).healthCheckIntervalMs, 0);
  assert.equal(loadConfig({ ANY_CONNECTORS_MCP_CHECK_INTERVAL_MS: "0" }).healthCheckIntervalMs, 0);
  assert.throws(() => loadConfig({ ANY_CONNECTORS_HEALTH_CHECK_INTERVAL_MS: "-1" }), /non-negative integer/);
  const installScript = await readFile("deploy/windows/install.ps1", "utf8");
  assert.match(installScript, /release\.json/);
  assert.match(installScript, /app\\package\.json/);
  assert.equal(installScript.includes(`$version = '${manifest.version}'`), false, "Windows 安装脚本不应硬编码应用版本");
  assert.doesNotThrow(() => assertReleaseVersion(manifest.version, [`release-v${manifest.version}`, "release-note"]));
  assert.doesNotThrow(() => assertReleaseVersion(manifest.version, [`v${manifest.version}`]), "非发布 tag 不参与发布版本校验");
  assert.throws(() => assertReleaseVersion("0.0.1", [`release-v${manifest.version}`]), /不一致/);

  const ctx = await makeApp({ version: "9.9.9" });
  const mounted = await mountApp(ctx.app);
  try {
    const { client, close } = await connectMcpClient(mounted.url, TOKEN);
    assert.deepEqual(client.getServerVersion(), { name: "oomol-connect", version: "9.9.9" });
    await close();
  } finally {
    await mounted.close();
    await ctx.cleanup();
  }
});
