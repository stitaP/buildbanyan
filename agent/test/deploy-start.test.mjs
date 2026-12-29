// ./start.sh hands every option of "deploy" on, and says nothing about models on this computer.
import test from "node:test"; import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs"; import { spawnSync } from "node:child_process"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
const T = mkdtempSync(join(tmpdir(), "bb-start-")), seen = join(T, "seen"), ssh = join(T, "ssh"), start = fileURLToPath(new URL("../scripts/start.mjs", import.meta.url)); writeFileSync(seen, "");
writeFileSync(ssh, `#!${process.execPath}\nlet t="";process.stdin.on("data",d=>t+=d).on("end",()=>{require("fs").appendFileSync(${JSON.stringify(seen)},t);console.log("os=Linux\\narch=x86_64\\nfreeMB=9000\\ngit=1\\nfetcher=curl")});`); chmodSync(ssh, 0o755);
const run = (...a) => { const r = spawnSync(process.execPath, [start, "deploy", ...a], { encoding: "utf8", env: { ...process.env, STITAP_ROOT: join(T, "mine"), BB_SSH: ssh }, timeout: 60_000 }); return r.stdout + r.stderr; };

test("deploy gets its own options through ./start.sh", { skip: process.platform === "win32" }, () => {
  const help = run("app", "--help"); assert.match(help, /deploy app <folder>/); assert.ok(!/Checking this machine/.test(help));
  assert.match(run("--help"), /deploy <me@server>|deploy app/);
  const out = run("me@server", "--port", "7555", "--dry-run", "--base-url", "https://ai.example.com/v1", "-m", "some-model"); assert.match(out, /Listen on 127\.0\.0\.1:7555/, out); assert.match(readFileSync(seen, "utf8"), /PORT=7555/); assert.ok(!/Ports and extras/.test(out));
  assert.match(run("app", "--no-open", "--nonsense"), /Unknown option --nonsense/);
});
