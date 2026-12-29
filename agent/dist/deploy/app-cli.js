/** `harness deploy app …`: a finished project on the person's own server. */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { ask, askSecret, canAsk } from "../cli/ask.js";
import * as A from "./apps.js";
import * as D from "./deploy.js";
export const APP_HELP = `Put a project you made on your server: a website, or a Node.js app with its data.

  deploy app <folder> [me@server]   show each step, ask, then send, start and check it
      --dry-run  only show the steps          --yes  do not ask
      --name <name>                           its name there (default: the folder's name)
      --start "node server.mjs"               how it starts, when that cannot be found
      --with-data   send its data folder, the first time
      --with-env    send the settings in its .env
      --skip a,b    leave these out           --keep a,b   data that stays between versions
      --no-build    do not run "npm run build" first
      --trust       let it start programs and read everything your user can read there
  deploy apps                       what is there, and does it answer?
  deploy app connect <name>         open it in your browser, until you press Ctrl+C
  deploy app address <name> <web address>   the steps for its own address with HTTPS
  deploy app env <name> [SETTING]   see its settings, or type in a value (it stays hidden)
  deploy app logs | stop | start | rollback <name>
  deploy app backup <name> [file]   its data, as a file on this computer
  deploy app remove <name> [--with-data]

Run "deploy app <folder>" again to send a newer version. The last server is used; name another with --server.`;
const VERBS = ["connect", "address", "env", "logs", "stop", "start", "rollback", "backup", "remove"];
export async function appCli(argv, openBrowser) {
    const words = [], o = {}, takes = ["--ssh-port", "--server", "--name", "--start", "--skip", "--keep", "-p", "--profile", "-n"], bare = ["--yes", "--dry-run", "--with-data", "--with-env", "--no-build", "--trust", "--no-open", "--help"];
    for (let i = 1; i < argv.length; i++) {
        const a = argv[i];
        if (takes.includes(a)) {
            if (argv[i + 1] === undefined)
                throw new Error(`${a} needs a value`);
            o[a.replace(/^-+/, "")] = argv[++i];
        }
        else if (bare.includes(a))
            o[a.slice(2)] = "1";
        else if (a.startsWith("-"))
            throw new Error(`Unknown option ${a}. See: deploy app help`);
        else
            words.push(a);
    }
    const say = (t) => console.log(t), listing = argv[0] === "apps";
    if (o.help || words[0] === "help" || (!listing && !words.length))
        return say(APP_HELP);
    const isVerb = !listing && VERBS.includes(words[0]), named = o.server ?? (listing ? words[0] : isVerb ? undefined : words[1]), old = named ? D.known().find((x) => x.target === named) : D.known()[0];
    if (!named && !old)
        throw new Error("Which server? Name it: deploy app <folder> me@203.0.113.7");
    const sshPort = o["ssh-port"] === undefined ? old?.sshPort : Number(o["ssh-port"]);
    if (sshPort !== undefined && (!Number.isInteger(sshPort) || sshPort < 1 || sshPort > 65535))
        throw new Error("--ssh-port must be a port number");
    const s = { target: D.parseTarget(named ?? old.target), port: old?.port ?? 7420, sshPort }, sure = async (q) => { if (o.yes)
        return true; if (!canAsk())
        throw new Error("There is nobody to ask here. Add --yes to go ahead"); return /^y(es)?$/i.test(await ask(`${q} [yes/no] `)); };
    const list = (v) => v?.split(",").map((x) => x.trim()).filter(Boolean);
    if (listing) {
        const l = await A.list(s);
        return say(l.length ? l.map((a) => `${a.up ? "✓" : "✗"} ${a.name}  ${a.up ? "answers" : "does not answer"}, version ${a.version}${a.address ? `, https://${a.address}` : ""}${a.walled ? "" : ", trusted with everything"}`).join("\n") : `No projects on ${s.target} yet. Send one: deploy app <folder>`);
    }
    if (!isVerb) {
        const opts = { name: o.name, start: o.start, skip: list(o.skip), keep: list(o.keep), trust: !!o.trust, build: !o["no-build"] }, extra = { withData: !!o["with-data"], withEnv: !!o["with-env"] };
        let p = A.plan(words[0], opts);
        if (p.dir === realpathSync(homedir()) || p.dir === "/")
            throw new Error("That is your whole home folder. Name the folder of one project");
        say(`Looking at ${s.target}. Nothing is changed yet.`);
        const f = await D.look(s);
        if (!["Linux", "Darwin"].includes(f.os))
            throw new Error(`The server runs ${f.os}. Use Linux or macOS`);
        if (f.freeMB < 500 + p.bytes / 5e5)
            throw new Error(`Only ${f.freeMB} MB is free there`);
        if (!f.node && (f.os !== "Linux" || f.musl))
            throw new Error("Install Node.js 24 on the server first: https://nodejs.org");
        const there = (await A.list(s)).find((a) => a.name === p.name) ?? null;
        say(`\n${there ? `A newer version of ${p.name}` : `New: ${p.name}`}. This will happen:`);
        A.describe(p, there, { ...extra, node: await A.needsNode(s) }).forEach((x, i) => say(`  ${i + 1}. ${x}`));
        if (p.left.length)
            say(`Left out, because they may be private: ${p.left.slice(0, 6).join(", ")}${p.left.length > 6 ? ` and ${p.left.length - 6} more` : ""}`);
        if (o["dry-run"])
            return say("\nThat was only the list. Nothing was changed.");
        if (!await sure("\nGo ahead?"))
            return say("Nothing was changed.");
        if (p.build) {
            say("Building…");
            const b = spawnSync("npm", ["run", "build"], { cwd: p.dir, encoding: "utf8", shell: process.platform === "win32", maxBuffer: 64e6 });
            if (b.status !== 0)
                throw new Error(`The build failed, so nothing was sent:\n${D.hide(`${b.stdout ?? ""}${b.stderr ?? ""}`.trim().split("\n").slice(-20).join("\n"))}`);
            p = A.plan(words[0], opts);
        }
        const r = await A.deploy(s, p, { ...extra, say });
        if (!r.ok)
            throw new Error(`${p.name} did not answer.${r.back ? ` Version ${r.back} runs again.` : ""}\n${r.log.trim()}\n${A.hint(r.log, p)}`.trim());
        D.remember(s);
        if (!r.linger)
            say("It may stop when you sign out of the server. To prevent that, run there once: sudo loginctl enable-linger $USER");
        if (r.first === 404)
            say(`Its first page says "not found". Its pages may be at an address of their own, such as /admin/.`);
        return say(`\n${p.name} runs on ${s.target} and answers.\nSee it:              ./start.sh deploy app connect ${p.name}\nGive it an address:  ./start.sh deploy app address ${p.name} ${there?.address || "shop.example.com"}`);
    }
    const [verb, name, more] = words;
    if (!name)
        throw new Error(`Which one? deploy app ${verb} <name>. See: deploy apps`);
    A.checkName(name);
    switch (verb) {
        case "connect": {
            const a = (await A.list(s)).find((x) => x.name === name);
            if (!a)
                throw new Error(`There is no app called ${name} on ${s.target}. See: deploy apps`);
            if (!a.up)
                throw new Error(`${name} does not answer. See: deploy app logs ${name}`);
            const c = await D.connect({ ...s, port: a.port }, 8100, "");
            say(`${name} is at ${c.url}\nKeep this window open. Ctrl+C closes the connection; the app keeps running.`);
            if (!o["no-open"])
                openBrowser(c.url);
            process.on("SIGINT", () => c.child.kill());
            await c.ended;
            return say("The connection is closed.");
        }
        case "address": {
            if (!more)
                throw new Error(`Which address? deploy app address ${name} shop.example.com`);
            const d = more.toLowerCase(), port = await A.setAddress(s, name, d);
            return say(`These steps are yours, because they need the server's administrator:\n\n1. At the company where you bought the address, point ${d} to your server.\n2. On the server, install Caddy, which adds HTTPS for free: https://caddyserver.com/docs/install\n3. Add this to /etc/caddy/Caddyfile:\n\n${D.caddyfile(d, port)}\n4. Run: sudo systemctl reload caddy\n\nThen everyone can open https://${d}. Newer versions need none of this again.`);
        }
        case "env": {
            if (!more) {
                const n = await A.envNames(s, name);
                return say(n.length ? `${name} has these settings (values are not shown):\n  ${n.join("\n  ")}` : `${name} has no settings yet. Add one: deploy app env ${name} SETTING`);
            }
            const v = await askSecret(`Value for ${more} (it stays hidden; leave it empty to remove the setting): `);
            await A.setEnv(s, name, { [more]: v });
            return say(`${more} is ${v ? "saved" : "removed"}, and ${name} started again.`);
        }
        case "logs": return say(await A.logs(s, name, Number(o.n) || 60));
        case "stop":
            await A.power(s, name, false);
            return say(`${name} is stopped. Start it again with: deploy app start ${name}`);
        case "start":
            await A.power(s, name, true);
            return say(`${name} is running.`);
        case "rollback": {
            if (!await sure(`Go back to the version before? Its data stays as it is now`))
                return say("Nothing was changed.");
            const r = await A.rollback(s, name);
            if (!r.ok)
                throw new Error(`Version ${r.version} did not answer.${r.back ? ` ${r.back} runs again.` : ""}\n${r.log}`);
            return say(`Version ${r.version} of ${name} runs.`);
        }
        case "backup": {
            const dir = join(homedir(), "BuildBanyan backups");
            if (!more)
                mkdirSync(dir, { recursive: true, mode: 0o700 });
            const file = more ? resolve(more) : join(dir, `${name}-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.tar.gz`);
            if (existsSync(file))
                throw new Error(`${file} is there already`);
            await A.backup(s, name, file);
            return say(`Saved: ${file} (${(statSync(file).size / 1e6).toFixed(1)} MB)`);
        }
        case "remove": {
            const all = !!o["with-data"];
            if (all) {
                if (!canAsk() || await ask(`This deletes ${name} with all its data and settings on the server. It cannot be undone.\nType ${name} to go on: `) !== name)
                    return say("Nothing was changed.");
            }
            else if (!await sure(`Take ${name} off ${s.target}? Its data and settings stay there`))
                return say("Nothing was changed.");
            await A.remove(s, name, all);
            return say(all ? `${name} and its data are gone from the server.` : `${name} is off the server. Its data is still in ~/.buildbanyan-apps/${name} there.`);
        }
    }
}
