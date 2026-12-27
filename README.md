# Mihomo Fail-Closed Guard v2.3

Windows Clash Verge Rev 和 Android Bettbox 共用[一份覆写脚本](scripts/unified-mihomo.js)。**默认只管「🚀 海外统一出口」**。首次默认日本。切到美国后，Google、AI、指定进程和普通海外网站的新代理连接一起切美国。国内直连规则照常生效。脚本不提供节点，请先导入包含内联 `proxies` 的可信订阅。

## 日常怎么用

| 你想做什么 | 操作与结果 |
| --- | --- |
| 平时自动用日本 | 无需操作。脚本为日本、美国、新加坡、香港、台湾分别建立自动组，每组默认取 2 到 3 个不同端点 |
| 今天想用美国 | 在「🚀 海外统一出口」点「🇺🇸 美国自动故障转移」。当首选节点检测失败时，优先使用组内下一个健康节点 |
| 想要手动指定单条线路 | 在「🚀 海外统一出口」切到「🎯 手动自选节点」，里面保留了订阅里**全部合法海外节点（含日本）**，随时可手动钉死任意单节点（全组 0 `DIRECT`） |
| 想固定 Google 和 AI | 把脚本顶部 `lockCoreAccounts` 改为 `true` 后重新加载。此时才额外显示「🛡️ 核心账号」，默认固定日本 |

切换只影响新连接。若应用还在用旧连接，断开该连接再重试。电脑和手机各自保存选择。客户端可能记住上次的地区，订阅刷新导致原地区组消失时，请重新确认当前选择。地区标签来自节点名称，无法保证实际地理位置或固定 IP。

所有脚本生成的策略组都不含 `DIRECT`。各地区自动故障转移组在界面直接可见（方便查看当前命中哪条线与延迟）。任一非默认地区不足两条线都不影响其他地区。**兼容多入口与单入口中转机场（同 `server:port` 不同 SNI/path 自动识别）**；默认地区有 ≥1 个合法节点即可安全运行，0 个才全局锁死。

## Windows 一条命令安装

先在 Clash Verge Rev 导入订阅，确认已启用所需的服务和 TUN，随后从系统托盘**退出**客户端。在解压后的仓库根目录用普通 PowerShell 运行以下命令。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\install-clash-verge.ps1
```

安装器先备份将要管理的配置及全局脚本，写入 `profiles/Script.js`，将界面模式设为规则、关闭 IPv6 和全局及分订阅 DNS 覆写、开启登录自启。重新打开客户端，核对策略组。只预览可在命令末尾加 `-WhatIf`。不会替你安装服务、修改 Windows 系统 IPv6 或启用防火墙。详见 [Windows 安装、备份和恢复](docs/GUIDE_WINDOWS.md)。

## Android 直接粘贴脚本 URL

在 Bettbox 的「配置」里导入自己的订阅并关闭托管模式。打开「覆写脚本 → + → 从 URL 导入」，粘贴下方任一地址。

GitHub Raw

```text
https://raw.githubusercontent.com/cheng1308945785-hub/mihomo-failclosed-guard/main/scripts/unified-mihomo.js
```

jsDelivr 备用

```text
https://cdn.jsdelivr.net/gh/cheng1308945785-hub/mihomo-failclosed-guard@main/scripts/unified-mihomo.js
```

**保存前查看脚本首行是否标有 v2.3。** 两条地址都跟随远端 main，只有发布到该分支后才会包含新版。若版本不符，先不要保存。镜像可能有缓存。保存后到覆写脚本右上角设置，将目标订阅绑定到该脚本。更新订阅和同步脚本是两个操作。详见 [Android 在线导入与系统 VPN 锁定](docs/GUIDE_ANDROID.md)。

## 保护范围

- **UDP**　每条强制代理规则及最后的代理兜底都有紧邻的同条件 `REJECT`。所选节点不支持 UDP 时，请求不会继续滑到后面的国内直连规则。AI 与国内规则重叠时，AI 优先。没有全局封锁 UDP 或通话端口。
- **节点准入**　按远程协议白名单、名称、服务器和端口筛选。拒绝直连、重匹配等特殊出站以及重名、悬空、循环依赖。每个自动组内按规范化的 `server:port` 去重，自动候选优先考虑支持 UDP 的节点，同级按名称排序。端点不同不保证运营商、物理线路或实际出口 IP 不同。
- **输入限制**　只处理内联 `proxies`。混合配置不展开 `proxy-providers`，仅用内联节点。内联不足且存在提供商时，锁死组会提示需要内联节点。请使用能直接导出节点列表的订阅格式。
- **健康检查**　默认地区每 180 秒探测一次，单次超时 3 秒，只接受 HTTP 204。其他地区启用 `lazy: true`，闲置时跳过周期探测。[Mihomo v1.19.35 启动时仍会探测一次](https://github.com/MetaCubeX/mihomo/blob/v1.19.35/adapter/provider/healthcheck.go#L44-L60)。探测成功不代表目标服务、UDP 和出口地区均正常。首选恢复后可能切回。数量门槛只在生成配置时检查。运行时所有节点离线，Mihomo 仍可能重试第一个节点，`empty-fallback` 仅用于空组。
- **锁死态**　生成时默认地区端点不足，清除出站和上游引用，保留局域网及明确配置的订阅域名例外，其余 `MATCH,REJECT`。两种状态均生成规则模式。请勿在客户端切到直连或全局模式。脚本保护范围限于已被内核接管的流量。
- **DNS**　默认海外域名使用统一出口的代理 DoH。开启锁区后，核心域名的 DoH 跟随核心组。DNS 规则按域名匹配，无法按登录账号或进程区分。国内及节点服务器域名使用直连 DoH。系统解析器用于引导解析 DNS 服务器域名。脚本不继承订阅自带的 DNS、hosts、监听器、隧道或子规则，避免旧引用干扰。自定义配置需复核。

## 调整脚本

| USER_CONFIG 参数 | 默认值 | 用法 |
| --- | --- | --- |
| `defaultRegion` | `"JP"` | 可选 `JP / US / SG / HK / TW`。默认地区排在首位，持续探测 |
| `unifiedExit` / `lockCoreAccounts` | `true` / `false` | 建议仅改后者。开启锁区优先，设 `unifiedExit: false` 也会启用分组 |
| `coreRegion` | `"JP"` | 仅锁区时生效。保护 Google、AI、强制代理进程和指定桌面浏览器的 STUN/TURN 规则 |
| `minFailoverNodes` / `maxFailoverNodes` | 1 / 3 | 默认地区最低节点数（默认 1，开箱兼容小机场；要求必须双备胎可改 2）、各地区自动组上限 |
| `preferUDP` | `true` | 自动筛选优先考虑声明支持 UDP 的节点，同级按名称排序 |
| `jpNodePool` / `allowAutoJpDiscovery` | `[]` / `true` | 沿用旧字段名，作用于默认地区。精确节点名的排列优先于自动排序，后者设为 `false` 则仅使用白名单 |
| `autoRegionRegex` | `null` | 自定义默认地区匹配。跨地区歧义名称不进自动组 |
| `enableAdBlock` / `disableIpv6` | 均为 `true` | 广告过滤及内核 IPv6 开关 |
| `strictBrowserWebRtc` / `blockGoogleQuic` | 均为 `true` | 指定浏览器的常用 STUN/TURN 规则及 Google QUIC 拒绝规则 |

## 验证

Node.js 18 及以上可运行单元测试。真实内核校验使用模拟订阅，`test_unified` 调用 `-t`，`test_runtime` 启动独立内核和本机模拟代理，将探测周期缩短为 2 秒，验证切区、故障转移及闲置探测。安装器测试只操作临时目录。

```powershell
node tests/test_unified.mjs
node tests/test_unified.mjs --core "$HOME\Clash Verge\verge-mihomo.exe"
node tests/test_runtime.mjs "$HOME\Clash Verge\verge-mihomo.exe"
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\test_installer.ps1
node tests/check_privacy.mjs
```

[工作原理](docs/CONCEPTS.md) · [Mihomo 路由优先级](https://wiki.metacubex.one/config/rules/) · [代理组参数](https://wiki.metacubex.one/config/proxy-groups/) · [MetaCubeX 规则集](https://github.com/MetaCubeX/meta-rules-dat)

请遵守当地法规，切勿公开个人订阅、运行配置或备份。
