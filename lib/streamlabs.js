"use strict";
// StreamLabs API adapter (https://streamlabs.space-z.ai/api/stream/*): catalog lists, search, live TV, live football.
const { SITES, getJSON, cleanText, safeUrl, fromSubject } = require("./util");
const SL = SITES.STREAMLABS + "/api/stream";

const SLID_RE = /^[\w-]{10,120}$/;
const str = (v) => (typeof v === "string" ? v : "");
const dataOf = (j) => (j && j.success !== false && j.data !== undefined ? j.data : null);

// Item ids are base64url("<movieboxSubjectId>:::pica"); decode to get the MovieBox subjectId for matching.
function subjectIdOf(id) {
  try { const m = /^(\d{5,25}):::/.exec(Buffer.from(id, "base64url").toString("utf8")); return m ? m[1] : ""; } catch { return ""; }
}

function norm(o) {
  if (!o || typeof o !== "object") return null;
  const id = str(o.id), title = cleanText(o.title, 160);
  if (!SLID_RE.test(id) || !title) return null;
  const rating = Number(o.rating);
  const g = Array.isArray(o.genres) ? o.genres.filter((x) => typeof x === "string") : [];
  if (g.some((x) => /^(adult|erotic)$/i.test(x))) return null; // keep the catalog clean
  return {
    source: "streamlabs", slid: id, subjectId: "", detailPath: "", season: 0,
    title,
    year: /^\d{4}$/.test(str(o.year)) ? o.year : null,
    poster: safeUrl(str(o.poster)), backdrop: safeUrl(str(o.backdrop)),
    type: o.type === "series" ? "series" : "movie",
    rating: rating > 0 && rating <= 10 ? Math.round(rating * 10) / 10 : null,
    genre: cleanText(g.join(", "), 80),
    overview: cleanText(o.description, 1200),
    duration: cleanText(o.duration, 20),
  };
}
const list = (j, n = 40) => { const d = dataOf(j); return (Array.isArray(d) ? d : []).map(norm).filter(Boolean).slice(0, n); };

const PATHS = { movies: "/movies/new", top: "/movies/top-rated", tvshows: "/tvshows", anime: "/anime" };

async function catalog(kind, page, ms = 6000) {
  return list(await getJSON(`${SL}${PATHS[kind]}?page=${page}`, ms));
}
async function search(q, page = 1, ms = 5000) {
  const j = await getJSON(`${SL}/search?q=${encodeURIComponent(q)}&page=${page}`, ms);
  return { items: list(j), hasMore: !!(j && j.hasMore) };
}
async function home(ms = 6000) {
  const d = dataOf(await getJSON(`${SL}/home`, ms)) || {};
  const row = (title, a) => ({ title, items: (Array.isArray(a) ? a : []).map(norm).filter(Boolean).slice(0, 24) });
  return [row("Featured", d.featured), row("New movies", d.movies), row("New series", d.series)].filter((r) => r.items.length);
}

// Live TV: only plain HLS channels with a stream URL (DRM/DASH and unresolved channels can't play in a normal <video>).
async function channels() {
  const d = dataOf(await getJSON(`${SL}/livetv/channels`, 8000));
  const seen = new Set(), out = [];
  for (const c of Array.isArray(d) ? d : []) {
    const url = safeUrl(str(c.streamUrl));
    if (!url || c.streamType !== "hls" || c.drmKey) continue;
    const title = cleanText(c.title, 60); if (!title) continue;
    const k = title.toLowerCase() + "|" + (str(c.category) || "");
    if (seen.has(k)) continue; seen.add(k);
    out.push({ id: cleanText(c.id, 80), title, logo: safeUrl(str(c.logo)), category: cleanText(c.category, 30) || "General", url });
  }
  return out.slice(0, 300);
}

async function football() {
  const d = dataOf(await getJSON(`${SL}/football/live`, 6000));
  const team = (t) => ({ name: cleanText(t && t.name, 50), logo: safeUrl(str(t && t.logo)), score: cleanText(t && t.score, 4) });
  return (Array.isArray(d) ? d : []).map((m) => ({
    id: cleanText(m.id, 40), league: cleanText(m.league, 60), status: cleanText(m.status, 20),
    start: Number(m.startTime) > 0 ? Number(m.startTime) : 0,
    team1: team(m.team1), team2: team(m.team2),
    url: safeUrl(str(m.playPath)),
    highlights: (Array.isArray(m.highlights) ? m.highlights : []).map((h) => safeUrl(str(h && (h.url || h)))).filter(Boolean).slice(0, 3),
  })).filter((m) => m.team1.name && m.team2.name).slice(0, 80);
}

const key = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

// Turn a StreamLabs item into a playable MovieBox item (needs subjectId + detailPath).
async function match(id, title, year) {
  const sid = subjectIdOf(id);
  const j = await getJSON(`${SITES.MOVIE_LAB}/api-omegatech/api/movie/MovieBox-pro?action=search&keyword=${encodeURIComponent(title)}&page=1`, 8000);
  const items = ((j && Array.isArray(j.results) ? j.results : [])).filter((s) => s.subjectType !== 6).map(fromSubject).filter((c) => c.subjectId && c.detailPath);
  let hit = sid && items.find((x) => x.subjectId === sid);
  if (!hit) { const k = key(title); const same = items.filter((x) => key(x.title) === k); hit = (year && same.find((x) => x.year && Math.abs(+x.year - +year) <= 1)) || (!year && same[0]) || null; }
  return hit || null;
}

module.exports = { SLID_RE, catalog, search, home, channels, football, match, norm, subjectIdOf, PATHS, key };
