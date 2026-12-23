import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { strFromU8, unzipSync } from "fflate";
import { installBundled, installTestProvider, makeApp, testProviderPackageFiles } from "./helpers.js";

const PACKAGES_DIR = fileURLToPath(new URL("../packages", import.meta.url));

async function getExport(ctx, path, options) {
  const response = await ctx.request(path, options);
  const buffer = Buffer.from(await response.arrayBuffer());
  const text = buffer.toString("utf8");
  let body;
  try { body = text ? JSON.parse(text) : undefined; } catch { body = undefined; }
  return { response, buffer, body };
}

function assertJsonError(result, status, code) {
  const text = result.buffer.toString("utf8");
  assert.equal(result.response.status, status, text);
  assert.match(result.response.headers.get("content-type") || "", /^application\/json\b/);
  assert.equal(result.body?.error?.code, code, text);
  assert.equal(typeof result.body?.error?.message, "string");
  assert.equal(result.response.headers.get("content-disposition"), null);
  assert.equal(result.response.headers.get("x-package-sha256"), null);
}

async function listFilesRecursive(directory) {
  const files = [];
  async function walk(current, prefix) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(join(current, entry.name), relativePath);
      else files.push(relativePath);
    }
  }
  await walk(directory, "");
  return files;
}

async function installZip(ctx, buffer, filename = "package.zip") {
  const form = new FormData();
  form.append("file", new File([buffer], filename, { type: "application/zip" }));
  return ctx.json("/api/packages/install", { method: "POST", body: form });
}

test("已安装导出 API：返回 zip 下载、正确响应头与包内容", async () => {
  const ctx = await makeApp();
  try {
    await installTestProvider(ctx, "echo");

    const { response, buffer } = await getExport(ctx, "/api/packages/echo_probe/export");
    assert.equal(response.status, 200, buffer.toString("utf8"));
    assert.equal(response.headers.get("content-type"), "application/zip");
    assert.equal(response.headers.get("content-disposition"), 'attachment; filename="echo_probe-1.0.0.zip"');
    const expectedSha = createHash("sha256").update(buffer).digest("hex");
    assert.match(expectedSha, /^[0-9a-f]{64}$/);
    assert.equal(response.headers.get("x-package-sha256"), expectedSha);
    assert.equal(response.headers.get("content-length"), String(buffer.length));
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");

    const entries = unzipSync(new Uint8Array(buffer));
    const names = Object.keys(entries);
    assert.ok(names.includes("echo_probe/connector.json"));
    assert.ok(names.includes("echo_probe/index.js"));
    assert.equal(names.every((name) => name.startsWith("echo_probe/")), true);
    assert.equal(names.some((name) => name.includes(".installed.json")), false);
    assert.equal(names.some((name) => name.includes("node_modules")), false);
    assert.equal(names.some((name) => name.endsWith(".sha256")), false);
    const manifest = JSON.parse(strFromU8(entries["echo_probe/connector.json"]));
    assert.equal(manifest.service, "echo_probe");
    assert.equal(manifest.version, "1.0.0");
    assert.equal(
      strFromU8(entries["echo_probe/index.js"]),
      await readFile(join(ctx.dataDir, "packages", "echo_probe", "index.js"), "utf8"),
    );

    // 路径段先解码再校验：编码后的合法 service 仍可导出，结果与明文路径一致。
    const encoded = await getExport(ctx, "/api/packages/echo%5Fprobe/export");
    assert.equal(encoded.response.status, 200, encoded.buffer.toString("utf8"));
    assert.equal(encoded.response.headers.get("x-package-sha256"), expectedSha);
    assert.equal(Buffer.compare(encoded.buffer, buffer), 0);
  } finally {
    await ctx.cleanup();
  }
});

test("随包导出 API：zentao 未安装也可导出完整 zip，且不产生安装痕迹", async () => {
  const ctx = await makeApp();
  try {
    const { response, buffer } = await getExport(ctx, "/api/packages/bundled/zentao/export");
    assert.equal(response.status, 200, buffer.toString("utf8"));
    assert.equal(response.headers.get("content-type"), "application/zip");
    assert.equal(response.headers.get("content-disposition"), 'attachment; filename="zentao-1.0.0.zip"');
    assert.equal(response.headers.get("x-package-sha256"), createHash("sha256").update(buffer).digest("hex"));
    assert.equal(response.headers.get("content-length"), String(buffer.length));
    assert.equal(response.headers.get("cache-control"), "no-store");

    const entries = unzipSync(new Uint8Array(buffer));
    const names = Object.keys(entries);
    for (const name of ["zentao/connector.json", "zentao/index.js", "zentao/provider.js"]) {
      assert.ok(names.includes(name), `zip 缺少 ${name}`);
    }
    assert.equal(names.every((name) => name.startsWith("zentao/")), true);
    assert.equal(names.some((name) => name.includes(".installed.json")), false);
    assert.equal(names.some((name) => name.includes("node_modules")), false);
    assert.equal(names.some((name) => name.endsWith(".sha256")), false);
    assert.equal(
      strFromU8(entries["zentao/connector.json"]),
      await readFile(join(PACKAGES_DIR, "zentao", "connector.json"), "utf8"),
    );
    assert.equal(
      strFromU8(entries["zentao/index.js"]),
      await readFile(join(PACKAGES_DIR, "zentao", "index.js"), "utf8"),
    );

    // 导出随包不产生安装记录或包目录。
    await assert.rejects(() => stat(join(ctx.dataDir, "packages", "zentao")));
    const packages = await ctx.json("/api/packages");
    assert.equal(packages.data.installed.some((entry) => entry.service === "zentao"), false);
  } finally {
    await ctx.cleanup();
  }
});

test("导出路由优先级：bundled 作为合法 service 名时已安装与随包来源互不混淆", async () => {
  const ctx = await makeApp();
  const sourceDirectory = await mkdtemp(join(tmpdir(), "any-connectors-bundled-name-"));
  try {
    const template = testProviderPackageFiles("echo");
    await writeFile(join(sourceDirectory, "connector.json"), template["connector.json"].replaceAll("echo_probe", "bundled"));
    await writeFile(join(sourceDirectory, "index.js"), template["index.js"].replaceAll("echo_probe", "bundled"));
    const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: sourceDirectory } });
    assert.equal(installed.response.status, 200, JSON.stringify(installed.data));

    // /api/packages/bundled/export 导出的是已安装的 service "bundled"。
    const installedExport = await getExport(ctx, "/api/packages/bundled/export");
    assert.equal(installedExport.response.status, 200, installedExport.buffer.toString("utf8"));
    assert.equal(installedExport.response.headers.get("content-disposition"), 'attachment; filename="bundled-1.0.0.zip"');
    const installedManifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(installedExport.buffer))["bundled/connector.json"]));
    assert.equal(installedManifest.service, "bundled");

    // /api/packages/bundled/bundled/export 走随包来源；随包没有 bundled，不能回退到已安装包。
    assertJsonError(await getExport(ctx, "/api/packages/bundled/bundled/export"), 404, "package_not_found");

    // bundled 路由始终优先：随包 zentao 仍正常导出。
    const zentao = await getExport(ctx, "/api/packages/bundled/zentao/export");
    assert.equal(zentao.response.status, 200, zentao.buffer.toString("utf8"));
    assert.equal(zentao.response.headers.get("content-disposition"), 'attachment; filename="zentao-1.0.0.zip"');
  } finally {
    await rm(sourceDirectory, { recursive: true, force: true });
    await ctx.cleanup();
  }
});

test("内置 Provider 包不可导出：已安装与随包均返回 400 package_not_exportable JSON 信封", async () => {
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "hackernews");

    const installed = await getExport(ctx, "/api/packages/hackernews/export");
    assertJsonError(installed, 400, "package_not_exportable");
    assert.match(installed.body.error.message, /内置/);
    assert.equal(installed.body.error.message.includes(ctx.dataDir), false);

    const bundled = await getExport(ctx, "/api/packages/bundled/github/export");
    assertJsonError(bundled, 400, "package_not_exportable");
    assert.equal(bundled.body.error.message.includes(ctx.dataDir), false);

    // 被拒绝的导出不产生 .sha256 之类文件。
    const files = await listFilesRecursive(ctx.dataDir);
    assert.equal(files.some((name) => name.endsWith(".sha256")), false);
  } finally {
    await ctx.cleanup();
  }
});

test("导出错误映射：未安装/随包不存在/非法路径 404，未授权 401，且均不返回 zip", async () => {
  const ctx = await makeApp();
  try {
    await installTestProvider(ctx, "echo");

    // 未安装的合法 service、随包不存在、bundled 作为已安装 service 名均映射为 package_not_found。
    for (const path of [
      "/api/packages/probe_cred/export",
      "/api/packages/bundled/no_such/export",
      "/api/packages/bundled/export",
    ]) {
      assertJsonError(await getExport(ctx, path), 404, "package_not_found");
    }

    // 非法 service 路径（大写、空格、编码斜杠/点段、多余路径段）返回通用 404，不泄露目录信息。
    for (const path of [
      "/api/packages/Bad/export",
      "/api/packages/echo%20probe/export",
      "/api/packages/a%2Fb/export",
      "/api/packages/..%2F..%2Fetc/export",
      "/api/packages/%2e%2e/export",
      "/api/packages/../export",
      "/api/packages/echo_probe/export/extra",
      "/api/packages/echo_probe/export/",
      "/api/packages/bundled/Bad/export",
      "/api/packages/bundled/a%2Fb/export",
      "/api/packages/bundled/%2e%2e/export",
    ]) {
      const result = await getExport(ctx, path);
      assert.equal(result.response.status, 404, `${path}: ${result.buffer.toString("utf8")}`);
      assert.equal(result.body?.error?.code, "not_found", path);
      assert.equal(result.response.headers.get("content-disposition"), null, path);
      assert.equal(result.response.headers.get("x-package-sha256"), null, path);
    }

    // 仅支持 GET：其他方法按未知路由 404。
    const postExport = await ctx.json("/api/packages/echo_probe/export", { method: "POST", body: {} });
    assert.equal(postExport.response.status, 404, JSON.stringify(postExport.data));
    assert.equal(postExport.data.error.code, "not_found");

    // 未授权请求在边缘鉴权处返回 401，不返回 zip。
    for (const path of ["/api/packages/echo_probe/export", "/api/packages/bundled/zentao/export"]) {
      const denied = await getExport(ctx, path, { token: null });
      assertJsonError(denied, 401, "unauthorized");
      assert.equal(denied.response.headers.get("www-authenticate"), "Bearer");
      const wrong = await getExport(ctx, path, { token: "wrong-token" });
      assertJsonError(wrong, 401, "unauthorized");
    }

    // ConnectorService 导出方法自身校验 service 与 source。
    for (const [service, source] of [["Bad", "installed"], ["echo_probe", "elsewhere"], ["echo_probe", undefined]]) {
      await assert.rejects(
        ctx.app.connectors.exportPackage(service, source),
        (error) => error.status === 400 && error.code === "invalid_input",
      );
    }
  } finally {
    await ctx.cleanup();
  }
});

test("导出错误映射：清单损坏或 service 不一致返回 400 invalid_package，清单缺失按未安装 404", async () => {
  const ctx = await makeApp();
  try {
    await installTestProvider(ctx, "echo");
    const packageDirectory = join(ctx.dataDir, "packages", "echo_probe");
    const manifestPath = join(packageDirectory, "connector.json");
    const originalManifest = await readFile(manifestPath, "utf8");

    await writeFile(manifestPath, "{not-json");
    const broken = await getExport(ctx, "/api/packages/echo_probe/export");
    assertJsonError(broken, 400, "invalid_package");
    assert.equal(broken.body.error.message.includes("{not-json"), false);
    assert.equal(broken.body.error.message.includes(ctx.dataDir), false);

    const mismatch = JSON.parse(originalManifest);
    mismatch.service = "other_service";
    await writeFile(manifestPath, `${JSON.stringify(mismatch, null, 2)}\n`);
    const mismatched = await getExport(ctx, "/api/packages/echo_probe/export");
    assertJsonError(mismatched, 400, "invalid_package");
    assert.equal(mismatched.body.error.message.includes(ctx.dataDir), false);

    // 已安装目录仍在但清单缺失：与未安装一致，404 package_not_found。
    await rm(manifestPath);
    assertJsonError(await getExport(ctx, "/api/packages/echo_probe/export"), 404, "package_not_found");

    // 随包缺失清单不能通过修改 packages/ 触发；随包不存在路径已覆盖。
    const files = await listFilesRecursive(ctx.dataDir);
    assert.equal(files.some((name) => name.endsWith(".sha256")), false);
  } finally {
    await ctx.cleanup();
  }
});

test(".sha256 路由不存在，成功或失败导出均不生成 .sha256 文件", async () => {
  const ctx = await makeApp();
  try {
    await installTestProvider(ctx, "echo");

    for (const path of [
      "/api/packages/echo_probe/export.sha256",
      "/api/packages/bundled/zentao/export.sha256",
      "/api/packages/bundled/export.sha256",
      "/api/packages/echo_probe/export.sha256/extra",
    ]) {
      const result = await getExport(ctx, path);
      assert.equal(result.response.status, 404, `${path}: ${result.buffer.toString("utf8")}`);
      assert.equal(result.body?.error?.code, "not_found", path);
      assert.equal(result.response.headers.get("content-disposition"), null, path);
    }

    const installed = await getExport(ctx, "/api/packages/echo_probe/export");
    assert.equal(installed.response.status, 200, installed.buffer.toString("utf8"));
    const bundled = await getExport(ctx, "/api/packages/bundled/zentao/export");
    assert.equal(bundled.response.status, 200, bundled.buffer.toString("utf8"));

    const dataFiles = await listFilesRecursive(ctx.dataDir);
    assert.equal(dataFiles.some((name) => name.endsWith(".sha256")), false);
    const packageFiles = await listFilesRecursive(join(ctx.dataDir, "packages"));
    assert.equal(packageFiles.some((name) => name.endsWith(".sha256")), false);
  } finally {
    await ctx.cleanup();
  }
});

test("已禁用包可导出，导出不改连接状态、不重启 runtime 且 zip 完整", async () => {
  const ctx = await makeApp();
  try {
    await installTestProvider(ctx, "echo");
    const disabled = await ctx.json("/api/connectors/echo_probe/disable", { method: "POST", body: {} });
    assert.equal(disabled.response.status, 200, JSON.stringify(disabled.data));

    const connectorsBefore = (await ctx.json("/api/connectors")).data;
    const echoBefore = connectorsBefore.connectors.find((entry) => entry.service === "echo_probe");
    assert.equal(echoBefore?.status, "disabled");
    const runtimeBefore = ctx.app.runtime.runtime;
    assert.ok(runtimeBefore, "runtime 应已启动");

    const exported = await getExport(ctx, "/api/packages/echo_probe/export");
    assert.equal(exported.response.status, 200, exported.buffer.toString("utf8"));
    const names = Object.keys(unzipSync(new Uint8Array(exported.buffer)));
    assert.ok(names.includes("echo_probe/connector.json"));
    assert.ok(names.includes("echo_probe/index.js"));
    assert.equal(names.some((name) => name.includes(".installed.json")), false);

    assert.equal(ctx.app.runtime.runtime, runtimeBefore, "导出不得重启 runtime");
    const connectorsAfter = (await ctx.json("/api/connectors")).data;
    assert.deepEqual(connectorsAfter, connectorsBefore, "导出不得改变连接器/连接状态");
    const packages = (await ctx.json("/api/packages")).data;
    const echoPackage = packages.installed.find((entry) => entry.service === "echo_probe");
    assert.equal(echoPackage.enabled, false, "导出不得改变包启用状态");
  } finally {
    await ctx.cleanup();
  }
});

test("重复导出逐字节一致：两次 GET 的 SHA-256 与响应字节相同", async () => {
  const ctx = await makeApp();
  try {
    await installTestProvider(ctx, "echo");
    const first = await getExport(ctx, "/api/packages/echo_probe/export");
    const second = await getExport(ctx, "/api/packages/echo_probe/export");
    assert.equal(first.response.status, 200, first.buffer.toString("utf8"));
    assert.equal(second.response.status, 200, second.buffer.toString("utf8"));
    assert.equal(first.response.headers.get("x-package-sha256"), second.response.headers.get("x-package-sha256"));
    assert.equal(Buffer.compare(first.buffer, second.buffer), 0, "同一已安装包重复导出的 zip 应逐字节一致");

    const bundledFirst = await getExport(ctx, "/api/packages/bundled/zentao/export");
    const bundledSecond = await getExport(ctx, "/api/packages/bundled/zentao/export");
    assert.equal(bundledFirst.response.status, 200, bundledFirst.buffer.toString("utf8"));
    assert.equal(bundledSecond.response.status, 200, bundledSecond.buffer.toString("utf8"));
    assert.equal(
      bundledFirst.response.headers.get("x-package-sha256"),
      bundledSecond.response.headers.get("x-package-sha256"),
    );
    assert.equal(Buffer.compare(bundledFirst.buffer, bundledSecond.buffer), 0, "同一随包包重复导出的 zip 应逐字节一致");
  } finally {
    await ctx.cleanup();
  }
});

test("导出 zip 经 API 往返安装后可重新加载并执行动作", async () => {
  const ctx = await makeApp();
  try {
    await installTestProvider(ctx, "echo");
    const exported = await getExport(ctx, "/api/packages/echo_probe/export");
    assert.equal(exported.response.status, 200, exported.buffer.toString("utf8"));

    const removed = await ctx.json("/api/packages/echo_probe", { method: "DELETE" });
    assert.equal(removed.response.status, 200, JSON.stringify(removed.data));
    assert.equal((await ctx.json("/api/packages")).data.installed.some((entry) => entry.service === "echo_probe"), false);

    const reinstalled = await installZip(ctx, exported.buffer, "echo_probe-1.0.0.zip");
    assert.equal(reinstalled.response.status, 200, JSON.stringify(reinstalled.data));
    assert.equal(reinstalled.data.service, "echo_probe");
    assert.equal(reinstalled.data.version, "1.0.0");

    const executed = await ctx.json("/v1/actions/echo_probe.echo", {
      method: "POST",
      body: { input: { message: "roundtrip" } },
    });
    assert.equal(executed.response.status, 200, JSON.stringify(executed.data));
    assert.equal(executed.data.success, true);
    assert.deepEqual(executed.data.meta, {});
    assert.equal(executed.data.data.echo.message, "roundtrip");
  } finally {
    await ctx.cleanup();
  }
});

test("导出独立于入口加载：入口损坏时仍 200 并保留包内现状文件，不含安装元数据", async () => {
  const ctx = await makeApp();
  try {
    await installTestProvider(ctx, "echo");
    const packageDirectory = join(ctx.dataDir, "packages", "echo_probe");
    const brokenSource = "export const provider = {\n";
    await writeFile(join(packageDirectory, "index.js"), brokenSource);
    const runtimeBefore = ctx.app.runtime.runtime;

    const exported = await getExport(ctx, "/api/packages/echo_probe/export");
    assert.equal(exported.response.status, 200, exported.buffer.toString("utf8"));
    const entries = unzipSync(new Uint8Array(exported.buffer));
    const names = Object.keys(entries);
    assert.ok(names.includes("echo_probe/connector.json"));
    assert.ok(names.includes("echo_probe/index.js"));
    assert.equal(names.some((name) => name.includes(".installed.json")), false);
    assert.equal(strFromU8(entries["echo_probe/index.js"]), brokenSource);
    assert.equal(
      strFromU8(entries["echo_probe/connector.json"]),
      await readFile(join(packageDirectory, "connector.json"), "utf8"),
    );
    // 导出只读包目录：不改写包文件，也不重启/重新加载 runtime。
    assert.equal(await readFile(join(packageDirectory, "index.js"), "utf8"), brokenSource);
    assert.equal(ctx.app.runtime.runtime, runtimeBefore, "导出不得重启或重新加载 runtime");
  } finally {
    await ctx.cleanup();
  }
});

test("响应头文件名使用已净化版本：不含路径分隔符、引号或控制字符", async () => {
  const ctx = await makeApp();
  const sourceDirectory = await mkdtemp(join(tmpdir(), "any-connectors-version-header-"));
  try {
    const service = "version_header_test";
    const template = testProviderPackageFiles("echo");
    const manifest = JSON.parse(template["connector.json"]);
    manifest.service = service;
    manifest.version = '1.0.0/../../evil\n\t"x:y';
    await writeFile(join(sourceDirectory, "connector.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    await writeFile(join(sourceDirectory, "index.js"), template["index.js"].replaceAll("echo_probe", service));
    const installed = await ctx.json("/api/packages/install", { method: "POST", body: { path: sourceDirectory } });
    assert.equal(installed.response.status, 200, JSON.stringify(installed.data));

    const exported = await getExport(ctx, `/api/packages/${service}/export`);
    assert.equal(exported.response.status, 200, exported.buffer.toString("utf8"));
    const disposition = exported.response.headers.get("content-disposition") || "";
    assert.equal(/[\r\n]/.test(disposition), false, "Content-Disposition 不应含换行");
    const match = /^attachment; filename="([^"]+)"$/.exec(disposition);
    assert.ok(match, `Content-Disposition 格式异常：${JSON.stringify(disposition)}`);
    const filename = match[1];
    assert.equal(filename.includes("/"), false);
    assert.equal(filename.includes("\\"), false);
    assert.equal(filename.includes(".."), false);
    assert.equal(filename.startsWith(`${service}-`), true);
    assert.equal(filename.endsWith(".zip"), true);
    assert.equal(exported.response.headers.get("x-package-sha256"), createHash("sha256").update(exported.buffer).digest("hex"));
    const names = Object.keys(unzipSync(new Uint8Array(exported.buffer)));
    assert.equal(names.every((name) => name.startsWith(`${service}/`)), true);
  } finally {
    await rm(sourceDirectory, { recursive: true, force: true });
    await ctx.cleanup();
  }
});
