#requires -Version 5.1
# 只在新建的临时目录内写入模拟配置，绝不操作登录启动项。
$ErrorActionPreference = 'Stop'
$dir = Join-Path ([IO.Path]::GetTempPath()) ('guard-test-' + [IO.Path]::GetRandomFileName())
$installer = Join-Path $PSScriptRoot '..\tools\install-clash-verge.ps1'
[void][IO.Directory]::CreateDirectory((Join-Path $dir 'profiles'))
$base = Join-Path $dir 'config.yaml'
$verge = Join-Path $dir 'verge.yaml'
$target = Join-Path $dir 'profiles\Script.js'
$index = Join-Path $dir 'profiles.yaml'
$initial = @'
enable_auto_launch: false
enable_dns_settings: true # global
profile_dns_settings:
  one:
    enabled: true
  two:
    enabled: true # preserve me
other:
  enabled: true
'@
[IO.File]::WriteAllText($base, "ipv6: true`r`nmode: direct`r`ndns:`r`n  ipv6: true`r`n")
[IO.File]::WriteAllText($verge, $initial)
[IO.File]::WriteAllText($index, "items:`n- uid: Script`n  type: script`n  file: Script.js`n")
[IO.File]::WriteAllText($target, '// Mihomo Fail-Closed Guard v2.1')
& $installer -ConfigDir $dir -FilesOnly -WhatIf
if ((Test-Path (Join-Path $dir 'backups')) -or [IO.File]::ReadAllText($target) -cne '// Mihomo Fail-Closed Guard v2.1') { throw '预览不应写入' }
& $installer -ConfigDir $dir -FilesOnly
if ([IO.File]::ReadAllText($target) -notmatch 'Mihomo Fail-Closed Guard v2\.2\b') { throw '全局脚本版本不符' }
$actual = [IO.File]::ReadAllText($verge)
if ($actual -cne $initial.Replace('launch: false','launch: true').Replace('settings: true','settings: false').Replace('    enabled: true','    enabled: false')) { throw '覆写状态错误' }
if ([IO.File]::ReadAllText($base) -cne "ipv6: false`r`nmode: rule`r`ndns:`r`n  ipv6: true`r`n") { throw '顶层设置错误' }
if ([IO.File]::ReadAllText($target) -cne [IO.File]::ReadAllText((Join-Path $PSScriptRoot '..\scripts\unified-mihomo.js'))) { throw '全局脚本内容不符' }
& $installer -ConfigDir $dir -FilesOnly
$backup = @(Get-ChildItem (Join-Path $dir 'backups') -Directory)
if ($backup.Count -ne 1 -or [IO.File]::ReadAllText((Join-Path $backup[0].FullName 'profiles\Script.js')) -cne '// Mihomo Fail-Closed Guard v2.1' -or
    [IO.File]::ReadAllText((Join-Path $backup[0].FullName 'verge.yaml')) -cne $initial) { throw '备份或幂等性错误' }
# 持有只共享读取的句柄，强制在第二个文件替换时失败，检验第一个文件的回滚。
[IO.File]::WriteAllText($base, 'ipv6: true')
[IO.File]::WriteAllText($verge, $initial)
$handle = [IO.File]::Open($verge, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
$failed = $false
try { & $installer -ConfigDir $dir -FilesOnly } catch {
    if ($_.Exception.Message -notmatch 'Replace') { throw }
    $failed = $true
} finally { $handle.Dispose() }
if (-not $failed -or [IO.File]::ReadAllText($base) -cne 'ipv6: true' -or
    [IO.File]::ReadAllText($verge) -cne $initial) { throw '安装中断后未恢复原始内容' }
[IO.File]::WriteAllText($verge, 'profile_dns_settings: {one: {enabled: true}}')
$blocked = $false
try { & $installer -ConfigDir $dir -FilesOnly } catch { $blocked = $true }
if (-not $blocked) { throw '不支持的 DNS 格式应停止安装' }
Write-Output 'Installer tests passed.'
