/** A password for the app's pages, for a BuildBanyan that others could reach. Off until a password is set: on your own computer nothing changes. */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
const DAYS = 30, COOKIE = "bb_signin";
export function hashPassword(pw) {
    if (pw.length < 10)
        throw new Error("Use at least 10 letters. A short sentence is good");
    if (pw.length > 200)
        throw new Error("Use at most 200 letters");
    const salt = randomBytes(16);
    return `scrypt:${salt.toString("hex")}:${scryptSync(pw, salt, 32).toString("hex")}`;
}
export function checkPassword(pw, saved) {
    const [kind, salt, hash] = String(saved).split(":");
    if (kind !== "scrypt" || !hash || pw.length > 200)
        return false;
    const a = Buffer.from(hash, "hex"), b = scryptSync(pw, Buffer.from(salt, "hex"), 32);
    return a.length === b.length && timingSafeEqual(a, b);
}
const PAGE = (msg) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in to BuildBanyan</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:17px/1.5 "Avenir Next","Segoe UI",system-ui,sans-serif;background:linear-gradient(160deg,#e6f4dc,#bfe3c1);color:#0f2a1c}form{box-sizing:border-box;width:min(24rem,92vw);background:#fff;padding:2rem;border-radius:1.2rem;box-shadow:0 20px 50px rgba(15,42,28,.18)}h1{font-size:1.5rem;margin:.6rem 0 1rem}label{display:block;font-weight:600;margin-bottom:.35rem}input,button{box-sizing:border-box;width:100%;font:inherit;min-height:48px;border-radius:.7rem}input{border:1px solid #8aa596;padding:0 .9rem}button{margin-top:1rem;border:0;background:#187443;color:#fff;font-weight:700;cursor:pointer}:focus-visible{outline:3px solid #f2a600;outline-offset:2px}p{color:#a32a1c;margin:.8rem 0 0}</style></head><body><form method="post" action="login"><svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><path d="M22 42V22" stroke="#187443" stroke-width="4" stroke-linecap="round"/><path d="M22 24C6 24 4 12 5 6c10 0 17 6 17 18Z" fill="#3fae5a"/><path d="M22 20C22 9 30 4 39 4c1 9-5 16-17 16Z" fill="#187443"/></svg><h1>Sign in to BuildBanyan</h1><label for="p">Password</label><input id="p" name="password" type="password" autocomplete="current-password" required autofocus><button>Sign in</button>${msg ? `<p role="alert">${msg}</p>` : ""}</form></body></html>`;
/** `saved` is read on every request, so a changed password signs every other device out at once. */
export function signIn(saved, token, now = Date.now) {
    let wrong = 0, until = 0;
    const sign = (end) => createHmac("sha256", `${token}|${saved()}`).update(String(end)).digest("hex");
    const cookie = (req, v, age) => `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${String(req.headers["x-forwarded-proto"] ?? "").startsWith("https") ? "; Secure" : ""}`;
    const html = (res, code, msg = "") => { res.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" }).end(PAGE(msg)); return true; };
    const ok = (req) => { const m = new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([0-9a-f]{64})`).exec(String(req.headers.cookie ?? "")); return !!m && Number(m[1]) > now() && timingSafeEqual(Buffer.from(m[2]), Buffer.from(sign(Number(m[1])))); };
    return {
        on: () => !!saved(), ok,
        async handle(req, res, path) {
            if (!saved())
                return false;
            if (path === "/logout" && req.method === "POST") {
                res.writeHead(303, { location: "login", "set-cookie": cookie(req, "", 0) }).end();
                return true;
            }
            if (path !== "/login")
                return false;
            if (ok(req)) {
                res.writeHead(303, { location: "./" }).end();
                return true;
            }
            if (req.method !== "POST")
                return html(res, 200);
            let raw = "";
            for await (const c of req) {
                raw += c;
                if (raw.length > 4000) {
                    res.writeHead(413).end();
                    return true;
                }
            }
            if (now() < until)
                return html(res, 429, `Too many wrong tries. Wait ${Math.ceil((until - now()) / 1000)} seconds.`);
            if (!checkPassword(new URLSearchParams(raw).get("password") ?? "", saved())) {
                if (++wrong >= 5)
                    until = now() + Math.min(300, 5 * 2 ** (wrong - 5)) * 1000;
                return html(res, 401, "That is not the password.");
            }
            wrong = 0;
            const end = now() + DAYS * 864e5;
            res.writeHead(303, { location: "./", "set-cookie": cookie(req, `${end}.${sign(end)}`, DAYS * 86400) }).end();
            return true;
        },
    };
}
