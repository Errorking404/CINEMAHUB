"use strict";
// Shared helpers: strict validation, output sanitising, rate limiting, security headers.

const SITES = {
  MOVIE_LAB: "https://movie-lab.zone.id",
  CINEFIND: "https://cinefind.top.co.zw",
  MOVIE_API: "https://movie-api-rho-wheat.vercel.app",
  IMDB: "https://v3.sg.media-imdb.com",
  STREAM: "https://stream.omegatech.app",
  FILMBASE: "https://api.filmbase.top",
  STREAMLABS: "https://streamlabs.space-z.ai",
  OMEGA: "https://api.omegatech.app",
};

const MAX_BODY = 4 * 1024 * 1024; // refuse absurdly large upstream payloads

// ---------- input validation (whitelist, never blacklist) ----------
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// Strip control / bidi-override chars, collapse whitespace, cap length.
function cleanText(s, max = 300) {
  if (s === null || s === undefined) return "";
  return String(s)
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ")
    .replace(/\s+/g, " ").trim().slice(0, max);
}

// Search keywords: letters/numbers (any language), spaces and a few harmless marks. Everything else dropped.
function cleanQuery(s) {
  const v = cleanText(s, 100).replace(/[^\p{L}\p{N}\p{M} '’:.,!?\-]/gu, "").trim();
  return v;
}

function intParam(v, def, min, max) {
  if (v === null || v === undefined || v === "") return def;
  if (!/^\d{1,6}$/.test(String(v))) throw new HttpError(400, "Invalid number parameter");
  return Math.min(max, Math.max(min, parseInt(v, 10)));
}

const ID_RE = /^\d{5,25}$/;
const PATH_RE = /^[A-Za-z0-9_-]{3,120}$/;

// ---------- output sanitising ----------
// Only absolute https URLs, no credentials, no odd ports. Returns "" otherwise.
function safeUrl(u, hosts) {
  if (!u || typeof u !== "string" || u.length > 2000) return "";
  try {
    const x = new URL(u.trim().replace(/^http:\/\//i, "https://"));
    if (x.protocol !== "https:" || x.username || x.password || (x.port && x.port !== "443")) return "";
    if (hosts && !hosts.includes(x.hostname)) return "";
    return x.href;
  } catch { return ""; }
}
const STREAM_HOSTS = ["stream.omegatech.app"];

// ---------- upstream fetch (fixed hosts only => no SSRF) ----------
// Raw fetch with host whitelist, timeout, size cap. opts: { method, body }.
async function fetchJSON(url, ms, opts = {}) {
  const origin = new URL(url).origin;
  if (!Object.values(SITES).includes(origin)) throw new Error("blocked host");
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const headers = { "user-agent": "Mozilla/5.0", accept: "application/json" };
    if (opts.body) headers["content-type"] = "application/json";
    const r = await fetch(url, { method: opts.method || "GET", body: opts.body, signal: ctl.signal, redirect: "error", headers });
    if (!r.ok) throw new Error(`upstream ${r.status}`);
    const len = Number(r.headers.get("content-length") || 0);
    if (len > MAX_BODY) throw new Error("upstream too large");
    const text = await r.text();
    if (text.length > MAX_BODY) throw new Error("upstream too large");
    return JSON.parse(text);
  } finally { clearTimeout(t); }
}

// Speed layer (per warm instance): short TTL cache, in-flight de-duplication,
// and "stale on error" so a slow/failing upstream doesn't break pages we already loaded.
const cache = new Map(), inflight = new Map();
async function getJSON(url, ms = 8000, opts = {}) {
  if (opts.method && opts.method !== "GET") return fetchJSON(url, ms, opts); // never cache writes
  const ttl = opts.ttl === undefined ? 120000 : opts.ttl;
  const hit = cache.get(url), now = Date.now();
  if (hit && now - hit.t < ttl) return hit.v;
  if (inflight.has(url)) return inflight.get(url);
  const p = (async () => {
    try {
      const v = await fetchJSON(url, ms, opts);
      cache.set(url, { t: Date.now(), v });
      if (cache.size > 300) cache.delete(cache.keys().next().value);
      return v;
    } catch (e) { if (hit) return hit.v; throw e; }
    finally { inflight.delete(url); }
  })();
  inflight.set(url, p);
  return p;
}
// Hedged request: ask the primary; if it hasn't answered within `delay` ms (or failed), also ask the backup.
// First success wins, so a slow or dead host never makes the page wait for its full timeout.
function hedged(primary, backup, ms = 8000, delay = 1500) {
  return new Promise((ok, no) => {
    let done = false, fails = 0, started = false;
    const win = (v) => { if (!done) { done = true; ok(v); } };
    const lose = (e) => { if (++fails === 2 && !done) no(e); };
    const startBackup = () => { if (started || done) return; started = true; getJSON(backup, ms).then(win, lose); };
    getJSON(primary, ms).then(win, (e) => { lose(e); startBackup(); });
    setTimeout(startBackup, delay);
  });
}
const settle = async (p) => { try { return await p; } catch { return null; } };

// ---------- normalisation ----------
const IMG = (u) => safeUrl(u);
function fromSubject(s) {
  const isSeries = s.subjectType === 2 || Number(s.season) > 0;
  const rating = Number(s.imdbRatingValue);
  return {
    source: "moviebox",
    title: cleanText(s.title, 160),
    year: (/^\d{4}/.exec(s.releaseDate || "") || [null])[0],
    poster: IMG(s.cover && s.cover.url),
    type: isSeries ? "series" : "movie",
    rating: rating > 0 && rating <= 10 ? Math.round(rating * 10) / 10 : null,
    genre: cleanText(s.genre, 80),
    country: cleanText(s.countryName, 60),
    overview: cleanText(s.description, 1200),
    subjectId: ID_RE.test(String(s.subjectId)) ? String(s.subjectId) : "",
    detailPath: PATH_RE.test(String(s.detailPath)) ? String(s.detailPath) : "",
    season: intParam(String(s.season || 0), 0, 0, 99),
  };
}

// ---------- rate limit (best-effort, per warm instance) ----------
const hits = new Map();
function limited(ip, max = 240, windowMs = 60000) {
  const now = Date.now();
  let h = hits.get(ip);
  if (!h || now > h.reset) { h = { n: 0, reset: now + windowMs }; hits.set(ip, h); }
  if (hits.size > 5000) for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
  return ++h.n > max;
}

function secHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
}

function send(res, data, status = 200, cache = "s-maxage=300, stale-while-revalidate=86400") {
  secHeaders(res);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", status === 200 ? `public, ${cache}` : "no-store");
  res.end(JSON.stringify(data));
}

// Wrap every endpoint: method check, rate limit, uniform errors (no stack/upstream details leaked).
function route(fn) {
  return async (req, res) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") { res.setHeader("allow", "GET, HEAD"); return send(res, { error: "Method not allowed" }, 405); }
      const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "?").split(",")[0].trim();
      if (limited(ip)) { res.setHeader("retry-after", "60"); return send(res, { error: "Too many requests" }, 429); }
      const params = new URL(req.url, "http://x").searchParams;
      await fn(req, res, params);
    } catch (e) {
      if (e instanceof HttpError) return send(res, { error: e.message }, e.status);
      console.error("api error:", e && e.message);
      send(res, { error: "Upstream service unavailable" }, 502);
    }
  };
}

module.exports = { SITES, HttpError, getJSON, fetchJSON, hedged, settle, cleanText, cleanQuery, intParam, safeUrl, STREAM_HOSTS, ID_RE, PATH_RE, fromSubject, send, route };
