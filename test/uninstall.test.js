import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("卸载脚本：询问清除用户数据且默认保留，显式选择才删除", async () => {
  const windows = await readFile("deploy/windows/uninstall.ps1", "utf8");
  assert.match(windows, /New-Object System\.Windows\.Forms\.CheckBox/);
  assert.match(windows, /\$deleteDataBox\.Checked = \$false/);
  assert.match(windows, /if \(\$choice\.DeleteData -and \(Test-Path -LiteralPath \$dataDir\)\)/);
  const installScript = await readFile("deploy/linux/install.sh", "utf8");
  assert.match(installScript, /cp "\$UNINSTALL_SCRIPT" "\$DEPLOY_DIR\/uninstall\.sh"/);
  assert.match(await readFile("scripts/release.mjs", "utf8"), /deploy\/linux\/uninstall\.sh/);

  const home = await mkdtemp(join(tmpdir(), "any-connectors-uninstall-"));
  const deploy = join(home, "any-connectors");
  const data = join(deploy, "data");
  const bin = join(home, "bin");
  const docker = join(bin, "docker");
  const dockerLog = join(home, "docker.log");
  try {
    await mkdir(bin, { recursive: true });
    await writeFile(docker, `#!/usr/bin/env bash\necho "$*" >> "${dockerLog}"\nexit 0\n`);
    await chmod(docker, 0o755);
    const env = { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}` };

    const prepare = async () => {
      await mkdir(data, { recursive: true });
      await writeFile(join(deploy, ".env"), `ANY_CONNECTORS_DATA_DIR=${data}\n`);
      await writeFile(join(deploy, "compose.yaml"), "services: {}\n");
      await writeFile(join(data, "keep.txt"), "preserve this local data");
    };

    await prepare();
    const kept = spawnSync("bash", ["deploy/linux/uninstall.sh"], { cwd: process.cwd(), env, input: "y\n\n", encoding: "utf8" });
    assert.equal(kept.status, 0, kept.stderr || kept.stdout);
    assert.equal(existsSync(join(data, "keep.txt")), true, "默认响应保留用户数据");
    assert.equal(existsSync(join(deploy, ".env")), false, "程序与配置应删除");

    await rm(deploy, { recursive: true, force: true });
    await prepare();
    const deleted = spawnSync("bash", ["deploy/linux/uninstall.sh", "--yes", "--delete-data"], { cwd: process.cwd(), env, input: "", encoding: "utf8" });
    assert.equal(deleted.status, 0, deleted.stderr || deleted.stdout);
    assert.equal(existsSync(deploy), false, "显式清除用户数据后安装目录与数据应删除");
    const log = await readFile(dockerLog, "utf8");
    assert.match(log, /compose version/);
    assert.match(log, /compose down/);
    assert.match(log, /image rm any-connectors:local/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
