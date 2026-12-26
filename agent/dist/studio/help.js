/** A help video: a list of steps is carried out in the real app, in a real browser, and filmed with a pointer, captions and a voice. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launchChromium } from "../util/launch.js";
import { MUSIC, NO_VOICE, RATE, mix, run, say } from "./sound.js";
export const DOS = ["open", "click", "type", "choose", "press", "scroll", "show", "wait"];
export const SIZES = { wide: { w: 1280, h: 720, k: 1.5 }, phone: { w: 432, h: 768, k: 2.5 } };
const need = (ok, why) => { if (!ok)
    throw new Error(why); };
export const nearby = (u) => { try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(u).hostname);
}
catch {
    return false;
} };
export function validHelp(rt, s) {
    const web = (u, at) => { let x; try {
        x = new URL(String(u));
    }
    catch {
        throw new Error(`${at} must be a web address, such as http://localhost:3000`);
    } need(["http:", "https:"].includes(x.protocol) && !x.username, `${at} must start with http:// or https://`); need(!(nearby(x.href) && Number(x.port) === Number(rt.cfg.data.server.port)), `${at}: this is BuildBanyan itself, which holds your keys. Film a finished app`); };
    web(s.url, '"url"');
    s.size ??= "wide";
    need(SIZES[s.size], `size must be ${Object.keys(SIZES).join(" or ")}`);
    if (s.music)
        need(MUSIC.includes(s.music), `music must be ${MUSIC.join(", ")}`);
    s.voice ??= true;
    need(Array.isArray(s.steps) && s.steps.length && s.steps.length <= 60, '"steps" must be a list of 1 to 60 steps, such as [{"do": "click", "what": "New order", "say": "Press New order."}]');
    s.steps.forEach((x, i) => {
        const at = `Step ${i + 1}`;
        need(DOS.includes(x.do), `${at}: "do" must be ${DOS.join(", ")}`);
        if (["click", "type", "choose", "show"].includes(x.do))
            need(String(x.what ?? "").trim(), `${at}: ${x.do} needs "what": the words on the button or beside the box`);
        if (x.do === "type")
            need(x.text !== undefined || x.secret, `${at}: type needs "text"`);
        if (x.do === "choose")
            need(x.text, `${at}: choose needs "text": the option to pick`);
        if (x.do === "press")
            need(/^[A-Za-z0-9+]{1,30}$/.test(String(x.text ?? "")), `${at}: press needs "text": a key such as Enter`);
        if (x.do === "open")
            web(new URL(String(x.text ?? ""), s.url).href, at);
        // only names made for demos, so a video can never type one of the owner's real keys into a page
        if (x.secret)
            need(/^DEMO_[A-Z0-9_]+$/.test(x.secret), `${at}: "secret" is the name of a saved value that starts with DEMO_`);
        if (x.say)
            need(String(x.say).length <= 400, `${at}: "say" is too long. Split the step`);
        if (x.do === "wait")
            x.for = Math.max(0.5, Math.min(30, Number(x.for) || 2));
    });
}
// what is drawn over the app: a pointer, a frame around the thing, and the words
const OVER = `(()=>{if(window.__bb||!document.documentElement)return;const r=document.createElement("div");r.id="bb-over";r.style.cssText="all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none";const s=r.attachShadow({mode:"open"});s.innerHTML='<style>#p{position:absolute;left:0;top:0;width:30px;height:30px;transition:transform .7s cubic-bezier(.25,.8,.25,1);filter:drop-shadow(0 2px 3px #0006)}#r{position:absolute;border:3px solid #f2a600;border-radius:12px;box-shadow:0 0 0 6px #f2a60040;opacity:0;transition:opacity .25s}#c{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:calc(100% - 28px);background:#0f2a1cf0;color:#fff;font:600 19px/1.35 system-ui,sans-serif;padding:11px 20px;border-radius:12px;text-align:center;opacity:0;transition:opacity .2s}#c.top{bottom:auto;top:22px}i{position:absolute;width:18px;height:18px;margin:-9px;border-radius:50%;background:#f2a600a0;animation:g .6s ease-out forwards}@keyframes g{to{transform:scale(4.5);opacity:0}}#t{position:absolute;inset:0;display:none;place-content:center;gap:16px;padding:9%;background:linear-gradient(160deg,#e6f4dc,#bfe3c1);color:#0f2a1c;font:700 56px/1.1 system-ui,sans-serif;text-align:center}#t p{font:500 24px/1.4 system-ui,sans-serif;margin:0}@media(max-width:600px){#t{font-size:36px}#t p{font-size:18px}#c{font-size:16px}}</style><div id="r"></div><div id="c"></div><div id="t"></div><svg id="p" viewBox="0 0 28 28"><path d="M4 2V22L9.5 17 13 25.5 16.5 24 13 15.8H20.5Z" fill="#111" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg><b id="k" style="position:absolute;width:1px;height:1px;opacity:.01"></b>';document.documentElement.appendChild(r);const q=x=>s.getElementById(x);let f=0;setInterval(()=>{q("k").style.background=(f^=1)?"red":"blue"},50);window.__bb={at(x,y,now){const p=q("p");if(now)p.style.transition="none";p.style.transform="translate("+(x-4)+"px,"+(y-2)+"px)";if(now){p.getBoundingClientRect();p.style.transition=""}},ring(b){const e=q("r");if(!b){e.style.opacity=0;return}e.style.left=b.x-7+"px";e.style.top=b.y-7+"px";e.style.width=b.width+8+"px";e.style.height=b.height+8+"px";e.style.opacity=1;q("c").className=b.y+b.height>innerHeight-110&&b.y>120?"top":""},tap(x,y){const e=document.createElement("i");e.style.left=x+"px";e.style.top=y+"px";s.appendChild(e);setTimeout(()=>e.remove(),700)},words(t){const e=q("c");if(t)e.textContent=t;e.style.opacity=t?1:0},card(a,b){const e=q("t");e.style.display=a?"grid":"none";e.textContent=a||"";if(b){const p=document.createElement("p");p.textContent=b;e.appendChild(p)}}}})()`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Find a thing by the words a person sees: a button, a link, a box's label, or any text. "css=" is for people who write pages. */
async function find(p, what, kind, ms = 8000) {
    if (/^css=/.test(what)) {
        const l = p.locator(what.slice(4)).first();
        await l.waitFor({ state: "visible", timeout: ms }).catch(() => { throw new Error(`"${what}" is not on the screen`); });
        return l;
    }
    const box = [p.getByLabel(what), p.getByPlaceholder(what), p.getByRole("textbox", { name: what }), p.getByRole("combobox", { name: what })], press = ["button", "link", "tab", "menuitem", "checkbox", "radio", "switch", "option"].map((r) => p.getByRole(r, { name: what })), exact = ["button", "link", "tab", "menuitem"].map((r) => p.getByRole(r, { name: what, exact: true })), all = kind === "type" || kind === "choose" ? box : [...exact, ...press, ...box, p.getByText(what, { exact: true }), p.getByText(what)];
    for (const end = Date.now() + ms;;) {
        for (const l of all) {
            const n = Math.min(await l.count(), 6);
            for (let i = 0; i < n; i++)
                if (await l.nth(i).isVisible())
                    return l.nth(i);
        }
        if (Date.now() > end)
            break;
        await sleep(200);
    }
    const seen = await p.evaluate(`[...document.querySelectorAll(${JSON.stringify(kind === "type" || kind === "choose" ? "input,select,textarea" : "button,a,[role=button],[role=tab]")})].filter(e=>e.offsetParent).map(e=>(e.labels&&e.labels[0]?e.labels[0].innerText:e.getAttribute("aria-label")||e.placeholder||e.innerText||"").trim().split("\\n")[0].slice(0,40)).filter(Boolean).slice(0,12)`).catch(() => []);
    throw new Error(`"${what}" is not on the screen${seen.length ? `. There is: ${[...new Set(seen)].join(", ")}` : ""}`);
}
/** Film the steps. Gives back the finished video's place, how long it is, and a note for the person. */
export async function filmHelp(rt, dir, s, progress = () => undefined) {
    validHelp(rt, s);
    let chromium;
    try {
        ({ chromium } = createRequire(import.meta.url)("playwright-core"));
    }
    catch {
        throw new Error("No browser is set up. Run: harness browser setup");
    }
    const secrets = new Map();
    for (const x of s.steps)
        if (x.secret) {
            const v = rt.cfg.secret(x.secret);
            need(v, `There is no saved value called ${x.secret}. Add it in Settings, Keys`);
            secrets.set(x.secret, v);
        }
    const work = mkdtempSync(join(tmpdir(), "bb-help-")), Z = SIZES[s.size], lines = [];
    let silent = !s.voice, note = "";
    progress("reading the words aloud");
    const voice = async (n, t) => { if (!t || silent)
        return null; const d = await say(work, n, t); if (!d) {
        silent = true;
        note = NO_VOICE;
    } return d; }, opening = await voice("title", s.say ?? s.title), said = [];
    for (const [i, x] of s.steps.entries())
        said.push(x.hidden ? null : await voice(`s${i}`, x.say));
    const long = (d, t) => d ? d.length / 2 / RATE : t ? t.split(/\s+/).length / 2.8 + 0.6 : 0;
    let b;
    try {
        b = await launchChromium(chromium, { headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
        const ctx = await b.newContext({ viewport: { width: Z.w, height: Z.h }, deviceScaleFactor: Z.k, bypassCSP: true, ...(s.size === "phone" ? { hasTouch: true, isMobile: true } : {}) });
        await ctx.addInitScript(`addEventListener("DOMContentLoaded",()=>{${OVER}})`);
        const p = await ctx.newPage();
        p.on("dialog", (d) => void d.accept().catch(() => undefined));
        const go = async (u) => { const r = await p.goto(u, { waitUntil: "load", timeout: 30_000 }).catch((e) => { throw new Error(/REFUSED/.test(e.message) ? `Nothing answers at ${u}. Start the app first` : e.message.split("\n")[0]); }); need(!r || r.status() < 400, `${u} answers with an error (${r?.status()})`); };
        let x = Z.w * 0.6, y = Z.h * 0.55;
        const over = async (js, a) => { await p.evaluate(OVER).catch(() => undefined); await p.evaluate(`((a)=>{${js}})(${JSON.stringify(a ?? null)})`).catch(() => undefined); };
        const shots = [];
        let from = 0, filming = false;
        const cdp = await ctx.newCDPSession(p);
        cdp.on("Page.screencastFrame", (f) => { cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => undefined); if (!filming || shots.length > 30_000)
            return; const file = join(work, `f${String(shots.length).padStart(6, "0")}.jpg`); writeFileSync(file, Buffer.from(f.data, "base64")); shots.push({ file, at: Math.max(0, f.metadata.timestamp - from) }); });
        const clock = () => Date.now() / 1000 - from, film = async (on) => { if (on) {
            await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: Z.w * Z.k, maxHeight: Z.h * Z.k });
            filming = true;
        }
        else {
            filming = false;
            await cdp.send("Page.stopScreencast").catch(() => undefined);
        } };
        const step = async (st, shown) => {
            const reach = async () => { const l = await find(p, String(st.what), st.do); await l.scrollIntoViewIfNeeded().catch(() => undefined); const q = await l.boundingBox(); need(q, `"${st.what}" cannot be seen`); x = q.x + Math.min(q.width / 2, 90); y = q.y + q.height / 2; if (shown) {
                await over("__bb.at(a[0],a[1]);__bb.ring(a[2])", [x, y, q]);
                await sleep(850);
            } return l; }, tap = () => shown ? over("__bb.tap(a[0],a[1])", [x, y]) : Promise.resolve();
            if (st.do === "open")
                await go(new URL(String(st.text), s.url).href);
            if (st.do === "click") {
                const l = await reach();
                await tap();
                await l.click({ timeout: 8000 });
                await p.waitForLoadState("load", { timeout: 10_000 }).catch(() => undefined);
                await sleep(shown ? 500 : 150);
            }
            if (st.do === "type") {
                const l = await reach();
                await tap();
                await l.fill("");
                const v = st.secret ? secrets.get(st.secret) : String(st.text);
                if (st.secret && (await l.getAttribute("type")) !== "password")
                    throw new Error(`"${st.what}" would show the secret on the screen. Use it only in a password box`);
                if (shown && v.length <= 200)
                    await l.pressSequentially(v, { delay: 45 });
                else
                    await l.fill(v);
            }
            if (st.do === "choose") {
                const l = await reach();
                await tap();
                await l.selectOption({ label: String(st.text) }).catch(() => l.selectOption(String(st.text)));
            }
            if (st.do === "press")
                await p.keyboard.press(String(st.text));
            if (st.do === "show")
                await reach();
            if (st.do === "wait")
                await sleep(st.for * 1000);
            if (st.do === "scroll") {
                await p.mouse.move(Z.w / 2, Z.h / 2);
                for (let i = 0; i < 12; i++) {
                    await p.mouse.wheel(0, (st.text === "up" ? -1 : 1) * Z.h * 0.6 / 12);
                    await sleep(35);
                }
            }
        };
        await go(s.url);
        let started = false;
        const start = async () => { started = true; await over("__bb.card(a[0],a[1]);__bb.at(a[2],a[3],1)", [s.title, s.about ?? "", x, y]); await sleep(300); from = Date.now() / 1000; await film(true); if (opening)
            lines.push({ at: 0.4, data: opening }); await sleep(Math.max(2.2, long(opening) + 0.9) * 1000); await over("__bb.card()"); };
        for (const [i, st] of s.steps.entries()) {
            const at = `Step ${i + 1}`;
            progress(`filming step ${i + 1} of ${s.steps.length}`);
            try {
                if (st.hidden) {
                    const cut = Date.now() / 1000;
                    if (started)
                        await film(false);
                    await step(st, false);
                    if (started) {
                        from += Date.now() / 1000 - cut;
                        await film(true);
                    }
                    continue;
                }
                if (!started)
                    await start();
                const t = clock();
                await over("__bb.words(a)", st.words ?? st.say ?? "");
                if (said[i])
                    lines.push({ at: t + 0.15, data: said[i] });
                await step(st, true);
                if (["click", "press", "open"].includes(st.do))
                    await over("__bb.words(a)", st.words ?? st.say ?? "");
                const rest = t + Math.max(long(said[i], st.words ?? st.say) + 0.6, 1) - clock();
                if (rest > 0)
                    await sleep(rest * 1000);
                await over("__bb.ring()");
            }
            catch (e) {
                throw new Error(`${at}: ${e.message.split("\n")[0]}`);
            }
        }
        need(started, "Every step is hidden, so there is nothing to film");
        await over("__bb.words()");
        await sleep(700);
        const seconds = clock();
        await film(false);
        need(shots.length > 1, "The browser gave no pictures");
        progress("saving the video");
        const sound = lines.length || s.music ? mix(work, seconds, lines, s.music) : null, when = shots.map((q) => q.at), W = Z.w * Z.k, H = Z.h * Z.k;
        if (await run("ffmpeg", ["-version"])) {
            const list = join(work, "list.txt"), file = join(dir, "film.mp4");
            writeFileSync(list, shots.map((q, i) => `file '${q.file.replace(/'/g, "'\\''")}'\nduration ${Math.max(0.001, (when[i + 1] ?? seconds) - (i ? when[i] : 0)).toFixed(4)}`).join("\n") + `\nfile '${shots.at(-1).file.replace(/'/g, "'\\''")}'\n`);
            need(await run("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, ...(sound ? ["-i", sound, "-c:a", "aac", "-b:a", "128k"] : []), "-vf", `scale=${W}:${H},fps=30,format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-t", seconds.toFixed(2), "-movflags", "+faststart", file]), "The video could not be saved by ffmpeg");
            return { file, seconds, note };
        }
        // without ffmpeg: play the pictures and the sound in the browser, and record that
        const q = await (await b.newContext()).newPage();
        await q.route("**/*", (r) => { const m = /\/f(\d+)$/.exec(r.request().url()); return m ? r.fulfill({ contentType: "image/jpeg", body: readFileSync(shots[+m[1]].file) }) : r.fulfill({ contentType: "text/html", body: "<!doctype html><title>x</title>" }); });
        await q.goto("http://studio.invalid/");
        const b64 = await q.evaluate(`(async()=>{const T=${JSON.stringify(when)},end=${seconds},wav=${JSON.stringify(sound ? readFileSync(sound).toString("base64") : "")},cv=document.createElement("canvas");cv.width=${W};cv.height=${H};const g=cv.getContext("2d"),st=cv.captureStream(30),I=new Map(),get=i=>{if(i<T.length&&!I.has(i)){const m=new Image();m.src="/f"+i;I.set(i,m.decode().then(()=>m))}return I.get(i)};let go=()=>{};if(wav){const ac=new AudioContext(),d=ac.createMediaStreamDestination(),n=ac.createBufferSource();await ac.resume();n.buffer=await ac.decodeAudioData(Uint8Array.from(atob(wav),x=>x.charCodeAt(0)).buffer);n.connect(d);st.addTrack(d.stream.getAudioTracks()[0]);go=()=>n.start()}for(let i=0;i<40;i++)await get(i);g.drawImage(await get(0),0,0,cv.width,cv.height);const r=new MediaRecorder(st,{mimeType:"video/webm",videoBitsPerSecond:5e6}),P=[];r.ondataavailable=e=>P.push(e.data);const done=new Promise(o=>r.onstop=o);r.start();go();const t0=performance.now();let k=0;for(;;){const t=(performance.now()-t0)/1000;if(t>=end)break;while(k+1<T.length&&T[k+1]<=t){I.delete(k-1);k++}for(let i=k;i<k+40;i++)get(i);g.drawImage(await get(k),0,0,cv.width,cv.height);await new Promise(o=>requestAnimationFrame(o))}r.stop();await done;const u=new Uint8Array(await new Blob(P).arrayBuffer());let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)})()`);
        const file = join(dir, "film.webm");
        writeFileSync(file, Buffer.from(b64, "base64"));
        return { file, seconds, note: `${note} Saved as WebM, which plays in every browser. Install ffmpeg to get MP4, which phones and WhatsApp like better.`.trim() };
    }
    finally {
        await b?.close();
        rmSync(work, { recursive: true, force: true });
    }
}
