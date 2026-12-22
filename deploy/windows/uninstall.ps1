#requires -Version 5.1
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms

$target = [System.IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\AnyConnectors'))
$dataDir = Join-Path $env:LOCALAPPDATA 'AnyConnectors'
$startMenuDir = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$startupKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AnyConnectors'
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'

try {
  $answer = [System.Windows.Forms.MessageBox]::Show(
    "将从本机删除 Any Connectors 的程序、开始菜单快捷方式、开机自启项，以及 $dataDir 下的 Token、凭据、数据库和已安装 Provider 包。`n`n是否继续卸载？",
    '卸载 Any Connectors',
    [System.Windows.Forms.MessageBoxButtons]::YesNo,
    [System.Windows.Forms.MessageBoxIcon]::Warning,
    [System.Windows.Forms.MessageBoxDefaultButton]::Button2
  )
  if ($answer -ne [System.Windows.Forms.DialogResult]::Yes) { exit 0 }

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

  if (Test-Path -LiteralPath $dataDir) {
    Remove-Item -LiteralPath $dataDir -Recurse -Force
  }

  Remove-ItemProperty -Path $startupKey -Name 'AnyConnectors' -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $startMenuDir 'Any Connectors.lnk') -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $startMenuDir 'Uninstall Any Connectors.lnk') -Force -ErrorAction SilentlyContinue
  Remove-Item -Path $uninstallKey -Recurse -Force -ErrorAction SilentlyContinue

  [System.Windows.Forms.MessageBox]::Show(
    "Any Connectors 的程序文件和本机数据已删除。`n`n程序目录将在几秒后自动清理。",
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
