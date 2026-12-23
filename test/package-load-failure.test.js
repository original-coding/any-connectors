import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { createApp } from "../src/app.js";
import {
  CREDENTIAL_PROVIDER,
  ECHO_PROVIDER,
  TOKEN,
  connectMcpClient,
  installTestProvider,
  makeApp,
  mountApp,
  testProviderPackageFiles,
} from "./helpers.js";

const BROKEN_ENTRY = "export const provider = {\n";

async function installBoth(ctx) {
  await installTestProvider(ctx, "echo");
  await installTestProvider(ctx, "credential");
}

async function breakEntry(ctx, service) {
  await writeFile(join(ctx.dataDir, "packages", service, "index.js"), BROKEN_ENTRY);
}

async function restoreEntry(ctx, service, kind) {
  const files = testProviderPackageFiles(kind);
  await writeFile(join(ctx.dataDir, "packages", service, "index.js"), files["index.js"]);
}

function requester(app, config) {
  return async (path, { method = "GET", body } = {}) => {
    const headers = new Headers({ authorization: `Bearer ${TOKEN}` });
    if (body !== undefined) headers.set("content-type", "application/json");
    const response = await app.fetch(new Request(`${config.publicOrigin}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : undefined; } catch { data = text; }
    return { response, data };
  };
}

test("启用包入口损坏后重启与冷重建应用仍可启动", async () => {
  const ctx = await makeApp();
  let rebuilt;
  try {
    await installBoth(ctx);
    await breakEntry(ctx, ECHO_PROVIDER.service);

    // 重启已有应用：坏包不再阻断 runtime 重建。
    await ctx.app.runtime.restart();
    assert.equal((await ctx.request("/health")).status, 200);
    const restarted = await ctx.json("/api/connectors");
    assert.equal(restarted.response.status, 200, JSON.stringify(restarted.data));
    assert.equal(
      restarted.data.connectors.find((entry) => entry.service === ECHO_PROVIDER.service)?.status,
      "load_failed",
    );

    // 关闭旧 app，用同一 dataDir 冷重建：启动仍成功。
    await ctx.app.close();
    rebuilt = createApp(ctx.config);
    await rebuilt.start();
    const request = requester(rebuilt, ctx.config);
    assert.equal((await request("/health")).response.status, 200);
    const listed = await request("/api/connectors");
    assert.equal(listed.response.status, 200, JSON.stringify(listed.data));
    assert.equal(
      listed.data.connectors.find((entry) => entry.service === ECHO_PROVIDER.service)?.status,
      "load_failed",
    );
  } finally {
    await rebuilt?.close();
    await ctx.cleanup();
  }
});

test("加载失败状态：列表 load_failed、仅包信息详情，包与安装元数据不变，日志脱敏", async () => {
  const ctx = await makeApp();
  try {
    await installBoth(ctx);
    const packageDir = join(ctx.dataDir, "packages", ECHO_PROVIDER.service);
    const installedJsonPath = join(packageDir, ".installed.json");
    const metadataBefore = await readFile(installedJsonPath, "utf8");
    const connectorBefore = await readFile(join(packageDir, "connector.json"), "utf8");

    await breakEntry(ctx, ECHO_PROVIDER.service);
    const entriesAfterBreak = (await readdir(packageDir)).sort();
    await ctx.app.runtime.restart();

    const list = await ctx.json("/api/connectors");
    assert.equal(list.response.status, 200, JSON.stringify(list.data));
    const failed = list.data.connectors.find((entry) => entry.service === ECHO_PROVIDER.service);
    assert.equal(failed.status, "load_failed");
    assert.equal(failed.kind, "custom");
    assert.equal(failed.actionCount, 0);
    assert.equal(failed.displayName, ECHO_PROVIDER.displayName);
    assert.equal(failed.version, "1.0.0");
    assert.equal(failed.source, "test fixture");
    assert.deepEqual(failed.categories, []);
    assert.deepEqual(failed.authTypes, []);
    assert.deepEqual(failed.authLabels, []);
    assert.equal(failed.loadError.code, "package_load_failed");
    assert.match(failed.loadError.message, /加载失败/);
    assert.match(failed.loadError.message, /[\u4e00-\u9fff]/);
    assert.equal(/\n\s+at\s/.test(failed.loadError.message), false);
    assert.equal(failed.loadError.message.includes(ctx.dataDir), false);
    assert.equal(failed.loadError.message.includes("/tmp/"), false);
    assert.equal(failed.connection, undefined);

    const normal = list.data.connectors.find((entry) => entry.service === CREDENTIAL_PROVIDER.service);
    assert.equal(normal.status, "not_configured");
    assert.equal(normal.actionCount, 1);
    assert.equal(normal.loadError, undefined);

    // load_failed 只出现在“全部”，不进入“已禁用”筛选，也不计入禁用。
    const disabledFilter = await ctx.json("/api/connectors?status=disabled");
    assert.equal(disabledFilter.data.connectors.some((entry) => entry.service === ECHO_PROVIDER.service), false);
    assert.equal(list.data.connectors.filter((entry) => entry.status === "load_failed").length, 1);
    assert.equal(list.data.connectors.filter((entry) => entry.status === "disabled").length, 0);

    // 失败详情：仅包信息，不抛错、不依赖 runtime provider。
    const detail = await ctx.json(`/api/connectors/${ECHO_PROVIDER.service}`);
    assert.equal(detail.response.status, 200, JSON.stringify(detail.data));
    assert.equal(detail.data.service, ECHO_PROVIDER.service);
    assert.equal(detail.data.displayName, ECHO_PROVIDER.displayName);
    assert.equal(detail.data.loadFailedPackage, true);
    assert.deepEqual(detail.data.loadError, failed.loadError);
    assert.equal(detail.data.package.enabled, true);
    assert.equal(detail.data.package.service, ECHO_PROVIDER.service);
    assert.equal(detail.data.package.version, "1.0.0");
    assert.equal(detail.data.actions, undefined);
    assert.equal(detail.data.disabledPackage, undefined);
    assert.equal(detail.data.connection, undefined);

    // 正常包详情不受影响。
    const normalDetail = await ctx.json(`/api/connectors/${CREDENTIAL_PROVIDER.service}`);
    assert.equal(normalDetail.response.status, 200, JSON.stringify(normalDetail.data));
    assert.equal(normalDetail.data.loadFailedPackage, undefined);
    assert.equal(normalDetail.data.disabledPackage, undefined);
    assert.equal(normalDetail.data.actionCount, 1);
    assert.equal(normalDetail.data.actions[0].id, `${CREDENTIAL_PROVIDER.service}.whoami`);

    // 失败不删除包、不修改 .installed.json 与包文件。
    assert.equal(await readFile(installedJsonPath, "utf8"), metadataBefore);
    assert.equal(JSON.parse(metadataBefore).enabled, true);
    assert.equal(await readFile(join(packageDir, "connector.json"), "utf8"), connectorBefore);
    assert.deepEqual((await readdir(packageDir)).sort(), entriesAfterBreak);
    assert.equal(entriesAfterBreak.includes("index.js"), true);
    const packages = await ctx.json("/api/packages");
    assert.equal(packages.data.installed.find((entry) => entry.service === ECHO_PROVIDER.service).enabled, true);

    // 日志：package_load_failed 含 service 与错误码，不含堆栈、绝对路径或包正文。
    const logText = await readFile(join(ctx.dataDir, "logs", "app.log"), "utf8");
    const events = logText.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
    const failureLogs = events.filter((event) => event.event === "package_load_failed");
    assert.equal(failureLogs.length, 1);
    assert.equal(failureLogs[0].service, ECHO_PROVIDER.service);
    assert.equal(failureLogs[0].errorCode, "package_load_failed");
    assert.equal(failureLogs[0].message, undefined);
    assert.equal(logText.includes(ctx.dataDir), false);
    assert.equal(logText.includes("/tmp/"), false);
    const started = events.filter((event) => event.event === "runtime_started").at(-1);
    assert.deepEqual(started.failedProviders, [ECHO_PROVIDER.service]);
    assert.deepEqual(started.loadedProviders, [CREDENTIAL_PROVIDER.service]);
  } finally {
    await ctx.cleanup();
  }
});

test("失败 Provider 不进入 MCP、/v1 与动作目录，其他 Provider 仍可执行", async () => {
  const ctx = await makeApp();
  let mounted;
  let mcp;
  try {
    await installBoth(ctx);
    await breakEntry(ctx, ECHO_PROVIDER.service);
    await ctx.app.runtime.restart();
    const saved = await ctx.json(`/api/connections/${CREDENTIAL_PROVIDER.service}`, {
      method: "PUT",
      body: { authType: "api_key", values: { apiKey: "load-failure-probe-secret" } },
    });
    assert.equal(saved.response.status, 200, JSON.stringify(saved.data));

    mounted = await mountApp(ctx.app);
    mcp = await connectMcpClient(mounted.url, TOKEN);
    const { client } = mcp;

    // MCP list_apps：失败包不出现，正常包出现。
    const apps = await client.callTool({ name: "list_apps", arguments: {} });
    assert.deepEqual(apps.structuredContent.data, [
      { service: CREDENTIAL_PROVIDER.service, displayName: CREDENTIAL_PROVIDER.displayName },
    ]);

    // MCP search_actions：失败包动作不可见；正常包可见。
    const searchFailed = await client.callTool({ name: "search_actions", arguments: { query: "echo", limit: 10 } });
    assert.equal(searchFailed.structuredContent.data.some((entry) => entry.id.startsWith(`${ECHO_PROVIDER.service}.`)), false);
    const searchNormal = await client.callTool({ name: "search_actions", arguments: { query: "whoami", service: CREDENTIAL_PROVIDER.service } });
    assert.equal(
      searchNormal.structuredContent.data.some((entry) => entry.id === `${CREDENTIAL_PROVIDER.service}.whoami` && entry.available === true),
      true,
    );

    // MCP execute_action：失败包动作不可用；正常包可执行。
    const mcpFailed = await client.callTool({
      name: "execute_action",
      arguments: { actionId: `${ECHO_PROVIDER.service}.echo`, input: { message: "hi" } },
    });
    assert.equal(mcpFailed.isError, true);
    assert.equal(mcpFailed.structuredContent.error.code, "unknown_action");
    const mcpNormal = await client.callTool({
      name: "execute_action",
      arguments: { actionId: `${CREDENTIAL_PROVIDER.service}.whoami`, input: { message: "still works" } },
    });
    assert.equal(mcpNormal.isError, undefined);
    assert.deepEqual(mcpNormal.structuredContent.data, { hasKey: true, message: "still works" });

    // /v1：provider 与动作目录不含失败包，正常包动作可执行。
    const providers = await ctx.json("/v1/providers");
    assert.equal(providers.response.status, 200);
    assert.deepEqual(providers.data.data.map((entry) => entry.service).sort(), [CREDENTIAL_PROVIDER.service]);
    const allActions = await ctx.json("/v1/actions");
    assert.equal(allActions.response.status, 200);
    assert.equal(JSON.stringify(allActions.data).includes(`${ECHO_PROVIDER.service}.`), false);
    const v1SearchFailed = await ctx.json(`/v1/actions/search?query=echo&service=${ECHO_PROVIDER.service}`);
    assert.equal(v1SearchFailed.response.status, 200);
    assert.equal(v1SearchFailed.data.data.some((entry) => entry.id.startsWith(`${ECHO_PROVIDER.service}.`)), false);
    const v1SearchNormal = await ctx.json(`/v1/actions/search?query=whoami&service=${CREDENTIAL_PROVIDER.service}`);
    assert.equal(v1SearchNormal.data.data.some((entry) => entry.id === `${CREDENTIAL_PROVIDER.service}.whoami`), true);
    const v1Failed = await ctx.json(`/v1/actions/${ECHO_PROVIDER.service}.echo`, { method: "POST", body: { input: { message: "hi" } } });
    assert.equal(v1Failed.response.status, 404);
    assert.equal(v1Failed.data.errorCode, "unknown_action");
    const v1Normal = await ctx.json(`/v1/actions/${CREDENTIAL_PROVIDER.service}.whoami`, {
      method: "POST", body: { input: { message: "v1 works" } },
    });
    assert.equal(v1Normal.response.status, 200, JSON.stringify(v1Normal.data));
    assert.deepEqual(v1Normal.data.data, { hasKey: true, message: "v1 works" });

    // /api/providers 与 /api/actions*：失败包不注册 Provider 与动作。
    const adminProviders = await ctx.json("/api/providers");
    assert.equal(adminProviders.response.status, 200);
    assert.equal(adminProviders.data.some((entry) => entry.service === ECHO_PROVIDER.service), false);
    const adminActions = await ctx.json("/api/actions");
    assert.equal(adminActions.response.status, 200);
    assert.equal(JSON.stringify(adminActions.data).includes(`${ECHO_PROVIDER.service}.`), false);
    const adminSearch = await ctx.json(`/api/actions/search?query=echo&service=${ECHO_PROVIDER.service}`);
    assert.equal(adminSearch.response.status, 200);
    assert.equal(JSON.stringify(adminSearch.data).includes(`${ECHO_PROVIDER.service}.`), false);
    const failedDetail = await ctx.json(`/api/actions/${ECHO_PROVIDER.service}.echo`);
    assert.equal(failedDetail.response.status, 404);
    const failedGuide = await ctx.request(`/api/actions/${ECHO_PROVIDER.service}.echo/agent.md`);
    assert.equal(failedGuide.status, 404);
    const normalDetail = await ctx.json(`/api/actions/${CREDENTIAL_PROVIDER.service}.whoami`);
    assert.equal(normalDetail.response.status, 200);
  } finally {
    await mcp?.close();
    await mounted?.close();
    await ctx.cleanup();
  }
});

test("加载失败包可经导出核心导出，zip 只含包内现状文件", async () => {
  const ctx = await makeApp();
  try {
    await installBoth(ctx);
    const packageDir = join(ctx.dataDir, "packages", ECHO_PROVIDER.service);
    const connectorJson = await readFile(join(packageDir, "connector.json"), "utf8");
    const installedJson = await readFile(join(packageDir, ".installed.json"), "utf8");
    await breakEntry(ctx, ECHO_PROVIDER.service);
    await ctx.app.runtime.restart();

    // 失败状态确认。
    const failed = (await ctx.json("/api/connectors")).data.connectors
      .find((entry) => entry.service === ECHO_PROVIDER.service);
    assert.equal(failed.status, "load_failed");

    // 导出核心不依赖加载状态：失败包按当前安装目录导出。
    const exported = await ctx.app.packages.exportPackage(ECHO_PROVIDER.service, "installed");
    assert.equal(Buffer.isBuffer(exported.buffer), true);
    assert.equal(exported.filename, `${ECHO_PROVIDER.service}-1.0.0.zip`);
    assert.equal(exported.service, ECHO_PROVIDER.service);
    assert.equal(exported.version, "1.0.0");
    assert.equal(exported.sha256, createHash("sha256").update(exported.buffer).digest("hex"));
    assert.match(exported.sha256, /^[0-9a-f]{64}$/);

    const files = unzipSync(new Uint8Array(exported.buffer));
    const names = Object.keys(files).sort();
    assert.equal(names.includes(`${ECHO_PROVIDER.service}/connector.json`), true);
    assert.equal(names.includes(`${ECHO_PROVIDER.service}/index.js`), true);
    assert.equal(strFromU8(files[`${ECHO_PROVIDER.service}/connector.json`]), connectorJson);
    assert.equal(strFromU8(files[`${ECHO_PROVIDER.service}/index.js`]), BROKEN_ENTRY);
    assert.equal(names.some((name) => name.includes(".installed.json")), false);
    assert.equal(names.some((name) => name.includes("node_modules")), false, "宿主 node_modules 链接不应进入 zip");
    assert.equal(names.some((name) => name.startsWith(".install-")), false);

    // 导出不改变失败状态、包文件与安装元数据。
    assert.equal(await readFile(join(packageDir, ".installed.json"), "utf8"), installedJson);
    assert.equal(await readFile(join(packageDir, "index.js"), "utf8"), BROKEN_ENTRY);
    const after = (await ctx.json("/api/connectors")).data.connectors
      .find((entry) => entry.service === ECHO_PROVIDER.service);
    assert.equal(after.status, "load_failed");
    assert.deepEqual(after.loadError, failed.loadError);
  } finally {
    await ctx.cleanup();
  }
});

test("恢复路径：修复入口后重启恢复；禁用失败包回到 disabledPackage，修复后启用恢复；重装有效包恢复", async () => {
  const ctx = await makeApp();
  try {
    await installBoth(ctx);
    const service = ECHO_PROVIDER.service;
    const actionId = `${service}.echo`;
    const executeEcho = () => ctx.json(`/v1/actions/${actionId}`, { method: "POST", body: { input: { message: "recovered" } } });
    const listEntry = async () => (await ctx.json("/api/connectors")).data.connectors.find((entry) => entry.service === service);
    const assertRecovered = async () => {
      const entry = await listEntry();
      assert.notEqual(entry.status, "load_failed");
      assert.equal(entry.loadError, undefined);
      assert.equal(entry.actionCount, 1);
      const detail = await ctx.json(`/api/connectors/${service}`);
      assert.equal(detail.response.status, 200, JSON.stringify(detail.data));
      assert.equal(detail.data.loadFailedPackage, undefined);
      assert.equal(detail.data.disabledPackage, undefined);
      assert.equal(detail.data.actionCount, 1);
      assert.equal(detail.data.actions[0].id, actionId);
      const executed = await executeEcho();
      assert.equal(executed.response.status, 200, JSON.stringify(executed.data));
      assert.deepEqual(executed.data.data, { echo: { message: "recovered" } });
    };

    // 1) 破坏入口 -> 失败；修复入口后重启恢复。
    await breakEntry(ctx, service);
    await ctx.app.runtime.restart();
    assert.equal((await listEntry()).status, "load_failed");
    await restoreEntry(ctx, service, "echo");
    await ctx.app.runtime.restart();
    await assertRecovered();
    // 恢复后失败状态清除，运行日志的最近一次启动无失败 Provider。
    const logsAfterFix = (await readFile(join(ctx.dataDir, "logs", "app.log"), "utf8"))
      .trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
    assert.deepEqual(logsAfterFix.filter((event) => event.event === "runtime_started").at(-1).failedProviders, []);

    // 2) 再次破坏 -> 失败；禁用失败包 -> 详情走 disabledPackage、列表为 disabled，不进入已禁用筛选之外的状态。
    await breakEntry(ctx, service);
    await ctx.app.runtime.restart();
    assert.equal((await listEntry()).status, "load_failed");
    const disabled = await ctx.json(`/api/connectors/${service}/disable`, { method: "POST", body: {} });
    assert.equal(disabled.response.status, 200, JSON.stringify(disabled.data));
    assert.equal(disabled.data.enabled, false);
    const disabledEntry = await listEntry();
    assert.equal(disabledEntry.status, "disabled");
    assert.equal(disabledEntry.loadError, undefined);
    const disabledFilter = await ctx.json("/api/connectors?status=disabled");
    assert.equal(disabledFilter.data.connectors.some((entry) => entry.service === service), true);
    const disabledDetail = await ctx.json(`/api/connectors/${service}`);
    assert.equal(disabledDetail.response.status, 200, JSON.stringify(disabledDetail.data));
    assert.equal(disabledDetail.data.disabledPackage, true);
    assert.equal(disabledDetail.data.loadFailedPackage, undefined);
    assert.equal(disabledDetail.data.loadError, undefined);
    assert.equal(disabledDetail.data.package.enabled, false);
    // 禁用后动作仍不可用。
    assert.equal((await executeEcho()).response.status, 404);

    // 修复入口后重新启用 -> 恢复。
    await restoreEntry(ctx, service, "echo");
    const enabled = await ctx.json(`/api/connectors/${service}/enable`, { method: "POST", body: {} });
    assert.equal(enabled.response.status, 200, JSON.stringify(enabled.data));
    assert.equal(enabled.data.enabled, true);
    await assertRecovered();

    // 3) 再次破坏 -> 失败；重装有效包 -> 恢复。
    await breakEntry(ctx, service);
    await ctx.app.runtime.restart();
    assert.equal((await listEntry()).status, "load_failed");
    const reinstalled = await installTestProvider(ctx, "echo");
    assert.equal(reinstalled.service, service);
    await assertRecovered();
  } finally {
    await ctx.cleanup();
  }
});

test("失败错误信息脱敏：不泄露绝对路径、堆栈与包外路径", async () => {
  const ctx = await makeApp();
  try {
    await installBoth(ctx);
    const service = ECHO_PROVIDER.service;
    const entry = join(ctx.dataDir, "packages", service, "index.js");

    // 1) 入口导入缺失模块：Node 的 error.message 含包内绝对路径，需净化为 <package>。
    await writeFile(entry, 'import missing from "./missing-helper.js";\nexport const provider = { definition: {}, load: async () => ({}) };\n');
    await ctx.app.runtime.restart();
    let failed = (await ctx.json("/api/connectors")).data.connectors.find((item) => item.service === service);
    assert.equal(failed.status, "load_failed");
    assert.equal(failed.loadError.code, "package_load_failed");
    assert.equal(failed.loadError.message.includes(ctx.dataDir), false, failed.loadError.message);
    assert.equal(failed.loadError.message.includes("/tmp/"), false, failed.loadError.message);
    assert.equal(/\n/.test(failed.loadError.message), false);
    assert.match(failed.loadError.message, /<package>/);
    assert.equal(failed.loadError.message.length <= 300, true);

    // 2) 入口抛错并携带包外绝对路径与换行堆栈：路径被替换，堆栈被丢弃。
    await writeFile(
      entry,
      'throw new Error("boom at /etc/private-host-path\\n    at secretStack (file:///home/operator/secret.js:1:1)");\n',
    );
    await ctx.app.runtime.restart();
    failed = (await ctx.json("/api/connectors")).data.connectors.find((item) => item.service === service);
    assert.equal(failed.status, "load_failed");
    assert.equal(failed.loadError.message.includes("/etc/private-host-path"), false, failed.loadError.message);
    assert.equal(failed.loadError.message.includes("secretStack"), false, failed.loadError.message);
    assert.equal(failed.loadError.message.includes("operator"), false, failed.loadError.message);
    assert.equal(failed.loadError.message.includes(ctx.dataDir), false, failed.loadError.message);
    assert.match(failed.loadError.message, /<path>/);
    assert.equal(failed.loadError.message.length <= 300, true);

    // 3) 入口导出 CustomProvider 但 definition.service 与清单不一致：保留失败错误自身的 code。
    await writeFile(
      entry,
      'export const provider = { definition: { service: "other_service", actions: [] }, load: async () => ({ executors: {} }) };\n',
    );
    await ctx.app.runtime.restart();
    failed = (await ctx.json("/api/connectors")).data.connectors.find((item) => item.service === service);
    assert.equal(failed.status, "load_failed");
    assert.equal(failed.loadError.code, "invalid_package");
    assert.match(failed.loadError.message, /definition\.service/);

    // 详情与日志同样不泄露路径；正常包仍正常加载。
    const detail = await ctx.json(`/api/connectors/${service}`);
    assert.equal(detail.data.loadFailedPackage, true);
    assert.equal(detail.data.loadError.message.includes("/etc/private-host-path"), false);
    const logText = await readFile(join(ctx.dataDir, "logs", "app.log"), "utf8");
    assert.equal(logText.includes(ctx.dataDir), false);
    assert.equal(logText.includes("/etc/private-host-path"), false);
    const normal = (await ctx.json("/api/connectors")).data.connectors
      .find((item) => item.service === CREDENTIAL_PROVIDER.service);
    assert.equal(normal.status, "not_configured");
    assert.equal(normal.actionCount, 1);
  } finally {
    await ctx.cleanup();
  }
});
