# Any Connectors Linux 安装说明（Docker Compose）

这是 Any Connectors 的 Linux 安装包：应用、生产依赖、Node 运行时与内置连接器包都在 Docker 镜像里。安装包提供 Compose 套件与一键安装脚本。

需要：

- Linux（架构与压缩包名一致；推荐 Ubuntu 22.04 或更新版本）；
- Docker Engine 与 Docker Compose v2（`docker compose` 命令）；
- 当前用户能执行 Docker（通常在 `docker` 组中，不需要 root，也不需要 Node/npm）；
- 不需要 systemd 服务文件；Compose 使用 host 网络，应用仍只监听主机回环地址。

默认生产端口为 `4330`，与开发 `4310`、人工验收 `4320`、自动化验收 `4515/4516` 区分。

## 1. 校验并安装

```sh
sha256sum -c <资源包>.tar.gz.sha256
tar -xzf <资源包>.tar.gz
cd <资源包>
./install.sh
```

安装脚本会：

- 加载镜像到本机 Docker，并标记为 `any-connectors:local`；
- 创建 `~/any-connectors` 配置目录；
- 创建宿主机数据目录 `~/any-connectors/data`，并挂载到容器的 `/var/lib/any-connectors`；
- 生成 `~/any-connectors/.env`、`compose.yaml`、管理脚本与卸载脚本；
- 执行 `docker compose up -d` 并等待健康检查通过。

首次安装可指定端口或公开地址：

```sh
./install.sh --port 4330 --public-origin http://127.0.0.1:4330
```

这些选项只在首次生成配置时使用；升级时保留已有配置。

## 2. 打开 Web 控制台

安装完成后：

```sh
~/any-connectors/any-connectors.sh token
```

浏览器打开：

```text
http://127.0.0.1:4330
```

输入上一步得到的 Token。远程设备可使用 SSH 转发：

```sh
ssh -L 4330:127.0.0.1:4330 user@目标设备
```

然后在本地浏览器访问 `http://127.0.0.1:4330`。服务只监听回环地址。

## 3. 在 Web 控制台完成连接器配置

进入控制台后：

1. 打开「连接器」，安装需要的内置连接器包（如 `github`、`hackernews`、`wecom_bot`、`wecom_mcp`、`zentao`）；
2. 在连接器详情页按 Provider 引导填写凭据、完成 OAuth、扫码或手动连接；
3. 需要时启用/禁用连接器或卸载 Provider 包。

连接器包与连接凭据只保存在宿主机数据目录，不会随安装包分发。

## 4. 配置与数据

- 配置目录：`~/any-connectors`；
- 数据目录（挂载到宿主机的来源）：`~/any-connectors/data`；
- 配置文件：`~/any-connectors/.env`，内容包含 `ANY_CONNECTORS_DATA_DIR`、`ANY_CONNECTORS_PORT`、`ANY_CONNECTORS_PUBLIC_ORIGIN`、`ANY_CONNECTORS_UID`、`ANY_CONNECTORS_GID`；
- Compose 文件：`~/any-connectors/compose.yaml`。

修改 `.env` 后执行：

```sh
cd ~/any-connectors
docker compose up -d
```

数据目录包含 Token、主密钥、SQLite、已安装 Provider 包与日志，按敏感数据处理；备份时复制该目录。容器以当前用户 UID/GID 运行，不要改用 root 运行安装脚本。

## 5. 服务管理

`install.sh` 会把宿主机管理脚本安装为 `~/any-connectors/any-connectors.sh`：

```sh
~/any-connectors/any-connectors.sh token       # 输出当前 Token
~/any-connectors/any-connectors.sh url         # 输出控制台地址
~/any-connectors/any-connectors.sh data        # 输出宿主机数据目录
~/any-connectors/any-connectors.sh status      # 查看容器状态
~/any-connectors/any-connectors.sh start       # 启动/应用配置，等待健康检查
~/any-connectors/any-connectors.sh stop        # 停止服务
~/any-connectors/any-connectors.sh restart     # 重建并重启，等待健康检查
~/any-connectors/any-connectors.sh logs        # 跟随日志
~/any-connectors/any-connectors.sh down        # 删除容器，保留数据
```

`token`、`url`、`data` 直接读取 `~/any-connectors/.env` 与宿主机数据目录，不需要进入容器；`status`、`start`、`restart`、`stop`、`logs`、`down` 通过 `docker compose` 操作。也可以继续使用原始命令：

```sh
cd ~/any-connectors
docker compose ps
docker compose logs -f
```

Compose 使用 `restart: unless-stopped`；Docker daemon 启动后会重新拉起容器。应用只监听宿主机 `127.0.0.1`，没有 systemd 服务。

## 6. 升级与回滚

用新安装包再次执行 `./install.sh`。脚本会加载新镜像、更新 Compose 文件并执行 `docker compose up -d`；`~/any-connectors/.env` 与 `data/` 保留。

回滚时使用上一版安装包重新执行 `./install.sh`，数据目录不变。

## 7. 卸载

```sh
cd ~/any-connectors
./uninstall.sh
```

卸载脚本会停止容器、删除安装目录与本地 `any-connectors:local` 镜像，然后询问是否清除用户数据；**默认保留用户数据**。用户数据默认位于 `~/any-connectors/data`，包含 Token、凭据、SQLite 数据库与已安装 Provider 包；保留后重新安装可继续使用。勾选清除后才会删除该数据目录；不撤销远端账号授权。

非交互卸载可使用 `./uninstall.sh --yes`；未指定数据选项时仍保留数据，需要自动删除时显式传 `--delete-data`，明确保留可传 `--keep-data`。
