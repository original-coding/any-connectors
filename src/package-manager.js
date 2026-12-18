import { createHash } from "node:crypto";
import {
  access, cp, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile,
} from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { unzipSync } from "fflate";
import { getConnectorAssetDirectory } from "@oomol-lab/open-connector";

const MANIFEST = "connector.json";
const INSTALLED = ".installed.json";
const REQUIRED = ["service", "displayName", "version", "source", "providerReference", "license"];
const SERVICE = /^[a-z0-9][a-z0-9_-]{0,99}$/;

async function exists(path) {
  try { await access(path, fsConstants.F_OK); return true; } catch { return false; }
}

async function treeChecksum(directory) {
  const hash = createHash("sha256");
  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name === INSTALLED) continue;
      const full = join(current, entry.name);
      const relative = full.slice(directory.length + 1).split(sep).join("/");
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) {
        hash.update(relative);
        hash.update("\0");
        hash.update(await readFile(full));
        hash.update("\0");
      }
    }
  }
  await walk(directory);
  return hash.digest("hex");
}

function validateManifest(manifest, directory) {
  if (!manifest || typeof manifest !== "object") throw new Error("connector.json must contain an object.");
  for (const field of REQUIRED) {
    if (typeof manifest[field] !== "string" || !manifest[field].trim()) throw new Error(`connector.json is missing ${field}.`);
  }
  if (!SERVICE.test(manifest.service)) throw new Error("connector.json service must be a lowercase provider id.");
  if (manifest.credentialValidation !== undefined && typeof manifest.credentialValidation !== "boolean") {
    throw new Error("connector.json credentialValidation must be a boolean.");
  }
  if (manifest.help !== undefined) {
    if (!manifest.help || typeof manifest.help !== "object" || Array.isArray(manifest.help)) throw new Error("connector.json help must be an object.");
    if (manifest.help.description !== undefined && typeof manifest.help.description !== "string") throw new Error("connector.json help.description must be a string.");
    if (manifest.help.docsUrl !== undefined && typeof manifest.help.docsUrl !== "string") throw new Error("connector.json help.docsUrl must be a string.");
  }
  if (typeof manifest.providerReference !== "string") throw new Error("connector.json providerReference must describe the upstream reference.");
  const hasBuiltin = manifest.builtinService !== undefined;
  if (hasBuiltin) {
    if (typeof manifest.builtinService !== "string" || !SERVICE.test(manifest.builtinService)) {
      throw new Error("connector.json builtinService must be a lowercase provider id.");
    }
    if (manifest.entry !== undefined) throw new Error("A package must declare either builtinService or entry, not both.");
  } else {
    if (typeof manifest.entry !== "string" || !manifest.entry.trim()) throw new Error("connector.json entry is required for a custom provider package.");
    const entry = resolve(directory, manifest.entry);
    const root = resolve(directory);
    if (!(entry === root || entry.startsWith(`${root}${sep}`))) throw new Error("connector.json entry escapes the package.");
  }
  return manifest;
}

export class PackageManager {
  constructor({ dataDir, logger, bundledDir }) {
    this.root = join(dataDir, "packages");
    this.dataDir = dataDir;
    this.logger = logger;
    this.bundledDir = bundledDir;
    this.runtimeNodeModules = join(fileURLToPath(new URL("..", import.meta.url)), "node_modules");
  }

  installedDir(service) {
    if (!SERVICE.test(service)) throw new Error("Invalid provider service id.");
    return join(this.root, service);
  }

  async ensureRoot() { await mkdir(this.root, { recursive: true, mode: 0o700 }); }

  async readInstalled(service) {
    const directory = this.installedDir(service);
    if (!(await exists(join(directory, MANIFEST)))) return undefined;
    const manifest = JSON.parse(await readFile(join(directory, MANIFEST), "utf8"));
    let metadata = {};
    if (await exists(join(directory, INSTALLED))) metadata = JSON.parse(await readFile(join(directory, INSTALLED), "utf8"));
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
        const manifest = JSON.parse(await readFile(join(this.bundledDir, entry.name, MANIFEST), "utf8"));
        validateManifest(manifest, join(this.bundledDir, entry.name));
        packages.push({ ...manifest, bundled: true });
      } catch {
        this.logger.warn("bundled_package_unreadable", { package: entry.name });
      }
    }
    return packages.sort((a, b) => a.service.localeCompare(b.service));
  }

  async prepareImport(service, directory) {
    const manifest = validateManifest(JSON.parse(await readFile(join(directory, MANIFEST), "utf8")), directory);
    if (manifest.builtinService) return undefined;
    const nodeModules = join(directory, "node_modules");
    if (!(await exists(nodeModules))) {
      try { await symlink(this.runtimeNodeModules, nodeModules, "dir"); } catch (error) {
        if (error.code !== "EEXIST") throw new Error("Provider package needs its own dependencies or access to the runtime node_modules.");
      }
    }
    const entry = pathToFileURL(resolve(directory, manifest.entry)).href;
    const loaded = await import(`${entry}?v=${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const provider = loaded.provider ?? loaded.default;
    if (!provider || !provider.definition || typeof provider.load !== "function") {
      throw new Error("Provider entry must export a CustomProvider as `provider` or default.");
    }
    if (provider.definition.service !== manifest.service) {
      throw new Error("Provider definition service does not match connector.json service.");
    }
    if (!Array.isArray(provider.definition.actions)) throw new Error("Provider definition has no actions array.");
    return provider;
  }

  async installDirectory(sourceDirectory) {
    await this.ensureRoot();
    const source = resolve(sourceDirectory);
    const manifestPath = join(source, MANIFEST);
    if (!(await exists(manifestPath))) throw new Error("Directory does not contain connector.json.");
    const manifest = validateManifest(JSON.parse(await readFile(manifestPath, "utf8")), source);
    if (manifest.builtinService) {
      const catalog = join(getConnectorAssetDirectory(), "catalog", "apps", `${manifest.builtinService}.json`);
      if (!(await exists(catalog))) throw new Error(`Unknown bundled provider: ${manifest.builtinService}`);
    }
    const destination = this.installedDir(manifest.service);
    const previously = await this.readInstalled(manifest.service);
    if (previously) this.logger.info("package_replaced", { service: manifest.service });

    const staging = await mkdtemp(join(this.root, ".install-"));
    try {
      await cp(source, join(staging, "package"), {
        recursive: true,
        filter: (path) => {
          const name = basename(path);
          return name !== INSTALLED;
        },
      });
      const staged = join(staging, "package");
      if (!manifest.builtinService) await this.prepareImport(manifest.service, staged);
      await writeFile(join(staged, INSTALLED), `${JSON.stringify({
        enabled: true,
        checksum: await treeChecksum(staged),
        installedAt: new Date().toISOString(),
        source: manifest.source,
      }, null, 2)}\n`, { mode: 0o600 });
      if (await exists(destination)) await rm(destination, { recursive: true, force: true });
      await rename(staged, destination);
      this.logger.info("package_installed", { service: manifest.service, version: manifest.version });
      return this.readInstalled(manifest.service);
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  async installZip(buffer) {
    let files;
    try { files = unzipSync(new Uint8Array(buffer)); }
    catch { throw new Error("Uploaded file is not a valid zip archive."); }
    const entries = Object.keys(files);
    for (const name of entries) {
      if (name.startsWith("/") || name.startsWith("\\") || /^[A-Za-z]:/.test(name) || name.split(/[\\/]/).includes("..")) {
        throw new Error("Zip archive contains an unsafe path.");
      }
    }
    // Find the shallowest connector.json; a single wrapping directory is accepted.
    const manifests = entries.filter((name) => name.endsWith(`/${MANIFEST}`) || name === MANIFEST).sort((a, b) => a.split("/").length - b.split("/").length);
    if (!manifests.length) throw new Error("Zip archive does not contain connector.json.");
    const manifestName = manifests[0];
    const prefix = manifestName === MANIFEST ? "" : manifestName.slice(0, -(MANIFEST.length));
    const directory = await mkdtemp(join(tmpdir(), "any-connectors-package-"));
    try {
      for (const [name, content] of Object.entries(files)) {
        if (name.endsWith("/")) continue;
        if (prefix && !name.startsWith(prefix)) continue;
        const relative = prefix ? name.slice(prefix.length) : name;
        if (!relative || relative.includes("..")) continue;
        const target = join(directory, relative);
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
    if (!installed) throw new Error("Provider package is not installed.");
    const metadataPath = join(installed.installedPath, INSTALLED);
    const metadata = JSON.parse(await readFile(metadataPath, "utf8"));
    metadata.enabled = enabled;
    await writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`, { mode: 0o600 });
    this.logger.info(enabled ? "package_enabled" : "package_disabled", { service });
    return this.readInstalled(service);
  }

  async uninstall(service) {
    const directory = this.installedDir(service);
    if (!(await exists(directory))) throw new Error("Provider package is not installed.");
    await rm(directory, { recursive: true, force: true });
    this.logger.info("package_uninstalled", { service });
  }

  async loadEnabled() {
    const packages = await this.list();
    const enabled = packages.filter((entry) => entry.enabled && !entry.builtinService);
    const customProviders = [];
    for (const entry of enabled) {
      try {
        const provider = await this.prepareImport(entry.service, entry.installedPath);
        customProviders.push(provider);
      } catch (error) {
        this.logger.error("package_load_failed", { service: entry.service, message: error.message });
        throw new Error(`Provider package ${entry.service} failed to load: ${error.message}`);
      }
    }
    return {
      all: packages,
      builtinServices: packages.filter((entry) => entry.enabled && entry.builtinService).map((entry) => entry.builtinService),
      customProviders,
    };
  }
}
