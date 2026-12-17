import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";

const SETTINGS_FILE = "settings.json";
const KEY_FILE = "master.key";

function secureWrite(path, content) {
  const temporary = `${path}.tmp-${process.pid}`;
  writeFileSync(temporary, content, { mode: 0o600 });
  renameSync(temporary, path);
}

export function newToken() {
  return `ac_${randomBytes(32).toString("hex")}`;
}

export class SettingsStore {
  constructor(dataDir, envToken) {
    this.dataDir = dataDir;
    this.settingsPath = join(dataDir, SETTINGS_FILE);
    this.keyPath = join(dataDir, KEY_FILE);
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.settings = this.load(envToken);
  }

  load(envToken) {
    let current = {};
    if (existsSync(this.settingsPath)) {
      try {
        current = JSON.parse(readFileSync(this.settingsPath, "utf8"));
      } catch {
        throw new Error("settings.json is unreadable. Restore a backup or reset the local data directory.");
      }
    }
    const settings = {
      formatVersion: 1,
      runtimeToken: envToken || current.runtimeToken || newToken(),
      createdAt: current.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.save(settings);
    return settings;
  }

  save(settings = this.settings) {
    settings.updatedAt = new Date().toISOString();
    secureWrite(this.settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
    this.settings = settings;
  }

  token() { return this.settings.runtimeToken; }

  rotateToken() {
    this.settings.runtimeToken = newToken();
    this.save();
    return this.settings.runtimeToken;
  }

  reload({ fresh = false } = {}) {
    if (fresh) {
      this.settings = this.load(undefined);
    } else {
      this.settings = this.load(undefined);
    }
    return this.settings;
  }

  encryptionKey() {
    if (existsSync(this.keyPath)) return readFileSync(this.keyPath, "utf8").trim();
    const key = randomBytes(32).toString("hex");
    secureWrite(this.keyPath, `${key}\n`);
    return key;
  }

  reset() {
    this.settings.runtimeToken = newToken();
    this.settings.createdAt = new Date().toISOString();
    this.save();
  }
}
