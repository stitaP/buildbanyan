/** A studio game as an Android app: the bundle Google Play takes, an APK to try on a phone, and what the store page needs. Uses Google's own tools, no Gradle. */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { crc32 } from "../tools/convert.js";
import { resourcePath } from "../util/resources.js";
import { folder, item, spec, withPage } from "./studio.js";
export const TARGET = 36; // Google Play asks new apps for Android 16 (API 36)
export function readZip(b) {
    let e = b.length - 22;
    while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50)
        e--;
    if (e < 0)
        throw new Error("not a zip file");
    const out = [];
    let p = b.readUInt32LE(e + 16);
    for (let n = b.readUInt16LE(e + 10); n--;) {
        const nl = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), cs = b.readUInt32LE(p + 20), from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28);
        out.push({ name: b.toString("utf8", p + 46, p + 46 + nl), method: b.readUInt16LE(p + 10), crc: b.readUInt32LE(p + 16), size: b.readUInt32LE(p + 24), data: b.subarray(from, from + cs) });
        p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
    }
    return out;
}
export const entry = (name, data) => ({ name, method: 8, crc: crc32(data), size: data.length, data: deflateRawSync(data) });
export function writeZip(list) {
    const parts = [], dir = [];
    let at = 0;
    for (const e of list) {
        const nb = Buffer.from(e.name), h = Buffer.alloc(30), c = Buffer.alloc(46);
        h.writeUInt32LE(0x04034b50, 0);
        h.writeUInt16LE(20, 4);
        h.writeUInt16LE(e.method, 8);
        h.writeUInt16LE(0x21, 12);
        h.writeUInt32LE(e.crc, 14);
        h.writeUInt32LE(e.data.length, 18);
        h.writeUInt32LE(e.size, 22);
        h.writeUInt16LE(nb.length, 26);
        c.writeUInt32LE(0x02014b50, 0);
        c.writeUInt16LE(20, 4);
        h.copy(c, 6, 4, 30);
        c.writeUInt32LE(at, 42);
        parts.push(h, nb, e.data);
        dir.push(c, nb);
        at += 30 + nb.length + e.data.length;
    }
    const d = Buffer.concat(dir), end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(list.length, 8);
    end.writeUInt16LE(list.length, 10);
    end.writeUInt32LE(d.length, 12);
    end.writeUInt32LE(at, 16);
    return Buffer.concat([...parts, d, end]);
}
function run(cmd, args, cwd) {
    return new Promise((ok, no) => { const p = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] }); let out = ""; p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { out += d; }); p.on("error", no); p.on("close", (c) => c === 0 ? ok(out) : no(new Error(`${cmd.split(/[\\/]/).pop()} failed: ${out.trim().slice(0, 500)}`))); });
}
const newest = (dir, test) => existsSync(dir) ? readdirSync(dir).filter((x) => test.test(x)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).pop() : undefined;
/** Where Google's tools and Java are, or what is missing in words a person can act on. */
export async function findTools() {
    const exe = process.platform === "win32" ? ".exe" : "", sdk = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(homedir(), "Library", "Android", "sdk"), join(homedir(), "Android", "Sdk"), join(process.env.LOCALAPPDATA ?? "", "Android", "Sdk")].find((d) => d && existsSync(join(d, "build-tools")));
    const jvm = ["/usr/lib/jvm", "/Library/Java/JavaVirtualMachines"].flatMap((d) => existsSync(d) ? readdirSync(d).flatMap((x) => [join(d, x), join(d, x, "Contents", "Home")]) : []), jdk = [process.env.JAVA_HOME, "/opt/homebrew/opt/openjdk", ...["25", "21", "17"].flatMap((v) => [`/opt/homebrew/opt/openjdk@${v}`, `/usr/local/opt/openjdk@${v}`]), "/Applications/Android Studio.app/Contents/jbr/Contents/Home", ...jvm].find((d) => d && existsSync(join(d, "bin", `javac${exe}`)) && existsSync(join(d, "bin", `jarsigner${exe}`)));
    if (!sdk || !jdk)
        throw new Error(`To make Android apps this computer needs ${[!jdk && "Java (JDK 17 or newer)", !sdk && "the Android SDK"].filter(Boolean).join(" and ")}. Installing Android Studio brings both: https://developer.android.com/studio`);
    const v = newest(join(sdk, "build-tools"), /^\d+\.\d+\.\d+$/), pf = newest(join(sdk, "platforms"), /^android-\d+$/);
    if (!v || Number(v.split(".")[0]) < 34 || !pf || Number(pf.slice(8)) < TARGET)
        throw new Error(`Google Play asks for Android API ${TARGET}. In Android Studio open Settings, Android SDK, and install "Android ${TARGET - 20}" and the newest Build-Tools`);
    return { jdk, bt: join(sdk, "build-tools", v), jar: join(sdk, "platforms", pf, "android.jar") };
}
const xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), text = (s) => xml(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/^([@?])/, "\\$1");
const word = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "").replace(/^\d+/, "") || "game";
export const info = (rt, id) => { try {
    return JSON.parse(readFileSync(join(folder(rt, id), "android", "app.json"), "utf8"));
}
catch {
    return undefined;
} };
const busy = new Set();
export async function android(rt, id, o = {}, say = () => undefined) {
    const it = item(rt, id), s = spec(rt, id), old = info(rt, id);
    if (it.kind !== "game")
        throw new Error("Only a game can become an Android app");
    if (it.title.length > 30)
        throw new Error(`Google Play allows 30 letters in a name; "${it.title}" has ${it.title.length}. Change the title first`);
    const publisher = String(o.publisher ?? old?.publisher ?? "").trim();
    if (!publisher)
        throw new Error('Say who publishes the game: publisher "Your name or company"');
    const pkg = o.package ?? old?.package ?? `com.${word(publisher)}.${word(it.title)}`;
    if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg))
        throw new Error("The package must look like com.yourname.yourgame");
    if (old && old.package !== pkg)
        throw new Error(`This game is ${old.package}. Google Play never lets that change`);
    const { jdk, bt, jar } = await findTools();
    if (busy.has(id))
        throw new Error("This app is being made already");
    busy.add(id);
    try {
        const dir = join(folder(rt, id), "android"), w = mkdtempSync(join(tmpdir(), "bb-android-")), version = (old?.version ?? 0) + 1, tall = s.screen === "tall", notes = [], put = (f, d) => { mkdirSync(join(w, f, ".."), { recursive: true }); writeFileSync(join(w, f), d); }, java = (n) => join(jdk, "bin", n), J = (n) => java(process.platform === "win32" ? `${n}.exe` : n), tool = (n) => join(bt, process.platform === "win32" ? `${n}.exe` : n);
        mkdirSync(dir, { recursive: true });
        // the store's pictures, taken from the real game
        say("taking pictures of the game");
        const size = tall ? { width: 540, height: 960 } : { width: 853.3333 | 0, height: 480 };
        await withPage(rt, id, size, async (p, errors) => {
            await p.waitForFunction("window.__ready===true", undefined, { timeout: 8000 });
            const art = async (k) => Buffer.from(String(await p.evaluate(`Kit.art("${k}")`)).split(",")[1], "base64");
            writeFileSync(join(dir, "icon-512.png"), await art("icon"));
            writeFileSync(join(dir, "feature-1024x500.jpg"), await art("feature"));
            put("res/drawable-xxxhdpi/fg.png", await art("layer"));
            const shot = (n) => p.screenshot({ path: join(dir, `screen-${n}.jpg`), type: "jpeg", quality: 92 });
            await shot(1);
            await p.evaluate("Kit.begin()");
            const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"], auto = ["fly", "jump"].includes(s.base) ? ["Space"] : ["ArrowRight", "Space", "ArrowLeft", "Space"];
            let n = 2, k = 0;
            const t0 = Date.now();
            while (n < 5 && Date.now() - t0 < 14_000) {
                const key = s.base === "slide" ? keys[k++ % 4] : auto[k++ % auto.length];
                if (s.base === "catch" || s.base === "shoot")
                    await p.keyboard.down("Space");
                await p.keyboard.down(key);
                await p.waitForTimeout(s.base === "slide" ? 90 : 260);
                await p.keyboard.up(key);
                await p.waitForTimeout(s.base === "fly" ? 330 : 140);
                if ((await p.evaluate("Kit.state")) !== "playing") {
                    await p.evaluate("Kit.begin()");
                    continue;
                }
                if (Date.now() - t0 > (n - 1) * 2600)
                    await shot(n++);
            }
            if (n < 4)
                notes.push("Fewer than 3 pictures of the game being played. Take more on your phone");
            if (await p.evaluate("Kit.emoji"))
                notes.push("The game uses emoji, which this computer draws with its maker's own pictures. Do not use screen-*.jpg in the store: take screenshots on an Android phone, or use the kit's own characters");
            if (errors.length)
                throw new Error(errors[0]);
        }, { deviceScaleFactor: tall ? 2 : 2.25, isMobile: true, hasTouch: true });
        // the app
        say("building the app");
        const color = /^#[0-9a-f]{6}$/i.test(s.settings?.sky?.[0] ?? "") ? s.settings.sky[0] : "#7CC4F8";
        put("AndroidManifest.xml", `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${pkg}">
  <uses-feature android:name="android.hardware.touchscreen" android:required="false" />
  <application android:label="@string/name" android:icon="@mipmap/icon" android:theme="@style/Game" android:appCategory="game" android:allowBackup="false" android:hasCode="true" android:hardwareAccelerated="true">
    <activity android:name=".Main" android:exported="true" android:screenOrientation="${tall ? "portrait" : "sensorLandscape"}" android:launchMode="singleTask" android:configChanges="orientation|screenSize|smallestScreenSize|screenLayout|keyboard|keyboardHidden|navigation|uiMode|density">
      <intent-filter><action android:name="android.intent.action.MAIN" /><category android:name="android.intent.category.LAUNCHER" /></intent-filter>
    </activity>
  </application>
</manifest>`);
        put("res/values/values.xml", `<resources><string name="name">${text(it.title)}</string><color name="back">${color}</color><style name="Game" parent="android:Theme.Material.NoActionBar"><item name="android:windowBackground">#0B1220</item><item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item></style></resources>`.replace('<item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>', ""));
        put("res/values-v28/values.xml", `<resources><style name="Game" parent="android:Theme.Material.NoActionBar"><item name="android:windowBackground">#0B1220</item><item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item></style></resources>`);
        put("res/mipmap-anydpi-v26/icon.xml", `<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/back"/><foreground android:drawable="@drawable/fg"/></adaptive-icon>`);
        put("assets/index.html", readFileSync(join(folder(rt, id), "index.html")));
        put(`src/${pkg.replace(/\./g, "/")}/Main.java`, readFileSync(resourcePath("templates", "studio", "android", "Main.java"), "utf8").replace("__PACKAGE__", pkg));
        await run(tool("aapt2"), ["compile", "--dir", "res", "-o", "res.zip"], w);
        const link = ["link", "--manifest", "AndroidManifest.xml", "-I", jar, "-A", "assets", "--min-sdk-version", "26", "--target-sdk-version", String(TARGET), "--version-code", String(version), "--version-name", `1.${version - 1}`, "--auto-add-overlay", "res.zip"];
        mkdirSync(join(w, "cls"));
        mkdirSync(join(w, "dex"));
        const code = async () => { await run(J("javac"), ["-nowarn", "--release", "11", "-encoding", "UTF-8", "-classpath", jar, "-d", "cls", `src/${pkg.replace(/\./g, "/")}/Main.java`], w); const at = join(w, "cls", ...pkg.split(".")); await run(J("java"), ["-cp", join(bt, "lib", "d8.jar"), "com.android.tools.r8.D8", "--release", "--min-api", "26", "--lib", jar, "--output", "dex", ...readdirSync(at).map((f) => join(at, f))], w); };
        await Promise.all([run(tool("aapt2"), [...link, "-o", "app.zip"], w), run(tool("aapt2"), [...link, "--proto-format", "-o", "proto.zip"], w), code()]);
        const dex = entry("classes.dex", readFileSync(join(w, "dex", "classes.dex")));
        writeFileSync(join(w, "raw.apk"), writeZip([...readZip(readFileSync(join(w, "app.zip"))), dex]));
        const tag = Buffer.from("1.18.1"), conf = Buffer.concat([Buffer.from([0x0a, tag.length + 2, 0x12, tag.length]), tag]);
        writeFileSync(join(w, "app.aab"), writeZip([entry("BundleConfig.pb", conf), ...readZip(readFileSync(join(w, "proto.zip"))).map((e) => ({ ...e, name: e.name === "AndroidManifest.xml" ? "base/manifest/AndroidManifest.xml" : `base/${e.name}` })), { ...dex, name: "base/dex/classes.dex" }]));
        // the owner's own key: made once for each game, kept out of the project, never printed
        say("signing");
        const keys = join(rt.home, "keys", "android"), ks = join(keys, `${pkg}.p12`), pw = join(keys, `${pkg}.password`);
        mkdirSync(keys, { recursive: true, mode: 0o700 });
        if (!existsSync(ks)) {
            if (old)
                throw new Error(`The key of this game is missing: ${ks}. Put your copy back; a new key could not update the app on Google Play`);
            if (!existsSync(pw))
                writeFileSync(pw, randomBytes(24).toString("hex"), { mode: 0o600 });
            await run(J("keytool"), ["-genkeypair", "-keystore", ks, "-storetype", "PKCS12", "-storepass:file", pw, "-alias", "upload", "-keyalg", "RSA", "-keysize", "2048", "-validity", "12000", "-dname", `CN=${publisher.replace(/[,+"\\<>;=#]/g, " ").trim() || "Publisher"}`], w);
        }
        await Promise.all([(async () => { await run(tool("zipalign"), ["-f", "-p", "4", "raw.apk", "app.apk"], w); const signer = ["-jar", join(bt, "lib", "apksigner.jar")]; await run(J("java"), [...signer, "sign", "--ks", ks, "--ks-pass", `file:${pw}`, "--ks-key-alias", "upload", "app.apk"], w); await run(J("java"), [...signer, "verify", "app.apk"], w); })(), run(J("jarsigner"), ["-keystore", ks, "-storepass:file", pw, "-sigalg", "SHA256withRSA", "-digestalg", "SHA-256", "app.aab", "upload"], w)]);
        const bundle = readFileSync(join(w, "app.aab"));
        writeFileSync(join(dir, `${id}.aab`), bundle);
        writeFileSync(join(dir, `${id}.apk`), readFileSync(join(w, "app.apk")));
        const help = String(s.help || "A small game to play anywhere.").trim(), short = String(s.short ?? help.split("\n")[0]).slice(0, 80);
        writeFileSync(join(dir, "privacy.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Privacy: ${xml(it.title)}</title><body style="font:17px/1.6 system-ui;max-width:40rem;margin:2rem auto;padding:0 1rem"><h1>Privacy policy for ${xml(it.title)}</h1><p>Published by ${xml(publisher)}.</p><p>This game does not collect, store or share any information about you. It has no adverts, no sign-in and no permission to use the internet. Your best score is kept only on your phone, and is removed with the game.</p><p>Questions: use the contact address on the game's Google Play page.</p></body></html>\n`);
        writeFileSync(join(dir, "store-page.md"), `# ${it.title} on Google Play\n\n| In the Play Console | What to enter |\n|---|---|\n| App name | ${it.title} |\n| Short description | ${short} |\n| Package | ${pkg} (it can never change) |\n| App bundle | ${id}.aab, version ${version} |\n| App icon | icon-512.png |\n| Feature graphic | feature-1024x500.jpg |\n| Phone screenshots | screen-1.jpg to screen-4.jpg |\n| Privacy policy | Put privacy.html on a website and enter its address |\n| Data safety | No data is collected or shared |\n| Ads | No |\n| App access | Everything is available without sign-in |\n| Content rating, target age | Answer Google's questions yourself, truthfully |\n\n## Full description\n\n${String(s.about ?? `${help}\n\nPlay anywhere: it works without the internet, has no adverts and asks for no permissions.`)}\n\n## Before you publish\n\n1. Open a developer account at https://play.google.com/console. Google charges 25 US dollars, once.\n2. Try ${id}.apk on a real phone.\n3. A personal account made after 13 November 2023 must first run a closed test with at least 12 people for 14 days in a row.\n4. Upload the bundle, fill in the page and send it for review.\n5. Copy the folder ${keys} to a safe place. It holds the key that signs your updates.\n`);
        const files = readdirSync(dir).filter((f) => f !== "app.json").sort(), out = { package: pkg, publisher, version, made: Date.now(), files, size: bundle.length };
        writeFileSync(join(dir, "app.json"), JSON.stringify(out));
        return { ...out, dir, notes };
    }
    finally {
        busy.delete(id);
    }
}
