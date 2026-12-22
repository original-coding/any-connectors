#!/usr/bin/env node
// 基于当前工作区构建可分发安装包：
//   Linux  -> Docker 镜像（资源随镜像）+ Docker Compose 套件
//   Windows -> Windows Node + 应用 + PowerShell/WinForms 托盘
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, copyFile, cp, lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync, zipSync } from "fflate";

const SCRIPT_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const HELP = `用法: node scripts/release.mjs [选项]

基于当前工作区构建安装包；当前分支、tag 与提交写入 release.json。
工作区有未提交改动时，改动会进入产物，产物名带 -dirty。

选项:
  --out <dir>              产物输出目录（默认 dist/release）
  --platform <name>        linux、windows 或 all（默认 all）
  --help, -h               显示帮助

产物:
  Linux:   any-connectors-<version>-<commit>[-dirty]-linux-<arch>.tar.gz
           Docker 镜像（应用、生产依赖、Node 运行时、连接器包）+ Compose 套件
  Windows: any-connectors-<version>-<commit>[-dirty]-windows-x64.zip
           any-connectors-<version>-<commit>[-dirty]-windows-x64.tar.gz
           托盘应用（应用、随包 Windows Node、PowerShell/WinForms 托盘、安装入口）
  以及对应的 .sha256 文件
`;

function run(command, args, { capture = true, ...options } = {}) {
  const io = capture ? {} : { stdio: "inherit" };
  const result = spawnSync(command, args, { encoding: capture ? "utf8" : undefined, ...io, ...options });
  if (result.error) throw new Error(`无法执行 ${command}: ${result.error.message}`);
  if (result.status !== 0) {
    if (capture && result.stderr) process.stderr.write(result.stderr);
    throw new Error(`${command} 执行失败（退出码 ${result.status}）`);
  }
  return result.stdout;
}

function fail(message) {
  throw new Error(message);
}

function parseArgs(argv) {
  const options = { out: "dist/release", platform: "all" };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(HELP);
      process.exit(0);
    } else if (arg === "--out" || arg === "--platform") {
      const value = argv[index + 1];
      if (!value) fail(`缺少 ${arg} 的参数`);
      if (arg === "--out") options.out = value;
      else options.platform = value;
      index += 1;
    } else {
      fail(`未知参数: ${arg}（使用 --help 查看用法）`);
    }
  }
  if (!["all", "linux", "windows"].includes(options.platform)) fail(`--platform 只能是 linux、windows 或 all: ${options.platform}`);
  return options;
}

function compareVersions(left, right) {
  for (let index = 0; index < 3; index += 1) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0);
    if (delta !== 0) return delta;
  }
  return 0;
}

function satisfiesNode(version, range) {
  const current = version.split(".").map(Number);
  return String(range).split("||").map((clause) => clause.trim()).filter(Boolean).some((clause) => {
    const caret = /^\^(\d+)\.(\d+)\.(\d+)$/.exec(clause);
    if (caret) {
      const base = caret.slice(1).map(Number);
      return current[0] === base[0] && compareVersions(current, base) >= 0;
    }
    const atLeast = /^>=(\d+)\.(\d+)\.(\d+)$/.exec(clause);
    if (atLeast) return compareVersions(current, atLeast.slice(1).map(Number)) >= 0;
    return false;
  });
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

async function copyWorkingTree(root, destination) {
  const listed = run("git", ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  const paths = listed.split("\0").filter(Boolean);
  for (const relativePath of paths) {
    const source = join(root, relativePath);
    let info;
    try {
      info = await lstat(source);
    } catch {
      continue; // 工作区已删除的已跟踪文件不进入产物
    }
    const target = join(destination, relativePath);
    await mkdir(dirname(target), { recursive: true });
    if (info.isSymbolicLink()) {
      await symlink(await readlink(source), target);
    } else if (info.isFile()) {
      await copyFile(source, target);
      await chmod(target, info.mode & 0o777);
    }
  }
}

async function pruneRuntimeApp(appDir) {
  const openConnector = join(appDir, "node_modules/@oomol-lab/open-connector");
  const openConnectorInfo = await lstat(openConnector);
  if (openConnectorInfo.isSymbolicLink()) {
    const real = await realpath(openConnector);
    await rm(openConnector, { recursive: true, force: true });
    await cp(real, openConnector, { recursive: true, dereference: true, preserveTimestamps: true });
  }
  const keep = new Set(["LICENSE", "package.json", "node_modules", "packages", "public", "src"]);
  for (const entry of await readdir(appDir, { withFileTypes: true })) {
    if (!keep.has(entry.name)) await rm(join(appDir, entry.name), { recursive: true, force: true });
  }
}

async function addDirectoryToZip(files, directory, prefix) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(directory, entry.name);
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await addDirectoryToZip(files, full, relativePath);
    } else if (entry.isFile()) {
      files[relativePath] = new Uint8Array(await readFile(full));
    } else if (entry.isSymbolicLink()) {
      fail(`Windows 安装包中出现符号链接：${relativePath}`);
    }
  }
}

async function obtainWindowsNode(root, version) {
  const fileName = `node-v${version}-win-x64.zip`;
  const cacheDir = join(root, "dist/cache");
  const cacheZip = join(cacheDir, fileName);
  const cacheSha = `${cacheZip}.sha256`;
  await mkdir(cacheDir, { recursive: true });
  let bytes;
  if (existsSync(cacheZip) && existsSync(cacheSha)) {
    bytes = new Uint8Array(await readFile(cacheZip));
    const expected = (await readFile(cacheSha, "utf8")).trim().split(/\s+/)[0];
    if (sha256(bytes) !== expected) fail(`缓存的 Windows Node 校验失败：${cacheZip}`);
  } else {
    const base = `https://nodejs.org/dist/v${version}`;
    const sumsResponse = await fetch(`${base}/SHASUMS256.txt`);
    if (!sumsResponse.ok) fail(`无法获取 Node SHASUMS256.txt（HTTP ${sumsResponse.status}）`);
    const sums = await sumsResponse.text();
    const line = sums.split(/\r?\n/).find((entry) => entry.endsWith(`  ${fileName}`) || entry.endsWith(` *${fileName}`));
    if (!line) fail(`SHASUMS256.txt 中没有 ${fileName}`);
    const expected = line.trim().split(/\s+/)[0];
    const response = await fetch(`${base}/${fileName}`);
    if (!response.ok) fail(`下载 Windows Node 失败（HTTP ${response.status}）`);
    bytes = new Uint8Array(await response.arrayBuffer());
    if (sha256(bytes) !== expected) fail(`Windows Node 下载校验失败：${fileName}`);
    await writeFile(cacheZip, bytes);
    await writeFile(cacheSha, `${expected}  ${fileName}\n`);
  }
  const entries = unzipSync(bytes);
  const prefix = `node-v${version}-win-x64/`;
  const nodeExe = entries[`${prefix}node.exe`];
  const license = entries[`${prefix}LICENSE`];
  if (!nodeExe || !license) fail(`Windows Node 压缩包缺少 node.exe 或 LICENSE：${fileName}`);
  return { nodeExe, license };
}

async function resolveLinuxNodeRuntime() {
  const nodePath = await realpath(process.execPath);
  let license = null;
  for (const candidate of [
    join(dirname(nodePath), "..", "LICENSE"),
    join(dirname(nodePath), "..", "LICENSE.txt"),
    join(dirname(nodePath), "LICENSE"),
    "/usr/share/doc/nodejs/copyright",
  ]) {
    if (existsSync(candidate)) {
      license = candidate;
      break;
    }
  }
  if (!license) fail("找不到构建所用 Node 的许可证；请使用官方 Node 或提供可识别的许可证文件");
  return { version: process.versions.node, path: nodePath, license };
}

function findCaBundle() {
  for (const candidate of ["/etc/ssl/certs/ca-certificates.crt", "/etc/pki/tls/certs/ca-bundle.crt"]) {
    if (existsSync(candidate)) return candidate;
  }
  fail("找不到系统 CA 证书包（/etc/ssl/certs/ca-certificates.crt）");
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const root = run("git", ["-C", SCRIPT_ROOT, "rev-parse", "--show-toplevel"]).trim();
  const source = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const engine = source.engines?.node ?? "";
  if (!satisfiesNode(process.versions.node, engine)) {
    fail(`构建所用 Node ${process.versions.node} 不满足 package.json engines.node（${engine}）`);
  }
  const commit = run("git", ["-C", root, "rev-parse", "HEAD"]).trim();
  const commitTime = run("git", ["-C", root, "show", "-s", "--format=%ct", commit]).trim();
  const branchName = run("git", ["-C", root, "rev-parse", "--abbrev-ref", "HEAD"]).trim();
  const branch = branchName === "HEAD" ? null : branchName;
  const tags = run("git", ["-C", root, "tag", "--points-at", "HEAD"])
    .split("\n").map((entry) => entry.trim()).filter(Boolean);
  const status = run("git", ["-C", root, "status", "--porcelain", "--untracked-files=normal"]).trim();
  const dirty = Boolean(status);

  const version = source.version;
  if (!version) fail("package.json 缺少 version");
  const shortCommit = commit.slice(0, 7);
  const baseName = `any-connectors-${version}-${shortCommit}${dirty ? "-dirty" : ""}`;
  const outDir = resolve(root, options.out);
  const stageDir = await mkdtempIn(outDir);
  const appDir = join(stageDir, "app");
  const cacheDir = process.env.npm_config_cache ? resolve(process.env.npm_config_cache) : join(stageDir, "npm-cache");
  const results = [];
  let succeeded = false;
  try {
    await mkdir(appDir, { recursive: true });
    await copyWorkingTree(root, appDir);
    for (const required of [
      "package.json", "package-lock.json", "src/server.js", "vendor/open-connector/src/provider.js",
      "deploy/docker/Dockerfile", "deploy/linux/install.sh", "deploy/linux/any-connectors.sh", "deploy/linux/compose.yaml", "deploy/linux/INSTALL.md",
      "deploy/windows/tray.ps1", "deploy/windows/Any Connectors.vbs", "deploy/windows/start.cmd",
      "deploy/windows/AnyConnectors.ico", "deploy/windows/install.ps1", "deploy/windows/Install Any Connectors.cmd",
      "deploy/windows/uninstall.ps1", "deploy/windows/Uninstall Any Connectors.cmd", "deploy/windows/INSTALL.md",
    ]) {
      if (!existsSync(join(appDir, required))) fail(`发布快照缺少 ${required}，当前状态不能构建安装包`);
    }

    const dockerfile = await readFile(join(appDir, "deploy/docker/Dockerfile"), "utf8");
    const fromMatch = /^FROM\s+(\S+)/m.exec(dockerfile);
    const baseImage = fromMatch?.[1] ?? "ubuntu:22.04";
    const nodeVersion = process.versions.node;
    if (!satisfiesNode(nodeVersion, engine)) fail(`运行时 Node ${nodeVersion} 不满足 package.json engines.node（${engine}）`);

    const linuxKit = join(stageDir, "linux-kit");
    const windowsKit = join(stageDir, "windows-kit");
    await cp(join(appDir, "deploy/linux"), linuxKit, { recursive: true, preserveTimestamps: true });
    await cp(join(appDir, "deploy/windows"), windowsKit, { recursive: true, preserveTimestamps: true });
    const dockerfileCopy = join(stageDir, "Dockerfile");
    await copyFile(join(appDir, "deploy/docker/Dockerfile"), dockerfileCopy);
    await rm(join(appDir, "deploy"), { recursive: true, force: true });

    process.stdout.write("安装生产依赖（npm ci --omit=dev）...\n");
    run("npm", ["ci", "--omit=dev", "--no-audit", "--no-fund", "--cache", cacheDir], {
      cwd: appDir,
      capture: false,
      env: { ...process.env, npm_config_cache: cacheDir },
    });
    if (!existsSync(join(appDir, "node_modules/@oomol-lab/open-connector/src/provider.js"))) {
      fail("安装后找不到 @oomol-lab/open-connector/provider，检查 vendored runtime 链接");
    }

    const bundled = [];
    for (const entry of await readdir(join(appDir, "packages"), { withFileTypes: true })) {
      if (entry.isDirectory() && existsSync(join(appDir, "packages", entry.name, "connector.json"))) bundled.push(entry.name);
    }
    bundled.sort();
    await pruneRuntimeApp(appDir);
    const common = {
      name: source.name,
      version,
      commit,
      branch,
      tags,
      dirty,
      builtAt: new Date().toISOString(),
      builtWith: { node: process.versions.node, platform: process.platform, arch: process.arch },
      nodeEngine: engine,
      bundledPackages: bundled,
      source: "working-tree",
    };

    if (options.platform === "all" || options.platform === "linux") {
      process.stdout.write("构建 Linux Docker 镜像...\n");
      if (spawnSync("docker", ["version"], { encoding: "utf8" }).status !== 0) {
        fail("Linux 安装包构建需要可用的 Docker（docker version 失败）");
      }
      const linuxDirName = `${baseName}-linux-${process.arch}`;
      const linuxDir = join(stageDir, linuxDirName);
      await mkdir(linuxDir, { recursive: true });
      for (const file of ["install.sh", "any-connectors.sh", "compose.yaml", "INSTALL.md"]) {
        await copyFile(join(linuxKit, file), join(linuxDir, file));
      }
      await chmod(join(linuxDir, "install.sh"), 0o755);
      await chmod(join(linuxDir, "any-connectors.sh"), 0o755);
      await chmod(join(linuxDir, "compose.yaml"), 0o644);
      await chmod(join(linuxDir, "INSTALL.md"), 0o644);
      await mkdir(join(linuxDir, "image"), { recursive: true });

      const nodeRuntime = await resolveLinuxNodeRuntime();
      const caBundle = findCaBundle();
      const dockerContext = join(stageDir, "docker-context");
      await mkdir(dockerContext, { recursive: true });
      await cp(appDir, join(dockerContext, "app"), { recursive: true, dereference: true, preserveTimestamps: true });
      const runtimeNodeDir = join(dockerContext, "runtime/node");
      await mkdir(join(runtimeNodeDir, "bin"), { recursive: true });
      await copyFile(nodeRuntime.path, join(runtimeNodeDir, "bin/node"));
      await chmod(join(runtimeNodeDir, "bin/node"), 0o755);
      await copyFile(nodeRuntime.license, join(runtimeNodeDir, "LICENSE"));
      await chmod(join(runtimeNodeDir, "LICENSE"), 0o644);
      await copyFile(caBundle, join(dockerContext, "runtime/ca-certificates.crt"));
      await chmod(join(dockerContext, "runtime/ca-certificates.crt"), 0o644);

      const imageTag = `any-connectors:${version}-${shortCommit}${dirty ? "-dirty" : ""}`;
      run("docker", ["build", "--tag", imageTag, "--file", dockerfileCopy, dockerContext], { capture: false });
      const imageArchive = join(linuxDir, "image/any-connectors-image.tar.gz");
      run("bash", ["-c", `set -euo pipefail; docker save ${shellQuote(imageTag)} | gzip -c > ${shellQuote(imageArchive)}`]);
      await writeFile(join(linuxDir, "image/tag"), `${imageTag}\n`);
      const releaseJson = {
        ...common,
        platform: "linux",
        arch: process.arch,
        format: "docker-compose",
        nodeRuntime: { version: nodeVersion, baseImage },
        image: imageTag,
        composeImage: "any-connectors:local",
        imageArchive: "image/any-connectors-image.tar.gz",
        install: "install.sh",
        manage: "any-connectors.sh",
        instructions: "INSTALL.md",
        contains: ["docker image (application, production node_modules, node runtime, connector packages)", "docker compose kit", "install instructions"],
      };
      await writeFile(join(linuxDir, "release.json"), `${JSON.stringify(releaseJson, null, 2)}\n`);
      const artifact = join(outDir, `${linuxDirName}.tar.gz`);
      run("tar", [
        "--sort=name", `--mtime=@${commitTime}`, "--owner=0", "--group=0", "--numeric-owner",
        "-czf", artifact, "-C", stageDir, linuxDirName,
      ]);
      const digest = sha256(await readFile(artifact));
      await writeFile(`${artifact}.sha256`, `${digest}  ${basename(artifact)}\n`);
      results.push({ platform: "linux", artifact, digest, size: (await stat(artifact)).size, detail: `Node ${nodeRuntime.version} / 镜像 ${imageTag}` });
    }

    if (options.platform === "all" || options.platform === "windows") {
      process.stdout.write("构建 Windows 托盘安装包...\n");
      const windowsNode = await obtainWindowsNode(root, nodeVersion);
      const windowsDirName = `${baseName}-windows-x64`;
      const windowsDir = join(stageDir, windowsDirName);
      const windowsAppDir = join(windowsDir, "app");
      await mkdir(windowsDir, { recursive: true });
      await cp(appDir, windowsAppDir, { recursive: true, dereference: true });
      for (const file of ["tray.ps1", "Any Connectors.vbs", "start.cmd", "AnyConnectors.ico", "install.ps1", "Install Any Connectors.cmd", "uninstall.ps1", "Uninstall Any Connectors.cmd", "INSTALL.md"]) {
        await copyFile(join(windowsKit, file), join(windowsDir, file));
      }
      await chmod(join(windowsDir, "tray.ps1"), 0o644);
      await chmod(join(windowsDir, "Any Connectors.vbs"), 0o644);
      await chmod(join(windowsDir, "start.cmd"), 0o644);
      await chmod(join(windowsDir, "AnyConnectors.ico"), 0o644);
      await chmod(join(windowsDir, "install.ps1"), 0o644);
      await chmod(join(windowsDir, "Install Any Connectors.cmd"), 0o644);
      await chmod(join(windowsDir, "uninstall.ps1"), 0o644);
      await chmod(join(windowsDir, "Uninstall Any Connectors.cmd"), 0o644);
      await chmod(join(windowsDir, "INSTALL.md"), 0o644);
      const runtimeDir = join(windowsDir, "runtime/node");
      await mkdir(runtimeDir, { recursive: true });
      await writeFile(join(runtimeDir, "node.exe"), windowsNode.nodeExe);
      await writeFile(join(runtimeDir, "LICENSE"), windowsNode.license);
      await chmod(join(runtimeDir, "node.exe"), 0o755);
      await chmod(join(runtimeDir, "LICENSE"), 0o644);
      const releaseJson = {
        ...common,
        platform: "windows",
        arch: "x64",
        format: "tray",
        nodeRuntime: { version: nodeVersion, executable: "runtime/node/node.exe", license: "runtime/node/LICENSE" },
        install: "Install Any Connectors.cmd",
        uninstall: "Uninstall Any Connectors.cmd",
        instructions: "INSTALL.md",
        dataDirDefault: "%LOCALAPPDATA%\\AnyConnectors",
        autoStart: { default: false, mechanism: "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" },
        contains: ["application", "production node_modules", "windows node runtime", "connector packages", "powershell/winforms tray", "windows install entry", "windows uninstall entry"],
      };
      await writeFile(join(windowsDir, "release.json"), `${JSON.stringify(releaseJson, null, 2)}\n`);
      const files = {};
      await addDirectoryToZip(files, windowsDir, windowsDirName);
      const artifact = join(outDir, `${windowsDirName}.zip`);
      await writeFile(artifact, zipSync(files, { level: 6 }));
      const digest = sha256(await readFile(artifact));
      await writeFile(`${artifact}.sha256`, `${digest}  ${basename(artifact)}\n`);
      results.push({ platform: "windows", artifact, digest, size: (await stat(artifact)).size, detail: `Node ${nodeVersion} x64 / PowerShell WinForms 托盘` });

      const tarArtifact = join(outDir, `${windowsDirName}.tar.gz`);
      run("tar", [
        "--sort=name", `--mtime=@${commitTime}`, "--owner=0", "--group=0", "--numeric-owner",
        "-czf", tarArtifact, "-C", stageDir, windowsDirName,
      ]);
      const tarDigest = sha256(await readFile(tarArtifact));
      await writeFile(`${tarArtifact}.sha256`, `${tarDigest}  ${basename(tarArtifact)}\n`);
      results.push({ platform: "windows", artifact: tarArtifact, digest: tarDigest, size: (await stat(tarArtifact)).size, detail: `Node ${nodeVersion} x64 / PowerShell WinForms 托盘（tar.gz）` });
    }

    succeeded = true;
    const refs = [];
    if (branch) refs.push(`分支 ${branch}`);
    if (tags.length) refs.push(`标签 ${tags.join(", ")}`);
    const lines = ["", `来源: ${refs.length ? `${refs.join(" · ")} · ` : ""}提交 ${commit}${dirty ? "（dirty）" : ""}`, `工作区: ${dirty ? "有未提交改动，已包含进产物" : "干净"}`];
    for (const result of results) {
      lines.push("", `发布产物（${result.platform}）: ${result.artifact}`, `大小: ${(result.size / 1024 / 1024).toFixed(2)} MiB`, `SHA-256: ${result.digest}`, `内容: ${result.detail}`, `校验: sha256sum -c ${basename(result.artifact)}.sha256`);
    }
    lines.push("");
    process.stdout.write(lines.join("\n"));
  } finally {
    await rm(stageDir, { recursive: true, force: true });
    if (!succeeded) process.stderr.write("发布构建失败。\n");
  }
}

async function mkdtempIn(parent) {
  await mkdir(parent, { recursive: true });
  try {
    return await mkdtemp(join(parent, ".release-"));
  } catch {
    return mkdtemp(join(tmpdir(), "any-connectors-release-"));
  }
}

main().catch((error) => {
  process.stderr.write(`错误: ${error.message}\n`);
  process.exit(1);
});
