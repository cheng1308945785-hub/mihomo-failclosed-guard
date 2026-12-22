/* ============================================================================
 * Mihomo Fail-Closed Guard (v2.0) —— 跨端统一防直连全局覆写脚本
 * 适用客户端：
 *   - PC：Clash Verge Rev / Mihomo Party (Mihomo 内核)
 *   - Android：Bettbox / FlClash (Mihomo 内核，支持在线订阅自动更新)
 *
 * 核心特性：
 *   1. 全策略组 0 DIRECT + 显式 empty-fallback: REJECT，节点全挂宁断网不回退国内
 *   2. 节点缺失/改名低于阈值时，自动返回合法的 MATCH,REJECT 锁死配置（连 DNS 一起掐断）
 *   3. 彻底解耦机场自带规则，统一采用 MetaCubeX 官方 .mrs 二进制规则集（加载 <5ms、低内存）
 *   4. 绝不误伤国内软件：废除全局 STUN/3478 劫持，仅对浏览器进程锁定 WebRTC
 *   5. 跨端零冲突：绝不从零创建 config.tun，保护 Android VpnService 正常运行
 * ============================================================================ */

var USER_CONFIG = {
  // 1. 优先进入故障转移池的节点白名单（按从上到下优先级排序，每行末尾请保留逗号）
  //    - 如果你想严格锁死自己机场的 2~3 个指定节点，把节点名填进这里，并把下面的 allowAutoJpDiscovery 改为 false。
  //    - 如果你想开箱即用，保持为空并开启 allowAutoJpDiscovery: true，脚本会自动识别订阅里的目标地区节点。
  jpNodePool: [
    // "🇯🇵 日本 01",
    // "🇯🇵 日本 02",
    // "🇯🇵 日本 03",
  ],

  // 2. 自动发现目标地区节点的正则（默认匹配日本节点；想改美国/新加坡只需改正则）
  autoRegionRegex: /日本|🇯🇵|\bJapan\b|\bJP\b|Tokyo|Osaka/i,

  // 3. 是否自动收集符合 autoRegionRegex 的节点进入故障转移池（开箱即用默认 true；严格白名单可改 false）
  allowAutoJpDiscovery: true,

  // 4. 自动发现时最多收入几个节点进入故障转移池（避免塞入过多节点，建议 3~5）
  maxAutoFailoverNodes: 3,

  // 5. 故障转移池最少需要几个有效节点（默认 2 以保证真备胎；不足则自动触发 REJECT 锁死配置）
  minJpNodes: 2,

  // 6. 功能开关
  enableAdBlock: true,         // 开启 MetaCubeX 官方去广告 (.mrs)
  disableIpv6: true,           // 关闭 IPv6，防止国内宽带/5G 原生 IPv6 旁路直连泄漏
  blockGoogleQuic: true,       // 阻断 Google UDP/443 (QUIC)，防止浏览器绕过代理
  strictBrowserWebRtc: true,   // 仅对浏览器锁定 WebRTC/STUN，不误伤国内远控/语音/会议/国服游戏

  // 7. MetaCubeX 官方 .mrs 规则集镜像源（支持替换为其他 jsDelivr / GitHub 镜像）
  mrsMirrorBase: "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo",

  // 8. 经确认可在国内直连拉取的机场订阅域名（可选；国内被墙的订阅域名请勿填入此处，走代理更新即可）
  directSubDomains: [
    // "sub.example.com",
  ],

  // 9. 需要锁定 WebRTC/STUN 的桌面浏览器进程名
  browserProcesses: [
    "chrome.exe",
    "msedge.exe",
    "brave.exe",
    "firefox.exe",
  ],

  // 10. 强制走代理出口的桌面进程名（按需增删）
  extraProxyProcesses: [
    "Antigravity.exe",
    "language_server.exe",
  ],

  // 11. 强制直连的桌面进程名（正常远控/语音/国服游戏已原生直连，此处仅作应急扩展）
  extraDirectProcesses: [],

  // 12. Android 端强制走代理的 Google 核心包名（Windows 端会自动忽略，跨端安全共用）
  androidGooglePackages: [
    "com.google.android.gms",
    "com.google.android.gsf",
    "com.android.vending",
    "com.android.chrome",
    "com.google.android.gm",
    "com.google.android.youtube",
    "com.google.android.apps.bard",
    "com.google.android.googlequicksearchbox",
    "com.google.android.apps.authenticator2",
    "com.google.android.apps.subscriptions.red",
    "com.google.android.gms.location.history",
    "com.google.android.gms.policy_sidecar_aps",
    "com.google.android.webview",
  ],

  // 13. 故障转移健康检查参数
  fallbackUrl: "https://www.gstatic.com/generate_204",
  fallbackInterval: 120,
  fallbackTimeout: 3000,
};

var MAIN_GROUP = "🚀 出口选择";
var LOCKDOWN_GROUP = "🚀 出口选择 (🔒已锁死-可用节点不足)";
var JP_GROUP = "🇯🇵 优先故障转移";
var OTHER_GROUP = "🌍 其他海外节点";

var PRIVATE_RULES = [
  "DOMAIN-SUFFIX,local,DIRECT",
  "DOMAIN-SUFFIX,localhost,DIRECT",
  "IP-CIDR,10.0.0.0/8,DIRECT,no-resolve",
  "IP-CIDR,172.16.0.0/12,DIRECT,no-resolve",
  "IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",
  "IP-CIDR,100.64.0.0/10,DIRECT,no-resolve",
  "IP-CIDR,127.0.0.0/8,DIRECT,no-resolve",
  "RULE-SET,private_domain,DIRECT",
  "RULE-SET,private_ip,DIRECT,no-resolve",
];

function has(list, value) {
  return list.indexOf(value) >= 0;
}

function validProxyName(name) {
  if (typeof name !== "string" || !name || /^(DIRECT|REJECT|REJECT-DROP|PASS|COMPATIBLE)$/i.test(name)) return false;
  return !/(剩余流量|套餐到期|官网|防失联|大量节点|通知|公告|手动更新|重置|续费|测试节点|维护)/i.test(name);
}

function copyObject(value) {
  var out = {};
  if (!value || typeof value !== "object") return out;
  Object.keys(value).forEach(function (key) { out[key] = value[key]; });
  return out;
}

function makeProviders() {
  var specs = [
    ["private_domain", "domain", "/geosite/private.mrs"],
    ["private_ip", "ipcidr", "/geoip/private.mrs"],
    ["google_domain", "domain", "/geosite/google.mrs"],
    ["google_ip", "ipcidr", "/geoip/google.mrs"],
    ["ai_domain", "domain", "/geosite/category-ai-!cn.mrs"],
    ["github_domain", "domain", "/geosite/github.mrs"],
    ["telegram_domain", "domain", "/geosite/telegram.mrs"],
    ["telegram_ip", "ipcidr", "/geoip/telegram.mrs"],
    ["youtube_domain", "domain", "/geosite/youtube.mrs"],
    ["apple_cn_domain", "domain", "/geosite/apple-cn.mrs"],
    ["microsoft_cn_domain", "domain", "/geosite/microsoft@cn.mrs"],
    ["games_cn_domain", "domain", "/geosite/category-games@cn.mrs"],
    ["cn_domain", "domain", "/geosite/cn.mrs"],
    ["cn_ip", "ipcidr", "/geoip/cn.mrs"],
  ];
  var out = {};
  if (USER_CONFIG.enableAdBlock) specs.splice(2, 0, ["ads_domain", "domain", "/geosite/category-ads-all.mrs"]);
  specs.forEach(function (s) {
    out[s[0]] = { type: "http", behavior: s[1], format: "mrs", interval: 86400, url: USER_CONFIG.mrsMirrorBase + s[2] };
  });
  return out;
}

function buildRules() {
  var rules = [];
  USER_CONFIG.directSubDomains.forEach(function (d) { rules.push("DOMAIN," + d + ",DIRECT"); });
  PRIVATE_RULES.forEach(function (r) { rules.push(r); });
  if (USER_CONFIG.enableAdBlock) rules.push("RULE-SET,ads_domain,REJECT");
  USER_CONFIG.extraDirectProcesses.forEach(function (p) { rules.push("PROCESS-NAME," + p + ",DIRECT"); });
  USER_CONFIG.extraProxyProcesses.forEach(function (p) { rules.push("PROCESS-NAME," + p + "," + MAIN_GROUP); });
  USER_CONFIG.androidGooglePackages.forEach(function (p) { rules.push("PROCESS-NAME," + p + "," + MAIN_GROUP); });
  rules.push("DST-PORT,853,REJECT");
  if (USER_CONFIG.blockGoogleQuic) {
    rules.push("AND,((NETWORK,UDP),(DST-PORT,443),(OR,((DOMAIN-SUFFIX,google.com),(DOMAIN-SUFFIX,googleapis.com),(DOMAIN-SUFFIX,gstatic.com),(DOMAIN-SUFFIX,youtube.com),(DOMAIN-SUFFIX,ytimg.com),(RULE-SET,google_domain)))),REJECT");
  }
  if (USER_CONFIG.strictBrowserWebRtc) USER_CONFIG.browserProcesses.forEach(function (p) {
    rules.push("AND,((PROCESS-NAME," + p + "),(OR,((DST-PORT,3478),(DST-PORT,5349),(DST-PORT,19302),(DOMAIN-KEYWORD,stun),(DOMAIN-KEYWORD,turn))))," + MAIN_GROUP);
  });
  // 核心海外域名内联保底（冷启动远端 .mrs 未拉下时依然安全）
  [
    "DOMAIN-SUFFIX,google.com",
    "DOMAIN-SUFFIX,googleapis.com",
    "DOMAIN-SUFFIX,googleapis.cn",
    "DOMAIN-SUFFIX,gstatic.com",
    "DOMAIN-SUFFIX,googleusercontent.com",
    "DOMAIN-SUFFIX,youtube.com",
    "DOMAIN-SUFFIX,ytimg.com",
    "DOMAIN-SUFFIX,openai.com",
    "DOMAIN-SUFFIX,anthropic.com",
    "DOMAIN-SUFFIX,claude.ai",
    "DOMAIN-SUFFIX,github.com",
    "DOMAIN-SUFFIX,telegram.org",
  ].forEach(function (r) { rules.push(r + "," + MAIN_GROUP); });
  ["google_domain", "google_ip", "ai_domain", "youtube_domain", "github_domain", "telegram_domain", "telegram_ip"].forEach(function (p) {
    rules.push("RULE-SET," + p + "," + MAIN_GROUP + (p.slice(-3) === "_ip" ? ",no-resolve" : ""));
  });
  ["apple_cn_domain", "microsoft_cn_domain", "games_cn_domain"].forEach(function (p) { rules.push("RULE-SET," + p + ",DIRECT"); });
  ["steamcontent", "steamcloud", "steamcdn", "steamstatic"].forEach(function (k) { rules.push("DOMAIN-KEYWORD," + k + ",DIRECT"); });
  rules.push("RULE-SET,cn_domain,DIRECT", "RULE-SET,cn_ip,DIRECT,no-resolve", "MATCH," + MAIN_GROUP);
  return rules;
}

function makeHosts(existingHosts) {
  var out = copyObject(existingHosts);
  out["dns.alidns.com"] = ["223.5.5.5", "223.6.6.6"];
  out["doh.pub"] = ["1.12.12.12", "120.53.53.53"];
  out["dns.cloudflare.com"] = ["1.1.1.1", "1.0.0.1"];
  out["cloudflare-dns.com"] = ["1.1.1.1", "1.0.0.1"];
  out["dns.google"] = ["8.8.8.8", "8.8.4.4"];
  return out;
}

function makeDns(proxyServerNameserver, isLockdown) {
  var direct = ["https://dns.alidns.com/dns-query#DIRECT", "https://doh.pub/dns-query#DIRECT"];
  var foreign = ["https://cloudflare-dns.com/dns-query#" + MAIN_GROUP, "https://dns.google/dns-query#" + MAIN_GROUP];
  var baseFakeIpFilter = [
    "*.lan", "*.local", "*.localhost", "localhost",
    "time.*.com", "ntp.*.com", "+.pool.ntp.org",
    "+.msftconnecttest.com", "+.msftncsi.com", "+.apple.com",
    "*.xboxlive.com", "*.playstation.net", "*.nintendo.net",
    "*.qq.com", "*.music.163.com",
  ];
  if (isLockdown) {
    var lockPolicy = {};
    USER_CONFIG.directSubDomains.forEach(function (d) { lockPolicy[d] = direct; });
    var lockRejectDns = [
      "https://cloudflare-dns.com/dns-query#" + LOCKDOWN_GROUP,
      "https://dns.google/dns-query#" + LOCKDOWN_GROUP,
    ];
    return {
      enable: true, "enhanced-mode": "fake-ip", "fake-ip-range": "198.18.0.1/16",
      "respect-rules": true, ipv6: !USER_CONFIG.disableIpv6, "use-hosts": true,
      "use-system-hosts": false, "cache-algorithm": "arc",
      "proxy-server-nameserver": proxyServerNameserver || direct,
      "direct-nameserver": direct,
      nameserver: lockRejectDns,
      "default-nameserver": ["223.5.5.5", "119.29.29.29"],
      "nameserver-policy": lockPolicy,
      "fake-ip-filter": baseFakeIpFilter,
    };
  }
  var policy = {
    "rule-set:private_domain,cn_domain,apple_cn_domain,microsoft_cn_domain,games_cn_domain": direct,
    "rule-set:google_domain,ai_domain,youtube_domain,github_domain,telegram_domain": foreign,
  };
  USER_CONFIG.directSubDomains.forEach(function (d) { policy[d] = direct; });
  ["+.google.com", "+.googleapis.com", "+.gstatic.com", "+.youtube.com", "+.ytimg.com"].forEach(function (d) { policy[d] = foreign; });
  return {
    enable: true, "enhanced-mode": "fake-ip", "fake-ip-range": "198.18.0.1/16",
    "respect-rules": true, ipv6: !USER_CONFIG.disableIpv6, "use-hosts": true,
    "use-system-hosts": false, "cache-algorithm": "arc",
    "proxy-server-nameserver": proxyServerNameserver || direct,
    "direct-nameserver": direct,
    nameserver: foreign,
    "default-nameserver": ["223.5.5.5", "119.29.29.29"],
    "nameserver-policy": policy,
    "fake-ip-filter": baseFakeIpFilter.concat(["rule-set:private_domain"]),
  };
}

function preserveDialerGroups(config, groups, proxyNames) {
  var upstream = Array.isArray(config["proxy-groups"]) ? config["proxy-groups"] : [];
  var byName = {};
  var needed = {};
  var state = {};
  var cyclic = {};
  upstream.forEach(function (g) { if (g && typeof g.name === "string") byName[g.name] = g; });
  (config.proxies || []).forEach(function (p) {
    if (p && typeof p["dialer-proxy"] === "string" && byName[p["dialer-proxy"]]) needed[p["dialer-proxy"]] = true;
  });
  function visit(name, stack) {
    if (state[name] === 1) {
      stack.forEach(function (n) { cyclic[n] = true; });
      cyclic[name] = true;
      return;
    }
    if (state[name] === 2 || !byName[name]) return;
    state[name] = 1;
    var g = byName[name];
    (Array.isArray(g.proxies) ? g.proxies : []).forEach(function (target) {
      if (byName[target]) { needed[target] = true; visit(target, stack.concat([name])); }
    });
    state[name] = 2;
  }
  Object.keys(needed).forEach(function (n) { visit(n, []); });
  var safe = {};
  Object.keys(needed).forEach(function (n) { if (!cyclic[n]) safe[n] = true; });
  (config.proxies || []).forEach(function (p) {
    if (p && p["dialer-proxy"] && !safe[p["dialer-proxy"]]) delete p["dialer-proxy"];
  });
  function append(name) {
    if (!safe[name] || has(proxyNames, name) || groups.some(function (g) { return g.name === name; })) return;
    var g = byName[name];
    var refs = (Array.isArray(g.proxies) ? g.proxies : []).filter(function (x) { return (has(proxyNames, x) || safe[x]) && x !== name; });
    refs.forEach(append);
    var copy = copyObject(g);
    // 若嵌套上游组清洗 DIRECT 后为空，显式以 ["REJECT"] 占位，杜绝悬空引用或隐式回退
    copy.proxies = refs.length ? refs : ["REJECT"];
    copy["empty-fallback"] = "REJECT";
    groups.push(copy);
  }
  Object.keys(safe).forEach(append);
}

function lockdown(config, proxyServerNameserver) {
  config.proxies = config.proxies || [];
  config["proxy-groups"] = [{ name: LOCKDOWN_GROUP, type: "select", "empty-fallback": "REJECT", proxies: ["REJECT"] }];
  config["rule-providers"] = {};
  config.rules = [];
  USER_CONFIG.directSubDomains.forEach(function (d) { config.rules.push("DOMAIN," + d + ",DIRECT"); });
  PRIVATE_RULES.slice(0, 7).forEach(function (r) { config.rules.push(r); });
  config.rules.push("MATCH,REJECT");
  config.dns = makeDns(proxyServerNameserver, true);
  config.hosts = makeHosts(config.hosts);
  config.ipv6 = !USER_CONFIG.disableIpv6;
  config["geodata-loader"] = "memconservative";
  config["find-process-mode"] = "strict";
  if (config.tun && typeof config.tun === "object") config.tun["strict-route"] = true;
  config.sniffer = { enable: true, "force-dns-mapping": true, "override-destination": true, "parse-pure-ip": true };
  return config;
}

function main(config, profileName) {
  if (!config || typeof config !== "object") config = {};
  var originalDns = config.dns && config.dns["proxy-server-nameserver"];
  var source = Array.isArray(config.proxies) ? config.proxies : [];
  var names = source.map(function (p) { return p && p.name; }).filter(validProxyName);
  var matched = [];
  USER_CONFIG.jpNodePool.forEach(function (n) { if (has(names, n) && !has(matched, n)) matched.push(n); });
  if (USER_CONFIG.allowAutoJpDiscovery) {
    names.forEach(function (n) {
      if (matched.length < USER_CONFIG.maxAutoFailoverNodes && USER_CONFIG.autoRegionRegex.test(n) && !has(matched, n)) {
        matched.push(n);
      }
    });
  }
  if (matched.length < USER_CONFIG.minJpNodes) return lockdown(config, originalDns);
  var others = names.filter(function (n) { return !has(matched, n); });
  var groups = [
    { name: MAIN_GROUP, type: "select", "empty-fallback": "REJECT", proxies: [JP_GROUP].concat(others.length ? [OTHER_GROUP] : []).concat(matched) },
    { name: JP_GROUP, type: "fallback", "empty-fallback": "REJECT", lazy: false, url: USER_CONFIG.fallbackUrl, interval: USER_CONFIG.fallbackInterval, timeout: USER_CONFIG.fallbackTimeout, proxies: matched.slice() },
  ];
  if (others.length) groups.push({ name: OTHER_GROUP, type: "select", "empty-fallback": "REJECT", proxies: others });
  preserveDialerGroups(config, groups, names);
  config.proxies = source;
  config["proxy-groups"] = groups;
  config["rule-providers"] = makeProviders();
  config.rules = buildRules();
  config.dns = makeDns(originalDns, false);
  config.hosts = makeHosts(config.hosts);
  config.ipv6 = !USER_CONFIG.disableIpv6;
  config["geodata-loader"] = "memconservative";
  config["find-process-mode"] = "strict";
  if (config.tun && typeof config.tun === "object") config.tun["strict-route"] = true;
  config.sniffer = { enable: true, "force-dns-mapping": true, "override-destination": true, "parse-pure-ip": true };
  return config;
}
