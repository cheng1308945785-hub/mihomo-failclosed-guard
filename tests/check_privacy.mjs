// 扫描工作树（含未跟踪文件），不打印命中内容，避免把隐私复制到日志。
import fs from "node:fs";
import path from "node:path";
import { isIP } from "node:net";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const checks = [
  ["UUID", /\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/i],
  ["credential", /(?:^|[\s"'?&{,])(?:access[_-]?token|token|uuid|api[_-]?key|password|secret|private-key|authorization)["']?\s*[:=]\s*["']?[a-z\d_./+=-]{6,}/i],
  ["secret", /\b(?:gh[pousr]_|github_pat_|sk-|AKIA)[a-z\d_-]{14,}|-----BEGIN [\w ]*PRIVATE KEY-----/i],
  ["subscription", /(?:vmess|vless|ssr?|trojan|hysteria2?|tuic|anytls):\/\/|\/(?:api\/v\d+\/client\/subscribe|subscribe|sub)\??[/?&=]/i],
  ["path", /(?:^|[^\w])[a-z]:[\\/]|\/(?:home|Users|storage\/emulated)\/[^/\s]+\/|\\\\[\w.-]+\\Users\\/i],
  ["email", /[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/],
];
// 仅豁免脚本内固定的 RFC 私网、共享、回环、文档和 Fake-IP 网段，不豁免任意内网地址。
const networks = new Set(["10.0.0.0/8","172.16.0.0/12","192.168.0.0/16","100.64.0.0/10","127.0.0.0/8","198.18.0.1/16","223.5.5.5","119.29.29.29"]);
const hosts = new Set(["github.com","raw.githubusercontent.com","wiki.metacubex.one","cdn.jsdelivr.net",
  "testingcf.jsdelivr.net","www.gstatic.com","dns.alidns.com","doh.pub","cloudflare-dns.com","dns.google","node.example"]);
function scan(line) {
  line = line.replace(/\/geosite\/(?:microsoft|category-games)@cn\.mrs\b/g, ""); // 公共规则文件名
  const found = checks.filter(([, re]) => re.test(line)).map(([name]) => name);
  for (const [value] of line.matchAll(/\b(?:\d{1,3}\.){3}\d{1,3}\b(?:\/\d+)?/g)) {
    if (isIP(value.split("/")[0]) === 4 && !networks.has(value)) found.push("IPv4");
  }
  for (const [value] of line.matchAll(/(?<![\w:])[\da-f]*:[\da-f:]+(?![\w:])/gi)) {
    if (isIP(value) === 6 && !["::","::1"].includes(value) && !/^2001:0?db8:/i.test(value)) found.push("IPv6");
  }
  for (const [, host] of line.matchAll(/https?:\/\/([^/\s"'?#]+)/gi)) {
    if (!hosts.has(host.toLowerCase())) found.push("unreviewed URL");
  }
  if (/^\s*["']?(?:server|proxy-server|subscription-url)["']?\s*:\s*["'][\w.-]+\.[a-z]+["']/i.test(line)
      && !/\.example["']/.test(line)) found.push("unreviewed server");
  return found;
}
let count = 0, hits = 0;
function walk(dir) {
  for (const item of fs.readdirSync(dir,{withFileTypes:true})) {
    if (item.name === ".git" || item.name === "node_modules") continue;
    const file = path.join(dir,item.name);
    if (item.isDirectory()) { walk(file); continue; }
    if (!item.isFile()) throw Error("Unexpected non-file in workspace");
    count++;
    const lines = fs.readFileSync(file,"utf8").split(/\r?\n/);
    lines.forEach((line,i) => {
      const flags = scan(line);
      if (flags.length) {
        hits += flags.length;
        console.error(path.relative(root,file),i+1,flags.join(", "));
      }
    });
  }
}
walk(root);
console.log("Privacy scan:",count,"files,",hits,"hits");
if (hits) process.exitCode = 1;
