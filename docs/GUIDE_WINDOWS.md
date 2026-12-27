# Windows · Clash Verge Rev v2.2 安装指南

## 一条命令安装

适用于已初始化的标准 Windows 用户配置目录。先在客户端导入包含内联 `proxies` 的订阅。若希望接管不跟随系统代理的应用，请在客户端安装服务并开启 TUN。保存工作，关闭敏感浏览器会话，然后从系统托盘退出 Clash Verge Rev。直接关闭窗口通常只会最小化。

在仓库根目录打开普通 PowerShell，执行以下命令。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\install-clash-verge.ps1
```

- 只想先检查时，在命令末尾加 `-WhatIf`。预览不会写文件或添加登录启动项。
- 非标准位置可传 `-ConfigDir` 指定含 `config.yaml`、`verge.yaml`、`profiles.yaml` 的目录，或用 `-ClashVergeExe` 指定程序。遇到不支持的配置格式，安装器会停止。
- 安装器备份三个受管理的文件，将全局 `profiles/Script.js` 替换为仓库脚本。在 `config.yaml` 设置规则模式及关闭 IPv6，在 `verge.yaml` 关闭全局和各订阅的 DNS 覆写并开启自启。保留其他常规设置，不编辑原订阅。
- 如果当前用户没有可复用的 Clash Verge 登录计划任务或启动项，使用客户端支持的当前用户 Run 项 `Clash Verge Auto Launch`。不需要管理员权限。不会修改 Windows 网卡 IPv6、安装服务或启用防火墙。
- 有自定义全局脚本时，先确认愿意由 v2.2 接替。备份目录位于配置目录的 `backups` 子目录。备份可能含隐私信息，请保留在本机。文件更新失败时会尝试恢复。

## 重启后检查

1. 打开 Clash Verge Rev，核对「规则模式」「IPv6 关闭」「DNS 覆写关闭」「开机自启开启」。若使用 TUN，检查服务状态和 TUN 开关。
2. 在代理页面找到「🚀 海外统一出口」。默认日本，想换美国时，直接选「🇺🇸 美国自动故障转移」。某地区只有一个候选时可在「🌍 其他海外节点」手选，单节点没有自动备份。
3. 若出现锁死组，检查默认地区是否有两个不同服务器端点。仅提供 `proxy-providers` 的订阅需要先换成内联格式。检查是否有订阅专属脚本或客户端设置再次覆盖全局脚本。
4. 切换后新建 Google、AI 和 GitHub 连接，在连接记录里核对三者都经过同一个地区。已有连接可能仍沿用原出口。检查订阅更新后原选择是否还在。探测成功无法证明出口 IP 固定。

如需 Google、AI、强制代理进程和指定浏览器的 STUN/TURN 请求固定走日本，将仓库脚本顶部的 `lockCoreAccounts` 改为 `true` 再运行安装命令。此时「🛡️ 核心账号」只指向 `coreRegion`。若锁定的非默认地区没有自动组，核心请求会被拒绝。

## 恢复原配置

若本次新增了 Windows 登录启动项，先在客户端关闭开机自启。退出客户端，从安装时输出的备份目录复制 `config.yaml`、`verge.yaml` 及原有的 `profiles/Script.js` 到对应位置。若安装前没有该脚本，可通过客户端将全局脚本恢复默认。重启后核对开关。重复安装相同版本且设置未变化时不会再写入或创建备份。

## 可选的浏览器防崩溃保护

[防火墙工具](../tools/browser-killswitch.ps1) 默认针对 Chrome。它限制指定程序通过识别到的物理网卡直接出站，可能影响该浏览器的全部网站。它不能阻止 Mihomo 进程自身按规则直连。启用前先确认 TUN 可用。新增网卡后应检查覆盖范围。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\browser-killswitch.ps1 -Action Status
# 以下操作需要管理员权限
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\browser-killswitch.ps1 -Action Enable
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\browser-killswitch.ps1 -Action Disable
```

其他浏览器需传入 `-BrowserPath`。启用、查看与关闭时使用同一个可执行文件路径。不同地区的同一网站账号仍共享域名规则，独立策略组不能按登录身份区分流量。

参考 Clash Verge Rev 2.6.0 的 [DNS 设置](https://github.com/clash-verge-rev/clash-verge-rev/blob/v2.6.0/src-tauri/src/config/dns.rs) 和 [Windows 登录启动机制](https://github.com/clash-verge-rev/clash-verge-rev/blob/v2.6.0/src-tauri/src/utils/schtasks.rs)。
