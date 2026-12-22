# Windows 电脑端完整配置指南（Clash Verge Rev）

## 一、基础部署（3 分钟）

1. 安装最新版 **Clash Verge Rev**（内核为 Mihomo / Clash Meta）。
2. 在 **「订阅」** 页导入你的机场**在线订阅链接**。
3. 点击 **「订阅」** 页右下角的 **「全局扩展脚本（Script）」**，全选清空，粘贴 [`scripts/unified-mihomo.js`](../scripts/unified-mihomo.js) 的全部内容并点击 **保存**。
4. 进入左侧 **「设置」**，逐项核对以下 5 个关键开关：
   * **服务模式（Service Mode）**：点击安装并确保正常运行（绿色图标）。
   * **虚拟网卡模式（TUN）**：**开启**（确保所有不走系统代理的软件也被接管）。
   * **开机自启**：**开启**。
   * **IPv6**：**关闭**（重要：Clash Verge 界面开关优先级高于脚本，不关会覆盖脚本的 `ipv6: false`）。
   * **DNS 覆写**：**保持关闭**（开启会覆盖脚本里配好的零泄漏 DoH 分流）。
5. 回到 **「订阅」** 页点一下刷新重载，切到 **「代理」** 页确认：
   * 右上角模式为 **规则（Rule）**；
   * 代理组显示干净的三组：**`🚀 出口选择`**（默认选中 `🇯🇵 优先故障转移`）、**`🇯🇵 优先故障转移`**、**`🌍 其他海外节点`**，且全组不含 `DIRECT`。

---

## 二、（进阶）启用浏览器防崩溃物理锁（Windows Kill Switch）

> **为什么需要它？**  
> 任何 Clash 规则都只在 Mihomo 内核活着时生效。如果 Clash Verge 意外崩溃、被杀软误杀或开机尚未启动，Windows 会自动切回物理网卡直连。

本项目提供了一键可开关、事务性更新的防火墙工具：[`tools/browser-killswitch.ps1`](../tools/browser-killswitch.ps1)。

* **原理**：仅针对你登录海外账号的浏览器（默认 Chrome，也支持 Edge/Brave），在所有**物理网卡**（Wi-Fi / 有线网卡）上阻断出站，但不拦 `Mihomo` 虚拟网卡和 `127.0.0.1` 回环。
* **效果**：Clash 活着时浏览器完全正常；一旦 Clash 崩溃或退出，该浏览器**瞬间物理断网**，微信、国内软件不受任何影响。

### 使用命令（右键以管理员身份运行 PowerShell）

```powershell
# 1. 查看当前状态（普通权限即可）
powershell -ExecutionPolicy Bypass -File .\tools\browser-killswitch.ps1 -Action Status

# 2. 为 Chrome 启用物理网卡防直连保护
powershell -ExecutionPolicy Bypass -File .\tools\browser-killswitch.ps1 -Action Enable

# 3. 为 Edge 启用保护（按浏览器路径独立隔离，可与 Chrome 同时开启互不干扰）
powershell -ExecutionPolicy Bypass -File .\tools\browser-killswitch.ps1 -Action Enable -BrowserPath "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

# 4. 一键还原关闭
powershell -ExecutionPolicy Bypass -File .\tools\browser-killswitch.ps1 -Action Disable
```

---

## 三、常见问题排查

1. **订阅点刷新提示 TLS/握手失败怎么办？**
   * 如果该机场的订阅域名在国内直连被 SNI 阻断，请**不要**把它加进 `USER_CONFIG.directSubDomains`，让它走代理刷新即可。
2. **远程桌面（UU 远程/ToDesk）、微信语音、腾讯会议、国服游戏会卡吗？**
   * 不会。v2.0 已彻底废除全局 `STUN/TURN/3478` 劫持，仅对浏览器进程锁定 WebRTC，国内 P2P 与实时音视频全部原生直连满速。
3. **我想固定某 2~3 个指定节点，不想让脚本自动挑怎么办？**
   * 打开 `unified-mihomo.js` 顶部 `USER_CONFIG`，把节点名原封不动填进 `jpNodePool`，再把 `allowAutoJpDiscovery` 改成 `false` 保存重载即可。
4. **如何同时养多个不同地区的 Google 账号（如日区 + 美区）？**
   * 单靠域名规则无法区分同一域名下的不同账号。推荐做法是在 Mihomo 中配置多入站端口（`listeners`，例如 `7891` 锁美国、`7892` 锁新加坡），再配合 Chrome 多用户独立快捷方式（`--user-data-dir` + `--proxy-server=http://127.0.0.1:7891`）或指纹浏览器实现 Cookie 与出口 IP 的完全物理隔离。
