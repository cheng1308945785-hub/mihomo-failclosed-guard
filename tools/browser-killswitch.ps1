<#
.SYNOPSIS
  Windows 防火墙定向防直连工具（Browser Kill Switch，事务性更新 + 按浏览器隔离）
  防止 Clash Verge / Mihomo 崩溃、被杀或未启动时，登录 Google 账号的浏览器走物理网卡裸奔直连国内。

.DESCRIPTION
  原理：
  - Windows 防火墙中 Block 规则优先于 Allow 规则。
  - 本脚本专门针对指定浏览器，在所有非虚拟/非 Mihomo 物理网卡（如 Wi-Fi / 以太网）上建立出站 Block 规则。
  - 规则按浏览器路径哈希隔离（同时保护 Chrome 与 Edge 时互不干扰），更新采用“先建新批次、全部成功后再清旧批次，失败则自动回滚新批次”的事务模式，避免出现防护空窗期。

.EXAMPLE
  .\browser-killswitch.ps1 -Action Status
  .\browser-killswitch.ps1 -Action Enable
  .\browser-killswitch.ps1 -Action Enable -BrowserPath "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
  .\browser-killswitch.ps1 -Action Disable
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [ValidateSet("Status", "Enable", "Disable")]
    [string]$Action = "Status",

    [Parameter(Mandatory = $false)]
    [string]$BrowserPath = (Join-Path $env:ProgramFiles "Google\Chrome\Application\chrome.exe"),

    [Parameter(Mandatory = $false)]
    [string]$RulePrefix = "ClashVerge-FailClosed-"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Test-IsAdmin {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-BrowserScopePrefix {
    param([string]$Path, [string]$BasePrefix)
    $norm = $Path.Trim().ToLowerInvariant()
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($norm)
        $hash = ([System.BitConverter]::ToString($sha.ComputeHash($bytes)) -replace "-", "").Substring(0, 6).ToLowerInvariant()
    } finally {
        $sha.Dispose()
    }
    $exeName = [System.IO.Path]::GetFileNameWithoutExtension($Path) -replace "[^a-zA-Z0-9_-]", "_"
    return "$BasePrefix$exeName-$hash-"
}

function Get-PhysicalAdapters {
    $excludePattern = "Mihomo|Meta|Wintun|TAP-Windows|VMware|VMnet|VirtualBox|Hyper-V|vEthernet|Loopback|Tailscale|WireGuard|ZeroTier"
    Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object {
        $_.HardwareInterface -eq $true -and
        $_.Name -notmatch $excludePattern -and
        $_.InterfaceDescription -notmatch $excludePattern
    }
}

function Get-ScopedRules {
    param([string]$Prefix)
    Get-NetFirewallRule -ErrorAction SilentlyContinue | Where-Object {
        $_.DisplayName -like "$Prefix*"
    }
}

$scopePrefix = Get-BrowserScopePrefix -Path $BrowserPath -BasePrefix $RulePrefix

if ($Action -eq "Status") {
    $existing = @(Get-ScopedRules -Prefix $scopePrefix)
    $physAdapters = @(Get-PhysicalAdapters)
    $mihomoUp = @(Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.Name -match "Mihomo" -and $_.Status -eq "Up" })

    Write-Output "=== Browser Kill Switch 状态 ==="
    Write-Output ("目标浏览器: " + $BrowserPath + " (存在: " + (Test-Path $BrowserPath) + ")")
    Write-Output ("规则作用域前缀: " + $scopePrefix)
    Write-Output ("Mihomo 虚拟网卡状态: " + ($(if ($mihomoUp.Count -gt 0) { "已启动 (Up)" } else { "未运行 (Down)" })))
    Write-Output ("检测到的物理网卡: " + ($(if ($physAdapters.Count -gt 0) { ($physAdapters | ForEach-Object { "$($_.Name) [$($_.Status)]" }) -join ", " } else { "无" })))

    if ($existing.Count -eq 0) {
        Write-Output "防直连防火墙规则: 未启用 (0 条规则)"
    } else {
        Write-Output ("防直连防火墙规则: 已启用 (" + $existing.Count + " 条规则)")
        $lockedIfaces = @()
        foreach ($r in $existing) {
            $appFilter = Get-NetFirewallApplicationFilter -AssociatedNetFirewallRule $r -ErrorAction SilentlyContinue
            $ifFilter = Get-NetFirewallInterfaceFilter -AssociatedNetFirewallRule $r -ErrorAction SilentlyContinue
            $ifaceText = if ($ifFilter -and $ifFilter.InterfaceAlias) { ($ifFilter.InterfaceAlias -join ",") } else { "Any" }
            if ($ifFilter -and $ifFilter.InterfaceAlias) { $lockedIfaces += $ifFilter.InterfaceAlias }
            Write-Output ("  - " + $r.DisplayName + " | Enabled=" + $r.Enabled + " | Interface=" + $ifaceText + " | Program=" + $appFilter.Program)
        }

        $unlockedUp = @($physAdapters | Where-Object { $_.Status -eq "Up" -and ($lockedIfaces -notcontains $_.Name) })
        if ($unlockedUp.Count -gt 0) {
            Write-Warning ("检测到未锁定的活跃物理网卡: " + (($unlockedUp | ForEach-Object { $_.Name }) -join ", ") + "。请重新以管理员身份执行 -Action Enable 刷新规则。")
        }
    }
    exit 0
}

if (-not (Test-IsAdmin)) {
    Write-Error "执行 -Action $Action 需要管理员权限。请右键 PowerShell 选择“以管理员身份运行”后再执行。"
    exit 1
}

if ($Action -eq "Disable") {
    $existing = @(Get-ScopedRules -Prefix $scopePrefix)
    if ($existing.Count -eq 0) {
        Write-Output "当前没有针对 [$BrowserPath] 的防直连规则，无需清理。"
        exit 0
    }
    foreach ($r in $existing) {
        Remove-NetFirewallRule -Name $r.Name
    }
    Write-Output ("已清除 " + $existing.Count + " 条针对 [$BrowserPath] 的防直连防火墙规则。")
    exit 0
}

if ($Action -eq "Enable") {
    if (-not (Test-Path $BrowserPath)) {
        Write-Error "未找到指定的浏览器可执行文件: $BrowserPath"
        exit 1
    }

    $physAdapters = @(Get-PhysicalAdapters)
    if ($physAdapters.Count -eq 0) {
        Write-Error "未检测到任何物理网卡，已中止操作以防误建全局阻断规则。"
        exit 1
    }

    # 事务性更新：先记录旧规则 -> 创建新批次规则 -> 校验成功后再移除旧规则；若中途失败则回滚新规则保留旧规则
    $oldRules = @(Get-ScopedRules -Prefix $scopePrefix)
    $batchTag = (Get-Date -Format "yyyyMMddHHmmssfff")
    $createdRuleNames = @()

    try {
        foreach ($adapter in $physAdapters) {
            $safeIface = ($adapter.Name -replace "[^a-zA-Z0-9_-]", "_")
            $ruleName = "$scopePrefix$batchTag-$safeIface"
            New-NetFirewallRule `
                -Name $ruleName `
                -DisplayName $ruleName `
                -Direction Outbound `
                -Action Block `
                -Program $BrowserPath `
                -InterfaceAlias $adapter.Name `
                -Profile Any `
                -Enabled True `
                -Description "Fail-closed Kill Switch: block direct outbound via physical NIC ($($adapter.Name)) when Clash Verge TUN is down." | Out-Null
            $createdRuleNames += $ruleName
        }

        # 确认新批次规则全部到位
        $verifiedCount = @(Get-NetFirewallRule -Name $createdRuleNames -ErrorAction Stop).Count
        if ($verifiedCount -ne $physAdapters.Count) {
            throw "新建防火墙规则数量校验失败 ($verifiedCount / $($physAdapters.Count))。"
        }
    } catch {
        # 回滚新建半成品，保留原规则不受影响
        foreach ($rn in $createdRuleNames) {
            Remove-NetFirewallRule -Name $rn -ErrorAction SilentlyContinue
        }
        Write-Error ("创建新规则失败，已自动回滚并保留原有规则。原因: " + $_.Exception.Message)
        exit 1
    }

    # 新规则已确认生效，安全清理旧批次规则
    foreach ($old in $oldRules) {
        Remove-NetFirewallRule -Name $old.Name -ErrorAction SilentlyContinue
    }

    Write-Output ("已为 [" + $BrowserPath + "] 启用物理网卡防直连保护，共生效 " + $createdRuleNames.Count + " 条出站阻断规则。")
    Write-Output ("已锁定的物理网卡: " + (($physAdapters | ForEach-Object { $_.Name }) -join ", "))
    Write-Output "说明：Clash Verge TUN (Mihomo 网卡) 和回环代理不受影响。请在新增物理网卡后检查规则覆盖范围。"
    exit 0
}
