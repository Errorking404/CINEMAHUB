const { cleanText, cleanQuery, intParam, send, route, HttpError } = require("../lib/util");
const fb = require("../lib/filmbase");

// Trailer + download offers from Filmbase, either by Filmbase id or by (title, year) of a title we already show.
// Always answers 200 so a missing match is not an error.
module.exports = route(async (req, res, p) => {
  let id = p.get("id") || "", base = null;
  if (id) { if (!fb.FID_RE.test(id)) throw new HttpError(400, "Invalid id"); }
  else {
    const title = cleanQuery((p.get("title") || "").replace(/\s+S\d+$/i, ""));
    if (!title) throw new HttpError(400, "Missing title");
    const year = intParam(p.get("year"), 0, 0, 2100);
    let list; try { list = await fb.search(title, 4000); } catch { return send(res, { found: false }, 200, "s-maxage=60"); }
    base = fb.bestMatch(list, title, year);
    if (!base) return send(res, { found: false }, 200, "s-maxage=300");
    id = base.fid;
  }
  const { info, offers } = await fb.detail(id);
  const t = info || base;
  const trailer = (info && info.trailer) || (base && base.trailer) || "";
  if (!trailer && !offers.length) return send(res, { found: false }, 200, "s-maxage=120");
  send(res, { found: true, id, title: cleanText(t && t.title, 160), trailer, offers }, 200, "s-maxage=600, stale-while-revalidate=86400");
});
