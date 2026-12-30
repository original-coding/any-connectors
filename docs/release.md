# 发布流程（Linux Docker Compose / Windows 托盘）

> 基于当前项目状态构建两套安装包：Linux 使用 Docker 镜像 + Docker Compose，应用资源随镜像发布，宿主机数据目录挂载；Windows 使用 PowerShell/WinForms 托盘应用。用户按包内 `INSTALL.md` 完成安装，连接器包、连接与凭据在 Web 控制台配置。

## 1. 产物与前提

- **构建机**：Linux、git、bash、tar/gzip、Docker（构建 Linux 镜像）以及下载 Node 所需的 curl/wget；项目 Node 与 npm 由 `bash scripts/setup-env.sh` 准备到 `.tools/node24`（固定 24.22.1），发布脚本会自动使用它。默认安装列表准备项目 Node 与 UI 检查依赖（`tmp/ui-deps` 的 playwright-core），系统运行依赖需已就绪；干净的 Ubuntu 22.04 可用 `bash scripts/setup-env.sh --full` 通过 apt 安装 curl、git、docker.io、docker-compose-v2 等可选系统依赖到系统，首次加入 docker 组后需重新登录。脚本只安装缺失项；检测到已有 Docker CE/Compose 时不会安装 docker.io，避免与 containerd.io 冲突。构建时需要访问 npm registry 与 nodejs.org；Windows Node 压缩包会缓存到 `dist/cache/`。
- **Linux 目标机**：Linux（架构与包名一致）、Docker Engine 与 Docker Compose v2，当前用户能执行 Docker；不需要 root、Node、npm 或 systemd。默认安装到 `~/any-connectors`，数据目录 `~/any-connectors/data`。
- **Windows 目标机**：Windows 10/11 x64，PowerShell 5.1（系统自带）；不需要 Node、npm 或管理员权限。
- **Linux 产物**：`any-connectors-<version>-<commit>[-dirty]-linux-<arch>.tar.gz` 与 `.sha256`，包含：
  - `install.sh`：一键安装；
  - `uninstall.sh`：卸载脚本，询问是否清除用户数据，默认保留；
  - `any-connectors.sh`：宿主机管理脚本；
  - `compose.yaml`：Docker Compose 配置；
  - `image/any-connectors-image.tar.gz`、`image/tag`：Docker 镜像（应用、生产依赖、Node 运行时、连接器包都在镜像内）；
  - `INSTALL.md`、`release.json`。
- **Windows 产物**：`any-connectors-<version>-<commit>[-dirty]-windows-x64.tar.gz` 与 `.sha256`，包含 `Install Any Connectors.cmd`、`install.ps1`、`Uninstall Any Connectors.cmd`、`uninstall.ps1`、`Any Connectors.vbs`、`start.cmd`、`tray.ps1`、图标、`INSTALL.md`、`app/`、`runtime/node/node.exe`、`release.json`。
- 产物不包含 `data/`、Token、主密钥或连接凭据，也不预置连接器配置。
- `app/` 只包含运行时文件与生产依赖：`src/`、`public/`、`packages/`、`node_modules/`、`package.json`、`LICENSE`；不包含 `docs/`、`test/`、`scripts/`、`.scratch/`、`vendor/`、`package-lock.json` 等开发文件。

## 2. 构建安装包（构建机）

```sh
git status --short          # 可选：确认当前分支/tag 与工作区改动
bash scripts/setup-env.sh   # 首次准备项目 Node 与 UI 检查依赖；release.sh 在缺失时也会自动准备

bash scripts/release.sh                       # 同时构建 Linux 与 Windows
bash scripts/release.sh --platform linux      # 只构建 Linux
bash scripts/release.sh --platform windows    # 只构建 Windows
bash scripts/release.sh --skip-checks         # 跳过发布前检查
```

- 构建始终基于**当前项目状态**，不需要 `--ref`/`--tag` 之类的分支或标签参数。要发布某个 tag，先 `git checkout <tag>`，再执行同一命令；当前分支、HEAD 上的 tag 与提交写入两个产物的 `release.json`。
- `scripts/release.sh` 通过 `scripts/run.sh` 使用项目 Node/npm，默认执行 `npm ci`、`npm test`、`node scripts/check-package-versions.mjs` 与 `node scripts/check-docs.mjs`，再调用 `scripts/release.mjs`；`--skip-checks` 跳过发布前检查。Provider 包内容变化必须递增 `connector.json` 的 `version`，否则发布会中止。
- `scripts/setup-env.sh` 默认准备项目 Node 与 UI 检查依赖 `playwright-core`（安装到 `tmp/ui-deps`）；`--list` 查看默认/全量列表，`--full` 只用于在 Ubuntu/Debian 上把可选系统依赖安装到系统。
- 构建所用 Node 同时作为 Linux 镜像与 Windows 包内的运行时版本；版本必须满足 `engines.node`。Linux 镜像以 `ubuntu:22.04` 为基础，复制构建机 Node 与系统 CA 证书；Windows Node 从 nodejs.org 下载并按 `SHASUMS256.txt` 校验。
- 工作区有未提交改动或未跟踪文件时，这些内容进入产物，产物名带 `-dirty`，`release.json` 标记 `dirty: true`；正式发布应使用干净 checkout 的 tag 或提交。
- 当前提交若带 `release-vX.Y.Z` 发布 tag，tag 必须与 `package.json` 的 `version` 完全一致；不一致会中止构建。发布 tag 与版本检查由 `scripts/release.mjs` 与 `npm run verify` 共同执行。
- 当前状态必须包含 `deploy/linux/`、`deploy/windows/` 与 `deploy/docker/` 发布套件；不包含这些文件的旧 tag 会构建失败。
- Linux 镜像构建需要本机 Docker；只构建 Windows 包不需要 Docker。Windows 包在 Linux 上交叉构建；Windows 安装入口、托盘、菜单与开机自启已在 Windows 10/11 真机验收。
- 构建输出：Linux 与 Windows 产物及 `.sha256` 位于 `dist/release/`；可用 `sha256sum -c <产物>.sha256` 校验。

## 3. Linux 安装（Docker Compose）

用户按包内 [INSTALL.md](../deploy/linux/INSTALL.md) 操作。最短流程：

```sh
sha256sum -c <资源包>.tar.gz.sha256
tar -xzf <资源包>.tar.gz
cd <资源包>
./install.sh
```

- 以普通用户运行，安装到 `~/any-connectors`；需要能执行 `docker` 与 `docker compose`。
- Linux 生产部署默认端口为 `4330`（开发 `4310`、人工验收 `4320`、Windows 生产 `4331`、自动化验收 `4515/4516`）；首次安装可用 `--port` 覆盖。
- 安装脚本加载镜像、生成 `~/any-connectors/.env` 与 `compose.yaml`、创建数据目录并执行 `docker compose up -d`。
- Compose 使用 `network_mode: host`，应用只监听 `127.0.0.1`；宿主机数据目录以 bind mount 挂载到容器 `/var/lib/any-connectors`。
- `restart: unless-stopped`：Docker daemon 启动后会重新拉起容器；没有 systemd 单元。
- 读取 Token 与管理服务：

```sh
~/any-connectors/any-connectors.sh token
~/any-connectors/any-connectors.sh status
~/any-connectors/any-connectors.sh logs
```

管理脚本还提供 `url`、`data`、`start`、`stop`、`restart`、`down`；`start`/`restart` 会等待健康检查。`token`、`url`、`data` 直接读取宿主机配置与数据，不依赖容器运行。

- Web 控制台为 `http://127.0.0.1:<port>/`；连接器包安装、连接与凭据在 Web 控制台完成。
- 配置文件为 `~/any-connectors/.env`；修改后执行 `docker compose up -d`。数据目录包含凭据，按敏感数据处理。
- 升级时用新包再次执行 `./install.sh`，`.env` 与数据目录保留。

## 4. Windows 安装（托盘）

用户按包内 [INSTALL.md](../deploy/windows/INSTALL.md) 操作：

1. 解压 tar.gz 到任意临时目录（路径尽量短）；
2. 双击解压目录中的 `Install Any Connectors.cmd`；
3. 安装入口将程序复制到 `%LOCALAPPDATA%\Programs\AnyConnectors`、创建开始菜单快捷方式，并弹出安装成功提示询问是否启动托盘；
4. 通过托盘菜单选择「复制 Token」与「打开控制台」；
5. 在 Web 控制台安装连接器包并配置连接与凭据。

- 托盘应用由用户手动启动，不创建服务；数据目录为 `%LOCALAPPDATA%\AnyConnectors`。
- 安装入口首次安装生成默认配置（端口 `4331`）；升级前先退出托盘，数据和配置保留。直接运行解压目录中的 `Any Connectors.vbs` 只是临时目录启动，不替代安装入口。
- 安装入口同时创建开始菜单「Any Connectors」与「Uninstall Any Connectors」，并写入当前用户卸载注册项；可从开始菜单或 Windows 设置 → 应用卸载。卸载器打开确认窗口并提供「同时清除用户数据」复选框，默认不勾选；默认保留 `%LOCALAPPDATA%\AnyConnectors` 数据，停止服务后删除程序、快捷方式、自启项和卸载项，程序目录延迟清理。
- 「开机自启」默认关闭；勾选后才写入 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`，取消勾选会删除该项。
- 托盘进程以隐藏方式运行随包 Node；退出菜单会停止后台 Node 服务。
- Windows 生产部署默认端口为 `4331`，与 Linux 默认端口区分；`config.json` 位于数据目录，默认端口 4331、公开地址 `http://127.0.0.1:4331`；修改后需退出并重新启动托盘。

## 5. 验证

- 构建：`bash scripts/release.sh` 在当前项目状态生成 Linux 产物与 Windows 的 tar.gz 产物；Linux 镜像可启动并通过 `/health`，安装了 5 个内置连接器包；重复安装升级保留数据与 Token。
- Linux 安装已在 Ubuntu 22.04 主机（Docker Engine + Compose v2）验证：以普通用户安装到用户目录、数据目录挂载到宿主机、`docker compose` 管理、健康检查、Token 读取、内置包安装与升级。
- Windows 10/11 x64 真机部署验收已完成：安装入口复制到 `%LOCALAPPDATA%\Programs\AnyConnectors`、安装成功提示且默认不自动启动、开始菜单启动/卸载快捷方式、Windows 卸载项、托盘显示、菜单、Token 复制、开机自启默认关闭、勾选/取消写入注册表、退出停止 Node 服务、卸载后清理；新的卸载数据保留/清除选项待真机复验。
- 未自带依赖的 Provider 包在 Windows 上使用目录 junction 链接宿主 `node_modules`（复制运行库会破坏 Provider 与宿主 runtime 的模块实例一致性）；Windows 真机禅道包安装验证通过（用户确认）。
- Windows 安装入口为包内 `Install Any Connectors.cmd` + `install.ps1`；托盘脚本为 `tray.ps1`，启动脚本为 `Any Connectors.vbs` 与 `start.cmd`；如果执行策略或安全软件拦截，按 INSTALL.md 的排障说明处理。
- 干净 `ubuntu:22.04` 容器验证：默认 `setup-env.sh` 在缺少 curl 时明确拒绝；`--full` 通过 apt 安装 curl、git、docker.io、docker-compose-v2 等系统依赖并准备项目 Node，随后 `npm ci`、`npm test` 与 `bash scripts/release.sh --platform linux` 构建成功。容器无 systemd，Docker 构建通过挂载宿主 Docker socket 验证；真实设备上 Docker daemon 由 `systemctl enable --now docker` 启动。
- 生产部署默认端口已与开发/人工验收/自动化验收分离：Linux 发布包默认 `4330`，与开发 `4310` 同时运行的健康检查通过；Windows 托盘默认 `4331`，与所有 Linux 默认端口区分。
- Linux 已通过 `wecom_bot` 连接器包完成消息通知与文档相关接口测试；真实禅道 21.7.9 首轮选定只读接口已验证（补齐读接口待真实验证）；Windows 与 Linux 部署验证均通过（见 [验收记录](acceptance-record.md) 第 6 节）。
