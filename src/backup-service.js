import { createHash } from "node:crypto";
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { strToU8, unzipSync, zipSync } from "fflate";

const INCLUDED = ["runtime", "packages", "settings.json", "master.key"];
const FORMAT = "any-connectors-backup";
const VERSION = 1;

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function collectFiles(root) {
  const files = [];
  async function walk(directory) {
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith(".install-")) continue;
      const full = join(directory, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) {
        const data = await readFile(full);
        files.push({ path: relative(root, full).split(sep).join("/"), data });
      }
    }
  }
  await walk(root);
  return files;
}

export class BackupService {
  constructor({ config, settings, runtime, logger, packages }) {
    this.config = config;
    this.settings = settings;
    this.runtime = runtime;
    this.logger = logger;
    this.packages = packages;
  }

  async backup() {
    return this.runtime.runExclusive(() => this.backupUnlocked());
  }

  async backupUnlocked() {
    await this.runtime.close();
    try {
      const files = [];
      for (const name of INCLUDED) {
        const target = join(this.config.dataDir, name);
        try {
          const info = await stat(target);
          if (info.isDirectory()) {
            for (const file of await collectFiles(target)) files.push({ path: `${name}/${file.path}`, data: file.data });
          } else if (info.isFile()) {
            files.push({ path: name, data: await readFile(target) });
          }
        } catch { /* absent optional entry */ }
      }
      const manifest = {
        format: FORMAT,
        version: VERSION,
        createdAt: new Date().toISOString(),
        appVersion: this.config.version,
        openConnectorVersion: this.config.openConnectorVersion,
        files: files.map((file) => ({ path: file.path, sha256: sha256(file.data), bytes: file.data.length })),
      };
      const archive = {};
      for (const file of files) archive[`data/${file.path}`] = new Uint8Array(file.data);
      archive["manifest.json"] = strToU8(`${JSON.stringify(manifest, null, 2)}\n`);
      const zipped = zipSync(archive, { level: 6 });
      this.logger.info("backup_created", { files: files.length });
      return { buffer: Buffer.from(zipped), manifest };
    } finally {
      await this.runtime.open();
    }
  }

  async restore(buffer) {
    return this.runtime.runExclusive(() => this.restoreUnlocked(buffer));
  }

  async restoreUnlocked(buffer) {
    let files;
    try { files = unzipSync(new Uint8Array(buffer)); }
    catch { throw this.error(400, "invalid_backup", "备份文件不是有效的 zip。"); }
    if (!files["manifest.json"]) throw this.error(400, "invalid_backup", "备份缺少 manifest.json。");
    let manifest;
    try { manifest = JSON.parse(new TextDecoder().decode(files["manifest.json"])); }
    catch { throw this.error(400, "invalid_backup", "备份 manifest.json 无法读取。"); }
    if (manifest.format !== FORMAT || manifest.version !== VERSION) throw this.error(400, "invalid_backup", "备份格式或版本不受支持。");
    const listed = new Map((manifest.files || []).map((entry) => [entry.path, entry]));
    if (!listed.has("settings.json") || !listed.has("master.key")) throw this.error(400, "invalid_backup", "备份缺少设置或本地密钥。");
    for (const [name, content] of Object.entries(files)) {
      if (name === "manifest.json") continue;
      if (!name.startsWith("data/")) throw this.error(400, "invalid_backup", "备份包含未知路径。");
      if (name.startsWith("/") || name.startsWith("\\") || /^[A-Za-z]:/.test(name) || name.split(/[\\/]/).includes("..")) {
        throw this.error(400, "invalid_backup", "备份包含不安全的路径。");
      }
      const path = name.slice("data/".length);
      if (!INCLUDED.some((root) => path === root || path.startsWith(`${root}/`))) {
        throw this.error(400, "invalid_backup", "备份包含未知的顶层路径。");
      }
      const entry = listed.get(path);
      if (!entry) continue;
      if (sha256(Buffer.from(content)) !== entry.sha256) throw this.error(400, "invalid_backup", "备份文件校验失败。");
    }
    for (const path of listed.keys()) {
      if (!files[`data/${path}`]) throw this.error(400, "invalid_backup", "备份内容不完整。");
    }
    this.validateRestoredSettings(files["data/settings.json"]);
    this.validateRestoredMasterKey(files["data/master.key"]);

    // Keep staging in the data directory so moves are on the same filesystem.
    const staging = await mkdtemp(join(this.config.dataDir, ".restore-"));
    const rollback = await mkdtemp(join(this.config.dataDir, ".rollback-"));
    try {
      const dataRoot = join(staging, "data");
      await mkdir(dataRoot, { recursive: true, mode: 0o700 });
      for (const [name, content] of Object.entries(files)) {
        if (!name.startsWith("data/")) continue;
        const path = name.slice("data/".length);
        if (!listed.has(path)) continue;
        const target = join(dataRoot, path);
        await mkdir(join(target, ".."), { recursive: true, mode: 0o700 });
        await writeFile(target, content);
      }
      await this.runtime.close();
      try {
        for (const name of INCLUDED) {
          const current = join(this.config.dataDir, name);
          if (await this.exists(current)) await this.move(current, join(rollback, name));
        }
        for (const name of INCLUDED) {
          const source = join(dataRoot, name);
          if (await this.exists(source)) await this.move(source, join(this.config.dataDir, name));
        }
        for (const name of ["settings.json", "master.key"]) {
          const target = join(this.config.dataDir, name);
          if (await this.exists(target)) await chmod(target, 0o600);
        }
        this.settings.reload();
        this.logger.addSecret(this.settings.token());
        await this.runtime.open();
        this.logger.info("backup_restored");
      } catch (error) {
        await this.runtime.close().catch(() => {});
        for (const name of INCLUDED) {
          await rm(join(this.config.dataDir, name), { recursive: true, force: true });
          const old = join(rollback, name);
          if (await this.exists(old)) await this.move(old, join(this.config.dataDir, name));
        }
        for (const name of ["settings.json", "master.key"]) {
          const target = join(this.config.dataDir, name);
          if (await this.exists(target)) await chmod(target, 0o600);
        }
        this.settings.reload();
        this.logger.addSecret(this.settings.token());
        await this.runtime.open().catch(() => {});
        this.logger.warn("backup_restore_rolled_back");
        throw this.error(400, "restore_failed", "备份恢复失败，当前数据已回滚。");
      }
    } finally {
      await rm(staging, { recursive: true, force: true });
      await rm(rollback, { recursive: true, force: true });
    }
    return { restored: true, files: listed.size, createdAt: manifest.createdAt, token: this.settings.token() };
  }

  validateRestoredSettings(content) {
    let settings;
    try { settings = JSON.parse(new TextDecoder().decode(content)); }
    catch { throw this.error(400, "invalid_backup", "备份中的 settings.json 无法解析。"); }
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      throw this.error(400, "invalid_backup", "备份中的 settings.json 格式无效。");
    }
    if (settings.formatVersion !== undefined && settings.formatVersion !== 1) {
      throw this.error(400, "invalid_backup", "备份中的设置版本不受支持。");
    }
    if (typeof settings.runtimeToken !== "string" || settings.runtimeToken.length < 8) {
      throw this.error(400, "invalid_backup", "备份中的运行时 Token 无效。");
    }
  }

  validateRestoredMasterKey(content) {
    const key = new TextDecoder().decode(content).trim();
    if (!/^[0-9a-f]{64}$/i.test(key)) throw this.error(400, "invalid_backup", "备份中的本地密钥无效。");
  }

  async exists(path) {
    try { await stat(path); return true; } catch { return false; }
  }

  async move(source, target) {
    try {
      await rename(source, target);
    } catch (error) {
      if (error.code !== "EXDEV") throw error;
      await cp(source, target, { recursive: true });
      await rm(source, { recursive: true, force: true });
    }
  }

  async rotateToken() {
    return this.runtime.runExclusive(() => this.rotateTokenUnlocked());
  }

  async rotateTokenUnlocked() {
    await this.runtime.close();
    const previous = this.settings.token();
    const token = this.settings.rotateToken();
    this.logger.addSecret(previous);
    this.logger.addSecret(token);
    await this.runtime.open();
    this.logger.info("runtime_token_rotated");
    return token;
  }

  async reset() {
    return this.runtime.runExclusive(() => this.resetUnlocked());
  }

  async resetUnlocked() {
    await this.runtime.close();
    for (const name of ["runtime", "packages", "logs", "settings.json", "master.key"]) {
      await rm(join(this.config.dataDir, name), { recursive: true, force: true });
    }
    this.settings.reload();
    await this.packages.ensureRoot();
    this.logger.clear();
    this.logger.addSecret(this.settings.token());
    await this.runtime.open();
    this.logger.info("local_state_reset");
    return this.settings.token();
  }

  error(status, code, message) {
    const error = new Error(message);
    error.status = status;
    error.code = code;
    return error;
  }
}
