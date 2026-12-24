#requires -Version 5.1
[CmdletBinding()]
param(
  [ValidateRange(1, 65535)]
  [int]$Port = 4331,
  [string]$PublicOrigin = '',
  [switch]$NoStart
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms

$source = [System.IO.Path]::GetFullPath((Resolve-Path -LiteralPath $PSScriptRoot).Path)
$target = [System.IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\AnyConnectors'))
$dataDir = Join-Path $env:LOCALAPPDATA 'AnyConnectors'
$configPath = Join-Path $dataDir 'config.json'
$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'

function Fail {
  param([string]$Message)
  throw $Message
}

try {
  foreach ($required in @('Any Connectors.vbs', 'tray.ps1', 'AnyConnectors.ico', 'install.ps1', 'Install Any Connectors.cmd', 'uninstall.ps1', 'Uninstall Any Connectors.cmd', 'app\src\server.js', 'runtime\node\node.exe')) {
    if (-not (Test-Path -LiteralPath (Join-Path $source $required))) {
      Fail "安装包不完整，缺少 $required。"
    }
  }
  if ($PublicOrigin -and $PublicOrigin -notmatch '^https?://') {
    Fail 'PublicOrigin 必须以 http:// 或 https:// 开头。'
  }

  if (Test-Path -LiteralPath $target) {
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
      Fail 'Any Connectors 正在运行，请先从托盘菜单选择「退出」，再重新运行安装入口。'
    }
  }

  if (-not [string]::Equals($source, $target, [System.StringComparison]::OrdinalIgnoreCase)) {
    if (Test-Path -LiteralPath $target) {
      Remove-Item -LiteralPath $target -Recurse -Force
    }
    $targetParent = Split-Path -Parent $target
    if (-not (Test-Path -LiteralPath $targetParent)) {
      New-Item -ItemType Directory -Path $targetParent -Force | Out-Null
    }
    New-Item -ItemType Directory -Path $target -Force | Out-Null
    Get-ChildItem -LiteralPath $source -Force | ForEach-Object {
      Copy-Item -LiteralPath $_.FullName -Destination $target -Recurse -Force
    }
  }

  if (-not (Test-Path -LiteralPath $dataDir)) {
    New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
  }

  $originForNewConfig = if ($PublicOrigin) { $PublicOrigin } else { "http://127.0.0.1:$Port" }
  if (Test-Path -LiteralPath $configPath) {
    try {
      $config = Get-Content -Raw -Encoding UTF8 -LiteralPath $configPath | ConvertFrom-Json
    } catch {
      Fail "无法读取 $configPath；请检查文件内容后重试。"
    }
    $configChanged = $false
    if ($PSBoundParameters.ContainsKey('Port')) {
      $config.port = $Port
      if (-not $PSBoundParameters.ContainsKey('PublicOrigin')) {
        $config.publicOrigin = "http://127.0.0.1:$Port"
      }
      $configChanged = $true
    }
    if ($PSBoundParameters.ContainsKey('PublicOrigin')) {
      $config.publicOrigin = $PublicOrigin
      $configChanged = $true
    }
    if ($configChanged) {
      $config | ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding UTF8
    }
  } else {
    [ordered]@{ port = $Port; publicOrigin = $originForNewConfig } |
      ConvertTo-Json |
      Set-Content -LiteralPath $configPath -Encoding UTF8
  }

  $startMenuDir = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
  if (-not (Test-Path -LiteralPath $startMenuDir)) {
    New-Item -ItemType Directory -Path $startMenuDir -Force | Out-Null
  }
  $shortcutPath = Join-Path $startMenuDir 'Any Connectors.lnk'
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($shortcutPath)
  $shortcut.TargetPath = $wscript
  $shortcut.Arguments = '"' + (Join-Path $target 'Any Connectors.vbs') + '"'
  $shortcut.WorkingDirectory = $target
  $shortcut.IconLocation = (Join-Path $target 'AnyConnectors.ico') + ',0'
  $shortcut.Description = 'Any Connectors'
  $shortcut.Save()

  $uninstallCmd = Join-Path $target 'Uninstall Any Connectors.cmd'
  $uninstallShortcutPath = Join-Path $startMenuDir 'Uninstall Any Connectors.lnk'
  $uninstallShortcut = $shell.CreateShortcut($uninstallShortcutPath)
  $uninstallShortcut.TargetPath = $uninstallCmd
  $uninstallShortcut.WorkingDirectory = $target
  $uninstallShortcut.IconLocation = (Join-Path $target 'AnyConnectors.ico') + ',0'
  $uninstallShortcut.Description = 'Uninstall Any Connectors'
  $uninstallShortcut.Save()

  $version = '0.0.0'
  $releasePath = Join-Path $target 'release.json'
  if (Test-Path -LiteralPath $releasePath) {
    try {
      $release = Get-Content -Raw -Encoding UTF8 -LiteralPath $releasePath | ConvertFrom-Json
      if ($release.version) { $version = [string]$release.version }
    } catch { }
  } else {
    $appManifestPath = Join-Path $target 'app\package.json'
    if (Test-Path -LiteralPath $appManifestPath) {
      try {
        $appManifest = Get-Content -Raw -Encoding UTF8 -LiteralPath $appManifestPath | ConvertFrom-Json
        if ($appManifest.version) { $version = [string]$appManifest.version }
      } catch { }
    }
  }
  $uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AnyConnectors'
  New-Item -Path $uninstallKey -Force | Out-Null
  Set-ItemProperty -Path $uninstallKey -Name 'DisplayName' -Value 'Any Connectors'
  Set-ItemProperty -Path $uninstallKey -Name 'DisplayVersion' -Value $version
  Set-ItemProperty -Path $uninstallKey -Name 'Publisher' -Value 'Any Connectors'
  Set-ItemProperty -Path $uninstallKey -Name 'InstallLocation' -Value $target
  Set-ItemProperty -Path $uninstallKey -Name 'DisplayIcon' -Value (Join-Path $target 'AnyConnectors.ico')
  $powershellPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $uninstallString = '"' + $powershellPath + '" -NoProfile -ExecutionPolicy Bypass -Sta -WindowStyle Hidden -File "' + (Join-Path $target 'uninstall.ps1') + '"'
  Set-ItemProperty -Path $uninstallKey -Name 'UninstallString' -Value $uninstallString
  New-ItemProperty -Path $uninstallKey -Name 'NoModify' -Value 1 -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $uninstallKey -Name 'NoRepair' -Value 1 -PropertyType DWord -Force | Out-Null

  $completionText = "Any Connectors 安装成功。`n`n程序目录: $target`n开始菜单: $shortcutPath"
  Write-Host "安装完成: $target"
  Write-Host "开始菜单快捷方式: $shortcutPath"
  if ($NoStart) {
    [System.Windows.Forms.MessageBox]::Show(
      $completionText + "`n`n已跳过启动，可从开始菜单启动。",
      'Any Connectors 安装成功',
      [System.Windows.Forms.MessageBoxButtons]::OK,
      [System.Windows.Forms.MessageBoxIcon]::Information
    ) | Out-Null
    Write-Host '已跳过启动。'
  } else {
    $answer = [System.Windows.Forms.MessageBox]::Show(
      $completionText + "`n`n是否立即启动 Any Connectors？",
      'Any Connectors 安装成功',
      [System.Windows.Forms.MessageBoxButtons]::YesNo,
      [System.Windows.Forms.MessageBoxIcon]::Information,
      [System.Windows.Forms.MessageBoxDefaultButton]::Button2
    )
    if ($answer -eq [System.Windows.Forms.DialogResult]::Yes) {
      Start-Process -FilePath $wscript -ArgumentList ('"' + (Join-Path $target 'Any Connectors.vbs') + '"') -WorkingDirectory $target
      Write-Host 'Any Connectors 已启动。'
    } else {
      Write-Host '未启动，可从开始菜单启动。'
    }
  }
} catch {
  Write-Host ('安装失败: ' + $_.Exception.Message) -ForegroundColor Red
  exit 1
}
