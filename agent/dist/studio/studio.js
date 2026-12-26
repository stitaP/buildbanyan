/** The studio: pages, dashboards, videos and games made from a short description (a "spec"). Every change keeps the version before it. */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join } from "node:path";
import { MIME, viewBlocked } from "../runtime/documents.js";
import { isOn, STUDIO } from "../modules.js";
import { markdownToHtml } from "../tools/convert.js";
import { resourcePath } from "../util/resources.js";
import { launchChromium } from "../util/launch.js";
import { filmHelp, validHelp } from "./help.js";
import { MUSIC, NO_VOICE, RATE, mix, run, say } from "./sound.js";
export { samples } from "./sound.js";
export const KINDS = ["page", "dashboard", "video", "game", "help"];
export const BASES = ["jump", "shoot", "catch", "match", "fly", "stack", "slide"];
const part = (f) => readFileSync(resourcePath("templates", "studio", f), "utf8");
const inScript = (js) => js.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
const asJson = (v) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const home = (rt) => join(rt.home, "studio");
export function folder(rt, id) { if (!/^[a-z0-9][a-z0-9-]{0,70}$/.test(id) || !existsSync(join(home(rt), id, "item.json")))
    throw new Error(`There is nothing in the studio called "${id}"`); return join(home(rt), id); }
export const item = (rt, id) => JSON.parse(readFileSync(join(folder(rt, id), "item.json"), "utf8"));
export const spec = (rt, id, version) => JSON.parse(readFileSync(join(folder(rt, id), `v${version ?? item(rt, id).version}.json`), "utf8"));
export function items(rt) { return existsSync(home(rt)) ? readdirSync(home(rt)).flatMap((d) => { try {
    return [item(rt, d)];
}
catch {
    return [];
} }).sort((a, b) => b.changed - a.changed) : []; }
// ── data for dashboards ──
export function parseCsv(src) {
    const out = [];
    let row = [], cell = "", quoted = false;
    const s = src.replace(/^\uFEFF/, ""), first = s.split("\n", 1)[0], sep = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (quoted) {
            if (ch === '"') {
                if (s[i + 1] === '"') {
                    cell += '"';
                    i++;
                }
                else
                    quoted = false;
            }
            else
                cell += ch;
        }
        else if (ch === '"' && !cell)
            quoted = true;
        else if (ch === sep) {
            row.push(cell);
            cell = "";
        }
        else if (ch === "\n") {
            row.push(cell.replace(/\r$/, ""));
            out.push(row);
            row = [];
            cell = "";
        }
        else
            cell += ch;
    }
    if (cell || row.length) {
        row.push(cell.replace(/\r$/, ""));
        out.push(row);
    }
    return out.filter((r) => r.some((x) => x.trim()));
}
export function readData(rt, src) {
    let rows;
    if (Array.isArray(src))
        rows = src;
    else {
        const f = String(src ?? "");
        if (!f)
            throw new Error('A dashboard needs "data": the path of a CSV or JSON file, or a list of rows');
        const why = viewBlocked(rt, f);
        if (why)
            throw new Error(why);
        if (!existsSync(f))
            throw new Error(`The data file is not there: ${f}`);
        if (statSync(f).size > 20e6)
            throw new Error("The data file is larger than 20 MB. Make a smaller summary of it first");
        const text = readFileSync(f, "utf8");
        if (/\.json$/i.test(f)) {
            const j = JSON.parse(text);
            rows = Array.isArray(j) ? j : Object.values(j ?? {}).find(Array.isArray);
            if (!rows)
                throw new Error("The JSON file has no list of rows");
        }
        else if (/\.jsonl$/i.test(f))
            rows = text.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
        else if (/\.(csv|tsv|txt)$/i.test(f)) {
            const [head, ...rest] = parseCsv(text);
            if (!head)
                throw new Error("The data file is empty");
            const names = head.map((h, i) => h.trim() || `column ${i + 1}`);
            rows = rest.map((r) => Object.fromEntries(names.map((n, i) => [n, r[i] ?? ""])));
        }
        else
            throw new Error("Use a .csv, .tsv, .json or .jsonl file");
    }
    if (rows.length > 50_000)
        throw new Error(`${rows.length} rows are too many. Make a summary of at most 50000 rows first`);
    if (rows.some((r) => !r || typeof r !== "object" || Array.isArray(r)))
        throw new Error('Every row must be an object, such as {"month": "2026-01", "sales": 120}');
    const columns = [...new Set(rows.slice(0, 200).flatMap((r) => Object.keys(r)))];
    return { columns, rows, read: Date.now() };
}
// ── checks before anything is saved: messages a small model can act on ──
const need = (ok, why) => { if (!ok)
    throw new Error(why); };
export const PEOPLE = ["girl", "boy", "woman", "man", "grandma", "grandpa", "farmer", "robot"], PLACES = ["park", "street", "room", "office", "night", "beach", "space"], ACTS = ["walk", "run", "jump", "wave", "point", "talk", "cheer", "think", "nod", "sit", "stand", "turn", "hold", "happy", "sad", "surprised"];
export const CAST = "monkey bird rocket alien basket apple mango orange banana grapes cactus rock bomb star leaf flower tree elephant drop sun coin heart".split(" ");
/** When each thing happens: one after the other, unless it has its own "at". `spoken` is how long each talk takes when it is read aloud. */
export function arrange(c, spoken = []) {
    const x = new Map(c.actors.map((a) => [a.name, a.at]));
    let now = c.say ? (c.spoken ?? String(c.say).split(/\s+/).length / 2.6) + 0.6 : 0.4, talked = 0, end = now;
    c.acts.forEach((a, i) => {
        a.start = Number.isFinite(a.at) ? a.at : now;
        if (a.do === "talk")
            a.start = Math.max(a.start, talked);
        const far = Math.abs((a.to ?? 0) - (x.get(a.who) ?? 0));
        a.long = a.do === "talk" ? Math.max(Number(a.for) || 0, spoken[i] ? spoken[i] + 0.35 : String(a.say).split(/\s+/).length / 2.4 + 0.9) : ["walk", "run"].includes(a.do) ? Number(a.for) || Math.max(0.6, far / (a.do === "run" ? 45 : 22)) : ["turn", "hold", "stand"].includes(a.do) ? 0.2 : ["happy", "sad", "surprised", "sit"].includes(a.do) ? Number(a.for) || 0.6 : Number(a.for) || (a.do === "jump" ? 0.8 : 1.6);
        if (["walk", "run"].includes(a.do))
            x.set(a.who, a.to);
        if (a.do === "talk")
            talked = a.start + a.long;
        now = a.start + a.long;
        end = Math.max(end, now);
    });
    c.seconds = Math.round(Math.max(Number(c.length) || 2, end + 0.7) * 10) / 10;
}
function story(c, at) {
    c.place ??= "park";
    need(PLACES.includes(c.place), `${at}: place must be ${PLACES.join(", ")}`);
    need(Array.isArray(c.actors) && c.actors.length >= 1 && c.actors.length <= 5, `${at}: "actors" must be 1 to 5, such as [{"name": "Asha", "as": "girl", "at": 20}]`);
    c.actors.forEach((a, i) => { a.name = String(a.name ?? "").trim(); need(a.name, `${at}: every actor needs a "name"`); need([...PEOPLE, ...CAST].includes(a.as), `${at}: ${a.name} must be "as" one of ${[...PEOPLE, ...CAST].join(", ")}`); a.at = Number.isFinite(Number(a.at)) && a.at !== undefined ? Number(a.at) : Math.round((i + 1) * 100 / (c.actors.length + 1)); need(a.at >= -20 && a.at <= 120, `${at}: "at" goes from 0 (left) to 100 (right); -10 and 110 are outside the picture`); if (a.color !== undefined)
        need(/^#[0-9a-f]{6}$/i.test(a.color), `${at}: color must look like #e8590c`); if (a.hold)
        need(CAST.includes(a.hold), `${at}: ${a.name} can hold ${CAST.join(", ")}`); });
    const names = c.actors.map((a) => a.name);
    need(new Set(names).size === names.length, `${at}: two actors have the same name`);
    c.acts ??= [];
    need(Array.isArray(c.acts) && c.acts.length <= 40, `${at}: "acts" must be a list of at most 40`);
    c.acts.forEach((a, i) => { const w = `${at}, act ${i + 1}`; need(names.includes(a.who), `${w}: "who" must be one of ${names.join(", ")}`); need(ACTS.includes(a.do), `${w}: "do" must be one of ${ACTS.join(", ")}`); if (["walk", "run"].includes(a.do)) {
        a.to = Number(a.to);
        need(Number.isFinite(a.to) && a.to >= -20 && a.to <= 120, `${w}: ${a.do} needs "to", from 0 (left) to 100 (right)`);
    } if (a.do === "talk")
        need(String(a.say ?? "").trim() && String(a.say).length <= 160, `${w}: talk needs "say", at most 160 letters`); if (a.do === "hold" && a.thing)
        need(CAST.includes(a.thing), `${w}: "thing" must be one of ${CAST.join(", ")}`); if (a.at !== undefined) {
        a.at = Number(a.at);
        need(a.at >= 0 && a.at < 120, `${w}: "at" is the second it starts. Leave it out to follow the act before`);
    } if (a.for !== undefined)
        need(Number(a.for) > 0 && Number(a.for) <= 30, `${w}: "for" is how many seconds it takes`); });
    arrange(c);
    need(c.seconds <= 90, `${at}: the scene is longer than 90 seconds. Split it`);
}
function validate(rt, kind, s) {
    if (kind === "help")
        return validHelp(rt, s);
    if (kind === "page")
        return need(String(s.markdown ?? s.html ?? "").trim(), 'A page needs "markdown" or "html"');
    if (kind === "game") {
        need(s.script || BASES.includes(s.base), `A game needs "base" (${BASES.join(", ")}) or its own "script"`);
        need(!s.script || /\bgame\s*\(/.test(s.script), 'The script must call game({ start, update, draw }). Use action=guide, kind=game to see how');
        s.controls ??= s.script ? ["left", "right", "action"] : { jump: ["action"], shoot: ["left", "action", "right"], catch: ["left", "right"], match: [], fly: [], stack: [], slide: [] }[s.base];
        need(Array.isArray(s.controls) && s.controls.every((c) => ["left", "right", "up", "down", "action"].includes(c)), "controls may be left, right, up, down and action");
        s.screen ??= ["stack", "slide"].includes(s.base) ? "tall" : "wide";
        need(["wide", "tall"].includes(s.screen), 'screen is "wide" or "tall"');
        return;
    }
    if (kind === "video") {
        need(Array.isArray(s.scenes) && s.scenes.length, 'A video needs "scenes"');
        need(s.scenes.length <= 60, "At most 60 scenes");
        if (s.music)
            need(MUSIC.includes(s.music), `music must be ${MUSIC.join(", ")}`);
        s.scenes.forEach((c, i) => {
            const at = `Scene ${i + 1}`;
            c.type ??= "text";
            need(["title", "text", "bullets", "quote", "number", "image", "chart", "story"].includes(c.type), `${at}: type must be title, text, bullets, quote, number, image, chart or story`);
            if (c.type === "story")
                return story(c, at);
            if (c.type === "bullets")
                need(Array.isArray(c.items) && c.items.length && c.items.length <= 5 && c.items.every((x) => typeof x === "string"), `${at}: "items" must be 1 to 5 short lines`);
            if (c.type === "chart")
                need(Array.isArray(c.data) && c.data.length && c.data.length <= 8 && c.data.every((d) => Array.isArray(d) && Number.isFinite(d[1]) && d[1] >= 0), `${at}: "data" must be 1 to 8 pairs, such as [["Jan", 12], ["Feb", 18]]`);
            if (c.type === "number")
                need(Number.isFinite(Number(c.value)), `${at}: "value" must be a number`);
            if (c.type === "image")
                need(c.image, `${at}: "image" must be the path of a picture`);
            if (["text", "quote"].includes(c.type))
                need(c.text || c.heading, `${at}: write the "text"`);
            const words = [c.heading, c.text, ...(c.items ?? [])].join(" ").split(/\s+/).filter(Boolean).length;
            c.seconds = Math.max(2, Math.min(30, Number(c.seconds) || Math.ceil(words / 2.6 + 2)));
        });
        need(s.scenes.reduce((n, c) => n + c.seconds, 0) <= 300, "Keep the video under 5 minutes");
        [s.width, s.height] = s.size === "tall" ? [720, 1280] : s.size === "square" ? [1080, 1080] : [1280, 720];
        return;
    }
    const d = readData(rt, s.data), known = (c, at) => need(d.columns.includes(String(c)), `${at}: there is no column "${c}". The columns are: ${d.columns.join(", ")}`);
    const val = (v, at) => { const m = /^(sum|avg|min|max|count|distinct)\((.*)\)$/.exec(String(v ?? "").trim()); need(m, `${at}: write a value like sum(sales), avg(price) or count()`); if (m[2].trim())
        known(m[2].trim(), at);
    else
        need(m[1] === "count", `${at}: ${m[1]}() needs a column`); };
    need(s.tiles?.length || s.charts?.length, 'A dashboard needs "tiles" or "charts"');
    need(Array.isArray(s.tiles ?? []) && Array.isArray(s.charts ?? []), '"tiles" and "charts" are lists');
    if (s.date)
        known(s.date, "date");
    for (const f of s.filters ?? [])
        known(f, "filters");
    for (const t of s.tiles ?? [])
        val(t.value, `Tile "${t.title}"`);
    for (const c of s.charts ?? []) {
        const at = `Chart "${c.title}"`;
        need(["bar", "line", "table"].includes(c.type ??= "bar"), `${at}: type must be bar, line or table`);
        if (c.type === "table") {
            for (const x of c.columns ?? [])
                known(x, at);
            continue;
        }
        need(c.x, `${at}: "x" is missing`);
        known(/^(day|week|month|year)\((.*)\)$/.exec(String(c.x))?.[2].trim() ?? c.x, at);
        val(c.y, at);
        if (c.by)
            known(c.by, at);
    }
}
// ── one self-contained page for each thing ──
function build(rt, id, kind, s, filmed = Infinity) {
    const dir = join(home(rt), id), page = (css, body) => `<!doctype html>\n<html lang="${esc(s.lang ?? "en")}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.title)}</title><style>${part("base.css")}${css}</style></head><body>${body}</body></html>\n`, js = (...x) => x.map((y) => `<script>${inScript(y)}</script>`).join("");
    let html;
    if (kind === "page") {
        const whole = /^\s*(<!doctype|<html)/i.test(s.html ?? "");
        if (whole)
            html = s.html;
        else {
            const inner = s.html ?? /<body[^>]*>([\s\S]*)<\/body>/i.exec(markdownToHtml(String(s.markdown), s.title))?.[1] ?? markdownToHtml(String(s.markdown), s.title);
            html = page(part("page.css") + String(s.css ?? "").replace(/<\/style/gi, ""), `<main>${/<h1/i.test(inner) ? "" : `<h1>${esc(s.title)}</h1>`}${inner}</main>${s.script ? js(s.script) : ""}`);
        }
    }
    else if (kind === "help") {
        const film = ["film.mp4", "film.webm"].find((f) => existsSync(join(dir, f)) && statSync(join(dir, f)).mtimeMs >= filmed), DO = { open: "Open", click: "Press", type: "Fill in", choose: "Choose", press: "Press the key", scroll: "Scroll", show: "Look at", wait: "Wait" };
        html = page("main{max-width:60rem;margin:auto;padding:1.5rem}video{width:100%;max-height:75vh;border-radius:.8rem;background:#000}li{margin:.5rem 0}", `<main><h1>${esc(s.title)}</h1>${film ? `<video controls playsinline src="${film}"></video>` : `<p class="note">Not filmed yet. These are the steps:</p>`}<ol>${s.steps.filter((x) => !x.hidden).map((x) => `<li>${esc(x.say || x.words || `${DO[x.do]} ${x.what ?? x.text ?? ""}`)}</li>`).join("")}</ol></main>`);
    }
    else if (kind === "dashboard") {
        const data = readData(rt, s.data);
        writeFileSync(join(dir, "data.js"), `window.DATA=${asJson(data)};`);
        html = page(part("dashboard.css"), `<main><header><div><h1>${esc(s.title)}</h1>${s.note ? `<p class="note">${esc(s.note)}</p>` : ""}</div><span class="note" id="read"></span></header><div class="bar" id="filters"></div><div class="tiles" id="tiles"></div><div class="charts" id="charts"></div></main><script>window.SPEC=${asJson({ ...s, data: undefined })};window.DATA=${asJson(data)};</script>${js(part("dashboard.js"))}`);
    }
    else if (kind === "game")
        html = page(`:root{--k:${s.screen === "tall" ? 0.5625 : 1.7778}}${part("game.css")}`, `<div id="box"><canvas id="screen" role="img" aria-label="${esc(s.title)}"></canvas><div id="over"><h1></h1><p></p><button type="button">Play</button></div></div><div id="pad"></div><button type="button" id="mute">Sound is on</button><script>window.SPEC=${asJson({ ...s, script: undefined })};</script>${js(part("sprites.js"), part("game.js"), s.script ?? part(`games/${s.base}.js`))}`);
    else {
        const scenes = s.scenes.map((c, i) => { if (!c.image)
            return c; const f = String(c.image), why = viewBlocked(rt, f), type = MIME[extname(f).toLowerCase()]; if (why)
            throw new Error(why); need(existsSync(f), `Scene ${i + 1}: the picture is not there: ${f}`); need(type?.startsWith("image/") && statSync(f).size < 12e6, `Scene ${i + 1}: use a PNG, JPEG, WebP or SVG picture under 12 MB`); return { ...c, image: `data:${type};base64,${readFileSync(f).toString("base64")}` }; });
        html = page("body{min-height:100vh;display:grid;place-content:center;padding:1rem;gap:.7rem}#film{display:block;max-width:min(94vw,72rem);max-height:80vh;border-radius:.7rem}.bar{display:flex;gap:.7rem;align-items:center}#seek{flex:1;min-width:0}button{font:inherit;font-weight:700;min-height:44px;min-width:5.5rem;border:0;border-radius:.6rem;background:var(--accent);color:var(--on);cursor:pointer}", `<canvas id="film" role="img" aria-label="${esc(s.title)}"></canvas><div class="bar"><button type="button" id="play">Play</button><input id="seek" type="range" min="0" step="0.05" value="0" aria-label="Position"><span id="clock"></span></div><script>window.SPEC=${asJson({ ...s, captions: s.captions ?? !!s.voice, scenes })};</script>${js(...(scenes.some((c) => c.type === "story") ? [part("sprites.js"), part("cartoon.js")] : []), part("video.js"))}`);
    }
    writeFileSync(join(dir, "index.html"), html);
}
export function save(rt, kind, s, o = {}) {
    need(KINDS.includes(kind), `kind must be ${KINDS.join(", ")}`);
    need(isOn(rt.cfg, STUDIO[kind]), `Making a ${kind} is switched off. The user can switch it on in Settings, Modules`);
    need(String(s?.title ?? "").trim(), 'Give it a "title"');
    validate(rt, kind, s);
    let id = o.id, old;
    if (id)
        old = item(rt, id);
    else {
        const base = String(s.title).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || kind;
        id = base;
        for (let n = 2; existsSync(join(home(rt), id)); n++)
            id = `${base}-${n}`;
    }
    const dir = join(home(rt), id);
    mkdirSync(dir, { recursive: true });
    build(rt, id, kind, s);
    const it = { id, kind, title: String(s.title), version: (old?.version ?? 0) + 1, made: old?.made ?? Date.now(), changed: Date.now(), session: old?.session ?? o.session };
    writeFileSync(join(dir, `v${it.version}.json`), JSON.stringify(s));
    writeFileSync(join(dir, "item.json"), JSON.stringify(it));
    return it;
}
/** Going back is a new version too, so nothing is ever lost. */
export const restore = (rt, id, version) => { need(Number.isInteger(version) && existsSync(join(folder(rt, id), `v${version}.json`)), `There is no version ${version}`); return save(rt, item(rt, id).kind, spec(rt, id, version), { id }); };
/** A dashboard's Refresh button asks for data.js: read the source again. A source that is gone keeps the last good numbers. */
export function refresh(rt, dir) { if (join(home(rt), dir.split("/").pop() ?? "") !== dir || !existsSync(join(dir, "item.json")))
    return; try {
    const id = dir.split("/").pop();
    if (item(rt, id).kind === "dashboard")
        writeFileSync(join(dir, "data.js"), `window.DATA=${asJson(readData(rt, spec(rt, id).data))};`);
}
catch { /* keep the last numbers */ } }
// ── looking at it in a real browser ──
export async function withPage(rt, id, size, f, extra = {}) {
    let chromium;
    try {
        ({ chromium } = createRequire(import.meta.url)("playwright-core"));
    }
    catch {
        throw new Error("No browser is set up. Run: harness browser setup");
    }
    const b = await launchChromium(chromium, { headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
    try {
        const ctx = await b.newContext({ viewport: size, ...extra }), p = await ctx.newPage(), errors = [];
        p.on("pageerror", (e) => errors.push(`script error: ${e.message}`));
        await ctx.route("**/*", (r) => { const u = r.request().url(); if (u === "http://studio.invalid/")
            return r.fulfill({ contentType: "text/html; charset=utf-8", body: readFileSync(join(folder(rt, id), "index.html")) }); errors.push(`it loads ${u.slice(0, 100)}, which will not work everywhere. Put it inside the page`); return r.abort(); });
        await p.goto("http://studio.invalid/", { waitUntil: "load", timeout: 30_000 });
        return await f(p, errors);
    }
    finally {
        await b.close();
    }
}
const SIDE = `(()=>{const w=document.documentElement;return w.scrollWidth-w.clientWidth})()`;
/** Open it as a person would, and say what is wrong. An empty list means it passed. */
export async function check(rt, id) {
    const kind = item(rt, id).kind, shot = join(folder(rt, id), "picture.png");
    return withPage(rt, id, { width: 1280, height: 800 }, async (p, errors) => {
        const out = [];
        if (!["page", "help"].includes(kind) && !(await p.waitForFunction("window.__ready===true", undefined, { timeout: 8000 }).then(() => true, () => false)))
            return [...errors, "it did not start"];
        if (kind === "game") {
            const picture = () => p.evaluate(`document.getElementById("screen").toDataURL("image/jpeg",.4)`), before = await picture();
            await p.evaluate("Kit.begin()");
            const f0 = await p.evaluate("Kit.frames"), t0 = Date.now();
            let seen = 0, last = before;
            for (const k of ["ArrowRight", "Space", "ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown", "Space"]) {
                await p.keyboard.down(k);
                await p.waitForTimeout(320);
                await p.keyboard.up(k);
                const now = await picture();
                if (now !== last)
                    seen++;
                last = now;
                if ((await p.evaluate("Kit.state")) !== "playing")
                    await p.evaluate("Kit.begin()");
                if (seen === 2)
                    await p.screenshot({ path: shot });
            }
            const fps = (await p.evaluate("Kit.frames") - f0) / ((Date.now() - t0) / 1000);
            if (!seen)
                out.push("nothing moves on the screen, whatever key is pressed");
            if (fps < 25)
                out.push(`it is slow: about ${Math.round(fps)} pictures a second`);
            const blank = await p.evaluate(`(()=>{const d=c.getImageData(0,0,W,H).data;const a=new Set();for(let i=0;i<d.length;i+=4001*4)a.add(d[i]+","+d[i+1]+","+d[i+2]);return a.size<2})()`);
            if (blank)
                out.push("the screen is one flat colour: draw() draws nothing");
        }
        else {
            if (kind === "video")
                out.push(...await p.evaluate("Film.problems()"));
            if (kind === "dashboard") {
                const none = await p.locator(".none").allTextContents();
                if (none.includes("No data for this choice."))
                    out.push("a chart has no data");
            }
            if (kind === "page" && !(await p.evaluate("document.body.innerText.trim().length||document.querySelector('canvas,svg,img,video')?1:0")))
                out.push("the page is empty");
            await p.screenshot({ path: shot });
        }
        await p.setViewportSize({ width: 390, height: 780 });
        await p.waitForTimeout(250);
        const side = Number(await p.evaluate(SIDE));
        if (side > 1)
            out.push(`on a phone it is ${side} pixels too wide`);
        return [...new Set([...errors, ...out])];
    });
}
// ── video files ──
const VOICES = { girl: 1.2, boy: 1.15, woman: 1.05, man: 0.9, grandma: 1, grandpa: 0.86, farmer: 0.92, robot: 0.8 };
/** Speak every line and put it on the time line; scenes grow when a line needs longer. Null: this computer has no voice. */
async function soundtrack(dir, s) {
    const lines = [];
    let at = 0, silent = false;
    for (const [i, c] of s.scenes.entries()) {
        const speak = async (name, text, pitch = 1) => { if (!s.voice || silent)
            return null; const d = await say(dir, name, text, pitch); if (!d)
            silent = true; return d; }, told = c.say ? await speak(`say-${i}`, String(c.say)) : null;
        if (told)
            c.spoken = told.length / 2 / RATE;
        if (c.type === "story") {
            const said = [];
            for (const [k, a] of c.acts.entries())
                said.push(a.do === "talk" ? await speak(`say-${i}-${k}`, a.say, VOICES[c.actors.find((x) => x.name === a.who)?.as] ?? 1.3) : null);
            arrange(c, said.map((d) => d ? d.length / 2 / RATE : 0));
            said.forEach((d, k) => { if (d)
                lines.push({ at: at + c.acts[k].start + 0.1, data: d }); });
        }
        else if (told)
            c.seconds = Math.max(c.seconds, Math.ceil((c.spoken + 1) * 10) / 10);
        if (told)
            lines.push({ at: at + 0.45, data: told });
        at += c.seconds;
    }
    return { file: lines.length || s.music ? mix(dir, at, lines, s.music) : null, note: silent ? NO_VOICE : "" };
}
/** The saved video of the version shown now; one from before a change does not count. */
export const movie = (rt, id) => ["film.mp4", "film.webm"].find((f) => { const p = join(folder(rt, id), f); return existsSync(p) && statSync(p).mtimeMs >= item(rt, id).changed; });
const busy = new Set();
/** Save a video as a file: every frame drawn in the browser and joined by ffmpeg. Without ffmpeg the browser records it as it plays. */
export async function film(rt, id, progress = () => undefined) {
    const it = item(rt, id), dir = folder(rt, id);
    need(["video", "help"].includes(it.kind), "Only a video can be saved as a video file");
    need(isOn(rt.cfg, STUDIO[it.kind]), "This kind of video is switched off. The user can switch it on in Settings, Modules");
    need(!busy.has(id), "This video is being made already");
    busy.add(id);
    try {
        const s = spec(rt, id);
        if (it.kind === "help") {
            const r = await filmHelp(rt, dir, s, progress);
            build(rt, id, "help", s, it.changed);
            return r;
        }
        const { file: voice, note } = await soundtrack(dir, s);
        if (note)
            s.captions = true;
        build(rt, id, "video", s);
        return await withPage(rt, id, { width: 1280, height: 800 }, async (p) => {
            await p.waitForFunction("window.__ready===true", undefined, { timeout: 15_000 });
            const seconds = await p.evaluate("Film.length"), fps = 30, total = Math.ceil(seconds * fps - 1e-6);
            if (await run("ffmpeg", ["-version"])) {
                const file = join(dir, "film.mp4"), ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(fps), "-i", "-", ...(voice ? ["-i", voice, "-c:a", "aac", "-b:a", "128k"] : []), "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file], { stdio: ["pipe", "ignore", "pipe"] });
                let err = "";
                ff.stderr.on("data", (d) => { err += d; });
                ff.stdin.on("error", () => undefined);
                const done = new Promise((ok) => { ff.on("error", () => ok(1)); ff.on("close", ok); });
                for (let i = 0; i < total && ff.exitCode === null; i += 15) {
                    for (const b of await p.evaluate(`Film.frames(${i},15,${fps})`))
                        if (!ff.stdin.write(Buffer.from(b, "base64")))
                            await Promise.race([new Promise((r) => ff.stdin.once("drain", r)), done]);
                    if (i % 150 === 0)
                        progress(`video ${Math.round(i / total * 100)}%`);
                }
                ff.stdin.end();
                need(await done === 0, `The video could not be saved: ${err.trim().slice(0, 200) || "ffmpeg stopped"}`);
                return { file, seconds, note };
            }
            progress(`recording for ${Math.ceil(seconds)} seconds`);
            const b64 = await p.evaluate(`(async()=>{const cv=document.getElementById("film"),st=cv.captureStream(30),wav=${JSON.stringify(voice ? readFileSync(voice).toString("base64") : "")};let go=()=>{};if(wav){const ac=new AudioContext(),q=ac.createMediaStreamDestination(),n=ac.createBufferSource();await ac.resume();n.buffer=await ac.decodeAudioData(Uint8Array.from(atob(wav),x=>x.charCodeAt(0)).buffer);n.connect(q);st.addTrack(q.stream.getAudioTracks()[0]);go=()=>n.start()}const r=new MediaRecorder(st,{mimeType:"video/webm",videoBitsPerSecond:6e6}),parts=[];r.ondataavailable=e=>parts.push(e.data);const end=new Promise(o=>r.onstop=o);r.start();go();const t0=performance.now();await new Promise(o=>{const f=()=>{const t=(performance.now()-t0)/1000;Film.draw(t);t<Film.length?requestAnimationFrame(f):o()};f()});r.stop();await end;const u=new Uint8Array(await new Blob(parts).arrayBuffer());let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)})()`);
            const file = join(dir, "film.webm");
            writeFileSync(file, Buffer.from(b64, "base64"));
            return { file, seconds, note: `${note} Saved as WebM, which plays in every browser. Install ffmpeg to get MP4, which phones and WhatsApp like better.`.trim() };
        });
    }
    finally {
        busy.delete(id);
        for (const f of readdirSync(dir))
            if (/^(say-.*\.(wav|txt)|sound\.wav)$/.test(f))
                rmSync(join(dir, f), { force: true });
    }
}
