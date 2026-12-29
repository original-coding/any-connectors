#requires -Version 5.1
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$target = [System.IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\AnyConnectors'))
$dataDir = Join-Path $env:LOCALAPPDATA 'AnyConnectors'
$startMenuDir = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$startupKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AnyConnectors'
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'

function Show-UninstallDialog {
  $dialog = New-Object System.Windows.Forms.Form
  $dialog.Text = '卸载 Any Connectors'
  $dialog.StartPosition = 'CenterScreen'
  $dialog.FormBorderStyle = 'FixedDialog'
  $dialog.MaximizeBox = $false
  $dialog.MinimizeBox = $false
  $dialog.ShowInTaskbar = $false
  $dialog.TopMost = $true
  $dialog.ClientSize = New-Object System.Drawing.Size(540, 238)
  $dialog.Font = New-Object System.Drawing.Font('Microsoft YaHei UI', 9)

  $intro = New-Object System.Windows.Forms.Label
  $intro.Text = "卸载将删除 Any Connectors 的程序、开始菜单快捷方式、开机自启项和卸载项。"
  $intro.AutoSize = $false
  $intro.SetBounds(20, 18, 500, 24)
  $dialog.Controls.Add($intro) | Out-Null

  $data = New-Object System.Windows.Forms.Label
  $data.Text = "用户数据目录：$dataDir"
  $data.AutoSize = $false
  $data.SetBounds(20, 50, 500, 24)
  $dialog.Controls.Add($data) | Out-Null

  $deleteDataBox = New-Object System.Windows.Forms.CheckBox
  $deleteDataBox.Text = '同时清除用户数据（Token、凭据、数据库和已安装 Provider 包）'
  $deleteDataBox.Checked = $false
  $deleteDataBox.SetBounds(20, 86, 500, 24)
  $dialog.Controls.Add($deleteDataBox) | Out-Null

  $hint = New-Object System.Windows.Forms.Label
  $hint.Text = '默认保留用户数据；不勾选时重新安装后可继续使用。'
  $hint.ForeColor = [System.Drawing.Color]::DimGray
  $hint.AutoSize = $false
  $hint.SetBounds(20, 114, 500, 22)
  $dialog.Controls.Add($hint) | Out-Null

  $note = New-Object System.Windows.Forms.Label
  $note.Text = '卸载不会撤销远端账号授权。'
  $note.ForeColor = [System.Drawing.Color]::DimGray
  $note.AutoSize = $false
  $note.SetBounds(20, 136, 500, 22)
  $dialog.Controls.Add($note) | Out-Null

  $uninstallButton = New-Object System.Windows.Forms.Button
  $uninstallButton.Text = '卸载'
  $uninstallButton.DialogResult = [System.Windows.Forms.DialogResult]::OK
  $uninstallButton.SetBounds(330, 186, 88, 28)
  $dialog.Controls.Add($uninstallButton) | Out-Null

  $cancelButton = New-Object System.Windows.Forms.Button
  $cancelButton.Text = '取消'
  $cancelButton.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
  $cancelButton.SetBounds(428, 186, 88, 28)
  $dialog.Controls.Add($cancelButton) | Out-Null

  $dialog.AcceptButton = $cancelButton
  $dialog.CancelButton = $cancelButton
  $result = $dialog.ShowDialog()
  $confirmed = $result -eq [System.Windows.Forms.DialogResult]::OK
  $deleteData = [bool]$deleteDataBox.Checked
  $dialog.Dispose()
  return [pscustomobject]@{ Confirmed = $confirmed; DeleteData = $deleteData }
}

try {
  $choice = Show-UninstallDialog
  if (-not $choice.Confirmed) { exit 0 }

  $running = @()
  try {
    Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
      ForEach-Object {
        if ($_.ExecutablePath -and $_.ExecutablePath.StartsWith($target + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
          $running += $_
        }
      }
  } catch { }
  try {
    Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue |
      ForEach-Object {
        $commandLine = $_.CommandLine
        if ($commandLine -and $commandLine.IndexOf($target + '\', [System.StringComparison]::OrdinalIgnoreCase) -ge 0 -and $commandLine.IndexOf('tray.ps1', [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
          $running += $_
        }
      }
  } catch { }
  if ($running.Count -gt 0) {
    foreach ($proc in $running) {
      Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Seconds 1
  }

  if ($choice.DeleteData -and (Test-Path -LiteralPath $dataDir)) {
    Remove-Item -LiteralPath $dataDir -Recurse -Force
  }

  Remove-ItemProperty -Path $startupKey -Name 'AnyConnectors' -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $startMenuDir 'Any Connectors.lnk') -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $startMenuDir 'Uninstall Any Connectors.lnk') -Force -ErrorAction SilentlyContinue
  Remove-Item -Path $uninstallKey -Recurse -Force -ErrorAction SilentlyContinue

  if ($choice.DeleteData) {
    $dataMessage = "本机用户数据已删除。"
  } elseif (Test-Path -LiteralPath $dataDir) {
    $dataMessage = "用户数据已保留：$dataDir`n重新安装后可继续使用。"
  } else {
    $dataMessage = "未删除用户数据。"
  }
  [System.Windows.Forms.MessageBox]::Show(
    "Any Connectors 的程序文件已删除。`n`n$dataMessage`n`n程序目录将在几秒后自动清理。",
    '卸载 Any Connectors',
    [System.Windows.Forms.MessageBoxButtons]::OK,
    [System.Windows.Forms.MessageBoxIcon]::Information
  ) | Out-Null

  if (Test-Path -LiteralPath $target) {
    $escapedTarget = $target.Replace("'", "''")
    $deleteScript = "Start-Sleep -Seconds 3; Remove-Item -LiteralPath '$escapedTarget' -Recurse -Force -ErrorAction SilentlyContinue"
    $encoded = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($deleteScript))
    Start-Process -FilePath $powershell -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $encoded) -WindowStyle Hidden -WorkingDirectory $env:TEMP
  }
  exit 0
} catch {
  [System.Windows.Forms.MessageBox]::Show(
    ('卸载失败: ' + $_.Exception.Message),
    '卸载 Any Connectors',
    [System.Windows.Forms.MessageBoxButtons]::OK,
    [System.Windows.Forms.MessageBoxIcon]::Error
  ) | Out-Null
  exit 1
}
