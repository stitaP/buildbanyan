// Deployment, against a folder that plays the server: a stand-in for ssh runs each command with HOME set to it.
import test from "node:test"; import assert from "node:assert/strict";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
import * as D from "../dist/deploy/deploy.js"; import { checkPassword, hashPassword, signIn } from "../dist/server/signin.js";

const A = fileURLToPath(new URL("..", import.meta.url)), T = mkdtempSync(join(tmpdir(), "bb-deploy-")), HOME = join(T, "server"), seen = join(T, "commands.log"), KEY = "test-key-that-must-stay-hidden-1234";
mkdirSync(join(HOME, ".buildbanyan"), { recursive: true }); writeFileSync(join(HOME, ".buildbanyan", "no-systemd"), ""); writeFileSync(seen, "");
const fake = join(T, "ssh"); writeFileSync(fake, `#!${process.execPath}
const a=process.argv.slice(2),i=a.indexOf("--"),cmd=a[i+2];require("fs").appendFileSync(${JSON.stringify(seen)},JSON.stringify(a)+"\\n");
const l=a.indexOf("-L");if(l>=0&&l<i){const [h,p,th,tp]=a[l+1].split(":"),n=require("net");n.createServer(c=>{const o=n.connect(+tp,th);c.pipe(o);o.pipe(c);c.on("error",()=>o.destroy());o.on("error",()=>c.destroy())}).listen(+p,h)}
else{const e={...process.env,HOME:${JSON.stringify(HOME)}};e.PATH=${JSON.stringify(join(T, "sh") + ":")}+e.PATH;delete e.STITAP_ROOT;delete e.STITAP_HOME;const c=require("child_process").spawn("/bin/sh",["-c",cmd],{env:e,stdio:"inherit",cwd:${JSON.stringify(HOME)}});c.on("close",x=>process.exit(x??1))}
`); chmodSync(fake, 0o755); if (existsSync("/bin/dash")) { mkdirSync(join(T, "sh")); symlinkSync("/bin/dash", join(T, "sh", "sh")); } process.env.BB_SSH = fake; process.env.STITAP_ROOT = join(T, "mine");
const repo = join(T, "repo"), git = (...x) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.invalid", ...x], { encoding: "utf8" }).trim(), commit = (m) => { git("add", "-A"); git("commit", "-qm", m); return git("rev-parse", "HEAD").slice(0, 12); };
mkdirSync(join(repo, "agent"), { recursive: true }); for (const d of ["bin", "dist", "ui", "templates", "package.json"]) cpSync(join(A, d), join(repo, "agent", d), { recursive: true }); execFileSync("git", ["init", "-q", repo]);
const s = { target: "me@server", port: await D.freePort(18420) }, url = `file://${repo}`, up = () => fetch(`http://127.0.0.1:${s.port}/api/health`).then((r) => r.ok, () => false), data = join(HOME, ".stitap");
test.after(() => D.remove(s, false).catch(() => undefined));

test("a server name cannot smuggle an option in, and problems are said in plain words", () => {
  for (const bad of ["-oProxyCommand=x", "a b", "a@b@c", "a;b", "", "$(x)"]) assert.throws(() => D.parseTarget(bad)); for (const ok of ["me@203.0.113.7", "my-server", "a@b.example.com"]) assert.equal(D.parseTarget(ok), ok);
  const f = { os: "Linux", arch: "x86_64", distro: "", freeMB: 5000, memMB: 900, git: true, fetcher: "curl", node: "", nodeVersion: "", systemd: true, musl: false, version: "", settings: false, busy: false, running: false };
  assert.deepEqual(D.problems(f, s), []); assert.match(D.problems({ ...f, git: false }, s)[0], /apt install git/); assert.match(D.problems({ ...f, freeMB: 10 }, s)[0], /free/); assert.match(D.problems({ ...f, busy: true }, s)[0], /--port/); assert.equal(D.problems({ ...f, musl: true }, s).length, 1);
  assert.match(D.hide('api_key: "abcdef123456" sk-abcdefghijkl Bearer zzz'), /^api_key: "…" sk-… Bearer …$/);
});

test("install, watch, back up, update, fall back, go back, restore, remove", { timeout: 240_000 }, async () => {
  const v1 = commit("one"); let f = await D.look(s); assert.equal(f.version, ""); assert.equal(f.settings, false); assert.ok(!existsSync(join(HOME, ".buildbanyan", "current")), "looking changes nothing");
  assert.equal(await D.fetchVersion(s, url, ""), v1); await D.sendSettings(s, { base_url: "https://ai.example.invalid/v1", name: "m", provider: "openai", keyName: "MY_KEY", key: KEY });
  assert.equal(statSync(join(data, ".env")).mode & 0o777, 0o600); assert.match(readFileSync(join(data, ".env"), "utf8"), new RegExp(`^MY_KEY=${KEY}$`, "m"));
  let r = await D.switchTo(s, v1); assert.ok(r.ok, r.log); assert.ok(await up()); f = await D.look(s); assert.equal(f.version, v1); assert.equal(f.running, true);
  const c = await D.connect(s, 18520); assert.ok((await (await fetch(c.url)).text()).includes("BuildBanyan")); c.child.kill(); await c.ended; assert.ok(await up(), "closing the connection leaves the server running");
  await D.power(s, false); assert.equal(await up(), false); await D.power(s, true); assert.ok(await up());

  writeFileSync(join(data, "mine.txt"), "first"); const file = join(T, "b.tar.gz"); await D.backup(s, file); assert.equal(statSync(file).mode & 0o777, 0o600); assert.ok(await up(), "it runs again after the backup");

  writeFileSync(join(repo, "agent", "two.txt"), "2"); const v2 = commit("two"); assert.equal(await D.newest(url, s, ""), v2); assert.equal(await D.fetchVersion(s, url, ""), v2); assert.ok(existsSync(await D.backupThere(s))); r = await D.switchTo(s, v2); assert.ok(r.ok, r.log); assert.equal(await D.previous(s), v1);
  const bin = join(repo, "agent", "bin", "harness.mjs"), good = readFileSync(bin, "utf8"); writeFileSync(bin, `if (process.argv.includes("--version")) console.log("x"); else { console.error("it is broken, api_key=abcdefgh1234"); process.exit(1); }`); const v3 = commit("three");
  assert.equal(await D.fetchVersion(s, url, ""), v3); r = await D.switchTo(s, v3); assert.equal(r.ok, false); assert.equal(r.back, v2); assert.match(r.log, /it is broken/); assert.ok(!r.log.includes("abcdefgh1234")); assert.ok(await up()); writeFileSync(bin, good);
  assert.ok((await D.switchTo(s, await D.previous(s))).ok); assert.equal((await D.look(s)).version, v1); assert.ok(readdirSync(join(HOME, ".buildbanyan", "releases")).length <= 2);

  writeFileSync(join(data, "mine.txt"), "second"); const old = await D.restore(s, file); assert.equal(readFileSync(join(data, "mine.txt"), "utf8"), "first"); assert.equal(readFileSync(join(old, "mine.txt"), "utf8"), "second"); assert.ok(await up());
  writeFileSync(join(T, "junk.tar.gz"), "junk"); await assert.rejects(D.restore(s, join(T, "junk.tar.gz")), /not a backup/); assert.equal(readFileSync(join(data, "mine.txt"), "utf8"), "first");

  await D.setPassword(s, "a long enough password"); const page = await fetch(`http://127.0.0.1:${s.port}/`, { redirect: "manual" }); assert.equal(page.status, 303); await assert.rejects(D.setDomain(s, "x y"), /address/); await D.setDomain(s, "build.example.com"); assert.match(readFileSync(join(data, "config.yaml"), "utf8"), /build\.example\.com/);
  await D.remove(s, false); assert.equal(await up(), false); assert.ok(!existsSync(join(HOME, ".buildbanyan"))); assert.ok(existsSync(join(data, "mine.txt")), "the data stays"); mkdirSync(join(HOME, ".buildbanyan")); writeFileSync(join(HOME, ".buildbanyan", "no-systemd"), "");
  const log = readFileSync(seen, "utf8"); assert.ok(!log.includes(KEY) && !log.includes("a long enough password"), "no secret in a command");
});

test("the commands: a list first, nothing without a yes, no service that the server cannot reach", () => {
  const home = join(T, "mine"), run = (...x) => spawnSync(process.execPath, [join(A, "bin", "harness.mjs"), "deploy", ...x], { encoding: "utf8", input: "", env: { ...process.env, STITAP_ROOT: home, BB_SSH: fake } }), ai = ["--base-url", "https://ai.example.invalid/v1", "-m", "m"], place = ["--port", String(s.port), "--repo", url];
  mkdirSync(join(HOME, "clean"), { recursive: true }); assert.match(run("help").stdout, /deploy connect/); execFileSync("mv", [data, join(T, "moved")]);
  let r = run("me@server", ...place, ...ai, "--dry-run"); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /127\.0\.0\.1/); assert.match(r.stdout, /Nothing was changed/); assert.ok(!existsSync(join(HOME, ".buildbanyan", "current")));
  r = run("me@server", ...place, ...ai); assert.notEqual(r.status, 0); assert.match(r.stdout + r.stderr, /--yes/); r = run("me@server", ...place, "--base-url", "http://localhost:1234", "-m", "m"); assert.notEqual(r.status, 0); assert.match(r.stdout + r.stderr, /cannot reach/); assert.notEqual(run("me@server", "--nonsense").status, 0);
});

test("sign-in: no way in without the password, slower after wrong tries, signed out by a new password", async () => {
  let saved = "", t = 1e12; const door = signIn(() => saved, "tok", () => t), res = () => ({ code: 0, h: {}, body: "", writeHead(c, h = {}) { this.code = c; this.h = h; return this; }, end(b = "") { this.body = b; return this; } });
  const post = async (pw) => { const r = res(); await door.handle({ method: "POST", headers: {}, async *[Symbol.asyncIterator]() { yield new URLSearchParams({ password: pw }).toString(); } }, r, "/login"); return r; };
  assert.equal(door.on(), false); assert.equal(await door.handle({ method: "GET", headers: {} }, res(), "/login"), false); assert.throws(() => hashPassword("short")); saved = hashPassword("a good long password"); assert.ok(checkPassword("a good long password", saved)); assert.ok(!checkPassword("a good long passwore", saved)); assert.ok(!checkPassword("", ""));
  const good = await post("a good long password"); assert.equal(good.code, 303); assert.match(good.h["set-cookie"], /HttpOnly; SameSite=Lax/); const cookie = good.h["set-cookie"].split(";")[0]; assert.ok(door.ok({ headers: { cookie } })); assert.ok(!door.ok({ headers: { cookie: cookie.replace(/.$/, (x) => x === "0" ? "1" : "0") } }));
  for (let i = 0; i < 5; i++) assert.equal((await post("wrong")).code, 401); assert.equal((await post("a good long password")).code, 429); t += 6000; assert.equal((await post("a good long password")).code, 303);
  saved = hashPassword("another long password"); assert.ok(!door.ok({ headers: { cookie } })); t += 31 * 864e5; assert.ok(!door.ok({ headers: { cookie: (await post("x")).h["set-cookie"] ?? "" } }));
});
