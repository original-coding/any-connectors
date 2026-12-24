import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function splitLines(value) {
  return value.split(/\r?\n/).filter(Boolean);
}

let head;
try {
  head = git(["rev-parse", "--verify", "HEAD"]).trim();
} catch {
  console.log("跳过包版本检查：当前目录不是带 HEAD 的 git 仓库。");
  process.exit(0);
}

const changed =
  [...splitLines(git(["diff", "--name-only", "HEAD", "--", "packages"])), ...splitLines(git(["ls-files", "--others", "--exclude-standard", "--", "packages"]))];
const filesByService = new Map();
for (const file of changed) {
  const match = /^packages\/([^/]+)\/(.+)$/.exec(file);
  if (!match) continue;
  const [, service, relative] = match;
  if (!filesByService.has(service)) filesByService.set(service, []);
  filesByService.get(service).push(relative);
}

const failures = [];
for (const [service, files] of filesByService) {
  const path = join(root, "packages", service, "connector.json");
  if (!existsSync(path)) continue;
  let previousManifest;
  try {
    previousManifest = JSON.parse(git(["show", `${head}:packages/${service}/connector.json`]));
  } catch {
    continue;
  }
  let currentManifest;
  try {
    currentManifest = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    continue;
  }
  const versionChanged = currentManifest.version !== previousManifest.version;
  const nonManifestChanged = files.some((relative) => relative !== "connector.json");
  const manifestChanged = files.includes("connector.json");
  if (!versionChanged && (nonManifestChanged || manifestChanged)) {
    failures.push({ service, previous: previousManifest.version, current: currentManifest.version });
  }
}

if (failures.length) {
  console.error("Provider 包内容已变更，但 connector.json 的独立版本号未变化：");
  for (const { service, previous, current } of failures.sort((left, right) => left.service.localeCompare(right.service))) {
    console.error(`- ${service}: ${previous} -> ${current}`);
  }
  console.error("请递增 packages/<service>/connector.json 的 version 后重试。");
  process.exit(1);
}

console.log("包版本检查通过。");
