# Any Connectors Windows 安装说明

这是 Any Connectors 的 Windows 托盘版：应用、生产依赖、Node 运行时与内置连接器包都在安装包内。需要 Windows 10/11 x64；不需要安装 Node、npm 或管理员权限。连接器包安装、连接与凭据在 Web 控制台完成。

## 1. 校验安装包

在 PowerShell 中执行：

```powershell
Get-FileHash .\any-connectors-<version>-<commit>-windows-x64.zip -Algorithm SHA256
Get-Content .\any-connectors-<version>-<commit>-windows-x64.zip.sha256
```

两边的哈希应一致。也可以使用 `certutil -hashfile <zip路径> SHA256`。

安装包同时提供 zip 和 tar.gz，内容相同。如果 Windows 资源管理器解压 zip 报错（例如 `0x80004005`），可改用 tar.gz，并解压到较短路径：

```powershell
mkdir C:\ac
tar -xzf .\any-connectors-<version>-<commit>-windows-x64.tar.gz -C C:\ac
```

tar.gz 对应的校验文件是同名 `.tar.gz.sha256`。解压目录应尽量短，避免 Windows 路径长度限制。

## 2. 解压并运行安装入口

把 zip 或 tar.gz 解压到任意临时目录，例如 `C:\ac`（路径尽量短）。进入解压目录，双击：

```text
Install Any Connectors.cmd
```

不需要手动解压到长期目录。安装入口会：

- 将应用复制到 `%LOCALAPPDATA%\Programs\AnyConnectors`；
- 创建开始菜单快捷方式「Any Connectors」；
- 首次安装时生成 `%LOCALAPPDATA%\AnyConnectors\config.json`，默认端口 `4331`、公开地址 `http://127.0.0.1:4331`；
- 启动托盘和随包 Node 服务。

安装成功后，解压出来的临时目录可以删除；开始菜单中的「Any Connectors」会启动已安装版本。

首次安装可以指定端口和公开地址：

```powershell
& '.\Install Any Connectors.cmd' -Port 4331 -PublicOrigin http://127.0.0.1:4331
```

升级已有安装时，先通过托盘菜单「退出」，再解压新包并运行新的 `Install Any Connectors.cmd`；`%LOCALAPPDATA%\AnyConnectors` 下的数据和配置会保留。

包内目录：

```text
Install Any Connectors.cmd  # 安装/更新入口
install.ps1                 # 安装脚本
Uninstall Any Connectors.cmd # 卸载入口
uninstall.ps1               # 卸载脚本
Any Connectors.vbs          # 已安装目录的隐藏启动入口
start.cmd                   # VBS 被拦截时的备用入口
tray.ps1                    # 托盘逻辑（PowerShell / WinForms）
AnyConnectors.ico           # 托盘图标
app/                        # 运行所需的代码、前端资源、内置包与生产依赖
runtime/node/node.exe       # 随包 Node 运行时
INSTALL.md
release.json
```

直接运行解压目录里的 `Any Connectors.vbs` 只会从临时目录启动，不会安装到长期目录；长期使用请优先走安装入口。

## 3. 托盘与启动

安装入口成功后会启动托盘；之后从开始菜单启动「Any Connectors」。

托盘图标出现后，右键菜单包含：

- **打开控制台**：在默认浏览器打开本机 Web 控制台；
- **复制 Token**：把当前运行时 Token 放入剪贴板；
- **打开数据目录**：打开 `%LOCALAPPDATA%\AnyConnectors`；
- **开机自启**：可选，默认不开启；
- **退出**：停止托盘与后台 Node 服务。

默认生产端口为 `4331`，访问地址是 `http://127.0.0.1:4331`；与 Linux 默认端口（开发 `4310`、人工验收 `4320`、Linux 生产 `4330`、自动化验收 `4515/4516`）区分。服务只监听回环地址。

如果安装入口被系统策略或安全软件拦截，可先解除 zip 的锁定再解压；也可以在解压目录用 PowerShell 执行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -Sta -File .\install.ps1
```

如果 VBS 被拦截，可在已安装目录使用 `start.cmd`，或在 PowerShell 中手动执行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -Sta -WindowStyle Hidden -File "$env:LOCALAPPDATA\Programs\AnyConnectors\tray.ps1"
```

## 4. 在 Web 控制台完成连接器配置

1. 托盘菜单选择「复制 Token」；
2. 选择「打开控制台」，粘贴 Token 登录；
3. 在「连接器」安装需要的内置连接器包；
4. 在连接器详情页填写凭据、完成 OAuth、扫码或手动连接。

安装包不预置连接器配置，凭据只保存在本机数据目录。

## 5. 数据与配置

- 数据目录：`%LOCALAPPDATA%\AnyConnectors`，包含 Token、主密钥、SQLite、已安装 Provider 包与日志；
- 配置文件：`%LOCALAPPDATA%\AnyConnectors\config.json`，首次安装入口或首次启动时生成；
- 托盘 Node 日志：`%LOCALAPPDATA%\AnyConnectors\logs\`。

`config.json` 默认内容：

```json
{
  "port": 4331,
  "publicOrigin": "http://127.0.0.1:4331"
}
```

修改端口或 OAuth 回调地址后，右键托盘图标选择「退出」，再重新启动托盘应用。数据目录包含凭据，不要上传到共享位置。

## 6. 开机自启

「开机自启」菜单项默认未勾选，首次安装不会写入启动项。勾选后会在当前用户的

```text
HKCU\Software\Microsoft\Windows\CurrentVersion\Run
```

写入 `AnyConnectors` 项，指向 `wscript.exe` 和已安装目录的 `Any Connectors.vbs`；取消勾选会删除该项。

需要满足：

- 保持安装目录路径不变；移动目录后需要重新开启自启；
- 系统允许当前用户运行 VBS/PowerShell。如果被组策略或安全软件拦截，开机自启不会生效，可改用 `start.cmd` 或手动启动托盘。

## 7. 升级与卸载

- **升级**：先退出托盘，解压新包并运行新的 `Install Any Connectors.cmd`。安装入口会替换 `%LOCALAPPDATA%\Programs\AnyConnectors` 下的程序文件并重建开始菜单快捷方式、卸载快捷方式和卸载注册项；`%LOCALAPPDATA%\AnyConnectors` 下的数据和配置保留。
- **卸载**：可以通过开始菜单的「Uninstall Any Connectors」，或 Windows 设置 → 应用 → 已安装的应用 → Any Connectors → 卸载。
  - 卸载器会先确认，然后停止托盘和随包 Node 服务；
  - 删除开始菜单快捷方式、开机自启项、卸载注册项和 `%LOCALAPPDATA%\AnyConnectors` 下的 Token、凭据、SQLite 数据与已安装 Provider 包；
  - 程序目录 `%LOCALAPPDATA%\Programs\AnyConnectors` 会在卸载器退出后自动清理。
  - 卸载会删除本机凭据、连接与已安装 Provider 包，不撤销远端账号授权。
- 如果自动清理因文件占用失败，退出托盘后手动删除 `%LOCALAPPDATA%\Programs\AnyConnectors` 和 `%LOCALAPPDATA%\AnyConnectors`，并确认开始菜单和开机自启项已移除。

## 8. 排障

- 如果 zip 来自网络，Windows 可能给它附加“阻止”标记；先对 zip 执行 `Unblock-File` 再解压。若已经解压，对 `Install Any Connectors.cmd`、`install.ps1`、`Uninstall Any Connectors.cmd`、`uninstall.ps1`、`Any Connectors.vbs`、`start.cmd`、`tray.ps1` 解除锁定。
- 安装入口提示“Any Connectors 正在运行”：先从托盘菜单选择「退出」，再重新运行安装入口。
- 安装入口被 PowerShell 执行策略拦截：使用安装入口自带的 `-ExecutionPolicy Bypass` 执行方式；若组织策略仍拦截，按组织规则放行。
- 托盘没有出现：确认使用的是开始菜单中的「Any Connectors」或已安装目录的 `Any Connectors.vbs`，并检查是否被杀毒软件/组策略拦截；可手动执行 `tray.ps1` 查看错误。
- 端口被占用：编辑 `%LOCALAPPDATA%\AnyConnectors\config.json` 修改 `port`，并同步修改 `publicOrigin`，重启托盘。
- 服务启动失败：查看 `%LOCALAPPDATA%\AnyConnectors\logs\tray-server.err.log` 与应用日志 `app.log`。
- 安装包未做代码签名；SmartScreen 或安全软件可能提示。正式分发时可按组织策略签名或放行。
- 忘记 Token：使用托盘菜单「复制 Token」；Token 也保存在 `%LOCALAPPDATA%\AnyConnectors\settings.json`，该文件按敏感数据处理。
