const { SITES, getJSON, cleanText, cleanQuery, intParam, safeUrl, send, route, HttpError } = require("../lib/util");

// Rich metadata from the MovieBox Search API. Always answers 200 so missing metadata is not an error.
module.exports = route(async (req, res, p) => {
  const title = cleanQuery((p.get("title") || "").replace(/\s+S\d+$/i, ""));
  if (!title) throw new HttpError(400, "Missing title");
  let j;
  try { j = await getJSON(`${SITES.MOVIE_API}/api/index.php?keyword=${encodeURIComponent(title)}&details=1&limit=3`, 25000); }
  catch { return send(res, { found: false }, 200, "s-maxage=60"); }
  const list = Array.isArray(j.results) ? j.results : [];
  const hit = list.find((r) => r && r.details && String(r.title).toLowerCase() === title.toLowerCase()) || list.find((r) => r && r.details);
  if (!hit) return send(res, { found: false }, 200, "s-maxage=300");
  const d = hit.details;
  const arr = (a, n, m) => (Array.isArray(a) ? a.slice(0, n).map((x) => cleanText(x, m)).filter(Boolean) : []);
  send(res, {
    found: true,
    description: cleanText(d.description, 1500),
    year: Number.isInteger(d.year) ? d.year : null,
    genres: arr(d.genres, 8, 30), country: cleanText(d.country, 60),
    cast: arr(d.cast, 15, 60), dubs: arr(d.dubs, 12, 40), subtitles: arr(d.subtitles, 12, 40),
    seasons: (Array.isArray(d.seasons) ? d.seasons : []).slice(0, 60).map((s) => ({
      season: intParam(String(s.season), 0, 0, 99), max_episodes: intParam(String(s.max_episodes || 0), 0, 0, 999),
    })),
  }, 200, "s-maxage=3600");
});
