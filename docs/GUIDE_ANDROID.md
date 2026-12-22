# Android 手机端完整配置指南（Bettbox / 统一脚本版）

> **为什么推荐 Bettbox（或 FlClash）而不是传统静态导入？**  
> 传统客户端（如 Clash Meta for Android）不支持直接运行 JS 覆写脚本，只能导出静态 YAML——机场一换 IP/端口就会断网。改用原生支持 JS 覆写与在线自动更新的 **Bettbox**（底层同为 Mihomo 内核，实测常驻内存仅 ~10~15MB），即可与电脑端**完全共用同一份 `unified-mihomo.js`**。

---

## 一、安装与导入在线订阅

1. 前往 GitHub 官方仓库 `appshubcc/Bettbox` 的 Releases 页面，下载 `arm64-v8a` 版本 APK 并安装（主流安卓机均为 `arm64-v8a`）。
2. 将电脑端的 [`scripts/unified-mihomo.js`](../scripts/unified-mihomo.js) 传输到手机的 `Download` 目录。
3. 打开 Bettbox → 底部 **Profiles** → 右下角 **`+`（Add Profile）** → 选择 **URL**：
   * 填入订阅名称与你的在线订阅链接；
   * **关闭下方的 `Managed mode`**（托管模式会使用内置通用脚本，我们要用自己的防直连脚本）；
   * 点击 **Save** 保存。

> **小技巧（首次导入国内被墙的订阅链接）**：  
> 如果你的主力机场订阅域名在国内直连被阻断，可先导入一条国内可直连的备用订阅（或临时开启旧梯子），启动 VPN 后再把主力订阅 URL 拉进来。

---

## 二、挂载统一覆写脚本

1. 在 Bettbox 的 **Profiles** 页面，点击顶部 **Override Script（覆写脚本）**。
2. 点击右下角 **`+`** → 选择 **Import from File** → 选中 `Download/unified-mihomo.js` → 起个名字（例如 `Unified-v2`）并点击 **Save**。
3. 点击右上角 **Settings（齿轮）** → 在 `Script per Profile` 里，把你的每个订阅都绑定为刚才保存的 **`Unified-v2`**。
4. 切到底部 **Proxies** 页面，确认出现干净三组：**`🚀 出口选择`** → **`🇯🇵 优先故障转移`** / **`🌍 其他海外节点`**，点一次右下角测速确认延迟正常。
5. 切回 **Home**，点击右上角开关启动 VPN（首次需在系统弹窗点确定授权）。

---

## 三、隐形后台 + 系统级物理防直连（最关键一步！）

### 1. Bettbox 内部隐形与自启
进入底部 **More → Application**：
* 开启 **Auto Launch**（开机自启）
* 开启 **Auto Run**（打开即自动连）
* 开启 **Hide from Recents**（从最近任务隐藏，上滑翻后台完全看不见卡片，防止一键清理误划）

### 2. Android 系统级物理锁死（Kill Switch）
打开手机 **系统设置 → 网络和互联网 / 更多连接 → VPN → 点击 Bettbox 右侧齿轮**：
* 开启 **「始终开启的 VPN（Always-on VPN）」**
* 开启 **「屏蔽未通过 VPN 的连接（锁死模式）」**

> **效果**：哪怕 Bettbox 极端情况下被杀后台或崩溃，系统会瞬间物理掐断全机网络，Google 后台那十几个系统服务绝不会漏出哪怕一个国内直连包；平时正常运行在规则模式下，微信、抖音、淘宝依然全走国内直连满速。

### 3. 国产定制系统防杀后台（HyperOS / ColorOS / OriginOS）
长按桌面 Bettbox 图标 → **应用信息**：
* 打开 **「自启动」**
* 进入 **「省电策略 / 耗电管理」** → 设为 **「无限制」**
