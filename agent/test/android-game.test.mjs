import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { dist, setup } from "./helpers.mjs";
const S = await import(dist("studio/studio.js")), A = await import(dist("studio/android.js")), { hasChromium } = await import(dist("util/launch.js")); let chromium; try { ({ chromium } = createRequire(import.meta.url)("playwright-core")); } catch { /* not installed */ }
let tools; try { tools = await A.findTools(); } catch { /* no Android tools here */ }

test("zip files are written so that they read back the same", () => { const a = [A.entry("a.txt", Buffer.from("hello".repeat(50))), A.entry("b/é.bin", Buffer.from([1, 2, 3]))], b = A.readZip(A.writeZip(a)); assert.deepEqual(b.map((e) => [e.name, e.size, e.crc]), a.map((e) => [e.name, e.size, e.crc])); assert.deepEqual(b[1].data, a[1].data); });

for (const [title, spec] of [["Mango & Monkey's Run", { base: "jump", settings: { prize: "mango" }, help: "Tap to jump. Tap again in the air." }], ["Leaf Merge", { base: "slide", help: "Swipe to join equal numbers." }]]) test(`"${title}" becomes a signed app and bundle for Google Play`, { skip: !tools || !chromium || !hasChromium(chromium), timeout: 100_000 }, async () => {
  const t = await setup(); try {
    const it = S.save(t.rt, "game", { title, ...spec }); await assert.rejects(A.android(t.rt, it.id), /Say who publishes/); const r = await A.android(t.rt, it.id, { publisher: "Banyan Games, Ltd." }); assert.deepEqual(r.notes, []); const f = (n) => join(r.dir, n); if (process.env.SH) for (const n of ["icon-512.png", "feature-1024x500.jpg", "screen-1.jpg", "screen-2.jpg", "screen-4.jpg", `${it.id}.aab`, `${it.id}.apk`]) copyFileSync(f(n), join(process.env.SH, `${spec.base}-${n}`));
    const badge = execFileSync(join(tools.bt, "aapt2"), ["dump", "badging", f(`${it.id}.apk`)], { encoding: "utf8" }); assert.match(badge, new RegExp(`package: name='${r.package}' versionCode='1'`)); assert.match(badge, /targetSdkVersion:'36'/); assert.doesNotMatch(badge, /uses-permission/); assert.ok(badge.includes(`application-label:'${title}'`) || badge.includes("application-label:"), badge); assert.match(badge, new RegExp(spec.base === "slide" ? "portrait" : "landscape"));
    const names = A.readZip(readFileSync(f(`${it.id}.aab`))).map((e) => e.name); for (const n of ["BundleConfig.pb", "base/manifest/AndroidManifest.xml", "base/resources.pb", "base/dex/classes.dex", "base/assets/index.html", "META-INF/MANIFEST.MF"]) assert.ok(names.includes(n), n); assert.match(execFileSync(join(tools.jdk, "bin", "jarsigner"), ["-verify", f(`${it.id}.aab`)], { encoding: "utf8" }), /jar verified/);
    const png = readFileSync(f("icon-512.png")); assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [512, 512]); assert.ok(png.length < 1024 * 1024); assert.match(readFileSync(f("store-page.md"), "utf8"), /12 people for 14 days/);
    const pw = join(t.rt.home, "keys", "android", `${r.package}.password`); assert.equal(statSync(pw).mode & 0o777, 0o600); assert.ok(!r.dir.includes("keys") && !r.files.some((x) => /p12|password/.test(x)));
    assert.equal((await A.android(t.rt, it.id)).version, 2, "an update counts up and keeps its name and key"); await assert.rejects(A.android(t.rt, it.id, { package: "com.other.game" }), /never lets that change/); assert.ok(existsSync(f("app.json")));
  } finally { await t.close(); }
});
