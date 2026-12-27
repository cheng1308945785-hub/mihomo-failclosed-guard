// 用回环 HTTP 代理和模拟规则验证真实内核。只使用测试进程的控制端口和临时目录。
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { SocketAddress, createServer } from "node:net";
import { randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

const core = process.argv[2];
assert.ok(core && fs.existsSync(core), "Usage: node tests/test_runtime.mjs <Mihomo executable>");
const local = new SocketAddress().address;
assert.ok(local.startsWith("127."));
const sandbox = {};
vm.runInNewContext(fs.readFileSync(new URL("../scripts/unified-mihomo.js", import.meta.url),"utf8"), sandbox);
const regions = ["JP","US","SG","HK","TW"];
const nodes = regions.flatMap((r,i) => [1,2].map(n => ({
  type:"http", name:r+n, server:"node.example", port:8100+i*2+n,
})));
const config = sandbox.main({proxies:nodes});
const [main, jp, us] = config["proxy-groups"];
assert.equal(main.name,"🚀 海外统一出口");
assert.match(jp.name,/日本/);
assert.match(us.name,/美国/);

async function listen(s) {
  s.listen(0,local);
  await once(s,"listening");
  return s.address().port;
}
async function freePort() {
  const s=createServer();
  const port=await listen(s);
  await new Promise(resolve=>s.close(resolve));
  return port;
}
const servers=[], hits=Object.fromEntries(regions.map(r=>[r,0]));
let failed;
async function mockNode(name) {
  // 模拟 CONNECT 后的响应，不向目标服务器拨号。
  const dest=http.createServer((req,res)=>{
    if (req.method==="HEAD") hits[name.slice(0,2)]++;
    res.writeHead(failed===name?503:204,{"X-Node":name,Connection:"close"});
    res.end();
  });
  const proxy=http.createServer();
  proxy.on("connect",(_,socket,head)=>{
    socket.on("error",()=>{});
    socket.write("HTTP/1.1 200 OK\r\n\r\n");
    if (head.length) socket.unshift(head);
    dest.emit("connection",socket);
  });
  servers.push(proxy);
  return listen(proxy);
}
async function send(port,method,route,headers={},body) {
  const req=http.request({host:local,port,method,path:route,headers,agent:false,signal:AbortSignal.timeout(2500)});
  req.end(body);
  const [res]=await once(req,"response");
  res.resume();
  assert.equal(res.statusCode,204,route);
  return res.headers["x-node"];
}
async function checkRoutes(expected) {
  for (const domain of ["code.example","ai.example","search.example"]) {
    assert.equal(await send(config.port,"GET","http://"+domain+"/",{Host:domain}),expected,domain);
  }
  console.log("PASS GitHub / AI / Google ->",expected);
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"guard-runtime-"));
let child, log="";
try {
  for (const p of config.proxies) {
    p.server=local;
    p.port=await mockNode(p.name);
  }
  for (const g of config["proxy-groups"].filter(g=>g.type==="fallback")) {
    assert.equal(g.interval,180);
    g.interval=2; // 缩短等待时间，保留 lazy 和 expected-status 原值。
    g.url="http://"+local+"/generate_204";
  }
  const domains={github_domain:"code.example",ai_domain:"ai.example",google_domain:"search.example"};
  for (const [name,item] of Object.entries(config["rule-providers"])) {
    const payload=[item.behavior==="ipcidr"?"10.0.0.0/8":domains[name]||"unused.example"];
    config["rule-providers"][name]={type:"inline",behavior:item.behavior,payload};
  }
  config.dns={enable:false};
  config["allow-lan"]=false;
  config.port=await freePort();
  let api;
  do {api=await freePort();} while (api===config.port);
  config["external-controller"]=local+":"+api;
  const key=randomBytes(24).toString("hex");
  config.secret=key;
  const file=path.join(dir,"mock.json");
  fs.writeFileSync(file,JSON.stringify(config),{mode:0o600});
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^CLASH_/i.test(k)));
  child=spawn(path.resolve(core),["-d",dir,"-f",file],{env,cwd:dir,windowsHide:true,timeout:18000});
  for (const stream of [child.stdout,child.stderr]) stream.on("data",chunk=>{log=(log+chunk).slice(-1000);});
  await once(child,"spawn");
  async function probes(label,japan,america) {
    const end=Date.now()+4500;
    while (hits.JP<japan && Date.now()<end && child.exitCode===null) await sleep(40);
    await sleep(350);
    const counts=Object.values(hits);
    assert.deepEqual(counts,[japan,america,2,2,2],label+" "+log);
    console.log("PASS",label,counts);
  }
  console.log("Cumulative health checks",regions);
  await probes("startup",2,2);
  await checkRoutes("JP1");
  await probes("idle",4,2);
  await send(api,"PUT","/proxies/"+encodeURIComponent(main.name),{
    Authorization:`Bearer ${key}`,"Content-Type":"application/json",
  },JSON.stringify({name:us.name}));
  await checkRoutes("US1");
  failed="US1";
  await probes("active",6,4);
  await checkRoutes("US2");
  await probes("backup",8,6);
  await probes("idle again",10,6);
} finally {
  if (child?.pid && child.exitCode===null && child.signalCode===null) {
    child.kill();
    await once(child,"exit");
  }
  for (const s of servers) s.close();
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
}
