// Local server mimicking Vercel: serves dist/ with vercel.json headers + /api/*.js*/

const http = require("http"), fs = require("fs"), path = require("path");
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };
const hdrs = JSON.parse(fs.readFileSync(path.join(__dirname, "vercel.json"))).headers[0].headers;
const root = path.join(__dirname, "dist");
http.createServer((req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  if (p.startsWith("/api/")) {
    const name = path.basename(p);
    const f = path.join(__dirname, "api", name + ".js");
    if (/^\w+$/.test(name) && fs.existsSync(f)) return require(f)(req, res);
    res.statusCode = 404; return res.end("{}");
  }
  const f = path.join(root, p === "/" ? "index.html" : path.normalize(p));
  // On local http, "upgrade-insecure-requests" + HSTS make the browser fetch /style.css and /app.js over https and fail.
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || "") && req.headers["x-forwarded-proto"] !== "https";
  hdrs.forEach((h) => {
    if (local && h.key === "Strict-Transport-Security") return;
    res.setHeader(h.key, local && h.key === "Content-Security-Policy" ? h.value.replace(/;?\s*upgrade-insecure-requests/, "") : h.value);
  });
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end("Not found"); }
  res.setHeader("content-type", types[path.extname(f)] || "application/octet-stream");
  res.end(fs.readFileSync(f));
}).listen(process.env.PORT || 8080, "0.0.0.0", () => console.log("up"));
