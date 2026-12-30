import { spawnSync } from "node:child_process";

function run(label, command, args, extraEnv = {}) {
  console.log(`\n== ${label} ==`);
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
  });
  if (result.status !== 0) process.exit(result.status || 1);
}

const network = process.env.ANY_CONNECTORS_NETWORK_TESTS === "1";
run("发布版本检查", process.execPath, ["scripts/check-release-version.mjs"]);
run("包版本检查", process.execPath, ["scripts/check-package-versions.mjs"]);
run("自动化测试", process.execPath, ["--test", "--test-concurrency=1", ...(await import("node:fs")).readdirSync("test").filter((name) => name.endsWith(".test.js")).map((name) => `test/${name}`)], network ? { ANY_CONNECTORS_NETWORK_TESTS: "1", NODE_USE_ENV_PROXY: "0" } : { NODE_USE_ENV_PROXY: "0" });
run("文档检查", process.execPath, ["scripts/check-docs.mjs"]);
run("独立验收环境", process.execPath, ["scripts/acceptance.mjs"]);
run("UI 无头检查（无 Chrome/Playwright 时跳过）", process.execPath, ["scripts/ui-check.mjs"]);
console.log("\nverify 完成。");
