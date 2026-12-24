import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadConfig } from "../src/config.js";

test("应用版本号来自 package.json，健康检查与 Windows 安装版本一致", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8"));
  assert.match(manifest.version, /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/);
  assert.equal(loadConfig({}).version, manifest.version);
  const installScript = await readFile("deploy/windows/install.ps1", "utf8");
  assert.match(installScript, new RegExp(`\\$version = '${manifest.version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}'`));
});
