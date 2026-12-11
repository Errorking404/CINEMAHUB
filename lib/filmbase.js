"use strict";
// Filmbase API adapter (https://api.filmbase.top). Uses the normalized /v1 endpoints.
// Field names are matched tolerantly (several common spellings) so small schema differences don't break it.
const { SITES, getJSON, cleanText, safeUrl } = require("./util");
const FB = SITES.FILMBASE;

const FID_RE = /^[\w.~:-]{1,120}$/;
const OFFER_RE = /^[\w.~:-]{1,160}$/;

const get = (o, ...keys) => {
  for (const k of keys) {
    const v = k.split(".").reduce((a, p) => (a === null || a === undefined ? a : a[p]), o);
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
};
// string from string | {url|src|href} | [first]
const str = (v) => {
  if (Array.isArray(v)) v = v[0];
  if (v && typeof v === "object") v = v.url || v.src || v.href || v.link || "";
  return typeof v === "string" ? v : "";
};
const unwrap = (j) => (j && j.data && typeof j.data === "object" && !Array.isArray(j.data) ? j.data : j);

function listFrom(j, depth = 0) {
  if (Array.isArray(j)) return j;
  if (!j || typeof j !== "object" || depth > 3) return [];
  for (const k of ["results", "items", "titles", "movies", "offers", "links", "downloads", "list", "content", "data"]) {
    if (j[k] !== undefined) { const r = listFrom(j[k], depth + 1); if (r.length) return r; }
  }
  for (const v of Object.values(j)) if (Array.isArray(v) && v.length && typeof v[0] === "object") return v;
  return [];
}

function trailerFrom(o) {
  let t = str(get(o, "trailer", "trailerUrl", "trailer_url", "trailerLink", "trailer_link", "trailer.url", "trailer.link"));
  if (!t) {
    const yt = get(o, "youtubeId", "youtube_id", "youtubeKey", "trailerKey", "trailer_key", "trailer.key", "trailer.youtubeId");
    if (typeof yt === "string" && /^[\w-]{6,20}$/.test(yt)) t = "https://www.youtube.com/watch?v=" + yt;
  }
  if (!t && Array.isArray(o.videos)) {
    const v = o.videos.find((x) => x && /trailer/i.test(String(x.type || x.name || ""))) || o.videos[0];
    t = str(v);
  }
  return safeUrl(t);
}

function norm(o) {
  if (!o || typeof o !== "object") return null;
  const id = String(get(o, "id", "slug", "titleId", "title_id", "_id") || "");
  const title = cleanText(str(get(o, "title", "name", "originalTitle", "original_title")) || get(o, "title", "name"), 160);
  if (!FID_RE.test(id) || !title) return null;
  const rating = Number(get(o, "rating", "imdbRating", "imdb_rating", "score", "vote_average"));
  const rd = String(get(o, "releaseDate", "release_date", "released") || "");
  const y = get(o, "year", "releaseYear", "release_year") || (/^\d{4}/.exec(rd) || [null])[0];
  const g = get(o, "genres", "genre");
  return {
    source: "filmbase",
    fid: id,
    title,
    year: /^\d{4}$/.test(String(y)) ? String(y) : null,
    poster: safeUrl(str(get(o, "poster", "posterUrl", "poster_url", "image", "imageUrl", "image_url", "cover", "coverUrl", "thumbnail", "thumb", "img"))),
    type: /series|tv|show/i.test(String(get(o, "type", "kind", "mediaType", "media_type") || "")) ? "series" : "movie",
    rating: rating > 0 && rating <= 10 ? Math.round(rating * 10) / 10 : null,
    genre: cleanText(Array.isArray(g) ? g.map((x) => str(x) || x).join(", ") : g, 80),
    overview: cleanText(get(o, "overview", "description", "synopsis", "plot"), 1200),
    trailer: trailerFrom(o),
    subjectId: "", detailPath: "", season: 0,
  };
}

function normOffer(o) {
  if (!o || typeof o !== "object") return null;
  const id = String(get(o, "id", "offerId", "offer_id", "_id") || "");
  const url = safeUrl(str(get(o, "url", "link", "href", "downloadUrl", "download_url", "directUrl", "direct_url")));
  if (!OFFER_RE.test(id) && !url) return null;
  return {
    id: OFFER_RE.test(id) ? id : "",
    url,
    label: cleanText(str(get(o, "label", "name", "title", "provider", "host", "source")), 80),
    quality: cleanText(str(get(o, "quality", "resolution", "format")), 20),
    size: cleanText(str(get(o, "size", "fileSize", "file_size")), 20),
    kind: cleanText(str(get(o, "kind", "type")), 20),
  };
}

const prettify = (k) => cleanText(String(k).replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2"), 50).replace(/^./, (c) => c.toUpperCase());

function rowsFrom(j) {
  const d = unwrap(j);
  const secs = d && !Array.isArray(d) ? get(d, "sections", "rows", "shelves", "lists", "collections") : null;
  if (Array.isArray(secs)) {
    const rows = secs.map((s) => ({ title: cleanText(str(get(s, "title", "name", "label")), 60), items: listFrom(s).map(norm).filter(Boolean) })).filter((r) => r.title && r.items.length);
    if (rows.length) return rows;
  }
  if (d && typeof d === "object" && !Array.isArray(d)) {
    const rows = [];
    for (const [k, v] of Object.entries(d)) if (Array.isArray(v) && v.length && typeof v[0] === "object") { const items = v.map(norm).filter(Boolean); if (items.length) rows.push({ title: prettify(k), items }); }
    if (rows.length) return rows;
  }
  const items = listFrom(j).map(norm).filter(Boolean);
  return items.length ? [{ title: "Latest", items }] : [];
}

const key = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

async function search(q, ms = 5000) {
  const j = await getJSON(`${FB}/v1/search?q=${encodeURIComponent(q)}`, ms);
  return listFrom(j).map(norm).filter(Boolean);
}

// Detail + offers for a known id (both optional: either may be missing).
async function detail(id, ms = 7000) {
  const e = encodeURIComponent(id);
  const [d, o] = await Promise.all([
    getJSON(`${FB}/v1/titles/${e}`, ms).catch(() => null),
    getJSON(`${FB}/v1/titles/${e}/offers`, ms).catch(() => null),
  ]);
  let info = null;
  if (d) { const u = unwrap(d); const inner = u && u.title && typeof u.title === "object" ? u.title : u; info = norm(Object.assign({ id }, inner)) || null; if (info) info.fid = id; }
  const offers = o ? listFrom(o).map(normOffer).filter(Boolean).slice(0, 24) : [];
  return { info, offers };
}

// Pick the best Filmbase match for a (title, year) we already know.
function bestMatch(list, title, year) {
  const k = key(title.replace(/\s+S\d+$/i, ""));
  const same = list.filter((x) => key(x.title) === k);
  if (!same.length) return null;
  if (year) { const y = same.find((x) => x.year && Math.abs(+x.year - +year) <= 1); if (y) return y; }
  return same[0];
}

// Collect https links from a resolve response (any shape).
function collectLinks(j, out = [], depth = 0, ctx = {}) {
  if (!j || depth > 4 || out.length >= 12) return out;
  if (typeof j === "string") { const u = safeUrl(j); if (u && !out.some((x) => x.url === u)) out.push({ url: u, label: ctx.label || "", quality: ctx.quality || "", size: ctx.size || "" }); return out; }
  if (Array.isArray(j)) { j.slice(0, 20).forEach((x) => collectLinks(x, out, depth + 1, ctx)); return out; }
  if (typeof j === "object") {
    const c = { label: cleanText(str(get(j, "label", "name", "title")), 80) || ctx.label, quality: cleanText(str(get(j, "quality", "resolution")), 20) || ctx.quality, size: cleanText(str(get(j, "size")), 20) || ctx.size };
    for (const [k, v] of Object.entries(j)) if (/url|link|href|location|file|download/i.test(k)) collectLinks(v, out, depth + 1, c);
    for (const k of ["data", "result", "links", "files", "downloads"]) if (j[k] && typeof j[k] === "object") collectLinks(j[k], out, depth + 1, c);
  }
  return out;
}

async function resolve(offerId) {
  const j = await getJSON(`${FB}/v1/offers/${encodeURIComponent(offerId)}/resolve`, 15000, { method: "POST", body: "{}" });
  return collectLinks(j);
}

module.exports = { FB, FID_RE, OFFER_RE, norm, rowsFrom, search, detail, bestMatch, resolve, listFrom, key };
