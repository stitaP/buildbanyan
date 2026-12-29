/** A finished project beside BuildBanyan on the same server: a website, or a Node.js app with its data. It gets its own folder, port and settings,
 *  runs as its own service, and Node keeps it out of every other folder, so it cannot read BuildBanyan's keys. */
import { execFileSync } from "node:child_process";
import { closeSync, createReadStream, createWriteStream, existsSync, lstatSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import { TEMPLATES_DIR } from "../tools/sitetemplate.js";
import { hide, remote, script, type Server } from "./deploy.js";

export interface Plan { dir: string; name: string; kind: "site" | "app"; start: string; build: boolean; files: string[]; bytes: number; keep: { path: string; dir: boolean }[]; data: string[]; left: string[]; envNames: string[]; packages: number; trust: boolean }
export interface Options { name?: string; start?: string; skip?: string[]; keep?: string[]; trust?: boolean; build?: boolean }
export interface AppInfo { name: string; kind: string; version: string; port: number; up: boolean; address: string; walled: boolean }
export interface Result { ok: boolean; back: string; port: number; walled: boolean; first: number; log: string; linger: boolean }

export const checkName = (n: string): string => { if (!/^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/.test(n)) throw new Error(`"${n}" cannot be a name. Use small letters, digits and dashes: --name my-shop`); return n; };
const slug = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "");
const json = (f: string): any => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };
const isFile = (f: string) => { try { return statSync(f).isFile(); } catch { return false; } };

// never sent: other people's code, history, notes of the agents, and whatever may hold a secret
const NEVER_DIR = /^(node_modules|\.git|\.hg|\.svn|\.stitap.*|\.vscode|\.idea|\.cache|__pycache__|\.venv|venv|coverage|\.ssh|\.aws|\.gnupg)$/;
const NEVER_FILE = /^(\.DS_Store|\.env(?!\.example$).*|\.npmrc|\.netrc|\.stitap.*|.*\.(log|pem|key|p12|pfx|jks|keystore|traineddata)|cookies.*\.txt|id_(rsa|ed25519|ecdsa).*|.*(service-?account|adminsdk|credentials).*\.json)$/i;
const DATA_FILE = /\.(db|sqlite3?)(-(wal|shm|journal))?$/i, OUT = ["dist", "build", "out", ".next", ".output"];
const SECRET = /\b(sk-(?:ant-|or-|proj-)?[A-Za-z0-9_-]{24,}|nvapi-[A-Za-z0-9_-]{30,}|gsk_[A-Za-z0-9]{30,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|hf_[A-Za-z0-9]{30,})|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
export const LIMIT = 300e6;

/** `npm run x` inside a start command is looked up, so that what runs is the program itself and it can be stopped. */
function follow(cmd: string, scripts: Record<string, string>, depth = 0): string {
  const m = /^\s*(?:npm|pnpm|yarn)\s+(?:run\s+)?([\w:.-]+)\s*$/.exec(cmd); if (!m || depth > 4) return cmd.trim();
  if (!scripts[m[1]]) throw new Error(`package.json has no "${m[1]}" script`); return follow(scripts[m[1]], scripts, depth + 1);
}
function startOf(dir: string, o: Options): { kind: "site" | "app"; start: string } {
  const pkg = json(join(dir, "package.json")), scripts = pkg?.scripts ?? {}, deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  const site = (sub: string, app = false) => ({ kind: "site" as const, start: `node "$BB_FILES/site.mjs" ${sub}${app ? " app" : ""}` });
  let cmd: string = o.start ?? scripts.start ?? ""; if (cmd) cmd = follow(cmd, scripts); if (!o.start && /^(npx\s+)?(vite|react-scripts|serve|http-server|live-server)\b/.test(cmd)) cmd = "";
  if (cmd) {
    if (/[;&|<>`\n]|\$\(/.test(cmd)) throw new Error(`The start command does several things: ${cmd}\nName the one program to run: --start "node server.mjs"`);
    if (!/^(\w+=\S*\s+)*(cross-env\s+)?(\w+=\S*\s+)*(node|next|nuxt|remix-serve|react-router-serve|astro|fastify|tsx)\b/.test(cmd)) throw new Error(`This start command is not a Node.js program: ${cmd}\nWebsites and Node.js apps can be deployed today`);
    return { kind: "app", start: cmd.replace(/\bcross-env\s+/, "") };
  }
  for (const f of ["server.mjs", "server.js", "src/server.mjs", "src/server.js"]) if (isFile(join(dir, f))) return { kind: "app", start: `node ${f}` };
  if (deps.vite || deps["react-scripts"]) return site(deps.vite ? "dist" : "build", true);
  const inner = existsSync(join(dir, "apps")) ? readdirSync(join(dir, "apps")).filter((a) => /^[\w.-]+$/.test(a)).flatMap((a) => ["server.mjs", "server.js"].map((f) => `apps/${a}/${f}`)).filter((f) => isFile(join(dir, f))) : [];
  if (inner.length === 1) return { kind: "app", start: `node ${inner[0]}` }; if (inner.length) throw new Error(`There are ${inner.length} programs here. Choose one, for example: --start "node ${inner[0]}"`);
  for (const d of [".", "dist", "build", "out", "public", "site"]) if (isFile(join(dir, d, "index.html"))) return site(d);
  throw new Error(`${dir} has no index.html and no start command. Tell me how it starts: --start "node server.mjs"`);
}

function walk(dir: string, rel: string, out: string[]): void {
  for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) { const p = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) { if (!NEVER_DIR.test(e.name)) walk(dir, p, out); } else out.push(p); }
}
const under = (p: string, tops: string[]) => tops.some((t) => p === t || p.startsWith(t + "/"));
const cleanPath = (p: string) => { const x = p.replace(/^\.\//, "").replace(/\/+$/, ""); if (!/^[\w. @+-]+(\/[\w. @+-]+)*$/.test(x) || x.split("/").some((y) => y === ".." || y === ".")) throw new Error(`Not a path inside the project: ${p}`); return x; };

/** Whether Node.js has to be downloaded there first. */
export const needsNode = async (s: Server): Promise<boolean> => (await on(s, "app", 'if app_node >/dev/null || fits "$B/node/bin/node"; then echo no; else echo yes; fi')).trim() === "yes";
/** What would be sent and how it would run. Reads only. */
export function plan(folder: string, o: Options = {}): Plan {
  if (!existsSync(resolve(folder)) || !statSync(resolve(folder)).isDirectory()) throw new Error(`There is no folder ${folder}`);
  const dir = realpathSync(resolve(folder)), pkg = json(join(dir, "package.json")), run = startOf(dir, o), name = checkName(o.name ?? (slug(basename(dir)) || "app")), skip = (o.skip ?? []).map(cleanPath);
  let all: string[] = [];
  try { all = execFileSync("git", ["-C", dir, "ls-files", "-co", "--exclude-standard", "-z"], { encoding: "utf8", maxBuffer: 256e6, stdio: ["ignore", "pipe", "ignore"] }).split("\0").filter(Boolean); } catch { /* not a git folder */ }
  if (!all.length) walk(dir, "", all); else for (const d of OUT) if (existsSync(join(dir, d))) walk(dir, d, all);   // what a build makes is often not in git
  const app = run.kind === "app", keep: Plan["keep"] = app ? ["data", "uploads", "storage"].filter((d) => d === "data" || existsSync(join(dir, d))).map((path) => ({ path, dir: true })) : [];
  if (app) for (const f of readdirSync(dir)) if (/\.(db|sqlite3?|key)$/i.test(f) && isFile(join(dir, f))) keep.push({ path: cleanPath(f), dir: false });
  for (const p of (o.keep ?? []).map(cleanPath)) if (!keep.some((k) => k.path === p)) keep.push({ path: p, dir: existsSync(join(dir, p)) ? statSync(join(dir, p)).isDirectory() : !/\.\w+$/.test(p) });
  const kept = keep.map((k) => k.path), files: string[] = [], left = new Set<string>(), sizes: Record<string, number> = {}; let bytes = 0;
  for (const p of [...new Set(all)].sort()) {
    const parts = p.split("/"), last = parts[parts.length - 1]; if (parts.slice(0, -1).some((x) => NEVER_DIR.test(x)) || p.startsWith(".next/cache/") || under(p, kept) || under(p, skip)) continue;
    if (NEVER_FILE.test(last) || DATA_FILE.test(last) || /[\n\r]/.test(p)) { left.add(p); continue; }
    let st; try { st = lstatSync(join(dir, p)); if (st.isSymbolicLink()) { if (!realpathSync(join(dir, p)).startsWith(dir + sep)) { left.add(p); continue; } } else if (!st.isFile()) continue; } catch { continue; }
    files.push(p); bytes += st.size; sizes[parts[0]] = (sizes[parts[0]] ?? 0) + st.size;
  }
  const big = Object.entries(sizes).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (bytes > LIMIT) throw new Error(`The project has ${(bytes / 1e6).toFixed(0)} MB to send, and ${LIMIT / 1e6} MB is the most. The biggest parts: ${big.map(([k, v]) => `${k} (${(v / 1e6).toFixed(0)} MB)`).join(", ")}.\nLeave out what the app does not need: --skip ${big[0][0]}`);
  for (const p of files) { const f = join(dir, p), st = statSync(f); if (st.isFile() && st.size < 2e6 && SECRET.test(readFileSync(f, "latin1"))) throw new Error(`${p} seems to hold a secret key, so nothing is sent. Take the key out, or leave the file out: --skip ${p}`); }
  const env = isFile(join(dir, ".env")) ? Object.keys(readEnv(join(dir, ".env"))) : [], data = keep.filter((k) => existsSync(join(dir, k.path)) && (!k.dir || readdirSync(join(dir, k.path)).length)).map((k) => k.path);
  return { dir, name, ...run, build: o.build !== false && !!pkg?.scripts?.build, files, bytes, keep, data, left: [...left], envNames: env, packages: Object.keys(pkg?.dependencies ?? {}).length, trust: !!o.trust };
}
export function readEnv(f: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of readFileSync(f, "utf8").split(/\r?\n/)) { const m = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(l); if (!m) continue; const q = /^(["'])(.*)\1$/.exec(m[2]); out[m[1]] = q ? q[2] : m[2].replace(/(^|\s+)#.*$/, ""); }
  return out;
}
export function describe(p: Plan, there: AppInfo | null, o: { withData?: boolean; withEnv?: boolean; node?: boolean } = {}): string[] {
  const needs = p.kind === "app" && p.packages > 0;
  return [
    ...(p.build ? ["Build it on this computer: npm run build"] : []),
    ...(o.node ? ["Download Node.js from nodejs.org (about 55 MB) into ~/.buildbanyan-apps on the server, and check it"] : []),
    `Send ${p.files.length} file${p.files.length === 1 ? "" : "s"} (${p.bytes < 1e5 ? `${Math.ceil(p.bytes / 1e3)} KB` : `${(p.bytes / 1e6).toFixed(1)} MB`}) from ${p.dir}`,
    ...(needs ? [`Install its ${p.packages === 1 ? "one package" : `${p.packages} packages`} on the server${p.trust ? "" : ", without running their install scripts"}`] : []),
    p.kind === "site" ? "Serve it as a website" : `Run it: ${p.start}`,
    ...(p.kind === "app" ? [p.trust ? "Let it read every file your user can read there, also BuildBanyan's keys (--trust)" : "Keep it inside its own folder: it cannot read BuildBanyan's keys or start other programs"] : []),
    ...(p.data.length ? [o.withData ? `Send its data too, if the server has none: ${p.data.join(", ")}` : `Leave its data here: ${p.data.join(", ")}. ${there ? "The server keeps its own" : "The app starts empty there. To send it: --with-data"}`] : []),
    ...(p.envNames.length ? [o.withEnv ? `Send these settings from .env: ${p.envNames.join(", ")}` : `Leave .env here. It has ${p.envNames.join(", ")}. To send them: --with-env`] : []),
    there ? `Replace version ${there.version}. If the new one does not answer, the old one comes back` : "Listen on the server only. No port is opened to the internet",
  ];
}

const LIB = `
AA="$(cd "$HOME" && pwd -P)/.buildbanyan-apps"; A="$AA/$NAME"; UNIT="bb-app-$NAME"; UF="$HOME/.config/systemd/user/$UNIT.service"
fits() { [ -n "$1" ] && [ -x "$1" ] && "$1" --permission -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||a===22&&b>=13?0:1)' >/dev/null 2>&1; }
app_node() { for n in "$AA/.node/bin/node" "$(command -v node 2>/dev/null || true)" "$HOME"/.nvm/versions/node/*/bin/node; do case "$n" in "$B"/*) continue;; esac; if fits "$n"; then echo "$n"; return 0; fi; done; return 1; }
unit() { has_systemd && [ -f "$UF" ]; }
a_alive() { [ -f "$A/pid" ] && kill -0 "$(cat "$A/pid")" 2>/dev/null; }
a_up() { "$NODE" -e 'fetch("http://127.0.0.1:"+process.argv[1]+"/",{redirect:"manual",signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))' "$(cat "$A/port")"; }
a_stop() {
  if unit; then systemctl --user stop "$UNIT" 2>/dev/null || true; fi
  if a_alive; then P=$(cat "$A/pid"); kill "$P" 2>/dev/null || true; i=0; while kill -0 "$P" 2>/dev/null && [ $i -lt 40 ]; do sleep 0.25; i=$((i+1)); done; kill -9 "$P" 2>/dev/null || true; fi; rm -f "$A/pid"
  # a data file that the app wrote anew, in place of the link to it, goes back to where data lives
  if [ -f "$A/current/.bb-keep" ]; then while read -r t k; do if [ "$t" = f ] && [ -f "$A/current/$k" ] && [ ! -L "$A/current/$k" ]; then mv -f "$A/current/$k" "$A/shared/$k"; ln -s "$A/shared/$k" "$A/current/$k"; fi; done <"$A/current/.bb-keep"; fi
}
a_start() { if unit; then systemctl --user restart "$UNIT"; else a_stop; nohup sh "$A/run.sh" >"$A/app.log" 2>&1 </dev/null & echo $! >"$A/pid"; fi; }
a_falls() { if unit; then systemctl --user show "$UNIT" -p NRestarts --value 2>/dev/null || echo 0; else echo 0; fi; }
a_wait() { i=0; F=$(a_falls); while [ $i -lt 40 ]; do if a_up; then return 0; fi; if [ "$(a_falls)" -ge $((F+2)) ]; then return 1; fi; if [ -f "$A/pid" ] && ! a_alive; then return 1; fi; sleep 1; i=$((i+1)); done; return 1; }
a_log() { if unit; then journalctl --user -u "$UNIT" -n "$(($1*4))" --no-pager -o cat 2>/dev/null; else tail -n "$(($1*4))" "$A/app.log" 2>/dev/null; fi | grep -vE "^($UNIT\\.service: |(Started|Stopping|Stopped) $UNIT\\.service)|SecurityWarning: The flag --allow-|^\\(Use .node --trace-warnings|^ +at .*\\(?node:internal/" | tail -n "$1" || true; }
a_use() { rm -f "$A/next"; ln -s "$A/releases/$1" "$A/next"; "$NODE" -e 'require("fs").renameSync(process.argv[1],process.argv[2])' "$A/next" "$A/current"; }
`;
const NEED = '[ -e "$A/current" ] || { echo "There is no app called $NAME on this server. See: deploy apps" >&2; exit 3; }\nNODE=$(app_node) || { echo "Node.js is missing on the server. Deploy the app once more" >&2; exit 3; }';
const on = (s: Server, name: string, body: string, vars: Record<string, string | number> = {}, ms = 120_000, output?: NodeJS.WritableStream) => script(s, `${LIB}\n${body}`, { NAME: checkName(name), ...vars }, { ms, ...(output ? { output } : {}) });

export async function list(s: Server): Promise<AppInfo[]> {
  const t = await script(s, `for d in "$HOME"/.buildbanyan-apps/*/; do [ -e "$d/current" ] || continue; NAME=$(basename "$d"); ${LIB}
NODE=$(app_node || true); U=0; if [ -n "$NODE" ] && a_up; then U=1; fi; echo "app=$NAME|$(cat "$A/current/.bb-kind")|$(cat "$A/current/.bb-version")|$(cat "$A/port")|$U|$(cat "$A/address" 2>/dev/null || true)|$(cat "$A/current/.bb-wall")"; done`);
  return [...t.matchAll(/^app=(.*)$/gm)].map((m) => { const [name, kind, version, port, up, address, wall] = m[1].split("|"); return { name, kind, version, port: Number(port), up: up === "1", address, walled: wall === "yes" }; });
}

/** Files as one archive in a temporary folder of this computer. */
function pack(dir: string, paths: string[], file: string): string {
  execFileSync("tar", ["-czf", file, "-C", dir, "--null", "-T", "-"], { input: paths.map((p) => `./${p}`).join("\0"), env: { ...process.env, COPYFILE_DISABLE: "1" }, stdio: ["pipe", "ignore", "pipe"], maxBuffer: 1e7 }); return file;
}
/** Send it, make it ready beside the version that runs, change over, and go back when the new one does not answer. */
export async function deploy(s: Server, p: Plan, o: { withData?: boolean; withEnv?: boolean; say?: (t: string) => void } = {}): Promise<Result & { version: string }> {
  const sub = /site\.mjs" (\S+)/.exec(p.start)?.[1]; if (p.kind === "site" && !isFile(join(p.dir, sub!, "index.html"))) throw new Error(`There is no ${sub}/index.html. Build the project first`);
  const say = o.say ?? (() => undefined), T = mkdtempSync(join(tmpdir(), "bb-app-")), version = new Date().toISOString().replace(/[-:.Z]/g, "").replace("T", "-");
  const send = (file: string, to: string) => remote(s, `umask 077; mkdir -p "$HOME/.buildbanyan-apps/${checkName(p.name)}"; cat >"$HOME/.buildbanyan-apps/${p.name}/${to}"`, { input: createReadStream(file), ms: 1_800_000 });
  say("Sending…"); await send(pack(p.dir, p.files, join(T, "files.tar.gz")), "in.tar.gz");
  if (o.withData && p.data.length) await send(pack(p.dir, p.data.flatMap((d) => { if (!statSync(join(p.dir, d)).isDirectory()) return [d]; const l: string[] = []; walk(p.dir, d, l); return l; }), join(T, "data.tar.gz")), "data.tar.gz");
  for (const f of ["guard.mjs", "site.mjs"]) await send(join(TEMPLATES_DIR, "deploy", f), `${f}.new`);
  if (o.withEnv && p.envNames.length) await setEnv(s, p.name, readEnv(join(p.dir, ".env")), false);
  say(p.kind === "app" && p.packages ? "Installing its packages on the server…" : "Making it ready…");
  await on(s, p.name, `
umask 077; mkdir -p "$A/releases" "$A/shared" "$A/tmp" "$A/home"; chmod 700 "$AA" "$A"; mv "$A/guard.mjs.new" "$A/guard.mjs"; mv "$A/site.mjs.new" "$A/site.mjs"
if ! NODE=$(app_node); then
  if fits "$B/node/bin/node"; then mkdir -p "$AA/.node"; cp -R "$B/node/." "$AA/.node/"; else get_node "$AA/.node"; fi
  NODE=$(app_node) || { echo "Node.js 22.13 or newer could not be put on the server" >&2; exit 1; }
fi
N="$A/releases/new-$$"; mkdir "$N"; trap 'rm -rf "\${N:?}"; rm -f "$A/in.tar.gz" "$A/data.tar.gz"' EXIT; tar -xzf "$A/in.tar.gz" -C "$N"
if [ -f "$A/data.tar.gz" ] && [ -z "$(ls -A "$A/shared")" ]; then tar -xzf "$A/data.tar.gz" -C "$A/shared"; fi
if [ "$INSTALL" = 1 ]; then
  ND=$(dirname "$NODE"); C=install; if [ -f "$N/package-lock.json" ]; then C=ci; fi; X=--ignore-scripts; [ "$TRUST" = 0 ] || X=
  (cd "$N" && env -i HOME="$A/home" PATH="$ND:/usr/local/bin:/usr/bin:/bin" npm "$C" --omit=dev --no-audit --no-fund $X >"$A/install.log" 2>&1 </dev/null) || { tail -n 15 "$A/install.log" >&2; exit 1; }
fi
printf '%s' "$KEEP" >"$N/.bb-keep"
while read -r t k; do mkdir -p "$(dirname "$N/$k")" "$(dirname "$A/shared/$k")"; if [ "$t" = d ]; then mkdir -p "$A/shared/$k"; fi; ln -s "$A/shared/$k" "$N/$k"; done <"$N/.bb-keep"
printf '%s' "$START" >"$N/.bb-start"; echo "$KIND" >"$N/.bb-kind"; echo "$V" >"$N/.bb-version"
G="--import=\\"file://$("$NODE" -p 'encodeURI(process.argv[1])' "$A/guard.mjs")\\""; W=no
if [ "$TRUST" = 0 ]; then O="$G --permission \\"--allow-fs-read=$A/*\\" \\"--allow-fs-write=$A/*\\" --allow-worker --allow-addons"
  for E in "$O --allow-net" "$O"; do if (cd "$A" && NODE_OPTIONS="$E" BB_PORT=1 "$NODE" -e 0) >/dev/null 2>&1; then G=$E; W=yes; break; fi; done
  [ $W = yes ] || { echo "Node.js on the server cannot keep the app inside its folder. To run it all the same: --trust" >&2; exit 1; }
fi
printf '%s' "$G" >"$N/.bb-options"; echo $W >"$N/.bb-wall"
if [ ! -f "$A/port" ]; then "$NODE" -e '
const fs=require("fs"),net=require("net"),d=process.argv[1],used=new Set(fs.readdirSync(d).map(n=>{try{return +fs.readFileSync(d+"/"+n+"/port","utf8")}catch{return 0}}));
(async()=>{for(let p=8100;p<8600;p++)if(!used.has(p)&&await new Promise(ok=>{const s=net.createServer();s.once("error",()=>ok(false));s.listen(p,"127.0.0.1",()=>s.close(()=>ok(true)))})){console.log(p);return}process.exit(1)})()' "$AA" >"$A/port.new"; mv "$A/port.new" "$A/port"; fi
mv "$N" "$A/releases/$V"`, { V: version, KIND: p.kind, START: p.start, TRUST: p.trust ? 1 : 0, INSTALL: p.kind === "app" && p.packages ? 1 : 0, KEEP: p.keep.map((k) => `${k.dir ? "d" : "f"} ${k.path}\n`).join("") }, 1_200_000);
  say("Starting…"); return { version, ...await change(s, p.name, version) };
}
/** Point the app to a version. The one before it is kept, and comes back when this one does not answer. */
async function change(s: Server, name: string, version: string): Promise<Result> {
  const t = await on(s, name, `
NODE=$(app_node); OLD=$(cat "$A/current/.bb-version" 2>/dev/null || true); umask 077
cat >"$A/run.sh" <<EOF
#!/bin/sh
A="$A"
cd "\\$A/current" && cd "\\$(pwd -P)" || exit 1
exec env -i HOME="\\$A/home" TMPDIR="\\$A/tmp" LANG=C.UTF-8 PATH="$(dirname "$NODE"):\\$(pwd)/node_modules/.bin:/usr/local/bin:/usr/bin:/bin" NODE_ENV=production PORT=$(cat "$A/port") BB_PORT=$(cat "$A/port") HOST=127.0.0.1 BB_FILES="\\$A" BB_ENV_FILE="\\$A/env.json" NODE_OPTIONS="\\$(cat .bb-options)" /bin/sh -c "exec env \\$(cat .bb-start)"
EOF
if has_systemd; then mkdir -p "$(dirname "$UF")"; printf '[Unit]\\nDescription=%s, deployed with BuildBanyan\\n\\n[Service]\\nExecStart=/bin/sh %%h/.buildbanyan-apps/%s/run.sh\\nRestart=on-failure\\nRestartSec=5\\nUMask=0077\\nNoNewPrivileges=yes\\n\\n[Install]\\nWantedBy=default.target\\n' "$NAME" "$NAME" >"$UF"; systemctl --user daemon-reload; systemctl --user enable "$UNIT" >/dev/null 2>&1; stay; fi
a_stop; if [ -n "$OLD" ] && [ -n "$(ls -A "$A/shared")" ] && [ "$(du -sk "$A/shared" | cut -f1)" -lt 200000 ]; then tar -czf "$A/data-before.new" -C "$A/shared" . && mv "$A/data-before.new" "$A/data-before.tar.gz"; fi
a_use "$V"; a_start
if a_wait; then if [ -n "$OLD" ] && [ "$OLD" != "$V" ]; then echo "$OLD" >"$A/previous"; fi; echo "result=ok"; echo "port=$(cat "$A/port")"; echo "wall=$(cat "$A/current/.bb-wall")"; "$NODE" -e 'fetch("http://127.0.0.1:"+process.argv[1]+"/",{redirect:"manual"}).then(r=>{console.log("first="+r.status);process.exit()},()=>process.exit())' "$(cat "$A/port")"
else echo "log<<"; a_log 12; echo ">>log"; a_stop
  if [ -n "$OLD" ] && [ "$OLD" != "$V" ]; then a_use "$OLD"; a_start; if a_wait; then echo "back=$OLD"; fi
  else rm -f "$A/current"; if unit; then systemctl --user disable "$UNIT" >/dev/null 2>&1 || true; rm -f "$UF"; systemctl --user daemon-reload; fi; fi; echo "result=failed"; fi
KEEP="$(cat "$A/current/.bb-version" 2>/dev/null || true) $(cat "$A/previous" 2>/dev/null || true)"; for r in "$A"/releases/*; do n=$(basename "$r"); case " $KEEP " in *" $n "*) ;; *) rm -rf "\${A:?}/releases/\${n:?}";; esac; done`, { V: version }, 240_000);
  return { ok: /^result=ok$/m.test(t), back: /^back=(\S+)/m.exec(t)?.[1] ?? "", port: Number(/^port=(\d+)/m.exec(t)?.[1] ?? 0), walled: /^wall=yes$/m.test(t), first: Number(/^first=(\d+)/m.exec(t)?.[1] ?? 0), linger: !/^linger=no$/m.test(t), log: hide(/log<<\n([\s\S]*?)>>log/.exec(t)?.[1] ?? "") };
}
/** Why it did not start, when the reason is one we know. */
export function hint(log: string, p?: Plan): string {
  if (/ERR_ACCESS_DENIED/.test(log)) return `The app wanted something outside its own folder (${/permission: '(\w+)'/.exec(log)?.[1] ?? "see above"}). If you trust it with everything on the server, add --trust`;
  if (/could not locate the bindings|\.node'|invalid ELF|was compiled against/i.test(log)) return "One of its packages needs its install script. If you trust it, add --trust";
  if (/ERR_MODULE_NOT_FOUND|Cannot find module|Cannot find package/.test(log)) return "A file or package is missing. Is it listed in package.json, and not left out?";
  if (/ENOENT/.test(log) && p?.data.length) return `It misses a file. Its data stayed on this computer (${p.data.join(", ")}). To send it, add --with-data`;
  return p?.envNames.length ? "Does it need the settings in your .env? Add --with-env" : "";
}
export async function rollback(s: Server, name: string): Promise<Result & { version: string }> {
  const v = (await on(s, name, `${NEED}\nV=$(cat "$A/previous" 2>/dev/null || true); if [ -n "$V" ] && [ -d "$A/releases/$V" ]; then echo "$V"; fi`)).trim(); if (!v) throw new Error(`There is no earlier version of ${name} on the server`); return { version: v, ...await change(s, name, v) };
}
export async function power(s: Server, name: string, up: boolean): Promise<void> { await on(s, name, `${NEED}\n${up ? 'a_start; a_wait || { echo "It did not start. See: deploy app logs $NAME" >&2; exit 1; }' : "a_stop"}`); }
export async function logs(s: Server, name: string, lines = 60): Promise<string> { return hide(await on(s, name, `${NEED}\na_log ${Math.max(1, Math.min(2000, Math.floor(lines) || 60))}`)); }

/** Settings of the app, such as its keys. The values travel through SSH's input. An empty value takes the setting away. */
export async function setEnv(s: Server, name: string, values: Record<string, string>, restart = true): Promise<void> {
  const v = { ...values }; for (const k of Object.keys(v)) if (!/^[A-Za-z_]\w*$/.test(k) || /^(BB_\w+|NODE_OPTIONS|PORT|HOST|PATH|HOME|LD_\w+)$/.test(k)) { if (restart) throw new Error(`${k} cannot be set`); delete v[k]; }
  const js = `const fs=require("fs"),f=process.argv[1];let o={};try{o=JSON.parse(fs.readFileSync(f,"utf8"))}catch{}const n=JSON.parse(fs.readFileSync(0,"utf8"));for(const k in n)if(n[k]==="")delete o[k];else o[k]=n[k];fs.writeFileSync(f+".new",JSON.stringify(o),{mode:0o600});fs.renameSync(f+".new",f)`;
  // the app may be new here and Node may not be there yet, so the values wait in a file that only this user can read
  await remote(s, `umask 077; A="$HOME/.buildbanyan-apps/${checkName(name)}"; mkdir -p "$A"; cat >"$A/env.in"`, { input: JSON.stringify(v) });
  await on(s, name, `umask 077; trap 'rm -f "$A/env.in"' EXIT; if NODE=$(app_node) || NODE=$(find_node); then "$NODE" -e '${js}' "$A/env.json" <"$A/env.in"; else [ ! -f "$A/env.json" ] || { echo "Node.js is missing on the server" >&2; exit 1; }; cp "$A/env.in" "$A/env.json"; fi${restart ? `\n${NEED}\na_start; a_wait || { echo "The setting is saved, but the app does not answer. See: deploy app logs $NAME" >&2; exit 1; }` : ""}`);
}
export async function envNames(s: Server, name: string): Promise<string[]> { return (await on(s, name, `${NEED}\n"$NODE" -e 'try{for(const k in JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")))console.log(k)}catch{}' "$A/env.json"`)).split("\n").filter(Boolean); }
export async function setAddress(s: Server, name: string, domain: string): Promise<number> {
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(domain)) throw new Error("Write the address like this: shop.example.com"); return Number((await on(s, name, `${NEED}\necho "$DOMAIN" >"$A/address"; cat "$A/port"`, { DOMAIN: domain })).trim());
}
/** The app's data as a file here. The app rests while it is copied. */
export async function backup(s: Server, name: string, file: string): Promise<number> {
  const part = `${file}.part`, out = createWriteStream(part, { mode: 0o600 });
  try { await on(s, name, `${NEED}\nWAS=0; if a_up; then WAS=1; fi; [ $WAS = 0 ] || trap '{ a_start; a_wait; } >/dev/null 2>&1' EXIT; a_stop >/dev/null 2>&1; tar -czf - -C "$A/shared" .`, {}, 1_800_000, out); } finally { await new Promise((r) => out.end(r)); }
  const h = Buffer.alloc(2), fd = openSync(part, "r"); readSync(fd, h, 0, 2, 0); closeSync(fd); if (h[0] !== 0x1f || h[1] !== 0x8b) throw new Error("The backup is not complete. Nothing was replaced"); renameSync(part, file); return statSync(file).size;
}
/** Its data and settings stay on the server unless they are to go too. */
export async function remove(s: Server, name: string, data: boolean): Promise<void> {
  await on(s, name, `[ -d "$A" ] || { echo "There is no app called $NAME on this server" >&2; exit 3; }\na_stop; if has_systemd; then systemctl --user disable "$UNIT" >/dev/null 2>&1 || true; rm -f "$UF"; systemctl --user daemon-reload || true; fi
rm -f "$A/current" "$A/previous" "$A/run.sh" "$A/address"; rm -rf "\${A:?}/releases" "\${A:?}/tmp" "\${A:?}/home"${data ? '; rm -rf "\${AA:?}/\${NAME:?}"' : ""}`);
}
