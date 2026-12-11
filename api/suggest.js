const { SITES, getJSON, cleanText, safeUrl, send, route } = require("../lib/util");

module.exports = route(async (req, res, p) => {
  const kw = (p.get("q") || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (kw.length < 2) return send(res, { items: [] });
  let j;
  try { j = await getJSON(`${SITES.IMDB}/suggestion/t/${encodeURIComponent(kw)}.json`, 6000); } catch { return send(res, { items: [] }); }
  send(res, {
    items: (Array.isArray(j.d) ? j.d : []).filter((x) => x.l).slice(0, 7).map((x) => ({
      title: cleanText(x.l, 160), year: Number.isInteger(x.y) ? x.y : null, cast: cleanText(x.s, 100), poster: safeUrl(x.i && x.i.imageUrl),
    })),
  }, 200, "s-maxage=3600");
});
