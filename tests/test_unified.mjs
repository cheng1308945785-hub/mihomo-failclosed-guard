import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";

const source = fs.readFileSync(new URL("../scripts/unified-mihomo.js", import.meta.url), "utf8");
const CORE = "🛡️ 核心账号", MAIN = "🚀 海外统一出口", OTHER = "🎯 手动自选节点";
const JP = "🇯🇵 日本出口", US = "🇺🇸 美国出口", SG = "🇸🇬 新加坡出口", HK = "🇭🇰 香港出口", TW = "🇹🇼 台湾出口";
const AUTO = {
  [JP]: "⚡ 日本自动选优", [US]: "⚡ 美国自动选优", [SG]: "⚡ 新加坡自动选优",
  [HK]: "⚡ 香港自动选优", [TW]: "⚡ 台湾自动选优",
};
const group = (cfg, name) => cfg["proxy-groups"].find(g => g.name === name);
const http = (name, port, extra = {}) => ({ name, type: "http", server: "node.example", port, ...extra });
const udp = (name, port) => http(name, port, {type: "socks5", udp: true});
const a = http("JP01", 8001), b = udp("JP_02", 8002), c = udp("东京 03", 8003);
const d = http("大阪 04", 8004), us = udp("USA01", 8005);
const cases = new Map();

// 在 Node 下也能防止重新引入 Boa 不兼容的空原型字典。
assert.ok(!/Object\.create\s*\(\s*null\s*\)/.test(source), "Use plain objects for Boa");

function build(proxies, fields = {}, options = {}) {
  const sandbox = {};
  vm.runInNewContext(source, sandbox, { filename: "unified-mihomo.js" });
  Object.assign(sandbox.USER_CONFIG, options);
  const input = { proxies, mode: "direct", rules: ["MATCH,DIRECT"], ...fields };
  const out = JSON.parse(JSON.stringify(sandbox.main(input, "test")));
  assert.equal(out.mode, "rule");
  assert.equal(out.rules.at(-1), "MATCH,REJECT");
  assert.deepEqual(out["proxy-providers"], {});
  assert.equal(out.ipv6,false);
  assert.equal(out.dns.ipv6,false);
  const names = new Set([...out.proxies, ...out["proxy-groups"]].map(p => p.name));
  assert.equal(names.size, out.proxies.length + out["proxy-groups"].length);
  if (group(out,MAIN)) {
    assert.equal(out["proxy-groups"][0].name, MAIN);
    assert.equal(group(out,MAIN).type, "select");
    assert.equal(group(out,OTHER).type, "select");
    assert.deepEqual(group(out,OTHER).proxies, out.proxies.map(p => p.name));
  }
  for (const g of out["proxy-groups"]) {
    assert.equal(g["empty-fallback"], "REJECT");
    assert.ok(g.proxies.length && !g.proxies.includes("DIRECT"));
    assert.ok(g.proxies.every(n => n === "REJECT" || names.has(n)), g.name);
    assert.ok(!g.use && !g["include-all"] && !g["include-all-providers"]);
  }
  // 所有代理规则都应紧跟完全相同的拒绝条件，避免继续匹配直连。
  for (const [i,rule] of out.rules.entries()) {
    for (const name of [CORE, MAIN]) {
      if (rule.includes("," + name)) assert.equal(out.rules[i+1],rule.replace(","+name,",REJECT"));
    }
  }
  if (!group(out,CORE)) assert.ok(!JSON.stringify(out).includes(CORE));
  return out;
}

// 自动池有顺序与数量上限；手选只要求全部列出、无重复，不依赖排序。
function checkRegion(cfg, name, manual, pool = []) {
  const selector = group(cfg,name);
  const auto = group(cfg,AUTO[name]);
  assert.equal(selector.type,"select");
  assert.ok(!selector.hidden);
  if (pool.length) {
    assert.equal(selector.proxies[0],AUTO[name]);
    assert.equal(auto.hidden,true);
    assert.deepEqual(auto.proxies,pool);
  } else {
    assert.equal(auto,undefined);
  }
  assert.deepEqual(selector.proxies.slice(pool.length ? 1 : 0).sort(),manual.slice().sort());
  return auto;
}

function lock(out) {
  assert.deepEqual(out.proxies, []);
  assert.deepEqual(out["rule-providers"], {});
  assert.equal(out["proxy-groups"].length, 1);
  const [g] = out["proxy-groups"];
  assert.deepEqual(g.proxies, ["REJECT"]);
  assert.ok(out.dns.nameserver.every(ns => ns.endsWith("#" + g.name)));
  assert.doesNotMatch(JSON.stringify(out), /dialer-proxy|missing-hop|rule-set:/);
  return out;
}

const normal = build([us,d,c,b,a], {
  "proxy-groups": [{name:"Old",type:"select",proxies:["DIRECT"]}],
  "rule-providers": {legacy:{}}, listeners: [{proxy:"DIRECT"}], tunnels: ["unused"],
  "sub-rules": {old:["MATCH,DIRECT"]}, dns: {"proxy-server-nameserver":["missing-hop"]},
});
cases.set("normal", normal);
assert.deepEqual(normal["proxy-groups"].filter(g => !g.hidden).map(g => g.name).sort(), [MAIN, JP, US, OTHER].sort());
assert.equal(group(normal,CORE), undefined);
assert.deepEqual(group(normal,MAIN).proxies, [JP,US,OTHER]);
assert.deepEqual(group(normal,OTHER).proxies, [a.name,b.name,us.name,c.name,d.name]);
assert.equal(normal.listeners, undefined);
assert.equal(normal["sub-rules"], undefined);
assert.equal(normal.tunnels, undefined);
assert.equal(normal["rule-providers"].legacy, undefined);
assert.equal(normal.tun, undefined);
assert.equal(build([a,b],{tun:{enable:true,"strict-route":false}}).tun["strict-route"], true);
assert.deepEqual(group(build([a,b]),OTHER).proxies, [a.name,b.name]);
checkRegion(normal,US,[us.name]);
const automatic = checkRegion(normal,JP,[a.name,b.name,c.name,d.name],[b.name,c.name,a.name,d.name]);
assert.equal(automatic.type,"url-test");
assert.equal(automatic.tolerance,80);
assert.equal(automatic.lazy,false);
assert.equal(automatic["expected-status"],"204");
assert.equal(automatic.interval,180);
assert.equal(automatic.timeout,3000);
assert.equal(automatic.url,"https://www.gstatic.com/generate_204");
assert.deepEqual(group(build([a,b,c,d,us]),AUTO[JP]),automatic);
const listed = build([a,b,c],{}, {jpNodePool:[c.name,a.name], allowAutoJpDiscovery:false});
checkRegion(listed,JP,[a.name,b.name,c.name],[c.name,a.name]);

// 六条线路全部参与测速，超过上限的线路仍可直接手选。
const seven = Array.from({length:7}, (_,i) => http("JP 0"+(i+1),8050+i));
const jpNames = seven.map(p => p.name);
const capped = build(seven);
checkRegion(capped,JP,jpNames,jpNames.slice(0,6));
cases.set("capped",capped);
checkRegion(build([a,b],{}, {maxFailoverNodes:1}),JP,[a.name,b.name]);
const tuned = build(seven.slice(0,6),{}, {urlTestTolerance:0,fallbackInterval:60,fallbackTimeout:2000});
const six = checkRegion(tuned,JP,jpNames.slice(0,6),jpNames.slice(0,6));
assert.equal(six.tolerance,0);
assert.equal(six.interval,60);
assert.equal(six.timeout,2000);
const ordered = build([a,b,c,d,us],{}, {autoSelectMode:"fallback"});
const fallback = checkRegion(ordered,JP,[a.name,b.name,c.name,d.name],automatic.proxies);
const {tolerance, ...probe} = automatic;
assert.deepEqual(fallback,{...probe,type:"fallback"});
cases.set("fallback",ordered);

// 默认所有需代理的新连接和海外 DNS 共用入口。
assert.deepEqual(normal.rules.slice(-2),["MATCH,"+MAIN,"MATCH,REJECT"]);
for (const key of ["DOMAIN-SUFFIX,google.com","DOMAIN-SUFFIX,chatgpt.com","DOMAIN-SUFFIX,qwen.ai",
  "RULE-SET,ai_domain","RULE-SET,google_domain","PROCESS-NAME,Antigravity.exe","PROCESS-NAME,com.android.chrome"]) {
  const i = normal.rules.indexOf(key + "," + MAIN);
  assert.ok(i >= 0 && i+1 < normal.rules.indexOf("RULE-SET,cn_domain,DIRECT"),key);
}
assert.ok(normal.rules.indexOf("RULE-SET,ai_domain,REJECT") < normal.rules.indexOf("RULE-SET,private_domain,DIRECT"));
assert.ok(normal.rules.includes("RULE-SET,google_ip,REJECT,no-resolve"));
assert.ok(normal.rules.includes("RULE-SET,telegram_ip,"+MAIN+",no-resolve"));
assert.ok(normal.rules.includes("RULE-SET,github_domain,"+MAIN));
assert.ok(normal.rules.includes("RULE-SET,youtube_domain,"+MAIN));
assert.ok(normal.rules.some(r => r.startsWith("AND,((PROCESS-NAME,chrome.exe),") && r.endsWith(MAIN)));
assert.ok(!normal.rules.some(r => /^(DOMAIN-KEYWORD,(stun|turn)|DST-PORT,(3478|5349|19302)),/.test(r)));
assert.ok(normal.rules.some(r => r.startsWith("AND,((NETWORK,UDP),(DST-PORT,443),") && r.endsWith(",REJECT")));
assert.ok(normal.dns.nameserver.every(ns => ns.endsWith("#"+MAIN)));
const policy = normal.dns["nameserver-policy"];
for (const k of ["+.google.com","+.qwen.ai","rule-set:ai_domain","rule-set:google_domain"]) {
  assert.ok(policy[k].every(v => v.endsWith("#"+MAIN)));
}
assert.doesNotMatch(normal.dns["fake-ip-filter"].join(" "),/google|ytimg|youtube/i);
assert.ok(normal.dns["fake-ip-filter"].includes("rule-set:private_domain"));
assert.ok(!JSON.stringify(normal).includes("missing-hop"));

// 各地区只在本地池内切换。默认地区在最前，其余组按需检测。
const american = [http("US 01",8100), us];
const taiwan = [http("台湾01",8401),udp("TW02",8402)];
const all = [a,b,c,...american,http("SG01",8201),udp("狮城02",8202),
  http("香港01",8301),http("HKG02",8302),...taiwan];
const five = build(all);
cases.set("five-regions",five);
assert.deepEqual(group(five,MAIN).proxies,[JP,US,SG,HK,TW,OTHER]);
assert.equal(group(five,OTHER).proxies.length, all.length);
assert.deepEqual(build(all.slice().reverse()),five);
for (const [name,pool] of [
  [JP,[b.name,c.name,a.name]], [US,[us.name,"US 01"]], [SG,["狮城02","SG01"]],
  [HK,["HKG02","香港01"]], [TW,["TW02","台湾01"]],
]) {
  const g=checkRegion(five,name,pool,pool);
  assert.equal(g.type,"url-test");
  assert.equal(g.tolerance,80);
  assert.equal(g.lazy,name!==JP);
  assert.equal(g.interval,180);
  assert.equal(g["expected-status"],"204");
}
assert.deepEqual(group(build(all,{}, {preferUDP:false}),AUTO[US]).proxies,["US 01",us.name]);
const useUS=build(all,{}, {defaultRegion:"US",maxFailoverNodes:2});
assert.deepEqual(group(useUS,MAIN).proxies,[US,JP,SG,HK,TW,OTHER]);
assert.equal(group(useUS,AUTO[US]).lazy,false);
assert.equal(checkRegion(useUS,JP,[a.name,b.name,c.name],[b.name,c.name]).lazy,true);
cases.set("us-default",useUS);
assert.deepEqual(group(build(all,{}, {minFailoverNodes:3}),MAIN).proxies,[JP,US,SG,HK,TW,OTHER]);
// 默认 minFailoverNodes=1：只有 1 个日本节点时安全放行；彻底 0 个或显式 minFailoverNodes=2 时锁死。
const oneJP=build([a,...american]);
checkRegion(oneJP,JP,[a.name]);
cases.set("one-primary",oneJP);
cases.set("primary-short",lock(build([a,...american],{},{minFailoverNodes:2})));
cases.set("primary-zero",lock(build([...american])));
lock(build(all,{}, {defaultRegion:"ZZ"}));
lock(build([a,b],{}, {minFailoverNodes:3}));
lock(build([a,b],{}, {minJpNodes:3}));
const single=build([a,b,taiwan[0],http("US-JP 01",8500)]);
assert.deepEqual(group(single,MAIN).proxies,[JP,TW,OTHER]);
assert.ok(group(single,OTHER).proxies.includes("US-JP 01") && group(single,OTHER).proxies.includes(taiwan[0].name) && group(single,OTHER).proxies.includes(a.name));
checkRegion(single,TW,[taiwan[0].name]);
checkRegion(single,JP,[a.name,b.name],[b.name,a.name]);
cases.set("sparse",single);
// 单入口中转同 server:port 不同 SNI 仍参与测速；完全相同的线路只在自动池去重。
const relayNodes = [
  { name: "🇯🇵 日本 01", type: "anytls", server: "relay.example", port: 443, sni: "c1.relay.example", udp: true },
  { name: "🇯🇵 日本 02", type: "anytls", server: "relay.example", port: 443, sni: "c2.relay.example", udp: true },
  { name: "🇯🇵 日本 03", type: "anytls", server: "relay.example", port: 443, sni: "c3.relay.example", udp: true },
];
const relayNames=relayNodes.map(p=>p.name);
checkRegion(build(relayNodes),JP,relayNames,relayNames);
const alias=build([a,b,taiwan[0],http("Taipei 02","8401",{server:"NODE.EXAMPLE."})]);
checkRegion(alias,TW,[taiwan[0].name,"Taipei 02"]);
assert.equal(group(alias,OTHER).proxies.length,4);
const customPool=build([a,b,http("Spare",8510),http("JP-US",8511),us],{},{
  jpNodePool:["JP-US",us.name,"Spare",a.name],allowAutoJpDiscovery:false,
});
checkRegion(customPool,JP,["Spare",a.name,b.name],["Spare",a.name]);
const customPattern=build([http("LabA",8520),http("LabB",8521),http("Lab-US",8522),http("US-JP",8523),us],{}, {autoRegionRegex:/Lab/g});
checkRegion(customPattern,JP,["LabA","LabB"],["LabA","LabB"]);
checkRegion(customPattern,US,[us.name]);

// 可选锁区独立于日常选择。指定地区无法成组时仅拒绝核心流量。
const split=build(all,{}, {lockCoreAccounts:true});
assert.deepEqual(group(split,CORE).proxies,[JP]);
assert.deepEqual(group(split,MAIN),group(five,MAIN));
assert.deepEqual(split,build(all,{}, {unifiedExit:false}));
for (const key of ["DOMAIN-SUFFIX,google.com","DOMAIN-SUFFIX,chatgpt.com","RULE-SET,ai_domain",
  "RULE-SET,google_domain","PROCESS-NAME,Antigravity.exe","PROCESS-NAME,com.android.chrome"]) {
  assert.ok(split.rules.includes(key+","+CORE));
}
assert.ok(split.rules.includes("RULE-SET,google_ip,"+CORE+",no-resolve"));
assert.ok(split.rules.some(r=>r.startsWith("AND,((PROCESS-NAME,chrome.exe),") && r.endsWith(CORE)));
assert.ok(split.rules.includes("RULE-SET,github_domain,"+MAIN));
assert.ok(split.rules.includes("RULE-SET,youtube_domain,"+MAIN));
assert.ok(split.dns.nameserver.every(ns=>ns.endsWith("#"+MAIN)));
for (const k of ["+.google.com","+.qwen.ai","rule-set:ai_domain","rule-set:google_domain"]) {
  assert.ok(split.dns["nameserver-policy"][k].every(v=>v.endsWith("#"+CORE)));
}
cases.set("core-locked",split);
const pinned=build(all,{}, {lockCoreAccounts:true,coreRegion:"SG"});
assert.deepEqual(group(pinned,CORE).proxies,[SG]);
assert.equal(group(pinned,AUTO[SG]).lazy,true);
cases.set("independent-core",pinned);
const oneCore=build([a,b,taiwan[0]],{}, {unifiedExit:false,coreRegion:"TW"});
assert.deepEqual(group(oneCore,CORE).proxies,[TW]);
checkRegion(oneCore,TW,[taiwan[0].name]);
cases.set("one-core",oneCore);
const missing=build([a,b],{}, {lockCoreAccounts:true,coreRegion:"TW"});
assert.deepEqual(group(missing,CORE).proxies,["REJECT"]);
assert.deepEqual(group(missing,MAIN).proxies,[JP,OTHER]);
assert.ok(missing.rules.includes("RULE-SET,ai_domain,"+CORE));
cases.set("missing-core",missing);

// 名称、出站类型、端点和端口准入。
const bad = ["direct","DIRECT","pass","reject","reject-drop","compatible","dns","rematch","unknown","",null]
  .map((type,i)=>http("JP bad"+i,9000+i,{type}));
for (const server of [""," ",null,"invalid host","bad:port","-host.example","localhost","bad..example","::","::1","999.999.999.999","http://node.example"]) {
  bad.push(http("JP bad"+bad.length,9001,{server}));
}
for (const port of [0,65536,-1,1.5,"2x","",true,null,undefined]) bad.push(http("JP bad"+bad.length,port));
for (const name of ["DIRECT","GLOBAL","REJECT","PASS-RULE","__proto__","constructor","prototype",
  "JP 剩余流量","套餐到期",MAIN,CORE,OTHER,JP,US,SG,HK,TW,...Object.values(AUTO)]) bad.push(http(name,9999));
const filtered=build([...bad,a,b]);
assert.deepEqual(filtered.proxies.map(p=>p.name),[a.name,b.name]);
cases.set("filtered",filtered);
cases.set("alias-direct",lock(build([a,{name:"JP other",type:"direct",udp:true}],{},{minFailoverNodes:2})));
cases.set("same-endpoint",lock(build([a,http("JP next","8001",{server:"NODE.EXAMPLE."})],{},{minFailoverNodes:2})));
checkRegion(build([a,b,udp("JP00",8001)]),JP,["JP00",a.name,b.name],["JP00",b.name]);
// RFC 3849 文档专用网段。压缩写法不能用来重复计数。
lock(build([{...a,server:"2001:db8::2"},{...b,server:"2001:db8:0:0:0:0:0:02",port:a.port}],{},{minFailoverNodes:2}));
cases.set("duplicate-name",lock(build([a,b,{...b,port:9999}],{},{minFailoverNodes:2})));
assert.ok(!group(build([a,b,http("US-JP 03",9001)]),JP).proxies.includes("US-JP 03"));
for (const [region,labels] of [["JP",["JP01","JP_02","东京","大阪","Japan05","東京"]],
  ["US",["US01","美西","美国","Los Angeles","SFO02"]],["SG",["SG01","新加坡","狮城","Singapore02"]],
  ["HK",["HK01","香港","HKG02","Hong Kong","🇭🇰 03"]],["TW",["TW01","台湾","臺灣","Taipei","台北","🇹🇼 02"]]]) {
  const cfg=build(labels.map((n,i)=>http(n,9100+i)),{}, {preferredRegion:region,maxAutoFailoverNodes:10});
  checkRegion(cfg,{JP,US,SG,HK,TW}[region],labels,labels.slice().sort());
  cases.set("region-"+region,cfg);
}
const custom = build([a,b], {mode:"global"}, {enableAdBlock:false,blockGoogleQuic:false,strictBrowserWebRtc:false,extraProxyProcesses:["forced.exe"]});
assert.equal(custom["rule-providers"].ads_domain,undefined);
assert.ok(!custom.rules.some(r=>/ads_domain|DST-PORT,3478|DST-PORT,443/.test(r)));
assert.ok(custom.rules.includes("PROCESS-NAME,forced.exe,"+MAIN));
assert.ok(custom.rules.includes("PROCESS-NAME,forced.exe,REJECT"));
const providers = {"proxy-providers":{demo:{type:"inline",payload:[a,b,c]}}};
const providerOnly=lock(build([],providers));
assert.match(providerOnly["proxy-groups"][0].name,/proxy-providers/);
cases.set("provider-only",providerOnly);
cases.set("mixed-profile",build([a,b],providers));
cases.set("empty",lock(build([])));

// 节点本身也能作为 dialer。嵌套组不保留 DIRECT、动态扩展或绕过规则的入口。
const hop=http("Transit", 9200);
const via = (p,ref) => ({...p,"dialer-proxy":ref});
// 普通对象的原型成员不能被误认为节点；同名的真实节点和组仍可正确解析。
for (const missingName of ["toString","hasOwnProperty","__proto__"]) lock(build([via(a,missingName)]));
const ownNames=build([via(a,"hasOwnProperty"),http("toString",9201)],{
  "proxy-groups":[{name:"hasOwnProperty",type:"select",proxies:["toString","valueOf"]}],
});
assert.deepEqual(group(ownNames,"hasOwnProperty").proxies,["toString"]);
assert.deepEqual(group(ownNames,OTHER).proxies,[a.name,"toString"]);
lock(build([http("Spare",9202)],{}, {jpNodePool:["toString"],allowAutoJpDiscovery:false}));
const chain = {"proxy-groups":[
  {name:"Outer",type:"select",proxies:["Inner","DIRECT"],"include-all":true},
  {name:"Inner",type:"fallback",proxies:["DIRECT",hop.name],use:["missing-hop"]},
]};
const nested=build([via(a,"Outer"),b,hop],chain);
assert.deepEqual(group(nested,"Inner").proxies,[hop.name]);
assert.equal(group(nested,"Inner").lazy,true);
assert.deepEqual(group(nested,"Outer").proxies,["Inner"]);
assert.ok(group(nested,"Outer").hidden && group(nested,"Inner").hidden);
assert.equal(nested.proxies.find(p=>p.name===a.name)["dialer-proxy"],"Outer");
cases.set("nested",nested);
const directHop=build([via(a,hop.name),b,hop]);
assert.equal(directHop.proxies.find(p=>p.name===a.name)["dialer-proxy"],hop.name);
cases.set("node-hop",directHop);
cases.set("missing-hop",lock(build([via(a,"missing-hop"),b],{},{minFailoverNodes:2})));
cases.set("node-cycle",lock(build([via(a,b.name),via(b,a.name)])));
cases.set("group-cycle",lock(build([via(a,"Outer"),b],{"proxy-groups":[
  {name:"Outer",type:"select",proxies:["Inner"]},{name:"Inner",type:"select",proxies:["Outer"]}]},{minFailoverNodes:2})));
cases.set("unsafe-chain",lock(build([via(a,"Outer"),b],chain,{minFailoverNodes:2})));
cases.set("lockdown",lock(build([via(a,"Outer"),hop],{
  ...chain, ...providers, tun:{enable:true,"route-address-set":["missing-hop"]},
  dns:{"proxy-server-nameserver":["missing-hop"]}, listeners:[{proxy:"missing-hop"}],
  "sub-rules":{old:["MATCH,missing-hop"]}, "rule-providers":{old:{}}, profile:{"store-selected":true},
},{minFailoverNodes:2})));
console.log("v2.4 JS regression checks passed.");

// 可选的真实内核校验。所有节点均为保留的示例域名，不读取用户配置。
const coreFlag = process.argv.indexOf("--core");
if (coreFlag !== -1) {
  const core=process.argv[coreFlag+1];
  assert.ok(core && fs.existsSync(core),"--core requires an executable path");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"guard-check-"));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^CLASH_/i.test(k)));
  try {
    for (const [label,cfg] of cases) {
      const file = path.join(dir,label+".json");
      fs.writeFileSync(file,JSON.stringify(cfg));
      const result=spawnSync(path.resolve(core),["-t","-d",dir,"-f",file],{env,cwd:dir,encoding:"utf8",windowsHide:true,timeout:15000});
      if(result.error) throw result.error;
      assert.equal(result.status,0,label+" "+result.stdout+" "+result.stderr);
      console.log("PASS",label);
    }
  } finally {
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
  console.log(cases.size+" real Mihomo configuration checks passed.");
}
