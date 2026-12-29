// Projects made with BuildBanyan on a server, against a folder that plays the server (see deploy.test.mjs).
import test from "node:test"; import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process"; import { connect as dial } from "node:net"; import { networkInterfaces, tmpdir } from "node:os"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
import * as A from "../dist/deploy/apps.js"; import * as D from "../dist/deploy/deploy.js"; import { dangerReason } from "../dist/safety/dangerous.js";

const HERE = fileURLToPath(new URL("..", import.meta.url)), T = realpathSync(mkdtempSync(join(tmpdir(), "bb-apps-"))), HOME = join(T, "the server"), seen = join(T, "commands.log"), put = (f, t) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, t); };
put(join(HOME, ".buildbanyan", "no-systemd"), ""); put(join(HOME, ".stitap", ".env"), "AI_KEY=the-owner-key-1234"); writeFileSync(seen, "");
const fake = join(T, "ssh"); writeFileSync(fake, `#!${process.execPath}
const a=process.argv.slice(2),i=a.indexOf("--"),cmd=a[i+2];require("fs").appendFileSync(${JSON.stringify(seen)},JSON.stringify(a)+"\\n");
const e={...process.env,HOME:${JSON.stringify(HOME)}};e.PATH=${JSON.stringify(join(T, "sh") + ":" + dirname(process.execPath) + ":")}+e.PATH;delete e.NODE_OPTIONS;const c=require("child_process").spawn("/bin/sh",["-c",cmd],{env:e,stdio:"inherit",cwd:${JSON.stringify(HOME)}});c.on("close",x=>process.exit(x??1))
`); chmodSync(fake, 0o755); if (existsSync("/bin/dash")) { mkdirSync(join(T, "sh")); symlinkSync("/bin/dash", join(T, "sh", "sh")); } process.env.BB_SSH = fake; process.env.STITAP_ROOT = join(T, "mine");
const s = { target: "me@server", port: 7420 }, apps = join(HOME, ".buildbanyan-apps"), get = async (port, path = "/", o = {}) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { redirect: "manual", ...o }); return { code: r.status, text: await r.text(), h: r.headers }; };
test.after(async () => { for (const n of ["shop", "page"]) await A.remove(s, n, false).catch(() => undefined); });

const shop = join(T, "shop"), server = (v) => `import { createServer } from "node:http"; import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from "node:fs"; import { execSync } from "node:child_process";
mkdirSync("data", { recursive: true }); const f = "data/visits.txt"; const tryIt = (g) => { try { g(); return "yes"; } catch (e) { return e.code; } };
createServer((q, r) => { const n = existsSync(f) ? +readFileSync(f, "utf8") + 1 : 1; writeFileSync(f, String(n)); writeFileSync("shop.db.new", "db " + n); renameSync("shop.db.new", "shop.db");
r.end(JSON.stringify({ v: "${v}", n, keys: tryIt(() => readFileSync(${JSON.stringify(join(HOME, ".stitap", ".env"))})), run: tryIt(() => execSync("id")), out: tryIt(() => writeFileSync(${JSON.stringify(join(HOME, "x"))}, "x")), pay: process.env.PAY_KEY ?? "", mode: process.env.NODE_ENV })); }).listen(47021);`;
put(join(shop, "server.mjs"), server("one")); put(join(shop, "package.json"), JSON.stringify({ type: "module", scripts: { start: "npm run serve", serve: "node server.mjs --port 47021" } })); put(join(shop, "data", "visits.txt"), "10"); put(join(shop, "shop.db"), "mine"); put(join(shop, ".env"), "# keys\nPAY_KEY='pay \"it\" $HOME'\nPORT=1\n"); put(join(shop, "secret.key"), "k"); put(join(shop, "node_modules", "x", "i.js"), ""); put(join(shop, "a.log"), "x"); put(join(shop, "it's a page", "ü.txt"), "ok");

test("only what the app needs is sent, and private things are named and stay", () => {
  const p = A.plan(shop); assert.equal(p.name, "shop"); assert.equal(p.start, "node server.mjs --port 47021"); assert.deepEqual(p.files, ["it's a page/ü.txt", "package.json", "server.mjs"]); assert.deepEqual(p.left.sort(), [".env", "a.log"]); assert.deepEqual(p.data.sort(), ["data", "secret.key", "shop.db"]); assert.deepEqual(p.envNames, ["PAY_KEY", "PORT"]);
  const said = A.describe(p, null).join("\n"); assert.match(said, /--with-data/); assert.match(said, /cannot read BuildBanyan's keys/); assert.ok(!said.includes("pay \"it\""));
  const d = join(T, "odd"), write = (o) => put(join(d, "package.json"), JSON.stringify(o)); write({}); assert.throws(() => A.plan(d), /no index\.html/); write({ scripts: { start: "node a.js && node b.js" } }); assert.throws(() => A.plan(d), /several things/); write({ scripts: { start: "python3 app.py" } }); assert.throws(() => A.plan(d), /not a Node\.js/);
  write({ scripts: { start: "vite preview", build: "vite build" }, devDependencies: { vite: "1" } }); let q = A.plan(d); assert.equal(q.kind, "site"); assert.ok(q.build); assert.match(q.start, /dist app$/); put(join(d, "k.js"), `x="sk-${"a1".repeat(20)}"`); assert.throws(() => A.plan(d), /k\.js seems to hold a secret/); assert.doesNotThrow(() => A.plan(d, { skip: ["k.js"] }));
  put(join(d, "outside"), ""); execFileSync("rm", [join(d, "outside")]); symlinkSync("/etc/hosts", join(d, "outside")); assert.deepEqual(A.plan(d, { skip: ["k.js"] }).left, ["outside"]); for (const bad of ["../x", "a/../../b", "/etc"]) assert.throws(() => A.plan(d, { skip: [bad] })); for (const n of ["A", "a b", "-a", "../a", "$(x)"]) assert.throws(() => A.checkName(n));
  execFileSync("git", ["init", "-q", d]); put(join(d, ".gitignore"), "dist\nmine.txt"); put(join(d, "mine.txt"), ""); put(join(d, "dist", "index.html"), "hi"); q = A.plan(d, { skip: ["k.js"] }); assert.ok(q.files.includes("dist/index.html") && !q.files.includes("mine.txt"), "what git leaves out stays, what the build made goes");
});

test("an app runs apart: its own port, no keys of BuildBanyan, its data stays, a bad version is taken back", { timeout: 240_000 }, async () => {
  let r = await A.deploy(s, A.plan(shop), { withData: true, withEnv: true }); assert.ok(r.ok, r.log); assert.ok(r.port >= 8100 && r.walled); assert.equal(r.first, 200); const port = r.port, v1 = r.version;
  let j = JSON.parse((await get(port)).text); assert.equal(j.v, "one"); assert.ok(j.n > 10, "its data came along"); assert.equal(j.keys, "ERR_ACCESS_DENIED"); assert.equal(j.run, "ERR_ACCESS_DENIED"); assert.equal(j.out, "ERR_ACCESS_DENIED"); assert.equal(j.pay, 'pay "it" $HOME'); assert.equal(j.mode, "production");
  await assert.rejects(get(47021), "the port in its code is not used"); const lan = Object.values(networkInterfaces()).flat().find((x) => x.family === "IPv4" && !x.internal)?.address; if (lan) assert.equal(await new Promise((ok) => { const c = dial(port, lan); c.on("connect", () => { c.destroy(); ok("open"); }); c.on("error", () => ok("closed")); c.setTimeout(1500, () => { c.destroy(); ok("closed"); }); }), "closed", "other computers cannot reach it");
  for (const f of ["env.json", "shared/shop.db"]) assert.equal(statSync(join(apps, "shop", f)).mode & 0o077, 0); assert.ok(!existsSync(join(apps, "shop", "current", ".env")));

  put(join(shop, "server.mjs"), server("two")); put(join(shop, "data", "visits.txt"), "0"); r = await A.deploy(s, A.plan(shop), { withData: true }); assert.ok(r.ok, r.log); assert.equal(r.port, port); let k = JSON.parse((await get(port)).text); assert.equal(k.v, "two"); assert.ok(k.n > j.n, "data on the server is never replaced"); assert.match(readFileSync(join(apps, "shop", "shared", "shop.db"), "utf8"), /^db /, "a data file written anew is not lost"); assert.ok(existsSync(join(apps, "shop", "data-before.tar.gz"))); const v2 = r.version;
  put(join(shop, "server.mjs"), `import { readFileSync } from "node:fs"; console.log("api_key=abcdefgh1234"); readFileSync("/etc/hosts");`); const bad = A.plan(shop); r = await A.deploy(s, bad); assert.equal(r.ok, false); assert.equal(r.back, v2); assert.ok(!r.log.includes("abcdefgh1234")); assert.match(A.hint(r.log, bad), /--trust/); assert.equal(JSON.parse((await get(port)).text).v, "two");
  r = await A.rollback(s, "shop"); assert.ok(r.ok, r.log); assert.equal(r.version, v1); assert.equal(JSON.parse((await get(port)).text).v, "one"); assert.ok(readdirSync(join(apps, "shop", "releases")).length <= 2);

  await A.setEnv(s, "shop", { PAY_KEY: "new-secret-value" }); assert.equal(JSON.parse((await get(port)).text).pay, "new-secret-value"); assert.deepEqual(await A.envNames(s, "shop"), ["PAY_KEY"]); await assert.rejects(A.setEnv(s, "shop", { NODE_OPTIONS: "x" })); await A.setEnv(s, "shop", { PAY_KEY: "" }); assert.deepEqual(await A.envNames(s, "shop"), []);
  await A.power(s, "shop", false); await assert.rejects(get(port)); assert.equal((await A.list(s))[0].up, false); await A.power(s, "shop", true); const file = join(T, "shop.tar.gz"); await A.backup(s, "shop", file); assert.match(execFileSync("tar", ["-tzf", file], { encoding: "utf8" }), /data\/visits\.txt/); assert.equal((await get(port)).code, 200);
  assert.equal(await A.setAddress(s, "shop", "shop.example.com"), port); await assert.rejects(A.setAddress(s, "shop", "a b")); await assert.rejects(A.logs(s, "nothing"), /no app called nothing/);
});

test("a website: its pages and nothing hidden; two projects side by side", { timeout: 120_000 }, async () => {
  const d = join(T, "page"); put(join(d, "index.html"), "<h1>Hello</h1>"); put(join(d, "about.html"), "About"); put(join(d, "in", "index.html"), "Inner"); put(join(d, "film.mp4"), "0123456789"); const r = await A.deploy(s, A.plan(d)); assert.ok(r.ok, r.log); const g = (p, o) => get(r.port, p, o);
  assert.match((await g("/")).h.get("content-type"), /^text\/html/); assert.equal((await g("/about")).text, "About"); assert.equal((await g("/in")).h.get("location"), "/in/"); assert.equal((await g("/in/")).text, "Inner"); assert.equal((await g("/none")).code, 404); assert.equal((await g("/.bb-options")).code, 404); assert.equal((await g("/..%2f..%2fenv.json")).code, 404); assert.equal((await g("/%zz")).code, 400); assert.equal((await g("/", { method: "POST" })).code, 405);
  const part = await g("/film.mp4", { headers: { range: "bytes=2-4" } }); assert.equal(part.code, 206); assert.equal(part.text, "234"); assert.equal((await g("/film.mp4", { headers: { range: "bytes=-3" } })).text, "789"); assert.equal((await g("/", { headers: { "if-none-match": (await g("/")).h.get("etag") } })).code, 304);
  const l = await A.list(s); assert.deepEqual(l.map((a) => [a.name, a.up, a.kind]), [["page", true, "site"], ["shop", true, "app"]]); assert.notEqual(l[0].port, l[1].port); assert.equal(l[1].address, "shop.example.com");
  await A.remove(s, "shop", false); assert.ok(existsSync(join(apps, "shop", "shared", "data", "visits.txt")), "the data stays"); assert.equal((await A.list(s)).length, 1); await A.remove(s, "shop", true); assert.ok(!existsSync(join(apps, "shop"))); assert.equal((await g("/")).code, 200); assert.ok(existsSync(join(HOME, ".stitap", ".env")));
  const log = readFileSync(seen, "utf8"); assert.ok(!log.includes("new-secret-value") && !log.includes('pay \\"it'), "no setting in a command");
});

test("packages are installed there, and their install scripts run only for an app that is trusted", { timeout: 120_000 }, async () => {
  const d = join(T, "packed"); put(join(d, "lib", "hello", "package.json"), JSON.stringify({ name: "hello", version: "1.0.0", main: "i.js", scripts: { install: "node -e \"require('fs').writeFileSync('ran.txt','')\"" } })); put(join(d, "lib", "hello", "i.js"), `const fs=require("fs");module.exports=()=>"hello "+fs.existsSync(__dirname+"/ran.txt")`);
  put(join(d, "package.json"), JSON.stringify({ name: "packed", version: "1.0.0", dependencies: { hello: "file:lib/hello" } })); put(join(d, "server.js"), `require("http").createServer((q,r)=>{let k="yes";try{require("fs").readFileSync(${JSON.stringify(join(HOME, ".stitap", ".env"))})}catch(e){k=e.code}r.end(require("hello")()+" "+k)}).listen({port:process.env.PORT,host:"0.0.0.0"})`);
  let r = await A.deploy(s, A.plan(d)); assert.ok(r.ok, r.log); assert.equal((await get(r.port)).text, "hello false ERR_ACCESS_DENIED"); r = await A.deploy(s, A.plan(d, { trust: true })); assert.ok(r.ok, r.log); assert.equal(r.walled, false); assert.equal((await get(r.port)).text, "hello true yes"); await A.remove(s, "packed", true);
  put(join(d, "package.json"), JSON.stringify({ dependencies: { hello: "file:lib/none" } })); r = await A.deploy(s, A.plan(d)); assert.equal(r.ok, false); assert.match(A.hint(r.log), /package\.json/); assert.ok(!(await A.list(s)).some((a) => a.name === "packed"));
});

test("the commands: a list first, nothing without a yes; an agent has to ask", () => {
  const run = (...x) => spawnSync(process.execPath, [join(HERE, "bin", "harness.mjs"), "deploy", ...x], { encoding: "utf8", input: "", env: { ...process.env } }), d = join(T, "new"); put(join(d, "index.html"), "x");
  assert.match(run("app", "help").stdout, /deploy app <folder>/); let r = run("app", d, "me@server", "--dry-run"); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Serve it as a website/); assert.match(r.stdout, /Nothing was changed/); r = run("app", d, "me@server"); assert.notEqual(r.status, 0); assert.match(r.stderr, /--yes/); assert.ok(!existsSync(join(apps, "new")));
  r = run("app", d, "me@server", "--yes"); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /new runs on me@server/); assert.match(run("apps").stdout, /✓ new/); r = run("app", "remove", "new", "--yes"); assert.equal(r.status, 0, r.stderr);
  for (const c of ["./start.sh deploy app shop", "harness -p x deploy me@server", "node agent/bin/harness.mjs deploy remove"]) assert.ok(dangerReason(c), c); for (const c of ["harness deploy help", "npm run deploy", "harness kanban list"]) assert.equal(dangerReason(c), null, c);
});

test("the way in uses a connection of its own, and the plan names a download of Node.js", async () => {
  const f = join(T, "ssh2"), args = join(T, "args"); writeFileSync(f, `#!${process.execPath}\nrequire("fs").writeFileSync(${JSON.stringify(args)},process.argv.slice(2).join(" "));`); chmodSync(f, 0o755);
  process.env.BB_SSH = f; try { await assert.rejects(D.connect(s, 7431, ""), /Could not reach/); } finally { process.env.BB_SSH = fake; } assert.match(readFileSync(args, "utf8"), /ControlMaster=no .*ControlPath=none/);
  assert.equal(await A.needsNode(s), false); const p = A.plan(shop); assert.match(A.describe(p, null, { node: true })[0], /nodejs\.org/); assert.ok(!A.describe(p, null).join().includes("nodejs.org"));
});
