import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertReleaseVersion } from "./release-version.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

let tags = [];
try {
  tags = execFileSync("git", ["tag", "--points-at", "HEAD"], { cwd: root, encoding: "utf8" })
    .split(/\r?\n/)
    .map((tag) => tag.trim())
    .filter(Boolean);
} catch {
  console.log("跳过发布版本检查：当前目录不是带 HEAD 的 git 仓库。");
  process.exit(0);
}

const source = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
try {
  assertReleaseVersion(source.version, tags);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
console.log("发布版本检查通过。");
