// Moving characters, music, voices, and help videos filmed in a real app.
import test from "node:test"; import assert from "node:assert/strict"; import { createServer } from "node:http"; import { createRequire } from "node:module"; import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { ConfigStore } from "../dist/config.js"; import { validHelp } from "../dist/studio/help.js"; import { mix, music, RATE, samples } from "../dist/studio/sound.js"; import * as S from "../dist/studio/studio.js"; import { setModules } from "../dist/modules.js"; import { hasChromium } from "../dist/util/launch.js";
const { chromium } = createRequire(import.meta.url)("playwright-core"), skip = hasChromium(chromium) ? false : "no browser here", fresh = () => { const home = mkdtempSync(join(tmpdir(), "bb-film-test-")); return { home, cfg: new ConfigStore(home) }; };
const actors = [{ name: "Asha", as: "girl", at: 10 }, { name: "Momo", as: "monkey", at: 80 }], story = (acts, more = {}) => ({ type: "story", actors, acts, ...more }), film = (...scenes) => ({ title: "Test", scenes });
const APP = `<!doctype html><title>Orders</title><h1>Orders</h1><button id=n>New order</button><form id=f hidden><label>Customer name <input id=c></label><label>Size <select id=s><option>Small<option>Large</select></label><button>Save</button></form><ul id=l></ul><script>n.onclick=()=>f.hidden=false;f.onsubmit=e=>{e.preventDefault();l.innerHTML+="<li>"+c.value+", "+s.value;document.title="saved "+c.value+" "+s.value;fetch("/saved?"+encodeURIComponent(c.value+"|"+s.value))}</script>`;

test("acts follow each other, a spoken line gets its time, and mistakes are said in plain words", () => {
  const rt = fresh(), it = S.save(rt, "video", film(story([{ who: "Asha", do: "walk", to: 54 }, { who: "Asha", do: "talk", say: "Hello Momo" }, { who: "Momo", do: "talk", say: "Hello", at: 1 }]))), c = S.spec(rt, it.id).scenes[0];
  assert.equal(c.acts[0].long, 2); assert.equal(c.acts[1].start, c.acts[0].start + 2); assert.ok(c.acts[2].start >= c.acts[1].start + c.acts[1].long, "two people do not talk at once"); const before = c.seconds; S.arrange(c, [0, 9, 0]); assert.ok(c.acts[1].long > 9 && c.seconds > before);
  const bad = (acts, re, more) => assert.throws(() => S.save(rt, "video", film(story(acts, more))), re); bad([{ who: "Bob", do: "wave" }], /who.*Asha, Momo/); bad([{ who: "Asha", do: "fly" }], /"do" must be one of/); bad([{ who: "Asha", do: "walk" }], /needs "to"/); bad([{ who: "Asha", do: "talk" }], /needs "say"/); bad([], /place must be/, { place: "moon" }); bad([], /same name/, { actors: [actors[0], actors[0]] }); assert.throws(() => S.save(rt, "video", { ...film({ type: "text", text: "x" }), music: "loud" }), /music must be/);
});

test("music is the same every time, never too loud, and gets lower under a voice", () => {
  const a = music("happy", 6), b = music("happy", 6); assert.deepEqual(a, b); assert.ok(a.some((x) => Math.abs(x) > 0.05)); for (const m of ["calm", "happy", "brave", "gentle"]) assert.ok(music(m, 20).every((x) => Math.abs(x) < 0.9), m);
  const dir = mkdtempSync(join(tmpdir(), "bb-mix-")), quiet = Buffer.alloc(RATE * 2 * 3), level = (lines) => { const d = samples(readFileSync(mix(dir, 8, lines, "calm"))); let n = 0; for (let i = RATE * 3; i < RATE * 4; i++) n += Math.abs(d.readInt16LE(i * 2)); return n; }; assert.ok(level([{ at: 2, data: quiet }]) < level([]) * 0.6); assert.equal(samples(readFileSync(join(dir, "sound.wav"))).length, 8 * RATE * 2);
});

test("a help video cannot reach the owner's keys, BuildBanyan itself, or a file", () => {
  const rt = fresh(), ok = { title: "x", url: "http://localhost:3000", steps: [{ do: "click", what: "Save" }] }; validHelp(rt, structuredClone(ok)); const no = (o, re) => assert.throws(() => validHelp(rt, { ...structuredClone(ok), ...o }), re);
  no({ url: "file:///etc/passwd" }, /http/); no({ url: `http://localhost:${rt.cfg.data.server.port}/` }, /BuildBanyan itself/); no({ steps: [{ do: "open", text: `http://127.0.0.1:${rt.cfg.data.server.port}/` }] }, /BuildBanyan itself/); no({ steps: [{ do: "type", what: "x", secret: "NVIDIA_API_KEY" }] }, /DEMO_/); no({ steps: [{ do: "click" }] }, /Step 1.*what/); no({ steps: [] }, /steps/); setModules(rt.cfg, ["animation"]); assert.throws(() => S.save(rt, "help", structuredClone(ok)), /switched off/);
});

test("characters move and speak, and the film has sound", { skip, timeout: 120_000 }, async () => {
  const rt = fresh(), it = S.save(rt, "video", { ...film(story([{ who: "Asha", do: "walk", to: 40 }, { who: "Asha", do: "talk", say: "Hi!" }])), music: "calm" }); assert.deepEqual(await S.check(rt, it.id), []);
  await S.withPage(rt, it.id, { width: 900, height: 700 }, async (p) => { await p.waitForFunction("window.__ready===true"); const pic = (t) => p.evaluate(`(Film.draw(${t}),document.getElementById("film").toDataURL("image/jpeg",.5))`); assert.notEqual(await pic(0.6), await pic(1.6)); assert.equal(await pic(1), await pic(1)); });
  const long = S.save(rt, "video", film(story([{ who: "Asha", do: "talk", say: "Wonderful ".repeat(15) }], { place: "night" }))); void long; const f = await S.film(rt, it.id); assert.ok(statSync(f.file).size > 20_000);
});

test("a help video is filmed in the real app, with and without ffmpeg, and a missing button is named", { skip, timeout: 180_000 }, async () => {
  const seen = [], app = createServer((q, r) => { if (q.url.startsWith("/saved")) seen.push(decodeURIComponent(q.url.slice(7))); r.writeHead(200, { "content-type": "text/html", "content-security-policy": "style-src 'self'" }).end(APP); }); await new Promise((r) => app.listen(0, "127.0.0.1", r)); const url = `http://127.0.0.1:${app.address().port}/`, rt = fresh();
  try {
    const steps = [{ do: "open", text: "/start", hidden: true }, { do: "click", what: "New order", words: "Press New order" }, { do: "type", what: "Customer name", text: "Asha" }, { do: "choose", what: "Size", text: "Large" }, { do: "click", what: "Save" }, { do: "show", what: "Asha, Large" }], it = S.save(rt, "help", { title: "Take an order", url, voice: false, music: "calm", steps }); assert.deepEqual(await S.check(rt, it.id), []); assert.equal(S.movie(rt, it.id), undefined);
    const f = await S.film(rt, it.id); assert.deepEqual(seen, ["Asha|Large"]); assert.ok(f.seconds > 6 && f.seconds < 40, String(f.seconds)); assert.ok(statSync(f.file).size > 20_000); assert.equal(S.movie(rt, it.id), f.file.split("/").pop()); assert.match(readFileSync(join(S.folder(rt, it.id), "index.html"), "utf8"), /<video/);
    const path = process.env.PATH, two = S.save(rt, "help", { title: "Short", url, voice: false, music: "calm", steps: steps.slice(1, 2) }); try { process.env.PATH = "/nowhere"; const w = await S.film(rt, two.id); assert.match(w.file, /webm$/); assert.ok(readFileSync(w.file).includes("A_OPUS"), "it has sound"); } finally { process.env.PATH = path; }
    const three = S.save(rt, "help", { title: "Wrong", url, voice: false, steps: [{ do: "click", what: "Delete all" }] }); await assert.rejects(S.film(rt, three.id), /Step 1: "Delete all" is not on the screen. There is: New order/); assert.ok(!existsSync(join(S.folder(rt, three.id), "film.mp4")));
  } finally { app.close(); }
});
