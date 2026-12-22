# Mihomo Fail-Closed Guard

> **跨端统一、严防直连泄漏、绝不误伤国内软件的 Mihomo (Clash Meta) 全局覆写方案**  
> 一套脚本打通 **Windows（Clash Verge Rev）** + **Android（Bettbox / FlClash）**，告别手工导配置与补丁式维护。

---

## 为什么做这个项目？

用普通机场自带配置或通用懒人脚本时，经常会踩这 **4 个坑**：
1. **节点挂了或机场改名，流量偷偷回退国内直连**：Google / AI 账号瞬间暴露国内真实 IP。
2. **梯子自己崩溃或被手机杀后台**：规则再严也没用，系统立刻切回物理网卡裸奔。
3. **机场原配规则又老又粗暴**：比如全局把 `STUN/TURN/3478` 拽去代理，直接把 **UU 远程、ToDesk、微信语音、腾讯会议、国服联机游戏** 搞卡成 PPT。
4. **电脑和手机各自维护、没法在线更新**：手机导出静态 YAML，机场一换 IP 就断网。

**本项目直接从底层彻底解决：**
* **Fail-Closed 宁断不直连**：全策略组 **0 `DIRECT`** + 显式 `empty-fallback: "REJECT"`；有效节点数低于阈值时自动输出合法的 `MATCH,REJECT` 锁死配置（连默认 DNS 一并掐断）。
* **优先地区自动故障转移（Fallback）**：默认钉死第 1 个节点绝不乱跳 IP（避免 `URL-Test` 测速导致账号风控），1 号挂了自动无缝切 2 号；同时保留 **`🌍 其他海外节点`** 抽屉随时手动切国家，自动过滤“剩余流量/到期/官网”等假节点。
* **彻底解耦机场自带规则**：丢弃机场老旧规则，全面接入 [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat) 官方 **`.mrs` 二进制规则集**（加载耗时 <5ms、Android 内存仅 ~10MB、每天自动更新），核心保护规则同时内联保底（冷启动无网也不漏）。
* **零误伤国内日常软件**：彻底废除全局 STUN/3478 劫持，改为**仅对桌面浏览器进程锁定 WebRTC**；补齐标准 `fake-ip-filter` 与 Apple/Microsoft/Steam 大文件直连，远控/语音/会议/国服游戏/国内下载原生满速。
* **两层防线闭环**：规则层防节点挂 + 系统层防梯子崩溃（提供 Windows 防火墙物理锁工具 `tools/browser-killswitch.ps1` + Android 系统级 Always-On VPN & Lockdown 保姆级指南）。

---

## 目录结构

```text
mihomo-failclosed-guard/
├── scripts/
│   └── unified-mihomo.js        # 核心跨端全局覆写脚本（PC + Android 通用，顶部集中可配置）
├── tools/
│   └── browser-killswitch.ps1   # Windows 防火墙浏览器物理网卡防直连脚本（事务性更新，一键开关）
├── tests/
│   └── test_unified.mjs         # Node.js 自动化单元测试（验证 Fail-Closed / DNS / STUN / TUN）
└── docs/
    ├── GUIDE_WINDOWS.md         # Windows (Clash Verge Rev) 3 分钟保姆级配置指南
    ├── GUIDE_ANDROID.md         # Android (Bettbox / FlClash) 3 分钟配置与防杀后台指南
    └── CONCEPTS.md              # 零基础图解 Clash / Mihomo 工作原理（快递分拣中心模型）
```

---

## 3 分钟快速上手

### 1. Windows / macOS（Clash Verge Rev）
1. 导入你的机场**在线订阅链接**。
2. 左侧 **「订阅」→ 右下角「全局扩展脚本」**，全选清空，将 [`scripts/unified-mihomo.js`](scripts/unified-mihomo.js) 的全部内容粘贴进去并保存。
3. 左侧 **「设置」**：
   * 安装 **服务模式** 并打开 **虚拟网卡模式（TUN）**
   * 打开 **开机自启**
   * **关闭 `IPv6`**（重要：Clash Verge 界面开关优先级高于脚本）
   * 保持 **`DNS 覆写` 关闭**（防止覆盖脚本里的防泄漏 DNS）
4. 点一下订阅刷新，切到 **「代理」** 页确认顶部为 **规则模式**，出现 **`🚀 出口选择`**、**`🇯🇵 优先故障转移`**、**`🌍 其他海外节点`** 三组即完成。

> 详细图文步骤、浏览器防崩溃物理锁用法、以及多地区 Google 账号分身隔离法见：[Windows 完整指南](docs/GUIDE_WINDOWS.md)

### 2. Android 手机（推荐 Bettbox）
1. 安装官方 **Bettbox**（GitHub 搜索 `appshubcc/Bettbox` 下载 `arm64-v8a` APK）。
2. 将 [`scripts/unified-mihomo.js`](scripts/unified-mihomo.js) 传到手机下载目录。
3. **导入在线订阅**：底部 `Profiles` → 右下角 `+` → `URL` → 填入订阅链接 → **关闭下方的 `Managed mode`** → `Save`。
4. **挂载统一脚本**：`Profiles` 顶部 `Override Script` → 右下角 `+` → `Import from File` 选中 `unified-mihomo.js` 保存 → 点右上角 `Settings` 将每个订阅绑定到该脚本。
5. **隐形与系统锁死**：
   * Bettbox 内 `More → Application` 开启 **Auto Launch / Auto Run / Hide from Recents**；
   * 手机 **系统设置 → VPN → 点 Bettbox 右侧齿轮**，同时开启 **「始终开启的 VPN」** 和 **「屏蔽未通过 VPN 的连接」**；
   * 系统应用信息里给 Bettbox 开启 **「自启动」** 和 **「电池无限制」**。

> 详细步骤与国产系统（HyperOS / ColorOS / OriginOS）保活要点见：[Android 完整指南](docs/GUIDE_ANDROID.md)

---

## 自定义配置（只改顶部，不碰核心逻辑）

打开 [`scripts/unified-mihomo.js`](scripts/unified-mihomo.js)，所有常用开关全部集中在顶部的 `USER_CONFIG` 中：

| 配置项 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `jpNodePool` | `[]` | 严格白名单模式时填入你指定的 2~3 个节点名（按优先级排序） |
| `allowAutoJpDiscovery` | `true` | 开箱自动识别目标地区节点；若使用严格白名单请改为 `false` |
| `autoRegionRegex` | 匹配日本 | 想把默认故障转移地区改为美国/新加坡，直接改这里的正则即可 |
| `minJpNodes` | `2` | 最少有效节点数，低于此值自动切入合法的 `MATCH,REJECT` 锁死态 |
| `enableAdBlock` | `true` | 是否启用 MetaCubeX 官方去广告规则集（`category-ads-all.mrs`） |
| `disableIpv6` | `true` | 关闭 IPv6 防止国内宽带/5G 原生 IPv6 旁路泄漏 |
| `strictBrowserWebRtc` | `true` | 仅对桌面浏览器进程锁定 WebRTC/STUN，不误伤远控/语音/国服游戏 |

---

## 本地运行测试

```bash
# 运行脚本逻辑单元测试（需要 Node.js 18+）
node tests/test_unified.mjs

# 查看 Windows 浏览器物理防直连防火墙状态（PowerShell）
powershell -ExecutionPolicy Bypass -File .\tools\browser-killswitch.ps1 -Action Status
```

---

## 延伸阅读

* [零基础彻底搞懂 Clash / Mihomo 工作原理（快递分拣中心图解 + 名词速查表）](docs/CONCEPTS.md)
* [Windows 完整配置与防崩溃防火墙指南](docs/GUIDE_WINDOWS.md)
* [Android (Bettbox) 完整配置与系统级防直连指南](docs/GUIDE_ANDROID.md)

## 免责声明

本项目仅提供 Mihomo/Clash 规则覆写脚本、配置模板与系统网络隔离工具，**不包含、不提供任何代理节点、机场订阅或网络服务**。请严格遵守当地法律法规合理使用。
