// Loaded before an app that runs beside BuildBanyan. The app is reachable from this server only, on the port it was given,
// whatever its own code says; the web server in front of it (Caddy) is what the internet sees.
import net from "node:net";
import { readFileSync } from "node:fs";

try { for (const [k, v] of Object.entries(JSON.parse(readFileSync(process.env.BB_ENV_FILE, "utf8")))) process.env[k] = String(v); } catch { /* no settings yet */ }
const want = Number(process.env.BB_PORT), listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (...a) {
  const first = a[0], obj = first && typeof first === "object";
  if (obj ? first.port === undefined : typeof first === "string" && !/^\d+$/.test(first)) return listen.apply(this, a);   // a socket file or a handle
  const o = obj ? { ...first } : { port: typeof first === "function" || first == null ? 0 : Number(first), backlog: a.slice(1).find((x) => typeof x === "number") };
  o.host = "127.0.0.1"; delete o.ipv6Only;
  if (Number(o.port) > 0 && !process.env.BB_CLAIMED) { o.port = want; process.env.BB_CLAIMED = "1"; }   // the first fixed port is the app's front door
  const done = a.find((x) => typeof x === "function"); return listen.call(this, o, ...(done ? [done] : []));
};
