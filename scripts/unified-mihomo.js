/* Mihomo Fail-Closed Guard v2.4 · Windows / Android 共用全局覆写
 * 在「🚀 海外统一出口」选地区，在地区内选「⚡ 自动选优」或直接固定一条线路。
 * 优先独立入口，同时兼容单入口中转机场（同 server:port 不同 SNI/path）；0 可用节点时自动锁死拒绝直连。
 */
var REGION_PATTERNS = {
  JP: /日本|东京|東京|大阪|埼玉|福冈|福岡|名古屋|札幌|横滨|沪日|深日|🇯🇵|(?:^|[^a-z])(?:jp|jpn|japan|tokyo|osaka|nrt|kix|tyo|fukuoka|nagoya)(?![a-z])/i,
  US: /美国|美國|美西|美东|美東|洛杉矶|洛杉磯|西雅图|纽约|紐約|硅谷|圣何塞|旧金山|🇺🇸|(?:^|[^a-z])(?:us|usa|united[ _-]*states|los[ _-]*angeles|new[ _-]*york|seattle|lax|sfo|sjc|nyc)(?![a-z])/i,
  SG: /新加坡|狮城|獅城|新国|新國|🇸🇬|(?:^|[^a-z])(?:sg|sgp|singapore)(?![a-z])/i,
  HK: /香港|港岛|港島|九龙|九龍|深港|沪港|🇭🇰|(?:^|[^a-z])(?:hk|hkg|hong[ _-]*kong|kowloon)(?![a-z])/i,
  TW: /台湾|台灣|臺灣|台北|臺北|台中|臺中|高雄|新北|🇹🇼|(?:^|[^a-z])(?:tw|twn|tpe|taiwan|taipei|kaohsiung)(?![a-z])/i,
};
var REGION_NAMES = {
  JP: "🇯🇵 日本出口", US: "🇺🇸 美国出口", SG: "🇸🇬 新加坡出口",
  HK: "🇭🇰 香港出口", TW: "🇹🇼 台湾出口",
};
var AUTO_NAMES = {
  JP: "⚡ 日本自动选优", US: "⚡ 美国自动选优", SG: "⚡ 新加坡自动选优",
  HK: "⚡ 香港自动选优", TW: "⚡ 台湾自动选优",
};
var REGIONS = Object.keys(REGION_NAMES);

var USER_CONFIG = {
  // 1. 第一次加载时首选地区。可选 JP / US / SG / HK / TW。
  defaultRegion: "JP",

  // 2. 默认所有代理规则共用一个入口。打开 lockCoreAccounts 即可固定 Google / AI 等核心流量。
  unifiedExit: true,
  lockCoreAccounts: false,
  coreRegion: "JP",

  // 3. 默认地区候选数低于下限时锁死。各地区有 2 个候选才启用自动组，手选不限数量。
  minFailoverNodes: 1,
  maxFailoverNodes: 6,
  autoSelectMode: "url-test",  // 按延迟选优；改为 "fallback" 则按固定顺序选首个健康节点
  urlTestTolerance: 80,        // 毫秒，仅 url-test 生效，减少因小幅波动而切换
  preferUDP: true,

  // 4. 可选的默认地区白名单，顺序优先。保留旧字段名，按当前默认地区生效。
  jpNodePool: [],
  allowAutoJpDiscovery: true,   // false 时仅白名单进入默认地区自动池，仍可手选其他地区内节点
  autoRegionRegex: null,       // 自定义默认地区匹配；跨地区歧义名称仍留给手选

  // 5. 功能开关
  enableAdBlock: true,         // 开启 MetaCubeX 官方去广告 (.mrs)
  disableIpv6: true,           // 关闭 IPv6，防止国内宽带/5G 原生 IPv6 旁路直连泄漏
  blockGoogleQuic: true,       // 阻断 Google UDP/443 (QUIC)，防止浏览器绕过代理
  strictBrowserWebRtc: true,   // 仅对浏览器锁定 WebRTC/STUN，不误伤国内远控/语音/会议/国服游戏

  // 6. MetaCubeX 官方 .mrs 规则集镜像源（支持替换为其他 jsDelivr / GitHub 镜像）
  mrsMirrorBase: "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo",

  // 7. 经确认可在国内直连拉取的机场订阅域名（可选；国内被墙的订阅域名请勿填入此处，走代理更新即可）
  directSubDomains: [
    // "sub.example.com",
  ],

  // 8. 需要锁定 WebRTC/STUN 的桌面浏览器进程名
  browserProcesses: [
    "chrome.exe",
    "msedge.exe",
    "brave.exe",
    "firefox.exe",
  ],

  // 9. 强制走代理出口的桌面进程名（按需增删）
  extraProxyProcesses: [
    "Antigravity.exe",
    "language_server.exe",
  ],

  // 10. 强制直连的桌面进程名（正常远控/语音/国服游戏已原生直连，此处仅作应急扩展）
  extraDirectProcesses: [],

  // 11. Android 端强制走代理的 Google 核心包名（Windows 端会自动忽略，跨端安全共用）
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

  // 12. 两种自动模式共用的健康检查参数
  fallbackUrl: "https://www.gstatic.com/generate_204",
  fallbackInterval: 180,
  fallbackTimeout: 3000,
};

var CORE_GROUP = "🛡️ 核心账号";
var MAIN_GROUP = "🚀 海外统一出口";
var LOCKDOWN_GROUP = "🔒 默认地区可用节点不足";
var PROVIDER_LOCK = "🔒 需要内联 proxies，无法展开 proxy-providers";
var OTHER_GROUP = "🎯 手动自选节点";

var PRIVATE_RULES = [
  "DOMAIN-SUFFIX,local,DIRECT",
  "DOMAIN-SUFFIX,localhost,DIRECT",
  "IP-CIDR,10.0.0.0/8,DIRECT,no-resolve",
  "IP-CIDR,172.16.0.0/12,DIRECT,no-resolve",
  "IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",
  "IP-CIDR,100.64.0.0/10,DIRECT,no-resolve",
  "IP-CIDR,127.0.0.0/8,DIRECT,no-resolve",
];

function has(list, value) {
  return list.indexOf(value) >= 0;
}

function owns(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function validProxyName(name) {
  if (typeof name !== "string" || !name.trim() || name !== name.trim() || /[\x00-\x1f]/.test(name)) return false;
  if (/^(DIRECT|REJECT|REJECT-DROP|PASS|PASS-RULE|COMPATIBLE|GLOBAL|DNS|RE-MATCH|REMATCH|__proto__|constructor|prototype)$/i.test(name)) return false;
  if (has([CORE_GROUP, MAIN_GROUP, OTHER_GROUP, LOCKDOWN_GROUP, PROVIDER_LOCK], name)) return false;
  if (REGIONS.some(function (r) { return REGION_NAMES[r] === name || AUTO_NAMES[r] === name; })) return false;
  return !/(剩余流量|套餐到期|官网|防失联|大量节点|通知|公告|手动更新|重置|续费|测试节点|维护)/i.test(name);
}

function copyObject(value) {
  var out = {};
  if (!value || typeof value !== "object") return out;
  Object.keys(value).forEach(function (key) { if (key !== "__proto__") out[key] = value[key]; });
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

var CORE_DOMAINS = [
  "google.com", "googleapis.com", "googleapis.cn", "gstatic.com", "googleusercontent.com",
  "openai.com", "chatgpt.com", "oaistatic.com", "oaiusercontent.com", "anthropic.com", "claude.ai",
  // 这些域名同时出现在 AI 和 CN 集合。冷启动时也优先保护。
  "kimi.ai", "lovart.ai", "minimax.io", "moonshot.ai", "qoder.com", "qwen.ai", "qwenlm.ai",
];

function buildRules(coreTarget) {
  var rules = [];
  // Mihomo 会跳过不支持 UDP 的出口。紧邻的同条件拒绝必须排在所有后续直连规则之前。
  function protect(match, group, flags) {
    rules.push(match + "," + group + (flags || ""), match + ",REJECT" + (flags || ""));
  }
  PRIVATE_RULES.forEach(function (r) { rules.push(r); });
  if (USER_CONFIG.enableAdBlock) rules.push("RULE-SET,ads_domain,REJECT");
  rules.push("DST-PORT,853,REJECT");
  if (USER_CONFIG.blockGoogleQuic) {
    rules.push("AND,((NETWORK,UDP),(DST-PORT,443),(OR,((DOMAIN-SUFFIX,google.com),(DOMAIN-SUFFIX,googleapis.com),(DOMAIN-SUFFIX,gstatic.com),(DOMAIN-SUFFIX,youtube.com),(DOMAIN-SUFFIX,ytimg.com),(RULE-SET,google_domain)))),REJECT");
  }
  USER_CONFIG.extraProxyProcesses.concat(USER_CONFIG.androidGooglePackages).forEach(function (p) {
    protect("PROCESS-NAME," + p, coreTarget);
  });
  if (USER_CONFIG.strictBrowserWebRtc) USER_CONFIG.browserProcesses.forEach(function (p) {
    protect("AND,((PROCESS-NAME," + p + "),(OR,((DST-PORT,3478),(DST-PORT,5349),(DST-PORT,19302),(DOMAIN-KEYWORD,stun),(DOMAIN-KEYWORD,turn))))", coreTarget);
  });
  CORE_DOMAINS.forEach(function (d) { protect("DOMAIN-SUFFIX," + d, coreTarget); });
  protect("RULE-SET,ai_domain", coreTarget);
  // YouTube 网页随日常出口切换；已命中强制进程规则的应用优先使用对应出口。
  ["youtube.com", "ytimg.com"].forEach(function (d) { protect("DOMAIN-SUFFIX," + d, MAIN_GROUP); });
  protect("RULE-SET,youtube_domain", MAIN_GROUP);
  protect("RULE-SET,google_domain", coreTarget);
  protect("RULE-SET,google_ip", coreTarget, ",no-resolve");
  USER_CONFIG.directSubDomains.forEach(function (d) { rules.push("DOMAIN," + d + ",DIRECT"); });
  USER_CONFIG.extraDirectProcesses.forEach(function (p) { rules.push("PROCESS-NAME," + p + ",DIRECT"); });
  ["github.com", "telegram.org"].forEach(function (d) { protect("DOMAIN-SUFFIX," + d, MAIN_GROUP); });
  protect("RULE-SET,github_domain", MAIN_GROUP);
  protect("RULE-SET,telegram_domain", MAIN_GROUP);
  protect("RULE-SET,telegram_ip", MAIN_GROUP, ",no-resolve");
  // 远程私有域名表也可能和保护列表重叠，不能让它抢在核心规则之前。
  rules.push("RULE-SET,private_domain,DIRECT", "RULE-SET,private_ip,DIRECT,no-resolve");
  ["apple_cn_domain", "microsoft_cn_domain", "games_cn_domain"].forEach(function (p) { rules.push("RULE-SET," + p + ",DIRECT"); });
  ["steamcontent", "steamcloud", "steamcdn", "steamstatic"].forEach(function (k) { rules.push("DOMAIN-KEYWORD," + k + ",DIRECT"); });
  rules.push("RULE-SET,cn_domain,DIRECT", "RULE-SET,cn_ip,DIRECT,no-resolve");
  protect("MATCH", MAIN_GROUP);
  return rules;
}

function sanitizeProxyDns(list) {
  if (!Array.isArray(list) || !list.length) return null;
  var out = [], seen = {};
  list.forEach(function (item) {
    if (typeof item !== "string") return;
    var s = item.trim();
    if (!s || /[\s\x00-\x1f]/.test(s)) return;
    var hash = s.indexOf("#");
    var base = hash >= 0 ? s.slice(0, hash) : s;
    var isUrl = /^(https|tls|quic|tcp|udp):\/\/[a-z0-9.-]+(?::\d{1,5})?(?:\/[^\s#]*)?$/i.test(base);
    var isIp = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?::\d{1,5})?$/.test(base);
    if (!isUrl && !isIp) return;
    // 只允许解析节点域名走 DIRECT，绝不允许订阅塞入任意代理组或非法后缀。
    var normalized = base + "#DIRECT";
    if (!owns(seen, normalized)) { seen[normalized] = true; out.push(normalized); }
  });
  return out.length ? out : null;
}

function makeDns(lockName, coreTarget, upstreamProxyDns) {
  var direct = ["https://dns.alidns.com/dns-query#DIRECT", "https://doh.pub/dns-query#DIRECT"];
  var proxyDns = (!lockName && sanitizeProxyDns(upstreamProxyDns)) || direct;
  function through(group) {
    return ["https://cloudflare-dns.com/dns-query#" + group, "https://dns.google/dns-query#" + group];
  }
  var nameservers = through(lockName || MAIN_GROUP);
  var policy = {};
  if (!lockName) {
    var core = through(coreTarget);
    CORE_DOMAINS.forEach(function (d) { policy["+." + d] = core; });
    policy["rule-set:ai_domain"] = core;
    policy["rule-set:youtube_domain"] = nameservers;
    policy["rule-set:google_domain"] = core;
    policy["rule-set:github_domain,telegram_domain"] = nameservers;
    policy["rule-set:private_domain,cn_domain,apple_cn_domain,microsoft_cn_domain,games_cn_domain"] = direct;
  }
  USER_CONFIG.directSubDomains.forEach(function (d) { policy[d] = direct; });
  return {
    enable: true, "enhanced-mode": "fake-ip", "fake-ip-range": "198.18.0.1/16",
    "respect-rules": true, ipv6: !USER_CONFIG.disableIpv6, "use-hosts": true,
    "use-system-hosts": false, "cache-algorithm": "arc",
    "proxy-server-nameserver": proxyDns, "direct-nameserver": direct,
    nameserver: nameservers, "default-nameserver": ["223.5.5.5", "119.29.29.29"], "nameserver-policy": policy,
    "fake-ip-filter": [
      "*.lan", "*.local", "*.localhost", "localhost",
      "time.*.com", "ntp.*.com", "+.pool.ntp.org", "+.msftconnecttest.com", "+.msftncsi.com", "+.apple.com",
      "*.xboxlive.com", "*.playstation.net", "*.nintendo.net", "*.qq.com", "*.music.163.com",
    ].concat(lockName ? [] : ["rule-set:private_domain"]),
  };
}

// 只接受明确支持 server + port 的远程协议，拒绝 direct、dns、rematch 等特殊出站。
function validServer(s) {
  if (typeof s !== "string" || !s || s.length > 253 || /^(localhost|.*\.localhost)$/i.test(s)) return false;
  if (s.indexOf(":") >= 0) {
    if (!/^[\da-f:]+$/i.test(s) || /:::|::.*::|^:[^:]|[^:]:$/.test(s)) return false;
    var parts = s.split(":").filter(Boolean);
    if (parts.some(function (v) { return v.length > 4; })) return false;
    if (s.indexOf("::") < 0 ? parts.length !== 8 : parts.length >= 8) return false;
    return !/^[:0]*1?$/.test(s);
  }
  if (/^[\d.]+$/.test(s)) {
    var octets = s.split(".");
    return octets.length === 4 && octets[0] !== "0" && octets[0] !== "127" && Number(octets[0]) < 224 &&
      octets.every(function (n) { return /^(0|[1-9]\d{0,2})$/.test(n) && Number(n) <= 255; });
  }
  return s.split(".").every(function (label) {
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label);
  });
}

function cleanProxy(p) {
  if (!p || !validProxyName(p.name) || typeof p.type !== "string" || typeof p.server !== "string") return null;
  if (!/^(ss|ssr|socks5|http|vmess|vless|snell|trojan|hysteria2?|wireguard|tuic|shadowquic|gost-relay|ssh|mieru|anytls|sudoku|masque|trusttunnel|openvpn)$/.test(p.type)) return null;
  if (p.server !== p.server.trim()) return null;
  var host = p.server.toLowerCase().replace(/\.$/, "");
  if (!validServer(host)) return null;
  if (host.indexOf(":") >= 0) {
    // 相同 IPv6 地址的压缩写法和完整写法须计为同一端点。
    var halves = host.split("::");
    var left = halves[0] ? halves[0].split(":") : [];
    var right = halves[1] ? halves[1].split(":") : [];
    while (left.length + right.length < 8) left.push("0");
    host = left.concat(right).map(function (v) { return parseInt(v, 16).toString(16); }).join(":");
  }
  if ((typeof p.port !== "number" && typeof p.port !== "string") || !/^\d{1,5}$/.test(String(p.port))) return null;
  var port = Number(p.port);
  if (port < 1 || port > 65535) return null;
  var node = copyObject(p);
  node.server = host;
  node.port = port;
  return node;
}

function prefersUdp(p) {
  if (/^(http|ssh)$/.test(p.type)) return false;
  return p.udp === true || /^(hysteria2?|tuic|shadowquic|sudoku|openvpn)$/.test(p.type);
}

// 节点和组共用一个名字空间。循环、缺失或只剩 DIRECT 的前置链不能直接删掉前置后继续使用。
function cleanGraph(source, upstream) {
  var nodes = {}, groups = {}, counts = {};
  source.concat(upstream).forEach(function (item) {
    if (!item || typeof item.name !== "string" || item.name === "__proto__") return;
    counts[item.name] = owns(counts, item.name) ? counts[item.name] + 1 : 1;
  });
  source.forEach(function (p) {
    var node = cleanProxy(p);
    if (node && counts[node.name] === 1) nodes[node.name] = node;
  });
  upstream.forEach(function (g) {
    if (g && validProxyName(g.name) && counts[g.name] === 1 &&
        /^(select|url-test|fallback|load-balance)$/.test(g.type) && Array.isArray(g.proxies)) groups[g.name] = g;
  });
  var state = {}, kept = [];
  function visit(name, depth) {
    if (typeof name !== "string" || depth > 32) return false;
    if (owns(state, name)) return state[name] === "ok";
    var node = owns(nodes, name) ? nodes[name] : null;
    var group = owns(groups, name) ? groups[name] : null;
    if (!node && !group) return false;
    state[name] = "checking";
    if (node) {
      if (node["dialer-proxy"] !== undefined && !visit(node["dialer-proxy"], depth + 1)) return false;
    } else {
      var refs = group.proxies.filter(function (n) { return visit(n, depth + 1); });
      if (!refs.length) return false;
      // 重建依赖组，避免 use、include-all 或未审查的默认选项重新引入出站。
      var safe = { name: name, type: group.type, hidden: true, proxies: refs, "empty-fallback": "REJECT" };
      if (safe.type !== "select") setProbe(safe, true);
      kept.push(safe);
    }
    state[name] = "ok";
    return true;
  }
  var valid = Object.keys(nodes).sort().filter(function (n) { return visit(n, 0); });
  return { nodes: valid.map(function (n) { return nodes[n]; }), groups: kept };
}

// 每个节点最多归入一个自动池。无法判断的名字不猜，留在手选列表。
function regionOf(name, primary) {
  var matches = REGIONS.filter(function (code) { return REGION_PATTERNS[code].test(name); });
  // 空字符串表示没有标签（可显式指定），null 表示多个地区冲突。
  if (matches.length > 1) return null;
  var detected = matches[0] || "";
  var custom = USER_CONFIG.autoRegionRegex;
  if (!custom) return detected;
  custom.lastIndex = 0;
  if (custom.test(name)) return detected && detected !== primary ? null : primary;
  return detected === primary ? "" : detected;
}

function routeIdentity(node) {
  var hostKey = node.server + ":" + node.port;
  var sni = typeof node.sni === "string" ? node.sni.trim().toLowerCase()
    : (typeof node.servername === "string" ? node.servername.trim().toLowerCase() : "");
  var wsPath = node["ws-opts"] && typeof node["ws-opts"].path === "string" ? node["ws-opts"].path.trim() : "";
  var grpcSvc = node["grpc-opts"] && typeof node["grpc-opts"]["grpc-service-name"] === "string"
    ? node["grpc-opts"]["grpc-service-name"].trim() : "";
  return { hostKey: hostKey, routeKey: hostKey + "|" + sni + "|" + wsPath + "|" + grpcSvc };
}

function regionalGroups(nodes, primary) {
  if (!has(REGIONS, primary)) return null;
  var min = USER_CONFIG.minJpNodes || USER_CONFIG.minFailoverNodes;
  var max = USER_CONFIG.maxAutoFailoverNodes || USER_CONFIG.maxFailoverNodes;
  if (!(min >= 1 && min % 1 === 0 && max >= min && max % 1 === 0)) return null;
  var order = [primary].concat(REGIONS.filter(function (r) { return r !== primary; }));
  var pools = {}, byName = {};
  order.forEach(function (r) {
    pools[r] = { manual: [], names: [], seenHost: {}, seenRoute: {}, sameHostCandidates: [] };
  });
  function add(r, node, allowSameHost) {
    var pool = pools[r], id = routeIdentity(node);
    if (pool.names.length >= max || owns(pool.seenRoute, id.routeKey)) return;
    if (owns(pool.seenHost, id.hostKey)) {
      if (!allowSameHost) { pool.sameHostCandidates.push(node); return; }
    } else {
      pool.seenHost[id.hostKey] = true;
    }
    pool.seenRoute[id.routeKey] = true;
    pool.names.push(node.name);
  }
  // 第一阶段：优先不同物理入口 (server:port) 与支持 UDP 的节点；白名单顺序始终优先。
  if (USER_CONFIG.jpNodePool.length) nodes.forEach(function (p) { byName[p.name] = p; });
  USER_CONFIG.jpNodePool.forEach(function (n) {
    if (typeof n !== "string" || !owns(byName, n)) return;
    var node = byName[n];
    var detected = regionOf(n, primary);
    if (detected !== "" && detected !== primary) return;
    // 白名单可指定无地区标签的节点；有标签的统一在下方加入手选列表。
    if (detected === "") pools[primary].manual.push(n);
    add(primary, node, false);
    delete byName[n];
  });
  var deferred = [];
  nodes.forEach(function (p) {
    var r = regionOf(p.name, primary);
    if (!r) return;
    pools[r].manual.push(p.name);
    if (r === primary && !USER_CONFIG.allowAutoJpDiscovery) return;
    if (USER_CONFIG.preferUDP && !prefersUdp(p)) deferred.push([r, p]);
    else add(r, p, false);
  });
  deferred.forEach(function (item) { add(item[0], item[1], false); });
  // 第二阶段：若不同入口未满上限（例如单入口中转机场靠 SNI 区分落地），补充同入口不同路由标识的落地节点。
  order.forEach(function (r) {
    pools[r].sameHostCandidates.forEach(function (node) { add(r, node, true); });
  });
  if (pools[primary].names.length < min) return null;

  var groups = [], choices = [], automatic = [];
  var mode = USER_CONFIG.autoSelectMode === "fallback" ? "fallback" : "url-test";
  order.forEach(function (r) {
    var names = pools[r].names, manual = pools[r].manual;
    if (!manual.length) return;
    if (names.length >= 2) {
      var auto = {
        name: AUTO_NAMES[r], type: mode, hidden: true,
        "empty-fallback": "REJECT", proxies: names,
      };
      if (mode === "url-test") auto.tolerance = USER_CONFIG.urlTestTolerance;
      automatic.push(setProbe(auto, r !== primary));
      manual.unshift(auto.name);
    } else if (names.length === 1 && manual[0] !== names[0]) {
      // 仅一个候选时直接首选它，仍保留同地区的别名及其他手选节点。
      manual.splice(manual.indexOf(names[0]), 1);
      manual.unshift(names[0]);
    }
    choices.push(REGION_NAMES[r]);
    groups.push(select(REGION_NAMES[r], manual));
  });
  // 「🎯 手动自选节点」保留全部合法海外节点（含日本等所有地区），让用户随时可手动指定任意单条线路。
  var allManual = nodes.map(function (p) { return p.name; });
  if (allManual.length) {
    choices.push(OTHER_GROUP);
    groups.push(select(OTHER_GROUP, allManual));
  }
  // 锁区优先于统一模式。锁定地区不可用时，只封锁核心账号，严禁回落到日常选择器。
  var separate = USER_CONFIG.lockCoreAccounts || !USER_CONFIG.unifiedExit;
  if (separate) {
    var target = owns(REGION_NAMES, USER_CONFIG.coreRegion) ? REGION_NAMES[USER_CONFIG.coreRegion] : null;
    groups.unshift(select(CORE_GROUP, [has(choices, target) ? target : "REJECT"]));
  }
  groups.unshift(select(MAIN_GROUP, choices));
  return { groups: groups.concat(automatic), coreTarget: separate ? CORE_GROUP : MAIN_GROUP };
}

function setProbe(group, lazy) {
  group.url = USER_CONFIG.fallbackUrl;
  group["expected-status"] = "204";
  group.interval = USER_CONFIG.fallbackInterval;
  group.timeout = USER_CONFIG.fallbackTimeout;
  // lazy 只跳过近期未使用组的周期检测，内核启动时仍可能探测一次。
  group.lazy = lazy;
  return group;
}

function select(name, proxies) {
  return { name: name, type: "select", "empty-fallback": "REJECT", proxies: proxies };
}

function main(config, profileName) {
  if (!config || typeof config !== "object" || Array.isArray(config)) config = {};
  var source = Array.isArray(config.proxies) ? config.proxies : [];
  var upstream = Array.isArray(config["proxy-groups"]) ? config["proxy-groups"] : [];
  var hasProviders = config["proxy-providers"] && Object.keys(config["proxy-providers"]).length;
  var graph = cleanGraph(source, upstream);
  var routing = regionalGroups(graph.nodes, USER_CONFIG.preferredRegion || USER_CONFIG.defaultRegion);
  var locked = !routing;
  var lockName = hasProviders ? PROVIDER_LOCK : LOCKDOWN_GROUP;
  // 不保留订阅的指定出站、监听器或旧子规则。锁死态从干净对象开始。
  var out = {};
  ["port", "socks-port", "mixed-port", "redir-port", "tproxy-port"].forEach(function (k) {
    if (typeof config[k] === "number" && config[k] >= 0 && config[k] <= 65535 && config[k] % 1 === 0) out[k] = config[k];
  });
  if (!locked) {
    ["allow-lan", "bind-address", "authentication", "log-level", "unified-delay", "tcp-concurrent", "profile"].forEach(function (k) {
      if (config[k] !== undefined) out[k] = config[k];
    });
  }
  if (config.tun && typeof config.tun === "object" && !Array.isArray(config.tun)) {
    out.tun = locked ? { enable: config.tun.enable === true } : copyObject(config.tun);
    // 旧的路由规则集已被替换，不再引用它们。
    delete out.tun["route-address-set"];
    delete out.tun["route-exclude-address-set"];
    out.tun["strict-route"] = true;
  }
  out.mode = "rule";
  out.proxies = locked ? [] : graph.nodes;
  out["proxy-providers"] = {};
  out["rule-providers"] = locked ? {} : makeProviders();
  if (locked) {
    out["proxy-groups"] = [select(lockName, ["REJECT"])];
    out.rules = USER_CONFIG.directSubDomains.map(function (d) { return "DOMAIN," + d + ",DIRECT"; })
      .concat(PRIVATE_RULES, ["MATCH,REJECT"]);
  } else {
    out["proxy-groups"] = routing.groups.concat(graph.groups);
    out.rules = buildRules(routing.coreTarget);
  }
  var upstreamProxyDns = config.dns && typeof config.dns === "object" ? config.dns["proxy-server-nameserver"] : null;
  out.dns = makeDns(locked ? lockName : null, routing && routing.coreTarget, upstreamProxyDns);
  out.ipv6 = !USER_CONFIG.disableIpv6;
  out["geodata-loader"] = "memconservative";
  out["find-process-mode"] = "strict";
  out.sniffer = { enable: true, "force-dns-mapping": true, "override-destination": true, "parse-pure-ip": true };
  return out;
}
