#requires -Version 5.1
<#
.SYNOPSIS
  离线安装 v2.3 全局脚本。先从托盘退出 Clash Verge Rev。-WhatIf 只检查。
  默认处理当前用户，-FilesOnly 用于隔离测试，跳过 Windows 自启注册。
#>
[CmdletBinding(SupportsShouldProcess)]
param(
    [string]$ConfigDir = (Join-Path $env:APPDATA 'io.github.clash-verge-rev.clash-verge-rev'),
    [string]$ClashVergeExe,
    [switch]$FilesOnly
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false, $true)
$defaultDir = Join-Path $env:APPDATA 'io.github.clash-verge-rev.clash-verge-rev'
$root = (Resolve-Path -LiteralPath $ConfigDir).ProviderPath
$source = Join-Path $PSScriptRoot '..\scripts\unified-mihomo.js'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$runName = 'Clash Verge Auto Launch'

function Test-VergeClosed {
    if ($FilesOnly -and $root.TrimEnd('\') -ine $defaultDir.TrimEnd('\')) { return }
    $running = Get-Process -Name 'clash-verge' -ErrorAction SilentlyContinue
    if ($running -and -not $WhatIfPreference) {
        throw '请先从托盘退出 Clash Verge Rev，再运行安装命令。不会强制结束进程。'
    }
}

function Find-VergeProgram {
    $candidates = @($ClashVergeExe)
    if (-not $ClashVergeExe) {
        $candidates = @(
            (Join-Path $env:USERPROFILE 'Clash Verge\clash-verge.exe'),
            (Join-Path $env:LOCALAPPDATA 'Programs\Clash Verge\clash-verge.exe'),
            (Join-Path $env:LOCALAPPDATA 'Clash Verge\clash-verge.exe'),
            (Join-Path $env:ProgramFiles 'Clash Verge\clash-verge.exe')
        )
        foreach ($hive in @('HKCU:', 'HKLM:')) {
            $uninstall = "$hive\Software\Microsoft\Windows\CurrentVersion\Uninstall\*"
            $apps = Get-ItemProperty -Path $uninstall -ErrorAction SilentlyContinue |
                Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -match '^Clash Verge( Rev)?$' }
            foreach ($app in $apps) {
                if ($app.PSObject.Properties['InstallLocation'] -and $app.InstallLocation) {
                    $candidates += [IO.Path]::Combine($app.InstallLocation.Trim('"'), 'clash-verge.exe')
                }
            }
        }
    }
    foreach ($candidate in $candidates) {
        if ((Split-Path -Leaf $candidate) -ieq 'clash-verge.exe' -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
            return (Resolve-Path -LiteralPath $candidate).ProviderPath
        }
    }
    throw '找不到程序，请传入 -ClashVergeExe 指定 clash-verge.exe。'
}

function Test-VergeStartup([string]$Exe) {
    # 复用 Verge 2.6 的计划任务或当前用户启动项，不覆盖其他用户或自定义命令。
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $tasks = Get-ScheduledTask -TaskPath '\' -TaskName 'Clash Verge','Clash Verge (Admin)' -ErrorAction SilentlyContinue
    foreach ($task in $tasks) {
        if ($task.Principal.UserId -notin @($identity.User.Value, $identity.Name, $env:USERNAME)) { continue }
        $matchesExe = @($task.Actions | Where-Object { $_.Execute.Trim('"') -ieq $Exe })
        if ($task.State -ne 'Disabled' -and $matchesExe.Count -gt 0) { return $true }
    }
    $entry = Get-ItemPropertyValue -LiteralPath $runKey -Name $runName -ErrorAction SilentlyContinue
    if ($entry -and $entry.Trim('"') -ine $Exe) { throw '已有同名自启项指向其他命令，已停止。' }
    return [bool]$entry
}

# 只替换 Verge 生成的顶层标量，不重排 YAML，也不误改 tun 等子项。
function Set-VergeScalar([string]$Text, [string]$Key, [string]$Value) {
    $pattern = '(?m)^' + [regex]::Escape($Key) + '[ \t]*:[ \t]*([^\r\n#]*?)([ \t]*(?:#[^\r\n]*)?)(?=\r?$)'
    $found = [regex]::Matches($Text, $pattern)
    if ($found.Count -gt 1) { throw "重复的配置键 $Key，已停止。" }
    if ($found.Count -eq 0) {
        $nl = if ($Text.Contains("`r`n")) { "`r`n" } else { "`n" }
        return $Text.TrimEnd("`r`n".ToCharArray()) + $nl + $Key + ': ' + $Value + $nl
    }
    $item = $found[0]
    if ($item.Groups[1].Value -notmatch '^(true|false|null|rule|global|direct)$') {
        throw "无法识别 $Key 的格式，已停止。"
    }
    return $Text.Remove($item.Index, $item.Length).Insert($item.Index, $Key + ': ' + $Value + $item.Groups[2].Value)
}

function Disable-VergeProfileDns([string]$Text) {
    $blocks = [regex]::Matches($Text, '(?m)^profile_dns_settings:[^\n]*(?:\n(?:[ \t#][^\n]*|\r?$))*')
    if ($blocks.Count -eq 0) { return $Text }
    if ($blocks.Count -gt 1) { throw 'profile_dns_settings 重复，已停止。' }
    $block = $blocks[0]
    $value = $block.Value
    if ($value -notmatch '^profile_dns_settings:[ \t]*(\{\}|null)?[ \t]*(#[^\r\n]*)?(\r?\n|$)' -or
        $value -match '(?m)^[ \t]+[^#\r\n]*[{}]' -or
        $value -match '(?m)^[ \t]+enabled:[ \t]*(?!(?:true|false)[ \t]*(?:#.*)?\r?$)\S') {
        throw '无法识别分订阅 DNS 设置，请检查 verge.yaml 的格式。'
    }
    $value = $value -replace '(?m)^([ \t]+enabled:[ \t]*)true(?=[ \t]*(?:#.*)?\r?$)', '$1false'
    return $Text.Remove($block.Index, $block.Length).Insert($block.Index, $value)
}

function Write-VergeFile([string]$Path, [byte[]]$Bytes) {
    $stage = $Path + '.guard-' + [IO.Path]::GetRandomFileName()
    try {
        [IO.File]::WriteAllBytes($stage, $Bytes)
        if ([IO.File]::Exists($Path)) { [IO.File]::Replace($stage, $Path, [System.Management.Automation.Language.NullString]::Value) }
        else { [IO.File]::Move($stage, $Path) }
    } finally {
        if ([IO.File]::Exists($stage)) { [IO.File]::Delete($stage) }
    }
}

Test-VergeClosed
$base = Join-Path $root 'config.yaml'
$verge = Join-Path $root 'verge.yaml'
$scriptFile = Join-Path $root 'profiles\Script.js'
$index = Join-Path $root 'profiles.yaml'
foreach ($file in @($source, $base, $verge, $index)) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw '配置不完整，请先启动 Verge 并导入订阅，退出后再安装。' }
}
$profiles = [IO.File]::ReadAllText($index, $utf8)
if ($profiles -notmatch '(?m)^[ \t]*-[ \t]+uid:[ \t]*Script[ \t]*\r?$(?:(?!\r?\n[ \t]*-[ \t]+uid:)[\s\S])*?\r?\n[ \t]+file:[ \t]*Script\.js[ \t]*\r?$') {
    throw '未找到标准全局 Script.js 映射，拒绝写入其他订阅的脚本。'
}
$js = [IO.File]::ReadAllText($source, $utf8)
if ($js -notmatch 'Mihomo Fail-Closed Guard v2\.[2-9]\b' -or $js -notmatch 'function main\(') { throw '脚本文件不完整。' }
$beforeBase = [IO.File]::ReadAllText($base, $utf8)
$beforeVerge = [IO.File]::ReadAllText($verge, $utf8)
$afterBase = Set-VergeScalar $beforeBase 'ipv6' 'false'
$afterBase = Set-VergeScalar $afterBase 'mode' 'rule'
$afterVerge = Set-VergeScalar $beforeVerge 'enable_auto_launch' 'true'
$afterVerge = Set-VergeScalar $afterVerge 'enable_dns_settings' 'false'
$afterVerge = Disable-VergeProfileDns $afterVerge
$plan = [ordered]@{}
$plan[$base] = $afterBase
$plan[$verge] = $afterVerge
$plan[$scriptFile] = $js
$changes = @($plan.Keys | Where-Object {
    -not [IO.File]::Exists($_) -or [IO.File]::ReadAllText($_, $utf8) -cne $plan[$_]
})
$register = $false
if (-not $FilesOnly) {
    $exe = Find-VergeProgram
    $register = -not (Test-VergeStartup $exe)
}
Write-Output ("IPv6 关闭，规则模式，全局及各订阅 DNS 覆写关闭，自启开启。待更新文件数 {0}，新增登录启动项 {1}。" -f $changes.Count, $register)
if ($FilesOnly) { Write-Output '仅处理文件，跳过 Windows 启动项。' }
if (-not $changes.Count -and -not $register) { Write-Output '配置已是目标状态。'; return }
if (-not $PSCmdlet.ShouldProcess($root, '备份并安装 Mihomo Fail-Closed Guard v2.3')) { return }

$backup = Join-Path $root ('backups\guard-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
[void][IO.Directory]::CreateDirectory((Join-Path $backup 'profiles'))
$saved = @{}
foreach ($path in $plan.Keys) {
    if ([IO.File]::Exists($path)) {
        $dest = Join-Path $backup ($path.Substring($root.Length).TrimStart('\'))
        [IO.File]::Copy($path, $dest, $false)
        $saved[$path] = $dest
    }
}
Write-Output "本地备份目录 $backup"
$written = @()
try {
    Test-VergeClosed
    foreach ($path in $changes) {
        Write-VergeFile $path ($utf8.GetBytes($plan[$path]))
        $written += $path
        if ([IO.File]::ReadAllText($path, $utf8) -cne $plan[$path]) { throw '文件回读校验失败。' }
    }
    if ($register) {
        if (-not (Test-Path -LiteralPath $runKey)) { [void](New-Item -Path $runKey) }
        New-ItemProperty -LiteralPath $runKey -Name $runName -Value ('"' + $exe + '"') -PropertyType String | Out-Null
    }
} catch {
    foreach ($path in $written) {
        if ($saved.ContainsKey($path)) { Write-VergeFile $path ([IO.File]::ReadAllBytes($saved[$path])) }
        else { [IO.File]::Delete($path) } # 仅撤回本次新建的文件
    }
    throw
}
Write-Output '安装完成。请打开 Clash Verge Rev，检查规则模式和「🚀 海外统一出口」。'
