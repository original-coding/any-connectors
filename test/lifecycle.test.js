import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { strToU8, unzipSync, zipSync } from "fflate";
import { createApp } from "../src/app.js";
import { makeApp, installBundled, installPath, saveConnection } from "./helpers.js";

test("运行时 Token 轮换：旧 Token 失效，新 Token 生效", async () => {
  const ctx = await makeApp();
  try {
    let current = await ctx.json("/api/agent/token");
    assert.equal(current.data.token, "test-runtime-token-0123456789");
    const rotated = await ctx.json("/api/agent/token/rotate", { method: "POST", body: {} });
    assert.equal(rotated.response.status, 200);
    assert.notEqual(rotated.data.token, current.data.token);
    const old = await ctx.json("/api/status", { token: "test-runtime-token-0123456789" });
    assert.equal(old.response.status, 401);
    const fresh = await ctx.json("/api/status", { token: rotated.data.token });
    assert.equal(fresh.response.status, 200);
    // 轮换后旧 Token 对 Agent 入口同样立即失效，新 Token 由边缘与 runtime 共同接受。
    for (const path of ["/v1/health", "/mcp/tools"]) {
      const oldAgent = await ctx.json(path, { token: "test-runtime-token-0123456789" });
      assert.equal(oldAgent.response.status, 401, `轮换后旧 Token 访问 ${path} 应 401`);
      const freshAgent = await ctx.json(path, { token: rotated.data.token });
      assert.equal(freshAgent.response.status, 200, `轮换后新 Token 访问 ${path} 应 200`);
    }
    const publicDoc = await ctx.request("/openapi.json", { token: "test-runtime-token-0123456789" });
    assert.equal(publicDoc.status, 200);
    const again = await ctx.json("/api/agent/token", { token: rotated.data.token });
    assert.equal(again.data.token, rotated.data.token);
    // A restart with the original startup env token must not undo a rotation.
    await ctx.app.close();
    const restarted = createApp(ctx.config);
    await restarted.start();
    try {
      assert.equal(restarted.settings.token(), rotated.data.token);
    } finally { await restarted.close(); }
  } finally { await ctx.cleanup(); }
});

test("备份/恢复往返一致，恢复前校验，包与连接都能恢复", async () => {
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "hackernews");
    const before = await ctx.json("/api/connectors");
    assert.equal(before.data.connectors.length, 1);
    const backup = await ctx.request("/api/backup", { method: "POST" });
    assert.equal(backup.status, 200);
    assert.match(backup.headers.get("content-disposition") || "", /any-connectors-backup-/);
    const buffer = Buffer.from(await backup.arrayBuffer());
    assert.equal(buffer[0], 0x50);
    assert.equal(buffer[1], 0x4b);

    await ctx.request("/api/packages/hackernews", { method: "DELETE" });
    let afterDelete = await ctx.json("/api/connectors");
    assert.equal(afterDelete.data.connectors.length, 0);

    const form = new FormData();
    form.append("file", new File([buffer], "backup.zip", { type: "application/zip" }));
    const restored = await ctx.json("/api/restore", { method: "POST", body: form });
    assert.equal(restored.response.status, 200, JSON.stringify(restored.data));
    assert.equal(restored.data.restored, true);
    const afterRestore = await ctx.json("/api/connectors");
    assert.equal(afterRestore.data.connectors.length, 1);
    assert.equal(afterRestore.data.connectors[0].service, "hackernews");
    assert.equal(afterRestore.data.connectors[0].status, "connected");

    const entries = unzipSync(new Uint8Array(buffer));
    entries["data/settings.json"] = strToU8("{}");
    const corrupted = Buffer.from(zipSync(entries));
    const badForm = new FormData();
    badForm.append("file", new File([corrupted], "bad.zip", { type: "application/zip" }));
    const bad = await ctx.json("/api/restore", { method: "POST", body: badForm });
    assert.equal(bad.response.status, 400);
    assert.equal(bad.data.error.code, "invalid_backup");
    const stillThere = await ctx.json("/api/connectors");
    assert.equal(stillThere.data.connectors.length, 1);
  } finally { await ctx.cleanup(); }
});

test("恢复前校验 settings/master.key，损坏备份不会替换当前数据", async () => {
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "hackernews");
    const backup = await ctx.request("/api/backup", { method: "POST" });
    const entries = unzipSync(new Uint8Array(await backup.arrayBuffer()));
    const manifest = JSON.parse(new TextDecoder().decode(entries["manifest.json"]));
    const settings = strToU8("not valid settings json");
    entries["data/settings.json"] = settings;
    const record = manifest.files.find((entry) => entry.path === "settings.json");
    record.sha256 = createHash("sha256").update(Buffer.from(settings)).digest("hex");
    record.bytes = settings.length;
    entries["manifest.json"] = strToU8(JSON.stringify(manifest));
    const corrupted = Buffer.from(zipSync(entries));
    const form = new FormData();
    form.append("file", new File([corrupted], "bad-settings.zip", { type: "application/zip" }));
    const result = await ctx.json("/api/restore", { method: "POST", body: form });
    assert.equal(result.response.status, 400);
    assert.equal(result.data.error.code, "invalid_backup");
    const stillThere = await ctx.json("/api/connectors");
    assert.equal(stillThere.data.connectors.length, 1);
    assert.equal(stillThere.data.connectors[0].service, "hackernews");
  } finally { await ctx.cleanup(); }
});

test("重置清空包、连接、设置与日志，并生成新 Token", async () => {
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "wecom_mcp");
    await saveConnection(ctx.request, "wecom_mcp", { authType: "custom_credential", values: { mcpUrl: "https://example.invalid/mcp" } });
    const oldToken = (await ctx.json("/api/agent/token")).data.token;
    const first = await ctx.json("/api/reset", { method: "POST", body: { confirm: "WRONG" } });
    assert.equal(first.response.status, 400);
    const reset = await ctx.json("/api/reset", { method: "POST", body: { confirm: "RESET" } });
    assert.equal(reset.response.status, 200, JSON.stringify(reset.data));
    assert.notEqual(reset.data.token, oldToken);
    const connectors = await ctx.json("/api/connectors", { token: reset.data.token });
    assert.equal(connectors.data.connectors.length, 0);
    const old = await ctx.json("/api/status", { token: oldToken });
    assert.equal(old.response.status, 401);
    for (const path of ["/v1/health", "/mcp/tools"]) {
      const oldAgent = await ctx.json(path, { token: oldToken });
      assert.equal(oldAgent.response.status, 401, `重置后旧 Token 访问 ${path} 应 401`);
      const freshAgent = await ctx.json(path, { token: reset.data.token });
      assert.equal(freshAgent.response.status, 200, `重置后新 Token 访问 ${path} 应 200`);
    }
    const logs = await ctx.json("/api/logs", { token: reset.data.token });
    assert.equal(JSON.stringify(logs.data.entries).includes("package_installed"), false);
    assert.equal(JSON.stringify(logs.data.entries).includes("connection_saved"), false);
  } finally { await ctx.cleanup(); }
});

test("运行时队列在启动失败后仍可继续启停", async () => {
  const ctx = await makeApp();
  try {
    const originalOpen = ctx.app.runtime.open.bind(ctx.app.runtime);
    let attempts = 0;
    ctx.app.runtime.open = async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("sanitized startup failure");
      return originalOpen();
    };
    await assert.rejects(ctx.app.runtime.restart(), /sanitized startup failure/);
    await ctx.app.runtime.restart();
    const status = await ctx.json("/api/status");
    assert.equal(status.response.status, 200);
  } finally { await ctx.cleanup(); }
});

test("安装元数据损坏时包仍可列出并重新启用", async () => {
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "hackernews");
    const metadataPath = join(ctx.dataDir, "packages", "hackernews", ".installed.json");
    await writeFile(metadataPath, "{broken", { mode: 0o600 });
    const list = await ctx.json("/api/packages");
    assert.equal(list.data.installed.some((entry) => entry.service === "hackernews"), true);
    const disabled = await ctx.json("/api/connectors/hackernews/disable", { method: "POST" });
    assert.equal(disabled.response.status, 200);
    const metadata = JSON.parse(await readFile(metadataPath, "utf8"));
    assert.equal(metadata.enabled, false);
    assert.match(metadata.checksum, /^[0-9a-f]{64}$/);
  } finally { await ctx.cleanup(); }
});

test("凭据不进入日志、错误或备份文件名", async () => {
  const ctx = await makeApp();
  try {
    await installPath(ctx.app, ctx.request, "packages/zentao");
    const saved = await saveConnection(ctx.request, "zentao", { authType: "custom_credential", values: { baseUrl: "https://zentao.invalid", account: "zentao-account", password: "very-secret-zentao-password" } });
    assert.equal(saved.status, 400);
    assert.equal((await saved.text()).includes("very-secret-zentao-password"), false);
    const logs = await ctx.json("/api/logs");
    assert.equal(JSON.stringify(logs.data).includes("very-secret-zentao-password"), false);
    const backup = await ctx.request("/api/backup", { method: "POST" });
    assert.equal((backup.headers.get("content-disposition") || "").includes("very-secret"), false);
    const detail = await ctx.json("/api/connectors/zentao");
    assert.equal(JSON.stringify(detail.data).includes("very-secret-zentao-password"), false);
  } finally { await ctx.cleanup(); }
});
