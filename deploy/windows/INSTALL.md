# Any Connectors Windows 安装说明

这是 Any Connectors 的 Windows 托盘版：应用、生产依赖、Node 运行时与内置连接器包都在安装包内。需要 Windows 10/11 x64；不需要安装 Node、npm 或管理员权限。连接器包安装、连接与凭据在 Web 控制台完成。

## 1. 校验安装包

在 PowerShell 中执行：

```powershell
Get-FileHash .\any-connectors-<version>-<commit>-windows-x64.zip -Algorithm SHA256
Get-Content .\any-connectors-<version>-<commit>-windows-x64.zip.sha256
```

两边的哈希应一致。也可以使用 `certutil -hashfile <zip路径> SHA256`。

## 2. 解压到长期目录

把 zip 解压到一个长期保留的目录，例如 `%LOCALAPPDATA%\Programs\AnyConnectors`。不要直接在压缩包里运行，也不要解压后删除目录再使用开机自启。

目录结构：

```text
Any Connectors.vbs       # 推荐的隐藏启动入口
start.cmd                # VBS 被拦截时的备用入口
tray.ps1                 # 托盘逻辑（PowerShell / WinForms）
AnyConnectors.ico        # 托盘图标
app/                     # 应用、生产依赖与内置连接器包
runtime/node/node.exe    # 随包 Node 运行时
INSTALL.md
release.json
```

## 3. 启动托盘应用

双击 `Any Connectors.vbs`。它会在后台启动托盘和随包 Node 服务，不显示命令行窗口。

如果系统策略拦截 VBS，可以改为运行 `start.cmd`；它通过隐藏的 PowerShell 启动同一个 `tray.ps1`。也可以在 PowerShell 中手动执行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -Sta -WindowStyle Hidden -File .\tray.ps1
```

托盘图标出现后，右键菜单包含：

- **打开控制台**：在默认浏览器打开本机 Web 控制台；
- **复制 Token**：把当前运行时 Token 放入剪贴板；
- **打开数据目录**：打开 `%LOCALAPPDATA%\AnyConnectors`；
- **开机自启**：可选，默认不开启；
- **退出**：停止托盘与后台 Node 服务。

默认生产端口为 `4331`，访问地址是 `http://127.0.0.1:4331`；与 Linux 默认端口（开发 `4310`、人工验收 `4320`、Linux 生产 `4330`、自动化验收 `4515/4516`）区分。服务只监听回环地址。

## 4. 在 Web 控制台完成连接器配置

1. 托盘菜单选择「复制 Token」；
2. 选择「打开控制台」，粘贴 Token 登录；
3. 在「连接器」安装需要的内置连接器包；
4. 在连接器详情页填写凭据、完成 OAuth、扫码或手动连接。

安装包不预置连接器配置，凭据只保存在本机数据目录。

## 5. 数据与配置

- 数据目录：`%LOCALAPPDATA%\AnyConnectors`，包含 Token、主密钥、SQLite、已安装 Provider 包与日志；
- 配置文件：`%LOCALAPPDATA%\AnyConnectors\config.json`，首次启动自动生成；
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

写入 `AnyConnectors` 项，指向 `wscript.exe` 和本目录的 `Any Connectors.vbs`；取消勾选会删除该项。

需要满足：

- 保持安装目录路径不变；移动目录后需要重新开启自启；
- 系统允许当前用户运行 VBS/PowerShell。如果被组策略或安全软件拦截，开机自启不会生效，可改用 `start.cmd` 或手动启动托盘。

## 7. 升级与卸载

- **升级**：用新安装包替换整个目录中的 `app/`、`runtime/`、`tray.ps1` 和启动脚本；先退出托盘，升级后重新启动。`%LOCALAPPDATA%\AnyConnectors` 下的数据和配置保留。
- **卸载**：退出托盘，删除安装目录和 `%LOCALAPPDATA%\AnyConnectors`。卸载会删除本机凭据、连接与已安装 Provider 包，不撤销远端账号授权。
- 不需要时可在托盘菜单取消开机自启，再删除目录。

## 8. 排障

- 如果 zip 来自网络，Windows 可能给它附加“阻止”标记；解压后对 `Any Connectors.vbs`、`start.cmd`、`tray.ps1` 解除锁定，或先解除 zip 的锁定再解压。
- 托盘没有出现：确认使用的是 `Any Connectors.vbs` 或 `start.cmd`，并检查是否被杀毒软件/组策略拦截；可手动执行 `tray.ps1` 查看错误。
- 端口被占用：编辑 `%LOCALAPPDATA%\AnyConnectors\config.json` 修改 `port`，并同步修改 `publicOrigin`，重启托盘。
- 服务启动失败：查看 `%LOCALAPPDATA%\AnyConnectors\logs\tray-server.err.log` 与应用日志 `app.log`。
- 安装包未做代码签名；SmartScreen 或安全软件可能提示。正式分发时可按组织策略签名或放行。
- 忘记 Token：使用托盘菜单「复制 Token」；Token 也保存在 `%LOCALAPPDATA%\AnyConnectors\settings.json`，该文件按敏感数据处理。
