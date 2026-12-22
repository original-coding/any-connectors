#requires -Version 5.1
# Any Connectors Windows 托盘入口：启动随包 Node 服务，提供托盘菜单与可选开机自启。
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$script:Root = $PSScriptRoot
$script:NodeExe = Join-Path $PSScriptRoot 'runtime\node\node.exe'
$script:ServerEntry = Join-Path $PSScriptRoot 'app\src\server.js'
$script:IconPath = Join-Path $PSScriptRoot 'AnyConnectors.ico'
$script:LauncherPath = Join-Path $PSScriptRoot 'Any Connectors.vbs'
$script:DataDir = Join-Path $env:LOCALAPPDATA 'AnyConnectors'
$script:ConfigPath = Join-Path $script:DataDir 'config.json'
$script:LogDir = Join-Path $script:DataDir 'logs'
$script:Port = 4331
$script:ServerProcess = $null
$script:NotifyIcon = $null
$script:Mutex = $null
$script:AutoStartItem = $null

function Show-Error {
  param([string]$Message)
  [System.Windows.Forms.MessageBox]::Show($Message, 'Any Connectors', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Error) | Out-Null
}

function Get-AutoStart {
  $value = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'AnyConnectors' -ErrorAction SilentlyContinue
  return ($null -ne $value)
}

function Set-AutoStart {
  param([bool]$Enabled)
  $runPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
  if ($Enabled) {
    $wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
    $command = '"' + $wscript + '" "' + $script:LauncherPath + '"'
    New-Item -Path $runPath -Force | Out-Null
    Set-ItemProperty -Path $runPath -Name 'AnyConnectors' -Value $command
  } else {
    Remove-ItemProperty -Path $runPath -Name 'AnyConnectors' -ErrorAction SilentlyContinue
  }
}

function Start-Server {
  if ($script:ServerProcess -and -not $script:ServerProcess.HasExited) { return }
  $outLog = Join-Path $script:LogDir 'tray-server.out.log'
  $errLog = Join-Path $script:LogDir 'tray-server.err.log'
  $script:ServerProcess = Start-Process `
    -FilePath $script:NodeExe `
    -ArgumentList 'src\server.js' `
    -WorkingDirectory (Join-Path $script:Root 'app') `
    -WindowStyle Hidden `
    -PassThru `
    -RedirectStandardOutput $outLog `
    -RedirectStandardError $errLog
}

function Stop-Server {
  if ($script:ServerProcess -and -not $script:ServerProcess.HasExited) {
    try { $script:ServerProcess.Kill() } catch { }
    try { $script:ServerProcess.WaitForExit(5000) | Out-Null } catch { }
  }
  $script:ServerProcess = $null
}

function Wait-Health {
  param([int]$Attempts = 60)
  for ($index = 0; $index -lt $Attempts; $index += 1) {
    if ($script:ServerProcess -and $script:ServerProcess.HasExited) { return $false }
    try {
      $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$($script:Port)/health" -TimeoutSec 2
      if ($response.StatusCode -eq 200) { return $true }
    } catch { }
    Start-Sleep -Milliseconds 250
  }
  return $false
}

function Open-Console {
  Start-Process "http://127.0.0.1:$($script:Port)"
}

function Open-DataDir {
  Start-Process -FilePath $script:DataDir
}

function Copy-Token {
  $settingsPath = Join-Path $script:DataDir 'settings.json'
  if (-not (Test-Path $settingsPath)) {
    $script:NotifyIcon.ShowBalloonTip(3000, 'Any Connectors', '服务尚未生成 Token，请稍后重试。', [System.Windows.Forms.ToolTipIcon]::Warning)
    return
  }
  try {
    $settings = Get-Content -Raw -Encoding UTF8 -Path $settingsPath | ConvertFrom-Json
    $token = [string]$settings.runtimeToken
    if ([string]::IsNullOrWhiteSpace($token)) {
      $script:NotifyIcon.ShowBalloonTip(3000, 'Any Connectors', '没有读取到 Token。', [System.Windows.Forms.ToolTipIcon]::Warning)
      return
    }
    [System.Windows.Forms.Clipboard]::SetText($token)
    $script:NotifyIcon.ShowBalloonTip(3000, 'Any Connectors', 'Token 已复制到剪贴板。', [System.Windows.Forms.ToolTipIcon]::Info)
  } catch {
    $script:NotifyIcon.ShowBalloonTip(3000, 'Any Connectors', '读取 Token 失败：' + $_.Exception.Message, [System.Windows.Forms.ToolTipIcon]::Error)
  }
}

try {
  New-Item -ItemType Directory -Force -Path $script:DataDir | Out-Null
  New-Item -ItemType Directory -Force -Path $script:LogDir | Out-Null

  $created = $false
  $script:Mutex = New-Object System.Threading.Mutex($true, 'Local\AnyConnectorsTray', [ref]$created)
  if (-not $created) {
    [System.Windows.Forms.MessageBox]::Show('Any Connectors 已在运行。', 'Any Connectors', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information) | Out-Null
    exit 0
  }

  foreach ($required in @($script:NodeExe, $script:ServerEntry, $script:IconPath, $script:LauncherPath)) {
    if (-not (Test-Path -LiteralPath $required)) { throw "安装包不完整，缺少文件：$required" }
  }

  if (-not (Test-Path -LiteralPath $script:ConfigPath)) {
    [ordered]@{ port = 4331; publicOrigin = 'http://127.0.0.1:4331' } | ConvertTo-Json | Set-Content -Path $script:ConfigPath -Encoding UTF8
  }
  $config = Get-Content -Raw -Encoding UTF8 -Path $script:ConfigPath | ConvertFrom-Json
  $configPort = [int]$config.port
  if ($configPort -lt 1 -or $configPort -gt 65535) { throw "config.json 中的 port 无效：$($config.port)" }
  $script:Port = $configPort
  $publicOrigin = [string]$config.publicOrigin
  if ([string]::IsNullOrWhiteSpace($publicOrigin)) { $publicOrigin = "http://127.0.0.1:$configPort" }

  $env:ANY_CONNECTORS_HOST = '127.0.0.1'
  $env:ANY_CONNECTORS_PORT = [string]$configPort
  $env:ANY_CONNECTORS_DATA_DIR = $script:DataDir
  $env:ANY_CONNECTORS_PUBLIC_ORIGIN = $publicOrigin

  Start-Server
  if (-not (Wait-Health)) {
    Stop-Server
    throw "服务未能启动。请查看日志：$script:LogDir"
  }

  $script:NotifyIcon = New-Object System.Windows.Forms.NotifyIcon
  $script:NotifyIcon.Icon = New-Object System.Drawing.Icon -ArgumentList $script:IconPath
  $script:NotifyIcon.Text = "Any Connectors (127.0.0.1:$($script:Port))"
  $script:NotifyIcon.Visible = $true

  $menu = New-Object System.Windows.Forms.ContextMenuStrip

  $openItem = New-Object System.Windows.Forms.ToolStripMenuItem
  $openItem.Text = '打开控制台'
  $openItem.Add_Click({ Open-Console })

  $tokenItem = New-Object System.Windows.Forms.ToolStripMenuItem
  $tokenItem.Text = '复制 Token'
  $tokenItem.Add_Click({ Copy-Token })

  $dataItem = New-Object System.Windows.Forms.ToolStripMenuItem
  $dataItem.Text = '打开数据目录'
  $dataItem.Add_Click({ Open-DataDir })

  $separator = New-Object System.Windows.Forms.ToolStripSeparator

  $autoItem = New-Object System.Windows.Forms.ToolStripMenuItem
  $autoItem.Text = '开机自启'
  $autoItem.CheckOnClick = $true
  $autoItem.Checked = Get-AutoStart
  $script:AutoStartItem = $autoItem
  $autoItem.Add_Click({
    try {
      Set-AutoStart -Enabled $script:AutoStartItem.Checked
    } catch {
      $script:AutoStartItem.Checked = Get-AutoStart
      $script:NotifyIcon.ShowBalloonTip(3000, 'Any Connectors', '开机自启设置失败：' + $_.Exception.Message, [System.Windows.Forms.ToolTipIcon]::Error)
    }
  })

  $exitItem = New-Object System.Windows.Forms.ToolStripMenuItem
  $exitItem.Text = '退出'
  $exitItem.Add_Click({
    $script:NotifyIcon.Visible = $false
    [System.Windows.Forms.Application]::Exit()
  })

  $menu.Items.Add($openItem) | Out-Null
  $menu.Items.Add($tokenItem) | Out-Null
  $menu.Items.Add($dataItem) | Out-Null
  $menu.Items.Add($separator) | Out-Null
  $menu.Items.Add($autoItem) | Out-Null
  $menu.Items.Add($exitItem) | Out-Null

  $script:NotifyIcon.ContextMenuStrip = $menu
  $script:NotifyIcon.Add_DoubleClick({ Open-Console })
  $script:NotifyIcon.ShowBalloonTip(3000, 'Any Connectors', "服务已启动：http://127.0.0.1:$($script:Port)", [System.Windows.Forms.ToolTipIcon]::Info)

  [System.Windows.Forms.Application]::Run()
} catch {
  Show-Error $_.Exception.Message
  exit 1
} finally {
  Stop-Server
  if ($script:NotifyIcon) {
    try { $script:NotifyIcon.Visible = $false } catch { }
    try { $script:NotifyIcon.Dispose() } catch { }
  }
  if ($script:Mutex) {
    try { $script:Mutex.ReleaseMutex() } catch { }
    try { $script:Mutex.Dispose() } catch { }
  }
}
