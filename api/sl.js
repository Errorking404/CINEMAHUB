const { cleanQuery, intParam, send, route, HttpError } = require("../lib/util");
const sl = require("../lib/streamlabs");
const pktv = require("../lib/pktv");

// One endpoint for StreamLabs + live: /api/sl?t=home|movies|top|tvshows|anime|search|live|news|entertainment|football|match
module.exports = route(async (req, res, p) => {
  const t = p.get("t") || "";
  const page = intParam(p.get("page"), 1, 1, 50);
  try {
    if (t === "home") return send(res, { rows: await sl.home() }, 200, "s-maxage=300, stale-while-revalidate=86400");
    if (sl.PATHS[t]) return send(res, { results: await sl.catalog(t, page), page }, 200, "s-maxage=300, stale-while-revalidate=86400");
    if (t === "search") {
      const q = cleanQuery(p.get("q") || ""); if (!q) throw new HttpError(400, "Missing query");
      const r = await sl.search(q, page); return send(res, { results: r.items, hasMore: r.hasMore, page }, 200, "s-maxage=120, stale-while-revalidate=3600");
    }
    if (t === "live") return send(res, { channels: await sl.channels() }, 200, "s-maxage=300, stale-while-revalidate=3600");
    if (t === "news" || t === "entertainment") return send(res, { channels: pktv.channels(t) }, 200, "s-maxage=86400, stale-while-revalidate=604800");
    if (t === "football") {
      // Live score feeds are optional. A provider timeout should render an empty
      // state in the UI, not turn the whole Live page into a server error.
      const matches = await sl.football().catch(() => []);
      return send(res, { matches }, 200, "s-maxage=30, stale-while-revalidate=60");
    }
    if (t === "match") {
      const id = p.get("id") || "", title = cleanQuery(p.get("title") || "");
      if (!sl.SLID_RE.test(id) || !title) throw new HttpError(400, "Bad request");
      const item = await sl.match(id, title, intParam(p.get("year"), 0, 0, 2100));
      return send(res, item ? { found: true, item } : { found: false }, 200, "s-maxage=600, stale-while-revalidate=86400");
    }
  } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(502, "Source unavailable"); }
  throw new HttpError(400, "Unknown type");
});
