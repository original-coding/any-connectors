import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SECRET_KEYS = /(authorization|token|secret|password|api[_-]?key|credential|mcpUrl|baseUrl)/i;

function redactString(value, secrets) {
  let output = String(value);
  for (const secret of secrets) {
    if (typeof secret === "string" && secret.length > 3) output = output.split(secret).join("[redacted]");
  }
  output = output.replace(/(bearer\s+)[^\s"',}]+/gi, "$1[redacted]");
  output = output.replace(/("?(?:token|password|secret|apiKey|authorization|mcpUrl)"?\s*[:=]\s*"?)[^"',}\s]+/gi, "$1[redacted]");
  return output;
}

function redactValue(value, secrets, key = "") {
  if (SECRET_KEYS.test(key) && !["operation", "service", "actionId", "authType"].includes(key)) return "[redacted]";
  if (Array.isArray(value)) return value.map((item) => redactValue(item, secrets, key));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([entryKey, entryValue]) => [entryKey, redactValue(entryValue, secrets, entryKey)]));
  }
  if (typeof value === "string") return redactString(value, secrets).slice(0, 600);
  return value;
}

export class RunLogger {
  constructor(directory) {
    this.directory = directory;
    this.file = join(directory, "app.log");
    this.secrets = new Set();
    this.entries = [];
    mkdirSync(directory, { recursive: true, mode: 0o700 });
  }

  addSecret(secret) {
    if (typeof secret === "string" && secret.length > 3) this.secrets.add(secret);
  }

  write(level, event, fields = {}) {
    const entry = {
      time: new Date().toISOString(),
      level,
      event: String(event).replace(/[^a-zA-Z0-9_.:-]/g, "_").slice(0, 80),
      ...redactValue(fields, this.secrets),
    };
    this.entries.push(entry);
    if (this.entries.length > 400) this.entries.shift();
    try {
      appendFileSync(this.file, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
    } catch {
      // Logging must never break a request.
    }
  }

  info(event, fields) { this.write("info", event, fields); }
  warn(event, fields) { this.write("warn", event, fields); }
  error(event, fields) { this.write("error", event, fields); }

  list(limit = 200) {
    return this.entries.slice(-Math.max(1, Math.min(500, Number(limit) || 200)));
  }

  clear() {
    this.entries = [];
    try {
      mkdirSync(this.directory, { recursive: true, mode: 0o700 });
      writeFileSync(this.file, "", { mode: 0o600 });
    } catch {
      // ignore
    }
  }

  runtimeLogger() {
    return {
      error: (fields, message) => this.write("error", "runtime", { message, ...fields }),
      info: (fields, message) => this.write("info", "runtime", { message, ...fields }),
      warn: (fields, message) => this.write("warn", "runtime", { message, ...fields }),
    };
  }
}
