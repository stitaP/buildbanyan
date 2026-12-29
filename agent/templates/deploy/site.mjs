// A small web server for a finished website: files of one folder, nothing hidden, nothing outside it.
import { createServer } from "node:http";
import { createReadStream, realpathSync, statSync } from "node:fs";
import { extname, join, sep } from "node:path";

const root = realpathSync(process.argv[2] ?? "."), app = process.argv[3] === "app";   // "app": one page that draws every address itself
const T = { html: "text/html", css: "text/css", js: "text/javascript", mjs: "text/javascript", json: "application/json", map: "application/json", webmanifest: "application/manifest+json", txt: "text/plain", md: "text/plain", xml: "application/xml", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", ico: "image/x-icon", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", wav: "audio/wav", pdf: "application/pdf", wasm: "application/wasm" };
const file = (p) => { try { const r = realpathSync(p); if (r !== root && !r.startsWith(root + sep)) return null; const s = statSync(r); return s.isFile() ? { r, s } : null; } catch { return null; } };

createServer((req, res) => {
  const end = (code, h = {}, body = "") => res.writeHead(code, { "x-content-type-options": "nosniff", ...h }).end(body);
  if (req.method !== "GET" && req.method !== "HEAD") return end(405, { allow: "GET, HEAD" });
  const raw = (req.url ?? "/").split("?")[0]; let path; try { path = decodeURIComponent(raw); } catch { return end(400); }
  if (path.includes("\0") || path.includes("\\")) return end(400);
  const hidden = path.split("/").some((x) => x.startsWith(".") && x !== ".well-known"), at = join(root, path); let code = 200, f = null;
  if (!hidden) {
    f = file(at); if (!f && !path.endsWith("/")) { if (file(join(at, "index.html"))) return end(301, { location: raw.replace(/^\/+/, "/") + "/" }); f = file(at + ".html"); }
    if (!f) f = file(join(at, "index.html")); if (!f && app && !extname(path)) f = file(join(root, "index.html"));
  }
  if (!f) { code = 404; f = file(join(root, "404.html")); if (!f) return end(404, { "content-type": "text/plain; charset=utf-8" }, "This page does not exist."); }
  const type = T[extname(f.r).slice(1).toLowerCase()] ?? "application/octet-stream", tag = `"${f.s.size.toString(36)}-${Math.round(f.s.mtimeMs).toString(36)}"`;
  const h = { "content-type": /^text|json|xml|javascript/.test(type) ? `${type}; charset=utf-8` : type, etag: tag, "cache-control": "no-cache", "accept-ranges": "bytes", "x-content-type-options": "nosniff" };
  if (code === 200 && req.headers["if-none-match"] === tag) return res.writeHead(304, h).end();
  let from = 0, to = f.s.size - 1; const m = code === 200 && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (m && (m[1] || m[2])) { if (m[1]) { from = +m[1]; if (m[2]) to = Math.min(to, +m[2]); } else from = Math.max(0, f.s.size - +m[2]); if (from > to) return end(416, { "content-range": `bytes */${f.s.size}` }); code = 206; h["content-range"] = `bytes ${from}-${to}/${f.s.size}`; }
  h["content-length"] = to - from + 1; res.writeHead(code, h); if (req.method === "HEAD" || !f.s.size) return res.end();
  createReadStream(f.r, { start: from, end: to }).on("error", () => res.destroy()).pipe(res);
}).listen(Number(process.env.PORT) || 8100);
