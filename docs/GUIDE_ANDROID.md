# Android · Bettbox 在线导入 v2.2

## 1. 先添加订阅

安装 [Bettbox](https://github.com/appshubcc/Bettbox/releases)。打开「配置 / Profiles → + → 从 URL 导入」，填入你自己的在线订阅，关闭「托管模式 / Managed mode」并保存。这里需要的是含内联节点的订阅。下面的 JS 地址要在另一个页面使用。

## 2. 从 URL 添加覆写脚本

打开「配置 → 覆写脚本 / Override Script → + → 从 URL 导入 / Import from URL」，复制以下任一地址。无需传文件。

GitHub Raw

```text
https://raw.githubusercontent.com/cheng1308945785-hub/mihomo-failclosed-guard/main/scripts/unified-mihomo.js
```

jsDelivr 备用

```text
https://cdn.jsdelivr.net/gh/cheng1308945785-hub/mihomo-failclosed-guard@main/scripts/unified-mihomo.js
```

1. 打开导入后的编辑器，核对首行包含 `Mihomo Fail-Closed Guard v2.2`。若出现 HTML、旧版或空白，取消保存。两个链接都指向远端 main，本地改动发布后才会出现在链接中。镜像缓存尚未刷新时优先试 GitHub Raw。
2. 命名并保存，例如 `Guard v2.2`。点覆写脚本右上角齿轮，在「按配置指定脚本」里为目标订阅选择刚保存的脚本。多份订阅需分别绑定。
3. 重新加载配置，回首页启动 VPN 并允许系统授权。使用规则模式。在「🚀 海外统一出口」选择地区，首次默认日本。切到美国后，Google、AI、Chrome、YouTube 和其他需代理的新连接统一跟随。手机与电脑各自保留选择。
4. 更新时，在远程脚本菜单里使用同步操作，检查版本后重新加载。刷新机场订阅不会替你同步 JS。同步可能覆盖本地自定义项，改过白名单时请先备份。脚本能读取订阅内容，只导入你信任的来源。

## 3. 验证与排错

- **只有锁死组**　默认至少需要两个不同的日本端点。若提示 `proxy-providers`，请换成包含内联 `proxies` 的配置。脚本不会远程展开节点提供商。
- **看不到某个地区**　非默认地区至少需要两个不同端点才生成自动组。单个节点可在「🌍 其他海外节点」手选。未使用的地区会跳过闲置周期探测，内核启动时仍可能探测一次。
- **切换后仍显示旧地区**　先断开旧连接并重新访问，核对脚本版本和所绑定订阅。若打开 `lockCoreAccounts`，匹配强制代理包名的应用（默认包括 Chrome 和 YouTube）及 Google、AI 域名会固定走「🛡️ 核心账号」。想恢复统一切换，使用 `unifiedExit: true` 和 `lockCoreAccounts: false`。
- **希望减少 VPN 中断**　在系统 VPN 设置里找到 Bettbox，按需启用「始终开启 VPN」与「屏蔽未通过 VPN 的连接」。第二项可能在 VPN 停止时阻断整机网络。允许应用自启动，并按机型将电池管理设为不限制。不同系统的名称与支持情况有差异。
- **导入失败**　确认网络可访问脚本源，切换备用地址。需要检查客户端是否支持[远程脚本导入与按订阅绑定](https://github.com/appshubcc/Bettbox/blob/fcc1df4ec1de218a6ab9f0bda739e683fa289b50/lib/views/profiles/scripts.dart#L597-L633)。不要把私人订阅拼接到上述链接中。
