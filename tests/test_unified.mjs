import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const source = fs.readFileSync(path.resolve(import.meta.dirname, "../scripts/unified-mihomo.js"), "utf8");
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(source, sandbox, { filename: "unified-mihomo.js" });
assert.equal(typeof sandbox.main, "function");
const main = (input) => JSON.parse(JSON.stringify(sandbox.main(input, "test")));

const jpNodes = ["🇯🇵 日本 01", "🇯🇵 日本 02", "🇯🇵 日本 03", "🇯🇵 日本 04"];
const proxies = [...jpNodes, "🇺🇸 美国 01", "🇭🇰 香港 01", "剩余流量：100 GB", "套餐到期：2027-01-01"].map((name) => ({ name, type: "trojan" }));

// 1. Auto-discovery caps failover pool, filters junk nodes, removes airport bundled rules, zero DIRECT
{
  const out = main({
    proxies,
    "proxy-groups": [{ name: "OldGroup", type: "select", proxies: ["DIRECT"] }],
    "rule-providers": { legacy: { type: "http" } },
    rules: ["DST-PORT,3478,OldGroup", "DOMAIN-KEYWORD,stun,OldGroup", "MATCH,DIRECT"],
    dns: { "proxy-server-nameserver": ["https://custom-doh.example/dns-query"] },
  });
  assert.deepEqual(out["proxy-groups"][1].proxies, ["🇯🇵 日本 01", "🇯🇵 日本 02", "🇯🇵 日本 03"]);
  assert.equal(out["proxy-groups"][1].type, "fallback");
  assert.equal(out["rule-providers"].legacy, undefined);
  assert.ok(out["proxy-groups"].every((g) => !g.proxies.includes("DIRECT") && g["empty-fallback"] === "REJECT"));
  assert.ok(out["proxy-groups"][2].proxies.includes("🇺🇸 美国 01"));
  assert.ok(!out["proxy-groups"][2].proxies.some((n) => n.includes("剩余流量") || n.includes("套餐到期")));
  assert.deepEqual(out.dns["proxy-server-nameserver"], ["https://custom-doh.example/dns-query"]);
  assert.ok(out.dns.nameserver.every((ns) => ns.endsWith("#🚀 出口选择")));
  assert.ok("cloudflare-dns.com" in out.hosts && !("hosts" in out.dns));
  assert.equal(out.rules[out.rules.length - 1], "MATCH,🚀 出口选择");
}

// 2. Insufficient target-region nodes -> valid REJECT lockdown config + lockdown DNS
{
  const out = main({ proxies: [{ name: "🇯🇵 日本 01", type: "ss" }, { name: "🇺🇸 美国 01", type: "ss" }], rules: ["MATCH,DIRECT"] });
  assert.equal(out.rules[out.rules.length - 1], "MATCH,REJECT");
  assert.deepEqual(out["proxy-groups"], [{ name: "🚀 出口选择 (🔒已锁死-可用节点不足)", type: "select", "empty-fallback": "REJECT", proxies: ["REJECT"] }]);
  assert.ok(out.dns.nameserver.every((ns) => !ns.includes("#DIRECT") && ns.includes("已锁死")));
}

// 3. Browser-scoped WebRTC/STUN only (no global STUN/3478 hijack)
{
  const out = main({ proxies, rules: ["DOMAIN-KEYWORD,stun,DIRECT", "DST-PORT,3478,DIRECT"] });
  assert.ok(out.rules.some((r) => r.startsWith("AND,((PROCESS-NAME,chrome.exe),")));
  assert.ok(!out.rules.some((r) => /^(?:DOMAIN-KEYWORD,(?:stun|turn)|DST-PORT,(?:3478|5349|19302)),/.test(r)));
  assert.ok(out.rules.some((r) => r.startsWith("AND,((NETWORK,UDP),(DST-PORT,443),")));
}

// 4. Cross-platform Android TUN safety
{
  const withoutTun = main({ proxies });
  assert.equal("tun" in withoutTun, false);
  const withTun = main({ proxies, tun: { enable: true, "strict-route": false } });
  assert.equal(withTun.tun["strict-route"], true);
}

// 5. Fake-IP filter stays clean of Google/YouTube
{
  const out = main({ proxies });
  const filter = out.dns["fake-ip-filter"].join(" ").toLowerCase();
  assert.ok(!filter.includes("google") && !filter.includes("youtube") && !filter.includes("ytimg"));
  assert.ok(filter.includes("*.lan") && filter.includes("pool.ntp.org") && filter.includes("rule-set:private_domain"));
}

// 6. Nested dialer-proxy group sanitization (fixes dangling ref when inner group only had DIRECT)
{
  const input = {
    proxies: [
      { name: "🇯🇵 日本 01", type: "ss", "dialer-proxy": "GroupA" },
      { name: "🇯🇵 日本 02", type: "ss" },
    ],
    "proxy-groups": [
      { name: "GroupA", type: "select", proxies: ["GroupB"] },
      { name: "GroupB", type: "select", proxies: ["DIRECT"] },
    ],
  };
  const out = main(input);
  const groupB = out["proxy-groups"].find((g) => g.name === "GroupB");
  const groupA = out["proxy-groups"].find((g) => g.name === "GroupA");
  assert.ok(groupA && groupB, "Nested dialer groups must not leave dangling reference");
  assert.deepEqual(groupB.proxies, ["REJECT"]);
  assert.equal(groupB["empty-fallback"], "REJECT");
}

console.log("All open-source unified-mihomo.js tests passed.");
