import { createHash } from "node:crypto";
import {
  access, cp, link, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, symlink, writeFile,
} from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { unzipSync, zipSync } from "fflate";
import { getConnectorAssetDirectory } from "@oomol-lab/open-connector";
import { SERVICE_ID } from "./identifiers.js";

const MANIFEST = "connector.json";
const INSTALLED = ".installed.json";
const REQUIRED = ["service", "displayName", "version", "source", "providerReference", "license"];
const MAX_LOAD_ERROR_LENGTH = 300;
// Mirrors the runtime's custom-provider registration contract (`registerCustomProviders`).
const RESERVED_SERVICES = new Set(["__proto__", "constructor", "prototype"]);
const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
// ZIP stores DOS local time, so a local-time Date keeps the recorded fields
// identical across time zones. Reusing the options keeps exports byte-stable.
const FIXED_ZIP_MTIME = new Date(2000, 0, 1, 0, 0, 0);
const ZIP_OPTIONS = { level: 6, mem: 8, mtime: FIXED_ZIP_MTIME };

function packageError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function invalidPackage(message) {
  return packageError(400, "invalid_package", message);
}

async function writeInstalledMetadata(path, metadata) {
  const temporary = `${path}.tmp-${process.pid}`;
  await writeFile(temporary, `${JSON.stringify(metadata, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, path);
}

// A failing entry import can put stack frames or host paths into error.message
// (e.g. "Cannot find module '/data/packages/x/missing.js' imported from ...").
// Keep the console message actionable while never exposing stack traces,
// credentials or absolute paths outside the package directory.
function sanitizeLoadErrorMessage(error, installedPath, importRoot) {
  const raw = typeof error?.message === "string" ? error.message : "";
  let message = raw.split(/\r?\n\s+at\s/)[0];
  if (importRoot) {
    // The runtime imports custom entries from a per-generation copy. Map that
    // internal copy back to the package marker so diagnostics stay actionable
    // without exposing either the copy path or the installed host path.
    const escaped = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const copyRoot = resolve(importRoot);
    for (const prefix of [copyRoot, pathToFileURL(copyRoot).href]) {
      const pattern = new RegExp(`${escaped(prefix)}(?:[\\\\/][^\\\\/\\s"'\`]+)?[\\\\/]package`, "g");
      message = message.replace(pattern, "<package>");
    }
  }
  const root = resolve(installedPath);
  message = message.split(pathToFileURL(root).href).join("<package>");
  message = message.split(root).join("<package>");
  // Any remaining absolute path points outside the package (e.g. host node_modules
  // or a missing module under a directory whose name contains spaces). Consume the
  // whole path up to a quote, backtick, newline or end of message; the first
  // character after the prefix must be non-whitespace so prose slashes are kept.
  // The lookbehind keeps URLs and the already-inserted <package>/<path> markers intact.
  message = message.replace(/(?<![>\w:/])(?:file:\/\/\/?|[A-Za-z]:[\\/]|\/)[^\s"'`\r\n][^"'`\r\n]*/g, "<path>");
  return message.replace(/\s+/g, " ").trim().replace(/[。.;；]+$/g, "");
}

function loadFailureMessage(error, { service, installedPath }, importRoot) {
  let message = sanitizeLoadErrorMessage(error, installedPath, importRoot);
  const prefix = `Provider 包 ${service} 加载失败：`;
  const suffix = "。请修复包入口后重启或重新安装。";
  if (!message) return `Provider 包 ${service} 加载失败。请检查包入口后重启或重新安装。`;
  const budget = Math.max(40, MAX_LOAD_ERROR_LENGTH - prefix.length - suffix.length - 1);
  if (message.length > budget) message = `${message.slice(0, budget - 1)}…`;
  return `${prefix}${message}${suffix}`;
}

function loadFailureCode(error) {
  const code = error?.code;
  return typeof code === "string" && /^[A-Za-z0-9_]{1,64}$/.test(code) ? code : "package_load_failed";
}

// Validate a CustomProvider definition against the same invariants the runtime
// enforces when registering it, so a malformed package is rejected by the
// installer instead of replacing a working package and breaking runtime startup.
// Deliberately no extra constraints (e.g. no full action-id grammar) beyond the
// runtime contract so valid Provider packages are never rejected.
function assertProviderDefinition(service, definition) {
  if (RESERVED_SERVICES.has(service)) {
    throw invalidPackage(`Provider service 不能使用保留名 ${service}。`);
  }
  if (!Array.isArray(definition.actions)) throw invalidPackage("Provider definition 缺少 actions 数组。");
  const actionIds = new Set();
  for (const [index, action] of definition.actions.entries()) {
    if (!action || typeof action !== "object" || Array.isArray(action)) {
      throw invalidPackage(`Provider definition actions[${index}] 必须是对象。`);
    }
    if (action.service !== service || typeof action.id !== "string" || !action.id.startsWith(`${service}.`)) {
      throw invalidPackage(`Provider definition actions[${index}] 归属不正确：action.service 必须为 ${service} 且 action.id 必须以 ${service}. 开头。`);
    }
    if (actionIds.has(action.id)) {
      throw invalidPackage(`Provider definition actions[${index}] 的 action.id 重复：action.id 在 Provider ${service} 内必须唯一。`);
    }
    actionIds.add(action.id);
  }
  if (definition.triggers !== undefined) {
    if (!Array.isArray(definition.triggers)) throw invalidPackage("Provider definition triggers 必须是数组。");
    for (const [index, trigger] of definition.triggers.entries()) {
      if (!trigger || typeof trigger !== "object" || Array.isArray(trigger)) {
        throw invalidPackage(`Provider definition triggers[${index}] 必须是对象。`);
      }
      if (trigger.provider !== service || typeof trigger.key !== "string" || !trigger.key.startsWith(`${service}.`)) {
        throw invalidPackage(`Provider definition triggers[${index}] 归属不正确：trigger.provider 必须为 ${service} 且 trigger.key 必须以 ${service}. 开头。`);
      }
    }
  }
  if (definition.triggerPermissions !== undefined) {
    if (!Array.isArray(definition.triggerPermissions)) throw invalidPackage("Provider definition triggerPermissions 必须是数组。");
    for (const [index, permission] of definition.triggerPermissions.entries()) {
      if (!permission || typeof permission !== "object" || Array.isArray(permission)) {
        throw invalidPackage(`Provider definition triggerPermissions[${index}] 必须是对象。`);
      }
      if (typeof permission.id !== "string" || !permission.id.startsWith(`${service}.`)) {
        throw invalidPackage(`Provider definition triggerPermissions[${index}] 归属不正确：permission.id 必须以 ${service}. 开头。`);
      }
    }
  }
}

// Manifest versions are arbitrary strings; keep only filename-safe ASCII and
// never let a version contribute path separators, control characters or "..".
function safeFilenameVersion(version) {
  const safe = String(version ?? "")
    .replace(/[^A-Za-z0-9._+-]+/g, "-")
    .replace(/\.{2,}/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
  return safe || "unknown";
}

async function exists(path) {
  try { await access(path, fsConstants.F_OK); return true; } catch { return false; }
}

/** True only when `candidate` is the root itself or a path inside it. */
function isWithin(root, candidate) {
  return candidate === root || candidate.startsWith(`${root}${sep}`);
}

// Deterministic walk shared by treeChecksum() and exportPackage(). Only regular
// files inside the package directory are collected: symlinks and junctions
// (including the host node_modules link) are never followed, and installation
// metadata (.installed.json) is excluded at any depth. Entries are sorted per
// directory so checksums and archives are deterministic.
async function walkPackageFiles(directory) {
  const files = [];
  async function walk(current, prefix) {
    const entries = await readdir(current, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name === INSTALLED || entry.isSymbolicLink()) continue;
      const full = join(current, entry.name);
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(full, relativePath);
      else if (entry.isFile()) files.push({ path: relativePath, full });
    }
  }
  await walk(directory, "");
  return files;
}

async function collectPackageFiles(directory) {
  const files = [];
  for (const file of await walkPackageFiles(directory)) {
    files.push({ path: file.path, content: await readFile(file.full) });
  }
  // Export order is an explicit UTF-8 byte order of the full relative path, so
  // the archive layout never depends on locale collation or directory nesting.
  files.sort((a, b) => Buffer.compare(Buffer.from(a.path, "utf8"), Buffer.from(b.path, "utf8")));
  return files;
}

async function treeChecksum(directory) {
  const hash = createHash("sha256");
  for (const file of await walkPackageFiles(directory)) {
    hash.update(file.path);
    hash.update("\0");
    hash.update(await readFile(file.full));
    hash.update("\0");
  }
  return hash.digest("hex");
}

function validateManifest(manifest, directory) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) throw invalidPackage("connector.json 必须包含对象。");
  for (const field of REQUIRED) {
    if (typeof manifest[field] !== "string" || !manifest[field].trim()) throw invalidPackage(`connector.json 缺少 ${field}。`);
  }
  if (!SERVICE_ID.test(manifest.service)) throw invalidPackage("connector.json service 必须是小写 Provider 标识。");
  if (manifest.credentialValidation !== undefined && typeof manifest.credentialValidation !== "boolean") {
    throw invalidPackage("connector.json credentialValidation 必须是布尔值。");
  }
  if (manifest.help !== undefined) {
    if (!manifest.help || typeof manifest.help !== "object" || Array.isArray(manifest.help)) throw invalidPackage("connector.json help 必须是对象。");
    if (manifest.help.description !== undefined && typeof manifest.help.description !== "string") throw invalidPackage("connector.json help.description 必须是字符串。");
    if (manifest.help.docsUrl !== undefined && typeof manifest.help.docsUrl !== "string") throw invalidPackage("connector.json help.docsUrl 必须是字符串。");
  }
  if (manifest.builtinService !== undefined) {
    if (typeof manifest.builtinService !== "string" || !SERVICE_ID.test(manifest.builtinService)) {
      throw invalidPackage("connector.json builtinService 必须是小写 Provider 标识。");
    }
    if (manifest.entry !== undefined) throw invalidPackage("Provider 包只能声明 builtinService 或 entry 之一。");
    if (manifest.builtinService !== manifest.service) {
      throw invalidPackage("connector.json builtinService 必须与 service 一致。");
    }
  } else {
    if (typeof manifest.entry !== "string" || !manifest.entry.trim()) {
      throw invalidPackage("自定义 Provider 包缺少 connector.json entry。");
    }
    const entry = resolve(directory, manifest.entry);
    const root = resolve(directory);
    if (!isWithin(root, entry)) throw invalidPackage("connector.json entry 不能逃出包目录。");
  }
  return manifest;
}

async function readManifest(directory) {
  const manifestPath = join(directory, MANIFEST);
  if (!(await exists(manifestPath))) throw invalidPackage("目录不包含 connector.json。");
  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch {
    throw invalidPackage("connector.json 不是有效的 JSON。");
  }
  return validateManifest(manifest, directory);
}

// Resolve the entry inside a possibly-staged package and refuse symlinks that leave the package.
async function resolveEntryFile(directory, entry) {
  let root;
  let candidate;
  try {
    root = await realpath(directory);
    candidate = resolve(root, entry);
  } catch {
    throw invalidPackage("Provider 包目录无法读取。");
  }
  if (!isWithin(root, candidate)) throw invalidPackage("connector.json entry 不能逃出包目录。");
  let realEntry;
  try {
    realEntry = await realpath(candidate);
  } catch {
    throw invalidPackage("connector.json entry 不存在。");
  }
  if (!isWithin(root, realEntry)) throw invalidPackage("connector.json entry 不能逃出包目录。");
  const info = await stat(realEntry);
  if (!info.isFile()) throw invalidPackage("connector.json entry 必须指向包内文件。");
  return realEntry;
}

export class PackageManager {
  constructor({ dataDir, logger, bundledDir = join(REPO_ROOT, "packages") }) {
    this.root = join(dataDir, "packages");
    this.dataDir = dataDir;
    this.logger = logger;
    this.bundledDir = bundledDir;
    this.runtimeNodeModules = join(REPO_ROOT, "node_modules");
    this.importRoot = join(dataDir, "runtime", "provider-imports");
  }

  installedDir(service) {
    if (!SERVICE_ID.test(service)) throw packageError(400, "invalid_input", "Provider 服务标识无效。");
    return join(this.root, service);
  }

  async ensureRoot() { await mkdir(this.root, { recursive: true, mode: 0o700 }); }

  async readInstalled(service) {
    const directory = this.installedDir(service);
    if (!(await exists(join(directory, MANIFEST)))) return undefined;
    const manifest = JSON.parse(await readFile(join(directory, MANIFEST), "utf8"));
    let metadata = {};
    if (await exists(join(directory, INSTALLED))) {
      try {
        metadata = JSON.parse(await readFile(join(directory, INSTALLED), "utf8"));
      } catch {
        // A damaged metadata file must not make an installed package disappear
        // or block reinstalling/enabling it. Default to the enabled state used
        // by the original installation and let the next metadata write repair it.
        this.logger.warn("package_metadata_unreadable", { service });
        metadata = {};
      }
    }
    return {
      ...manifest,
      enabled: metadata.enabled !== false,
      checksum: metadata.checksum,
      installedAt: metadata.installedAt,
      installedPath: directory,
    };
  }

  async list() {
    await this.ensureRoot();
    const entries = await readdir(this.root, { withFileTypes: true });
    const packages = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      try {
        const installed = await this.readInstalled(entry.name);
        if (installed) packages.push(installed);
      } catch {
        this.logger.warn("package_metadata_unreadable", { service: entry.name });
      }
    }
    return packages.sort((a, b) => a.service.localeCompare(b.service));
  }

  async listBundled() {
    const entries = await readdir(this.bundledDir, { withFileTypes: true });
    const packages = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      try {
        const directory = join(this.bundledDir, entry.name);
        const manifest = await readManifest(directory);
        packages.push({ ...manifest, bundled: true, checksum: await treeChecksum(directory) });
      } catch {
        this.logger.warn("bundled_package_unreadable", { package: entry.name });
      }
    }
    return packages.sort((a, b) => a.service.localeCompare(b.service));
  }

  async exportPackage(service, source) {
    if (typeof service !== "string" || !SERVICE_ID.test(service)) {
      throw packageError(400, "invalid_input", "Provider 服务标识无效。");
    }
    if (source !== "installed" && source !== "bundled") {
      throw packageError(400, "invalid_input", "导出来源无效，只支持 installed 或 bundled。");
    }
    const installedSource = source === "installed";
    const directory = installedSource ? this.installedDir(service) : join(this.bundledDir, service);
    if (!(await exists(directory))) {
      throw packageError(404, "package_not_found", installedSource ? "Provider 包未安装。" : `随包 Provider 包不存在：${service}。`);
    }
    // readInstalled() treats a package directory without connector.json as not installed.
    if (installedSource && !(await exists(join(directory, MANIFEST)))) {
      throw packageError(404, "package_not_found", "Provider 包未安装。");
    }
    // Manifest-level validation only: entry loadability is deliberately not checked,
    // so disabled, failed and entry-damaged packages remain exportable.
    const manifest = await readManifest(directory);
    if (manifest.service !== service) throw invalidPackage("connector.json service 与导出目标不一致。");
    if (manifest.builtinService) {
      throw packageError(400, "package_not_exportable", `内置 Provider 包 ${service} 不提供导出；只有自定义入口（custom entry）Provider 包可以导出。`);
    }
    const files = await collectPackageFiles(directory);
    const entries = {};
    for (const file of files) entries[`${service}/${file.path}`] = file.content;
    const buffer = Buffer.from(zipSync(entries, ZIP_OPTIONS));
    const sha256 = createHash("sha256").update(buffer).digest("hex");
    return {
      buffer,
      filename: `${service}-${safeFilenameVersion(manifest.version)}.zip`,
      sha256,
      service,
      // The manifest version is returned as declared; only the filename is sanitized.
      version: manifest.version,
    };
  }

  async prepareImport(service, directory, { keepImport = true } = {}) {
    const manifest = await readManifest(directory);
    if (manifest.service !== service) throw invalidPackage("connector.json service 与安装目标不一致。");
    if (manifest.builtinService) return undefined;
    const entryFile = await resolveEntryFile(directory, manifest.entry);
    const entryRelative = relative(await realpath(directory), entryFile);
    const nodeModules = join(directory, "node_modules");
    if (!(await exists(nodeModules))) {
      if (!(await exists(this.runtimeNodeModules))) {
        throw packageError(500, "package_dependency_unavailable", "宿主 node_modules 不可用，无法为 Provider 包解析依赖。");
      }
      try {
        // Windows 普通用户不能创建目录符号链接；目录 junction 不要求管理员权限。
        await symlink(this.runtimeNodeModules, nodeModules, process.platform === "win32" ? "junction" : "dir");
      } catch (error) {
        if (error.code !== "EEXIST") {
          throw packageError(500, "package_dependency_unavailable", "无法为 Provider 包链接宿主 node_modules。");
        }
      }
    }

    // Node's ESM loader caches by resolved URL. Importing the installed entry
    // with only a query string busts the entry module but not sibling modules it
    // imports, so a reinstalled Provider could keep running old code. Import a
    // fresh per-generation copy instead: every local module then gets a new URL
    // while node_modules still resolves to the shared runtime dependency tree.
    let importDir;
    let failed = true;
    try {
      importDir = await this.createImportCopy(service, directory);
      const importEntry = join(importDir, "package", entryRelative);
      let loaded;
      try {
        loaded = await import(`${pathToFileURL(importEntry).href}?v=${Date.now()}-${Math.random().toString(16).slice(2)}`);
      } catch (error) {
        const message = sanitizeLoadErrorMessage(error, directory, this.importRoot) || "无法加载入口模块。";
        throw packageError(400, "package_load_failed", `Provider 入口加载失败：${message}`);
      }
      const provider = loaded.provider ?? loaded.default;
      if (!provider || !provider.definition || typeof provider.load !== "function") {
        throw packageError(400, "package_load_failed", "Provider 入口必须导出 CustomProvider（命名导出 provider 或 default）。");
      }
      const definition = provider.definition;
      if (typeof definition !== "object" || Array.isArray(definition)) {
        throw invalidPackage("Provider definition 必须是对象。");
      }
      if (definition.service !== manifest.service) {
        throw invalidPackage("Provider definition.service 与 connector.json service 不一致。");
      }
      assertProviderDefinition(service, definition);
      if ((await this.bundledBuiltinServices()).has(service)) {
        throw invalidPackage(`Provider service ${service} 与运行时的内置 Provider 冲突，不能作为自定义入口安装或加载。`);
      }
      failed = false;
      return provider;
    } finally {
      if (importDir && (!keepImport || failed)) {
        await rm(importDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  }

  async createImportCopy(service, directory) {
    await mkdir(this.importRoot, { recursive: true, mode: 0o700 });
    const importDir = await mkdtemp(join(this.importRoot, `${service}-`));
    const packageDirectory = join(importDir, "package");
    await mkdir(packageDirectory, { recursive: true, mode: 0o700 });
    for (const file of await walkPackageFiles(directory)) {
      if (file.path === "node_modules" || file.path.startsWith("node_modules/")) continue;
      const destination = join(packageDirectory, file.path);
      await mkdir(join(destination, ".."), { recursive: true, mode: 0o700 });
      try {
        await link(file.full, destination);
      } catch {
        await cp(file.full, destination);
      }
    }
    const nodeModules = join(directory, "node_modules");
    await symlink(nodeModules, join(packageDirectory, "node_modules"), process.platform === "win32" ? "junction" : "dir");
    return importDir;
  }

  async clearImportRoot() {
    try {
      const entries = await readdir(this.importRoot, { withFileTypes: true });
      await Promise.all(entries.map((entry) => rm(join(this.importRoot, entry.name), { recursive: true, force: true })));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }

  // Services already owned by the runtime's bundled Provider executors; a custom
  // entry with the same service would make `registerCustomProviders` throw at startup.
  async bundledBuiltinServices() {
    const services = new Set();
    for (const entry of await this.listBundled()) {
      if (entry.builtinService) services.add(entry.builtinService);
    }
    return services;
  }

  async installDirectory(sourceDirectory) {
    if (typeof sourceDirectory !== "string" || !sourceDirectory.trim()) {
      throw packageError(400, "invalid_input", "请提供 Provider 包目录路径。");
    }
    await this.ensureRoot();
    const source = resolve(sourceDirectory);
    if (!(await exists(source))) throw invalidPackage("本机 Provider 包目录不存在。");
    const manifest = await readManifest(source);
    if (manifest.builtinService) {
      const catalog = join(getConnectorAssetDirectory(), "catalog", "apps", `${manifest.builtinService}.json`);
      if (!(await exists(catalog))) {
        throw packageError(400, "unknown_bundled_provider", `当前裁剪的 OpenConnector 运行时不包含内置 Provider：${manifest.builtinService}。`);
      }
    }
    const destination = this.installedDir(manifest.service);
    const previously = await this.readInstalled(manifest.service).catch(() => undefined);

    const staging = await mkdtemp(join(this.root, ".install-"));
    try {
      const staged = join(staging, "package");
      await cp(source, staged, {
        recursive: true,
        filter: (path) => basename(path) !== INSTALLED,
      });
      if (!manifest.builtinService) await this.prepareImport(manifest.service, staged, { keepImport: false });
      await writeFile(join(staged, INSTALLED), `${JSON.stringify({
        enabled: true,
        checksum: await treeChecksum(staged),
        installedAt: new Date().toISOString(),
        source: manifest.source,
      }, null, 2)}\n`, { mode: 0o600 });
      // Swap only after the staged package validated and loaded, so a failed install never replaces the current package.
      if (await exists(destination)) {
        const previous = join(staging, "previous");
        await rename(destination, previous);
        try {
          await rename(staged, destination);
        } catch (error) {
          await rename(previous, destination).catch(() => {});
          throw error;
        }
      } else {
        await rename(staged, destination);
      }
      if (previously) this.logger.info("package_replaced", { service: manifest.service });
      this.logger.info("package_installed", { service: manifest.service, version: manifest.version });
      return this.readInstalled(manifest.service);
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  async installZip(buffer) {
    if (!(buffer instanceof Uint8Array) || !buffer.byteLength) {
      throw packageError(400, "invalid_zip", "上传文件不是有效的 zip 压缩包。");
    }
    let files;
    try { files = unzipSync(new Uint8Array(buffer)); }
    catch { throw packageError(400, "invalid_zip", "上传文件不是有效的 zip 压缩包。"); }
    const entries = Object.keys(files);
    for (const name of entries) {
      if (
        !name
        || name.includes("\\")
        || name.startsWith("/")
        || /^[A-Za-z]:/.test(name)
        || name.split("/").includes("..")
      ) {
        throw packageError(400, "unsafe_zip", "zip 包含不安全的路径。");
      }
    }
    const fileEntries = entries.filter((name) => !name.endsWith("/"));
    let prefix = "";
    if (!fileEntries.includes(MANIFEST)) {
      const topLevel = new Set(fileEntries.map((name) => name.split("/")[0]));
      const [top] = topLevel;
      if (topLevel.size !== 1 || !top || !fileEntries.includes(`${top}/${MANIFEST}`)) {
        throw invalidPackage("zip 必须把 connector.json 放在根目录或唯一顶层目录。");
      }
      prefix = `${top}/`;
    }
    const directory = await mkdtemp(join(tmpdir(), "any-connectors-package-"));
    try {
      for (const [name, content] of Object.entries(files)) {
        if (name.endsWith("/")) continue;
        if (prefix && !name.startsWith(prefix)) continue;
        const relative = prefix ? name.slice(prefix.length) : name;
        if (!relative) continue;
        const target = resolve(directory, relative);
        if (!isWithin(resolve(directory), target)) continue;
        await mkdir(join(target, ".."), { recursive: true });
        await writeFile(target, content);
      }
      return await this.installDirectory(directory);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  async setEnabled(service, enabled) {
    const installed = await this.readInstalled(service);
    if (!installed) throw packageError(404, "package_not_found", "Provider 包未安装。");
    await writeInstalledMetadata(join(installed.installedPath, INSTALLED), {
      enabled,
      checksum: installed.checksum ?? await treeChecksum(installed.installedPath),
      installedAt: installed.installedAt ?? new Date().toISOString(),
      source: installed.source,
    });
    this.logger.info(enabled ? "package_enabled" : "package_disabled", { service });
    return this.readInstalled(service);
  }

  async uninstall(service) {
    const directory = this.installedDir(service);
    if (!(await exists(directory))) throw packageError(404, "package_not_found", "Provider 包未安装。");
    await rm(directory, { recursive: true, force: true });
    this.logger.info("package_uninstalled", { service });
  }

  async loadEnabled() {
    await this.clearImportRoot();
    const packages = await this.list();
    const enabled = packages.filter((entry) => entry.enabled && !entry.builtinService);
    const enabledBuiltinServices = new Set(
      packages.filter((entry) => entry.enabled && entry.builtinService).map((entry) => entry.builtinService),
    );
    const loadedCustomServices = new Set();
    const customProviders = [];
    const loadFailures = [];
    for (const entry of enabled) {
      try {
        // A custom entry must not collide with an enabled builtin provider or an
        // earlier custom provider: `registerCustomProviders` would reject the whole
        // runtime generation. Skip just this package and keep starting up.
        if (enabledBuiltinServices.has(entry.service)) {
          throw invalidPackage(`Provider service ${entry.service} 与已启用的内置 Provider 重复，已跳过该包。`);
        }
        if (loadedCustomServices.has(entry.service)) {
          throw invalidPackage(`Provider service ${entry.service} 与先前加载的自定义 Provider 重复，已跳过该包。`);
        }
        const provider = await this.prepareImport(entry.service, entry.installedPath);
        loadedCustomServices.add(entry.service);
        customProviders.push(provider);
      } catch (error) {
        // One broken package must not block startup or the other enabled packages:
        // record the sanitized failure and keep going. Package files and
        // .installed.json stay untouched so the package remains exportable,
        // disableable and recoverable.
        const failure = {
          service: entry.service,
          code: loadFailureCode(error),
          message: loadFailureMessage(error, entry, this.importRoot),
        };
        loadFailures.push(failure);
        // Log only the service and error code: no stack, package body, credential
        // or absolute path is written to the log.
        this.logger.error("package_load_failed", { service: failure.service, errorCode: failure.code });
      }
    }
    return {
      all: packages,
      builtinServices: packages.filter((entry) => entry.enabled && entry.builtinService).map((entry) => entry.builtinService),
      customProviders,
      loadFailures,
    };
  }
}
