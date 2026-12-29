/** BuildBanyan on a machine that stays on, over SSH. Every step runs as the person's own user there: no administrator rights, no open port. */
import { spawn, type ChildProcess } from "node:child_process";
import { closeSync, createReadStream, createWriteStream, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

export const REPO = "https://github.com/stitaP/buildbanyan";
export interface Server { target: string; sshPort?: number; port: number }
export interface Service { base_url: string; name: string; provider: string; keyName: string; key: string }
export interface Facts { os: string; arch: string; distro: string; freeMB: number; memMB: number; git: boolean; fetcher: string; node: string; nodeVersion: string; systemd: boolean; musl: boolean; version: string; settings: boolean; busy: boolean; running: boolean }

export function parseTarget(t: string): string {
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.@:%-]*$/.test(t) || (t.match(/@/g) ?? []).length > 1) throw new Error("Name the server like this: me@203.0.113.7, or a name from your SSH settings"); return t;
}
const quote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const sshArgs = (s: Server): string[] => ["-T", "-o", "ConnectTimeout=15", "-o", "ServerAliveInterval=20", ...(process.platform === "win32" || !existsSync(join(homedir(), ".ssh")) ? [] : ["-o", "ControlMaster=auto", "-o", "ControlPath=~/.ssh/bb-%C", "-o", "ControlPersist=90"]), ...(s.sshPort ? ["-p", String(s.sshPort)] : [])];
const program = () => process.env.BB_SSH || "ssh";

interface Go { input?: string | NodeJS.ReadableStream; output?: NodeJS.WritableStream; ms?: number }
/** One command on the server. What is secret goes through `input`, never through the command. */
export function remote(s: Server, command: string, o: Go = {}): Promise<string> {
  return new Promise((ok, no) => {
    const p = spawn(program(), [...sshArgs(s), "--", s.target, command], { stdio: ["pipe", "pipe", "pipe"] }); let out = "", err = ""; const timer = setTimeout(() => { p.kill(); no(new Error("The server did not answer in time")); }, o.ms ?? 120_000);
    if (o.output) p.stdout.pipe(o.output, { end: false }); else p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err = (err + d).slice(-4000); }); p.stdin.on("error", () => undefined);
    p.on("error", (e: any) => { clearTimeout(timer); no(new Error(e.code === "ENOENT" ? "This computer has no ssh command. On Windows, add the optional feature OpenSSH Client" : e.message)); });
    p.on("close", (c) => { clearTimeout(timer); if (c === 0) return ok(out); const t = err.trim() || out.trim(); no(new Error(c === 255 ? `Could not connect to ${s.target}: ${t.split("\n").pop()}. Try: ssh ${s.sshPort ? `-p ${s.sshPort} ` : ""}${s.target}` : t || `The step failed on the server (${c})`)); });
    if (o.input && typeof o.input !== "string") o.input.pipe(p.stdin); else p.stdin.end(o.input ?? "");
  });
}
/** A script for the server's own shell. Values are quoted, and come before it. */
export const script = (s: Server, body: string, vars: Record<string, string | number> = {}, o: Go = {}) => remote(s, "sh -s", { ...o, input: `set -eu\nB="$HOME/.buildbanyan"; D="$HOME/.stitap"; PORT=${Number(s.port)}\nexport XDG_RUNTIME_DIR="\${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"\n${Object.entries(vars).map(([k, v]) => `${k}=${quote(String(v))}`).join("\n")}\n${LIB}\n${body}\n` });
const LIB = `
PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"; export PATH   # a command over SSH gets a short list of folders
find_node() { for n in "$B/node/bin/node" "$(command -v node 2>/dev/null || true)" "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.volta/bin/node; do [ -n "$n" ] && [ -x "$n" ] && "$n" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>20||a===20&&b>=3?0:1)' 2>/dev/null && { echo "$n"; return 0; }; done; return 1; }
stay() { [ "$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null)" = yes ] || loginctl enable-linger "$(id -un)" >/dev/null 2>&1 || echo "linger=no"; }   # keep running when nobody is signed in
has_systemd() { [ -f "$B/no-systemd" ] && return 1; command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1; }
healthy() { "$NODE" -e 'fetch("http://127.0.0.1:"+process.argv[1]+"/api/health",{signal:AbortSignal.timeout(2500)}).then(r=>r.json()).then(j=>process.exit(j.ok?0:1),()=>process.exit(1))' "$PORT"; }
alive() { [ -f "$B/pid" ] && kill -0 "$(cat "$B/pid")" 2>/dev/null; }
stop_app() { if has_systemd && [ -f "$HOME/.config/systemd/user/buildbanyan.service" ]; then systemctl --user stop buildbanyan 2>/dev/null || true; fi; if alive; then P=$(cat "$B/pid"); kill "$P" 2>/dev/null || true; i=0; while kill -0 "$P" 2>/dev/null && [ $i -lt 60 ]; do sleep 0.25; i=$((i+1)); done; kill -9 "$P" 2>/dev/null || true; fi; rm -f "$B/pid"; }
start_app() { if has_systemd && [ -f "$HOME/.config/systemd/user/buildbanyan.service" ]; then systemctl --user restart buildbanyan; else stop_app; nohup sh "$B/run.sh" >>"$B/app.log" 2>&1 </dev/null & echo $! >"$B/pid"; fi; }
wait_app() { i=0; while [ $i -lt 40 ]; do healthy && return 0; [ ! -f "$B/pid" ] || alive || return 1; sleep 1; i=$((i+1)); done; return 1; }
get_node() { case "$(uname -m)" in x86_64|amd64) NA=x64;; *) NA=arm64;; esac
  T=$(mktemp -d "$1-XXXXXX"); U=https://nodejs.org/dist/latest-v24.x
  get() { if command -v curl >/dev/null 2>&1; then curl -fsSL "$1" -o "$2"; else wget -q "$1" -O "$2"; fi; }
  get "$U/SHASUMS256.txt" "$T/sums"; F=$(awk '{print $2}' "$T/sums" | grep -E "^node-v[0-9.]+-linux-$NA\\.tar\\.gz$" | head -1); [ -n "$F" ] || { echo "nodejs.org has no version for this server" >&2; exit 1; }
  get "$U/$F" "$T/$F"; (cd "$T" && grep " $F\\$" sums | sha256sum -c - >/dev/null) || { rm -rf "\${T:?}"; echo "The download of Node.js was damaged. Nothing was changed. Try again" >&2; exit 1; }
  mkdir "$T/n"; tar -xzf "$T/$F" -C "$T/n" --strip-components=1; rm -rf "\${1:?}"; mv "$T/n" "$1"; rm -rf "\${T:?}"; }
app_log() { if has_systemd && [ -f "$HOME/.config/systemd/user/buildbanyan.service" ]; then journalctl --user -u buildbanyan -n "$1" --no-pager -o cat 2>/dev/null || true; else tail -n "$1" "$B/app.log" 2>/dev/null || true; fi; }
`;
const NEED = 'NODE=$(find_node) || { echo "BuildBanyan is not on this server yet. Run: deploy <server>" >&2; exit 3; }\n[ -e "$B/current" ] || { echo "BuildBanyan is not on this server yet. Run: deploy <server>" >&2; exit 3; }';

export async function look(s: Server): Promise<Facts> {
  const t = await script(s, `
echo "os=$(uname -s)"; echo "arch=$(uname -m)"; echo "distro=$( (. /etc/os-release && echo "$PRETTY_NAME") 2>/dev/null || true)"
echo "freeMB=$(df -Pk "$HOME" | awk 'NR==2{print int($4/1024)}')"; echo "memMB=$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo 2>/dev/null || echo 0)"
echo "git=$(command -v git >/dev/null 2>&1 && echo 1 || echo 0)"; echo "fetcher=$(command -v curl >/dev/null 2>&1 && echo curl || { command -v wget >/dev/null 2>&1 && echo wget; } || true)"
N=$(find_node || true); echo "node=$N"; [ -n "$N" ] && echo "nodeVersion=$("$N" -v)"
echo "systemd=$(has_systemd && echo 1 || echo 0)"; echo "musl=$(ls /lib/ld-musl-* >/dev/null 2>&1 && echo 1 || echo 0)"
echo "version=$(cat "$B/current/.version" 2>/dev/null || true)"; echo "settings=$([ -f "$D/config.yaml" ] && echo 1 || echo 0)"
echo "running=$( [ -n "$N" ] && NODE=$N && [ -e "$B/current" ] && healthy && echo 1 || echo 0)"
echo "busy=$( [ -n "$N" ] && "$N" -e 'const s=require("net").connect(+process.argv[1],"127.0.0.1");s.on("connect",()=>{console.log(1);process.exit()});s.on("error",()=>console.log(0))' "$PORT" || echo 0)"`, {}, { ms: 180_000 });
  const v = Object.fromEntries(t.split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
  if (!v.os) throw new Error("The server answered with something unexpected. Does its login shell print a message or open a menu?");
  return { os: v.os, arch: v.arch, distro: v.distro ?? "", freeMB: Number(v.freeMB), memMB: Number(v.memMB), git: v.git === "1", fetcher: v.fetcher ?? "", node: v.node ?? "", nodeVersion: v.nodeVersion ?? "", systemd: v.systemd === "1", musl: v.musl === "1", version: v.version ?? "", settings: v.settings === "1", running: v.running === "1", busy: v.busy === "1" };
}
/** What stops an installation, in words a person can act on. */
export function problems(f: Facts, s: Server): string[] {
  const out: string[] = [], cpu = ["x86_64", "amd64", "aarch64", "arm64"].includes(f.arch);
  if (!["Linux", "Darwin"].includes(f.os)) out.push(`The server runs ${f.os}. Use Linux or macOS`); if (!f.git) out.push("The server has no git. Sign in there and run: sudo apt install git");
  if (f.freeMB < 1000) out.push(`Only ${f.freeMB} MB is free there. BuildBanyan needs 1000 MB`); if (f.busy && !f.version) out.push(`Port ${s.port} is used by another program there. Choose another one: --port ${s.port + 1}`);
  if (!f.node) { if (f.os !== "Linux" || !cpu || f.musl) out.push("Install Node.js 20.3 or newer on the server first: https://nodejs.org"); else if (!f.fetcher) out.push("The server has no curl. Sign in there and run: sudo apt install curl"); }
  return out;
}
export function steps(f: Facts, s: Server, sv: Service | null, repo: string): string[] {
  return [
    ...(f.node ? [] : ["Download Node.js from nodejs.org (about 55 MB) into ~/.buildbanyan, and check it"]),
    `Download BuildBanyan from ${repo} into ~/.buildbanyan`,
    f.settings || !sv ? "Keep the settings and key that are there" : `Write settings for ${sv.name} at ${sv.base_url}, and send this one key: ${sv.keyName}`,
    f.systemd ? "Run it as your own service. It starts again after a crash or a restart" : "Run it in the background. After a restart of the server you start it again yourself",
    `Listen on 127.0.0.1:${s.port}, on the server only. No port is opened to the internet`,
  ];
}

/** `ref` is a branch or tag. The new version is made ready beside the old one; `current` moves only at the end. */
export async function fetchVersion(s: Server, repo: string, ref: string): Promise<string> {
  const t = await script(s, `
mkdir -p "$B/releases" "$D" "$HOME/buildbanyan-projects"; chmod 700 "$B" "$D"
if ! NODE=$(find_node); then
  get_node "$B/node"; NODE=$(find_node)
fi
N="$B/releases/new-$$"; trap 'rm -rf "$N"' EXIT
GIT_TERMINAL_PROMPT=0 git clone -q --depth 1 \${REF:+--branch "$REF"} "$REPO" "$N"
V=$(git -C "$N" rev-parse --short=12 HEAD); [ -f "$N/agent/bin/harness.mjs" ] || { echo "That is not BuildBanyan" >&2; exit 1; }
"$NODE" "$N/agent/bin/harness.mjs" --version >/dev/null || { echo "This version does not run on the server" >&2; exit 1; }
echo "$V" >"$N/.version"; [ -d "$B/releases/$V" ] || mv "$N" "$B/releases/$V"; echo "version=$V"`, { REPO: repo, REF: ref }, { ms: 900_000 });
  const v = /^version=([0-9a-f]{12})$/m.exec(t)?.[1]; if (!v) throw new Error("The download did not finish. Nothing was changed"); return v;
}
/** Settings only when there are none; the key goes in through SSH's input. */
export async function sendSettings(s: Server, sv: Service): Promise<void> {
  if (/[\r\n]/.test(sv.key) || !/^[A-Z][A-Z0-9_]*$/.test(sv.keyName)) throw new Error("That key does not look right");
  await remote(s, 'umask 077; mkdir -p "$HOME/.stitap"; [ -f "$HOME/.stitap/config.yaml" ] || cat >"$HOME/.stitap/config.yaml"', { input: `model:\n  provider: ${JSON.stringify(sv.provider)}\n  base_url: ${JSON.stringify(sv.base_url)}\n  name: ${JSON.stringify(sv.name)}\n  api_key_env: ${sv.keyName}\n` });
  if (sv.key) await remote(s, `umask 077; E="$HOME/.stitap/.env"; touch "$E"; { grep -v '^${sv.keyName}=' "$E" || true; cat; } >"$E.new"; chmod 600 "$E.new"; mv "$E.new" "$E"`, { input: `${sv.keyName}=${sv.key}\n` });
}
/** Point to a version and start it. When it does not answer, the version before it runs again. */
export async function switchTo(s: Server, version: string): Promise<{ ok: boolean; back: string; log: string }> {
  const t = await script(s, `
NODE=$(find_node); OLD=$(cat "$B/current/.version" 2>/dev/null || true)
cat >"$B/run.sh" <<EOF
#!/bin/sh
cd "$HOME/buildbanyan-projects"
PATH="$(dirname "$NODE"):\\$PATH"; export PATH
exec "$NODE" "$B/current/agent/bin/harness.mjs" serve --host 127.0.0.1 --port $PORT
EOF
chmod 700 "$B/run.sh"
if has_systemd; then U="$HOME/.config/systemd/user"; mkdir -p "$U"; printf '[Unit]\\nDescription=BuildBanyan\\n\\n[Service]\\nExecStart=/bin/sh %%h/.buildbanyan/run.sh\\nRestart=on-failure\\nRestartSec=5\\nUMask=0077\\n\\n[Install]\\nWantedBy=default.target\\n' >"$U/buildbanyan.service"; systemctl --user daemon-reload; systemctl --user enable buildbanyan >/dev/null 2>&1; stay; fi
use() { rm -f "$B/next"; ln -s "$B/releases/$1" "$B/next"; "$NODE" -e 'require("fs").renameSync(process.argv[1],process.argv[2])' "$B/next" "$B/current"; }
stop_app; use "$VERSION"; start_app
if wait_app; then [ -n "$OLD" ] && [ "$OLD" != "$VERSION" ] && echo "$OLD" >"$B/previous"; echo "result=ok"
else echo "log<<"; app_log 25; echo ">>log"; stop_app; if [ -n "$OLD" ] && [ "$OLD" != "$VERSION" ]; then use "$OLD"; start_app; wait_app && echo "back=$OLD" || true; fi; echo "result=failed"; fi
KEEP="$(cat "$B/current/.version") $(cat "$B/previous" 2>/dev/null || true)"; for r in "$B"/releases/*; do n=$(basename "$r"); case " $KEEP " in *" $n "*) ;; *) rm -rf "$r";; esac; done`, { VERSION: version }, { ms: 180_000 });
  return { ok: /^result=ok$/m.test(t), back: /^back=(\S+)/m.exec(t)?.[1] ?? "", log: hide(/log<<\n([\s\S]*?)>>log/.exec(t)?.[1] ?? "") + (/^linger=no$/m.test(t) ? "\nIt may stop when you sign out of the server. To prevent that, run there: sudo loginctl enable-linger $USER" : "") };
}
export async function newest(repo: string, s: Server, ref: string): Promise<string> { return (await script(s, 'GIT_TERMINAL_PROMPT=0 git ls-remote "$REPO" "${REF:-HEAD}" | head -1 | cut -c1-12', { REPO: repo, REF: ref })).trim(); }
export async function previous(s: Server): Promise<string> { return (await script(s, 'V=$(cat "$B/previous" 2>/dev/null || true); [ -n "$V" ] && [ -d "$B/releases/$V" ] && echo "$V" || true')).trim(); }
export async function power(s: Server, on: boolean): Promise<void> { await script(s, `${NEED}\n${on ? 'start_app; wait_app || { echo "It did not start. See: deploy logs" >&2; exit 1; }' : 'stop_app; if healthy; then echo "It still answers. Another copy may be running" >&2; exit 1; fi'}`); }
/** Long secrets never reach the screen. */
export const hide = (t: string): string => t.replace(/\b(sk-|nvapi-|gsk_|AIza|ghp_|github_pat_|hf_)[A-Za-z0-9_-]{8,}/g, "$1…").replace(/((?:key|token|password|secret)["']?\s*[:=]\s*["']?)[^\s"',]{6,}/gi, "$1…").replace(/(Bearer\s+)\S+/gi, "$1…");
export async function logs(s: Server, lines = 60): Promise<string> { return hide(await script(s, `${NEED}\napp_log ${Math.max(1, Math.min(2000, Math.floor(lines) || 60))}`)); }

const DATA = `--exclude='./models' --exclude='./cache' --exclude='./*.log'`;
/** The app rests while its data is copied, so the database is whole; it starts again even when the copy fails. */
export async function backup(s: Server, file: string): Promise<number> {
  const part = `${file}.part`, out = createWriteStream(part, { mode: 0o600 });
  try { await remote(s, "sh -s", { input: `set -eu\nB="$HOME/.buildbanyan"; D="$HOME/.stitap"; PORT=${Number(s.port)}; export XDG_RUNTIME_DIR="\${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"\n${LIB}\n${NEED}\nWAS=0; healthy && WAS=1; [ $WAS = 0 ] || trap '{ start_app; wait_app; } >/dev/null 2>&1' EXIT; stop_app >/dev/null 2>&1\ntar -czf - -C "$D" ${DATA} .\n`, output: out, ms: 1_800_000 }); }
  finally { await new Promise((r) => out.end(r)); }
  const h = Buffer.alloc(2), fd = openSync(part, "r"); readSync(fd, h, 0, 2, 0); closeSync(fd); if (statSync(part).size < 100 || h[0] !== 0x1f || h[1] !== 0x8b) throw new Error("The backup is not complete. Nothing was replaced"); renameSync(part, file); return statSync(file).size;
}
/** A copy that stays on the server, made before an update. The last two are kept. */
export async function backupThere(s: Server): Promise<string> { return (await script(s, `${NEED}\numask 077; K="$HOME/.stitap-backups"; mkdir -p "$K"; F="$K/before-$(date +%Y%m%d-%H%M%S).tar.gz"; stop_app\ntar -czf "$F.part" -C "$D" ${DATA} . || { rm -f "$F.part"; start_app; echo "The backup failed, so nothing was updated" >&2; exit 1; }\nmv "$F.part" "$F"; ls -1t "$K"/before-*.tar.gz | tail -n +3 | while read -r x; do rm -f "$x"; done; echo "$F"`, {}, { ms: 1_800_000 })).trim().split("\n").pop()!; }
export async function restore(s: Server, file: string): Promise<string> {
  if (!existsSync(file)) throw new Error(`There is no file ${file}`); const tmp = `.stitap-restore-${Date.now()}.tar.gz`;
  await remote(s, `umask 077; cat >"$HOME/${tmp}"`, { input: createReadStream(file), ms: 1_800_000 });
  return (await script(s, `${NEED}\nF="$HOME/$TMP"; trap 'rm -f "$F"' EXIT; umask 077
tar -tzf "$F" >"$F.list" 2>/dev/null || { rm -f "$F.list"; echo "That file is not a backup" >&2; exit 1; }
if grep -qE '(^/|(^|/)\\.\\.(/|$))' "$F.list" || ! grep -qE '^\\./(config\\.yaml|state\\.db)$' "$F.list" || tar -tvzf "$F" | grep -qE '^[^-dl]'; then rm -f "$F.list"; echo "That file is not a BuildBanyan backup, or it is not safe. Nothing was changed" >&2; exit 1; fi; rm -f "$F.list"
N="$HOME/.stitap-new-$$"; mkdir "$N"; tar -xzf "$F" -C "$N"; stop_app; O="$HOME/.stitap-old-$(date +%Y%m%d-%H%M%S)"; [ ! -d "$D" ] || mv "$D" "$O"; mv "$N" "$D"; chmod 700 "$D"; start_app
wait_app || { stop_app; rm -rf "$HOME/.stitap-failed"; mv "$D" "$HOME/.stitap-failed"; mv "$O" "$D"; start_app; echo "It did not start with that backup, so your earlier data is back" >&2; exit 1; }; echo "$O"`, { TMP: tmp }, { ms: 600_000 })).trim().split("\n").pop()!;
}
export async function remove(s: Server, data: boolean): Promise<void> {
  await script(s, `NODE=$(find_node) || NODE=true\nstop_app; if has_systemd; then systemctl --user disable buildbanyan >/dev/null 2>&1 || true; rm -f "$HOME/.config/systemd/user/buildbanyan.service"; systemctl --user daemon-reload || true; fi; rm -rf "$B"${data ? '; rm -rf "$D" "$HOME/.stitap-backups"' : ""}`);
}
/** The hash of a password, or a web address to answer to. */
export async function setPassword(s: Server, pw: string): Promise<void> { await remote(s, `sh -c ${quote(`B="$HOME/.buildbanyan"; N="$B/node/bin/node"; [ -x "$N" ] || N=node; "$N" "$B/current/agent/bin/harness.mjs" password set --stdin >/dev/null`)}`, { input: pw + "\n" }); await power(s, true); }
export async function setDomain(s: Server, domain: string): Promise<void> {
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(domain)) throw new Error("Write the address like this: build.example.com");
  await script(s, `${NEED}\n"$NODE" "$B/current/agent/bin/harness.mjs" password domain "$DOMAIN" >&2; start_app; wait_app`, { DOMAIN: domain });
}
export const caddyfile = (domain: string, port: number): string => `${domain} {\n  reverse_proxy 127.0.0.1:${port}\n}\n`;

export async function freePort(from: number): Promise<number> { for (let p = from; p < from + 50; p++) if (await new Promise<boolean>((ok) => { const x = createServer(); x.once("error", () => ok(false)); x.listen(p, "127.0.0.1", () => x.close(() => ok(true))); })) return p; throw new Error("No free port on this computer"); }
/** The app of the server on a port of this computer, until it is closed. */
// A connection of its own: a shared one (ControlMaster in someone's SSH settings) would take the port over and this ssh would end at once
export async function connect(s: Server, from = 7420, path = "api/health"): Promise<{ url: string; child: ChildProcess; ended: Promise<number | null> }> {
  const port = await freePort(from), child = spawn(program(), ["-N", "-o", "ControlMaster=no", "-o", "ControlPath=none", "-o", "ExitOnForwardFailure=yes", "-o", "ServerAliveInterval=20", "-o", "ConnectTimeout=15", "-L", `127.0.0.1:${port}:127.0.0.1:${s.port}`, ...(s.sshPort ? ["-p", String(s.sshPort)] : []), "--", s.target], { stdio: ["inherit", "ignore", "inherit"] }), url = `http://127.0.0.1:${port}/`; let gone = false;
  const ended = new Promise<number | null>((ok) => { child.on("error", () => { gone = true; ok(1); }); child.on("close", (c) => { gone = true; ok(c); }); });
  for (let i = 0; i < 240 && !gone; i++) { if (await fetch(url + path, { redirect: "manual", signal: AbortSignal.timeout(2000) }).then((r) => r.status < (path ? 400 : 500), () => false)) return { url, child, ended }; await new Promise((r) => setTimeout(r, 500)); }
  child.kill(); throw new Error(`Could not reach it on ${s.target}. See: deploy status`);
}

// the servers this person has used, so later commands need no name
const book = () => join(process.env.STITAP_ROOT ?? join(homedir(), ".stitap"), "servers.json");
export function known(): Server[] { try { return JSON.parse(readFileSync(book(), "utf8")); } catch { return []; } }
export function remember(s: Server | null, forget?: string): void { const l = known().filter((x) => x.target !== (s?.target ?? forget)); mkdirSync(join(book(), ".."), { recursive: true }); writeFileSync(book(), JSON.stringify(s ? [s, ...l] : l, null, 1), { mode: 0o600 }); }
