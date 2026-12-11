const { imdbSuggestUrl, SITES, getJSON, send, route } = require("../lib/util");

// Diagnostics: which upstream sources answer right now? Returns only names + ok/ms (no URLs, no payloads).
const PROBES = {
  moviebox_home: `${SITES.MOVIE_LAB}/api-metadata/home`,
  imdb_suggest: imdbSuggestUrl("dune"),
  streamlabs: `${SITES.STREAMLABS}/api/stream/movies/top-rated?page=1`,
  cinefind: `${SITES.CINEFIND}/api/v1/search?q=dune&page=1&pageSize=1`,
  filmbase: `${SITES.FILMBASE}/v1/home`,
};
module.exports = route(async (req, res) => {
  const out = {};
  await Promise.all(Object.entries(PROBES).map(async ([k, u]) => {
    const t = Date.now();
    try { await getJSON(u, 5000, { ttl: 0 }); out[k] = { ok: true, ms: Date.now() - t }; }
catch (e) { out[k] = { ok: false, ms: Date.now() - t, error: String(e && e.message).slice(0, 40) }; }
//    catch (e) { out[k] = { ok: false, ms: Date.now() - t }; }
  }));
  send(res, { ok: Object.values(out).some((x) => x.ok), sources: out }, 200, "s-maxage=60");
});
