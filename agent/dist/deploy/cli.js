/** `harness deploy …`: what the person types and sees. */
import { existsSync, mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { ask, askSecret, canAsk } from "../cli/ask.js";
import { appCli } from "./app-cli.js";
import * as D from "./deploy.js";
export const HELP = `Put BuildBanyan on a machine that stays on, and use it from anywhere.

  deploy <me@server>            look at the server, show each step, ask, then install
      --dry-run                 only show the steps        --yes  do not ask
      --base-url <address> -m <model>   the AI service it uses there (default: the one you use here)
      --port <n>                port on the server (7420)  --ssh-port <n>
  deploy connect                open it in your browser, until you press Ctrl+C
  deploy status | logs          is it running? what does it say?
  deploy stop | start
  deploy update                 a newer version; the old one comes back if the new one fails
  deploy rollback               the version before the last update
  deploy backup [file]          your chats, boards and settings, as a file on this computer
  deploy restore <file>         put a backup back
  deploy password               ask for a password on its pages
  deploy open <web address>     the steps for your own address with HTTPS
  deploy remove [--with-data]   take it off the server

  deploy app <folder>           put a project you made on the server too: a website or a Node.js app
  deploy apps                   the projects that are there         deploy app help  shows the rest

The commands after the first one use the last server. Name another with --server <me@server>.`;
const VERBS = ["connect", "status", "logs", "stop", "start", "update", "rollback", "backup", "restore", "password", "open", "remove"];
const local = (u) => { try {
    const h = new URL(u).hostname;
    return /^(localhost|0\.0\.0\.0|\[::1\]|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.endsWith(".local");
}
catch {
    return true;
} };
export async function deployCli(argv, cfg, openBrowser) {
    if (argv[0] === "app" || argv[0] === "apps")
        return appCli(argv, openBrowser);
    const words = [], o = {}, takes = ["--ssh-port", "--port", "--repo", "--ref", "--server", "--base-url", "-m", "--model", "-p", "--profile", "-n"], bare = ["--yes", "--dry-run", "--with-data", "--no-open", "--help"];
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (takes.includes(a)) {
            if (argv[i + 1] === undefined)
                throw new Error(`${a} needs a value`);
            o[a.replace(/^-+/, "")] = argv[++i];
        }
        else if (bare.includes(a))
            o[a.slice(2)] = "1";
        else if (a.startsWith("-"))
            throw new Error(`Unknown option ${a}. See: deploy help`);
        else
            words.push(a);
    }
    const say = (t) => console.log(t);
    let verb = words[0] ?? "";
    if (!verb && !o.server || verb === "help" || o.help)
        return say(HELP);
    const num = (k) => { if (o[k] === undefined)
        return undefined; const n = Number(o[k]); if (!Number.isInteger(n) || n < 1 || n > 65535)
        throw new Error(`--${k} must be a port number`); return n; };
    const isVerb = VERBS.includes(verb), named = o.server ?? (isVerb ? "" : verb), old = named ? D.known().find((x) => x.target === named) : D.known()[0];
    if (!named && !old)
        throw new Error("Which server? Install first: deploy <me@server>");
    const s = { target: D.parseTarget(named || old.target), port: num("port") ?? old?.port ?? 7420, sshPort: num("ssh-port") ?? old?.sshPort }, repo = o.repo ?? D.REPO, ref = o.ref ?? "";
    if (/^-/.test(repo) || /^-/.test(ref))
        throw new Error("--repo and --ref cannot start with a dash");
    const sure = async (q) => { if (o.yes)
        return true; if (!canAsk())
        throw new Error("There is nobody to ask here. Add --yes to go ahead"); return /^y(es)?$/i.test(await ask(`${q} [yes/no] `)); };
    if (!isVerb) {
        say(`Looking at ${s.target}. Nothing is changed yet.`);
        const f = await D.look(s), bad = D.problems(f, s);
        say(`  ${f.distro || f.os}, ${f.arch}, ${(f.freeMB / 1000).toFixed(0)} GB free${f.memMB ? `, ${(f.memMB / 1024).toFixed(1)} GB memory` : ""}${f.nodeVersion ? `, Node.js ${f.nodeVersion}` : ""}`);
        if (bad.length)
            throw new Error(bad.join("\n"));
        if (f.version)
            say(`  BuildBanyan ${f.version} is there${f.running ? " and runs" : ", stopped"}.`);
        let sv = null;
        if (!f.settings) {
            const m = cfg.data.model, base = o["base-url"] ?? m.base_url, same = base === m.base_url, name = o.m ?? o.model ?? (same ? m.name : "");
            if (local(base))
                throw new Error(`Your model runs at ${base}, which the server cannot reach. Choose an online service: --base-url https://… -m <model>`);
            if (!/^https:/.test(base))
                throw new Error("The address of the AI service must start with https://");
            if (!name)
                throw new Error("Which model? Add -m <model>");
            const keyName = (same && m.api_key_env) || "BUILDBANYAN_KEY";
            sv = { base_url: base, name, provider: same ? m.provider ?? "openai" : "openai", keyName, key: (same && cfg.secret(keyName)) || "" };
        }
        say("\nThis will happen on the server, as your own user:");
        D.steps(f, s, sv, repo).forEach((x, i) => say(`  ${i + 1}. ${x}`));
        if (o["dry-run"])
            return say("\nThat was only the list. Nothing was changed.");
        if (!await sure("\nGo ahead?"))
            return say("Nothing was changed.");
        if (sv && !sv.key) {
            if (!canAsk())
                throw new Error(`There is no key for ${sv.base_url} on this computer`);
            sv.key = (await askSecret(`Your key for ${sv.base_url} (it stays hidden): `)).trim();
            if (!sv.key)
                throw new Error("No key was given. Nothing was changed");
        }
        say("Downloading…");
        const v = await D.fetchVersion(s, repo, ref);
        if (sv) {
            say("Sending the settings…");
            await D.sendSettings(s, sv);
        }
        say("Starting…");
        const r = await D.switchTo(s, v);
        if (!r.ok)
            throw new Error(`BuildBanyan ${v} did not start.${r.back ? ` Version ${r.back} runs again.` : ""}\n${r.log}`);
        D.remember(s);
        if (r.log.trim())
            say(r.log.trim());
        return say(`\nBuildBanyan ${v} runs on ${s.target}.\nOpen it:  ./start.sh deploy connect`);
    }
    switch (verb) {
        case "connect": {
            say(`Connecting to ${s.target}…`);
            const c = await D.connect(s);
            say(`BuildBanyan is at ${c.url}\nKeep this window open. Ctrl+C closes the connection; the server keeps working.`);
            if (!o["no-open"])
                openBrowser(c.url);
            process.on("SIGINT", () => c.child.kill());
            await c.ended;
            return say("The connection is closed.");
        }
        case "status": {
            const f = await D.look(s);
            return say(`${s.target}: ${!f.version ? "BuildBanyan is not installed" : `BuildBanyan ${f.version} ${f.running ? "is running" : "is stopped"}`}\n${(f.freeMB / 1000).toFixed(1)} GB free, starts by itself after a restart: ${f.systemd && f.version ? "yes" : "no"}`);
        }
        case "logs": return say(await D.logs(s, Number(o.n) || 60));
        case "stop":
            await D.power(s, false);
            return say("Stopped. Start it again with: deploy start");
        case "start":
            await D.power(s, true);
            return say("Running.");
        case "update": {
            const f = await D.look(s);
            if (!f.version)
                throw new Error("BuildBanyan is not on this server yet. Run: deploy <me@server>");
            const n = await D.newest(repo, s, ref);
            if (!/^[0-9a-f]{12}$/.test(n))
                throw new Error("The newest version could not be read");
            if (n === f.version)
                return say(`${n} is the newest version already.`);
            say(`${f.version} → ${n}. The app rests for a moment, and work that is running stops.`);
            if (!await sure("Update now?"))
                return say("Nothing was changed.");
            say("Downloading…");
            const v = await D.fetchVersion(s, repo, ref);
            say("Making a backup on the server…");
            const b = await D.backupThere(s);
            say("Starting the new version…");
            const r = await D.switchTo(s, v);
            if (!r.ok)
                throw new Error(`The new version did not start.${r.back ? ` Version ${r.back} runs again.` : " The old version did not start either."}\nThe backup is on the server: ${b}\n${r.log}`);
            return say(`Updated to ${v}. Backup on the server: ${b}`);
        }
        case "rollback": {
            const p = await D.previous(s);
            if (!p)
                throw new Error("There is no earlier version on the server");
            if (!await sure(`Go back to ${p}?`))
                return say("Nothing was changed.");
            const r = await D.switchTo(s, p);
            if (!r.ok)
                throw new Error(`Version ${p} did not start.${r.back ? ` ${r.back} runs again.` : ""}\n${r.log}`);
            return say(`Version ${p} runs.`);
        }
        case "backup": {
            const dir = join(homedir(), "BuildBanyan backups");
            if (!words[1])
                mkdirSync(dir, { recursive: true, mode: 0o700 });
            const file = words[1] ? resolve(words[1]) : join(dir, `${s.target.replace(/[^\w.-]/g, "_")}-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.tar.gz`);
            if (existsSync(file))
                throw new Error(`${file} is there already`);
            say("The app rests while its data is copied…");
            const n = await D.backup(s, file);
            return say(`Saved: ${file} (${(n / 1e6).toFixed(1)} MB)\nIt holds your keys and chats. Keep it private.`);
        }
        case "restore": {
            if (!words[1])
                throw new Error("Which file? deploy restore <file>");
            const file = resolve(words[1]);
            if (!existsSync(file))
                throw new Error(`There is no file ${file}`);
            say(`${file}, ${(statSync(file).size / 1e6).toFixed(1)} MB`);
            if (!await sure(`Replace the data on ${s.target}?`))
                return say("Nothing was changed.");
            return say(`Done. The data from before is kept on the server: ${await D.restore(s, file)}`);
        }
        case "password": {
            const a = await askSecret("New password for the app (at least 10 letters): ");
            if (a.length < 10)
                throw new Error("Use at least 10 letters. A short sentence is good");
            if (await askSecret("Once more: ") !== a)
                throw new Error("The two are not the same. Nothing was changed");
            await D.setPassword(s, a);
            return say("The password is set. Every device has to sign in now.");
        }
        case "open": {
            if (!words[1])
                throw new Error("Which address? deploy open build.example.com");
            await D.setDomain(s, words[1].toLowerCase());
            const d = words[1].toLowerCase();
            return say(`BuildBanyan now answers to ${d}. Nothing is open to the internet yet. These last steps are yours:\n\n1. At the company where you bought the address, point ${d} to your server.\n2. On the server, install Caddy, which adds HTTPS for free: https://caddyserver.com/docs/install\n3. Put this into /etc/caddy/Caddyfile:\n\n${D.caddyfile(d, s.port)}\n4. Run: sudo systemctl reload caddy\n\nPorts 80 and 443 must be open. Leave port ${s.port} closed. Then open https://${d} and sign in.`);
        }
        case "remove": {
            const all = !!o["with-data"];
            if (all) {
                if (!canAsk() || (await ask(`This deletes BuildBanyan and all your chats, boards, settings and backups on the server. It cannot be undone.\nType ${s.target} to go on: `)) !== s.target)
                    return say("Nothing was changed.");
            }
            else if (!await sure(`Take BuildBanyan off ${s.target}? Your data stays there`))
                return say("Nothing was changed.");
            await D.remove(s, all);
            D.remember(null, s.target);
            return say(all ? "BuildBanyan and its data are gone from the server." : "BuildBanyan is gone from the server. Your data is still in ~/.stitap there.");
        }
    }
}
