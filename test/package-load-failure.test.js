import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { createApp } from "../src/app.js";
import {
  CREDENTIAL_PROVIDER,
  ECHO_PROVIDER,
  TOKEN,
  connectMcpClient,
  createRequester,
  installTestProvider,
  makeApp,
  mountApp,
  testProviderPackageFiles,
} from "./helpers.js";

const BROKEN_ENTRY = "export const provider = {\n";

function brokenDefinitionEntry(service, actionService) {
  const action = {
    id: `${service}.echo`,
    service: actionService,
    name: "echo",
    description: "Action with a broken provider ownership.",
    operationType: "read",
    requiredScopes: [],
    providerPermissions: [],
    inputSchema: { type: "object" },
    outputSchema: { type: "object" },
  };
  return `export const provider = {
  definition: {
    service: ${JSON.stringify(service)},
    displayName: "Echo Probe",
    categories: ["Test"],
    authTypes: ["no_auth"],
    auth: [{ type: "no_auth" }],
    actions: [${JSON.stringify(action, null, 2)}],
  },
  load: async () => ({ executors: {} }),
};
`;
}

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
    const cold = createRequester(rebuilt, ctx.config);
    assert.equal((await cold.request("/health")).status, 200);
    const listed = await cold.json("/api/connectors");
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

test("失败错误信息脱敏：含空格路径的外部缺失模块不泄露路径片段", async () => {
  const ctx = await makeApp();
  const externalRoot = await mkdtemp(join(tmpdir(), "any-connectors-external-"));
  try {
    await installBoth(ctx);
    const service = ECHO_PROVIDER.service;
    const entry = join(ctx.dataDir, "packages", service, "index.js");
    const spacedDirectory = join(externalRoot, "John Doe");
    await mkdir(spacedDirectory, { recursive: true });
    const missingModule = join(spacedDirectory, "missing-helper.js");

    // 1) 入口静态 import 位于含空格路径的外部缺失模块：Node 的错误消息包含两段绝对路径。
    await writeFile(
      entry,
      `import missing from ${JSON.stringify(missingModule)};\nexport const provider = { definition: {}, load: async () => ({}) };\n`,
    );
    await ctx.app.runtime.restart();
    let failed = (await ctx.json("/api/connectors")).data.connectors.find((item) => item.service === service);
    assert.equal(failed.status, "load_failed");
    assert.equal(failed.loadError.code, "package_load_failed");
    for (const fragment of ["John Doe", "John", "Doe", "missing-helper", externalRoot, ctx.dataDir, process.cwd(), "/tmp", "file://"]) {
      assert.equal(
        failed.loadError.message.includes(fragment),
        false,
        `加载失败消息不应残留路径片段 ${JSON.stringify(fragment)}：${failed.loadError.message}`,
      );
    }
    assert.equal(/\n\s+at\s/.test(failed.loadError.message), false);
    assert.match(failed.loadError.message, /加载失败/);
    assert.match(failed.loadError.message, /[\u4e00-\u9fff]/);
    assert.match(failed.loadError.message, /<path>/);
    assert.equal(failed.loadError.message.length <= 300, true);

    // 2) 入口抛错同时携带 POSIX、Windows 盘符与 file:// 的含空格路径：整段替换，不残留片段。
    const thrown = "boom at /tmp/John Doe/posix-host.js, C:\\Users\\John Doe\\win-host.js and file:///tmp/John Doe/url-host.js";
    await writeFile(entry, `throw new Error(${JSON.stringify(thrown)});\n`);
    await ctx.app.runtime.restart();
    failed = (await ctx.json("/api/connectors")).data.connectors.find((item) => item.service === service);
    assert.equal(failed.status, "load_failed");
    for (const fragment of ["John Doe", "John", "Doe", "posix-host", "win-host", "url-host", "Users", "/tmp", "file://", ctx.dataDir, process.cwd()]) {
      assert.equal(
        failed.loadError.message.includes(fragment),
        false,
        `加载失败消息不应残留路径片段 ${JSON.stringify(fragment)}：${failed.loadError.message}`,
      );
    }
    assert.match(failed.loadError.message, /<path>/);
    assert.equal(failed.loadError.message.length <= 300, true);

    // 详情与日志同样不泄露。
    const detail = await ctx.json(`/api/connectors/${service}`);
    assert.equal(detail.data.loadFailedPackage, true);
    assert.equal(detail.data.loadError.message.includes("John Doe"), false);
    assert.equal(detail.data.loadError.message.includes("/tmp"), false);
    const logText = await readFile(join(ctx.dataDir, "logs", "app.log"), "utf8");
    assert.equal(logText.includes("John Doe"), false);
    assert.equal(logText.includes("/tmp"), false);
    assert.equal(logText.includes(ctx.dataDir), false);
    const normal = (await ctx.json("/api/connectors")).data.connectors
      .find((item) => item.service === CREDENTIAL_PROVIDER.service);
    assert.equal(normal.status, "not_configured");
    assert.equal(normal.actionCount, 1);
  } finally {
    await ctx.cleanup();
    await rm(externalRoot, { recursive: true, force: true });
  }
});

test("外部改坏 Provider 定义为 action 归属错误后重启/冷启动按包降级，失败包可导出，修复后恢复", async () => {
  const ctx = await makeApp();
  let rebuilt;
  try {
    await installBoth(ctx);
    const service = ECHO_PROVIDER.service;
    const credentialService = CREDENTIAL_PROVIDER.service;
    const saved = await ctx.json(`/api/connections/${credentialService}`, {
      method: "PUT",
      body: { authType: "api_key", values: { apiKey: "definition-degrade-probe-secret" } },
    });
    assert.equal(saved.response.status, 200, JSON.stringify(saved.data));
    const executeCredential = (request) => request(`/v1/actions/${credentialService}.whoami`, {
      method: "POST", body: { input: { message: "still-works" } },
    });
    const executeEcho = (request) => request(`/v1/actions/${service}.echo`, {
      method: "POST", body: { input: { message: "recovered" } },
    });

    const brokenEntry = brokenDefinitionEntry(service, "other_service");
    const entryPath = join(ctx.dataDir, "packages", service, "index.js");
    await writeFile(entryPath, brokenEntry);

    // 1) 重启：仅该包降级为 invalid_package，其他 Provider 仍可执行。
    await ctx.app.runtime.restart();
    assert.equal((await ctx.request("/health")).status, 200);
    const list = await ctx.json("/api/connectors");
    assert.equal(list.response.status, 200, JSON.stringify(list.data));
    const failed = list.data.connectors.find((entry) => entry.service === service);
    assert.equal(failed.status, "load_failed");
    assert.equal(failed.kind, "custom");
    assert.equal(failed.actionCount, 0);
    assert.equal(failed.loadError.code, "invalid_package");
    assert.match(failed.loadError.message, /加载失败/);
    assert.match(failed.loadError.message, /[\u4e00-\u9fff]/);
    assert.match(failed.loadError.message, /actions\[0\].*归属/);
    assert.equal(failed.loadError.message.includes(ctx.dataDir), false, failed.loadError.message);
    assert.equal(failed.loadError.message.includes("/tmp"), false, failed.loadError.message);
    assert.equal(/\n\s+at\s/.test(failed.loadError.message), false);
    assert.equal(failed.loadError.message.length <= 300, true);
    const credential = list.data.connectors.find((entry) => entry.service === credentialService);
    assert.equal(credential.status, "connected");
    assert.equal(credential.actionCount, 1);
    const detail = await ctx.json(`/api/connectors/${service}`);
    assert.equal(detail.response.status, 200, JSON.stringify(detail.data));
    assert.equal(detail.data.loadFailedPackage, true);
    assert.equal(detail.data.loadError.code, "invalid_package");
    const credentialResult = await executeCredential(ctx.json);
    assert.equal(credentialResult.response.status, 200, JSON.stringify(credentialResult.data));
    assert.deepEqual(credentialResult.data.data, { hasKey: true, message: "still-works" });

    // 失败状态来自本次加载记录，日志带 invalid_package 错误码且无路径/堆栈。
    const logs = (await readFile(join(ctx.dataDir, "logs", "app.log"), "utf8"))
      .trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
    const failedLogs = logs.filter((event) => event.event === "package_load_failed");
    assert.equal(failedLogs.length, 1);
    assert.equal(failedLogs[0].service, service);
    assert.equal(failedLogs[0].errorCode, "invalid_package");
    assert.equal(failedLogs[0].message, undefined);
    const started = logs.filter((event) => event.event === "runtime_started").at(-1);
    assert.deepEqual(started.failedProviders, [service]);
    assert.deepEqual(started.loadedProviders, [credentialService]);

    // 失败包仍可导出：zip 保留当前（损坏定义的）入口文件，不含安装元数据。
    const exportResponse = await ctx.request(`/api/packages/${service}/export`);
    assert.equal(exportResponse.status, 200);
    const entries = unzipSync(new Uint8Array(await exportResponse.arrayBuffer()));
    assert.equal(strFromU8(entries[`${service}/index.js`]), brokenEntry);
    assert.equal(entries[`${service}/connector.json`] !== undefined, true);
    assert.equal(Object.keys(entries).some((name) => name.includes(".installed.json")), false);

    // 2) 冷启动：同一 dataDir 新建应用仍可启动，坏定义包继续按包降级。
    await ctx.app.close();
    rebuilt = createApp(ctx.config);
    await rebuilt.start();
    const cold = createRequester(rebuilt, ctx.config);
    assert.equal((await cold.request("/health")).status, 200);
    const coldList = await cold.json("/api/connectors");
    assert.equal(coldList.response.status, 200, JSON.stringify(coldList.data));
    const coldFailed = coldList.data.connectors.find((entry) => entry.service === service);
    assert.equal(coldFailed.status, "load_failed");
    assert.equal(coldFailed.loadError.code, "invalid_package");
    assert.equal(coldFailed.loadError.message.includes(ctx.dataDir), false);
    const coldCredential = await executeCredential(cold.json);
    assert.equal(coldCredential.response.status, 200, JSON.stringify(coldCredential.data));
    assert.deepEqual(coldCredential.data.data, { hasKey: true, message: "still-works" });

    // 3) 修复定义后重启：失败状态清除，动作恢复，其他 Provider 不受影响。
    await writeFile(entryPath, testProviderPackageFiles("echo")["index.js"]);
    await rebuilt.runtime.restart();
    const fixedList = await cold.json("/api/connectors");
    assert.equal(fixedList.response.status, 200, JSON.stringify(fixedList.data));
    const fixed = fixedList.data.connectors.find((entry) => entry.service === service);
    assert.notEqual(fixed.status, "load_failed");
    assert.equal(fixed.loadError, undefined);
    assert.equal(fixed.actionCount, 1);
    const fixedDetail = await cold.json(`/api/connectors/${service}`);
    assert.equal(fixedDetail.response.status, 200, JSON.stringify(fixedDetail.data));
    assert.equal(fixedDetail.data.loadFailedPackage, undefined);
    const echoResult = await executeEcho(cold.json);
    assert.equal(echoResult.response.status, 200, JSON.stringify(echoResult.data));
    assert.deepEqual(echoResult.data.data, { echo: { message: "recovered" } });
    const fixedCredential = await executeCredential(cold.json);
    assert.equal(fixedCredential.response.status, 200, JSON.stringify(fixedCredential.data));
  } finally {
    await rebuilt?.close();
    await ctx.cleanup();
  }
});

test("service 冲突保护：重复自定义 Provider 按包降级并跳过，不阻断启动", async () => {
  const ctx = await makeApp();
  try {
    await installTestProvider(ctx, "echo");
    // 外部构造两个声明同一 service 的启用包（正常安装不会产生此状态）。
    const duplicateFiles = Object.fromEntries(
      Object.entries(testProviderPackageFiles("echo"))
        .map(([name, content]) => [name, content.replaceAll("echo_probe", "dup_service")]),
    );
    for (const directory of ["dup_first", "dup_second"]) {
      const target = join(ctx.dataDir, "packages", directory);
      await mkdir(target, { recursive: true });
      for (const [name, content] of Object.entries(duplicateFiles)) await writeFile(join(target, name), content);
    }

    // 修复前 registerCustomProviders 会因重复 service 抛错并中断启动；现在只跳过冲突包。
    await ctx.app.runtime.restart();
    assert.equal((await ctx.request("/health")).status, 200);
    const echo = await ctx.json("/v1/actions/echo_probe.echo", { method: "POST", body: { input: { message: "still-works" } } });
    assert.equal(echo.response.status, 200, JSON.stringify(echo.data));
    assert.deepEqual(echo.data.data, { echo: { message: "still-works" } });

    const logs = (await readFile(join(ctx.dataDir, "logs", "app.log"), "utf8"))
      .trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
    const started = logs.filter((event) => event.event === "runtime_started").at(-1);
    assert.equal(started.loadedProviders.filter((name) => name === "dup_service").length, 1);
    assert.equal(started.failedProviders.filter((name) => name === "dup_service").length, 1);
    assert.equal(started.failedProviders.includes("echo_probe"), false);

    const connectors = await ctx.json("/api/connectors");
    assert.equal(connectors.response.status, 200, JSON.stringify(connectors.data));
    const conflict = connectors.data.connectors.find((entry) => entry.service === "dup_service");
    assert.equal(conflict.status, "load_failed");
    assert.equal(conflict.kind, "custom");
    assert.equal(conflict.loadError.code, "invalid_package");
    assert.match(conflict.loadError.message, /重复/);
    assert.match(conflict.loadError.message, /[\u4e00-\u9fff]/);
    assert.equal(conflict.loadError.message.includes(ctx.dataDir), false, conflict.loadError.message);
    assert.equal(conflict.loadError.message.includes("/tmp"), false, conflict.loadError.message);
    assert.equal(/\n\s+at\s/.test(conflict.loadError.message), false);
    const detail = await ctx.json("/api/connectors/dup_service");
    assert.equal(detail.response.status, 200, JSON.stringify(detail.data));
    assert.equal(detail.data.loadFailedPackage, true);
    assert.equal(detail.data.loadError.code, "invalid_package");
    const echoEntry = connectors.data.connectors.find((entry) => entry.service === "echo_probe");
    assert.equal(echoEntry.status, "connected");
    assert.equal(echoEntry.actionCount, 1);
  } finally {
    await ctx.cleanup();
  }
});
