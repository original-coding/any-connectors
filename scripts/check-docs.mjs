import { readFile, readdir, access } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { dirname, join, resolve } from "node:path";

const roots = ["README.md", "AGENTS.md", "docs", ".scratch"];
const files = [];
async function walk(path) {
  let entries;
  try { entries = await readdir(path, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === "tmp") continue;
    const full = join(path, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (entry.isFile() && entry.name.endsWith(".md")) files.push(full);
  }
}
for (const root of roots) {
  try {
    const info = await access(root, fsConstants.F_OK);
    if (info === undefined) await walk(root);
  } catch { /* optional root */ }
}

let failures = 0;
function fail(message) { console.error(message); failures++; }
for (const file of files) {
  let content = await readFile(file, "utf8");
  content = content.replace(/```[\s\S]*?```/g, "");
  const links = [...content.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1].trim());
  for (const raw of links) {
    let target = raw;
    if (target.startsWith("<") && target.endsWith(">")) target = target.slice(1, -1);
    target = target.split("#")[0];
    if (!target || /^(https?:|mailto:|tel:)/i.test(target)) continue;
    if (target.startsWith("/")) continue;
    const absolute = resolve(dirname(file), target);
    try { await access(absolute, fsConstants.F_OK); }
    catch { fail(`${file}: 断链 ${raw}`); }
  }
}

const issuesDir = ".scratch/minimal-runtime/issues";
try {
  const entries = (await readdir(issuesDir)).filter((name) => name.endsWith(".md"));
  for (const name of entries) {
    const content = await readFile(join(issuesDir, name), "utf8");
    if (!/^> Status: resolved$/m.test(content)) fail(`${join(issuesDir, name)}: 尚未 resolved`);
  }
} catch { /* no tickets */ }

if (failures) {
  console.error(`文档检查失败：${failures} 个问题。`);
  process.exit(1);
}
console.log(`文档检查通过：扫描 ${files.length} 个 Markdown 文件。`);
