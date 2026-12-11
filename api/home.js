const fb = require("../lib/filmbase");
const sl = require("../lib/streamlabs");
const { SITES, getJSON, settle, fromSubject, cleanText, safeUrl, send, route } = require("../lib/util");

module.exports = route(async (req, res) => {
  const [home, trending, fbHome, slRows, slTop, slAnime] = await Promise.all([
    settle(getJSON(`${SITES.MOVIE_LAB}/api-metadata/home`, 6000)),
    settle(getJSON(`${SITES.MOVIE_LAB}/api-metadata/subject/everyone-search`, 2500)),
    settle(getJSON(`${SITES.FILMBASE}/v1/home`, 3000)), // optional extra rows; never blocks the page for long
    settle(sl.home(3500)),
    settle(sl.catalog("top", 1, 3500)),
    settle(sl.catalog("anime", 1, 3500)),
  ]);
  const ops = (home && home.data && Array.isArray(home.data.operatingList)) ? home.data.operatingList : [];
  const playable = (c) => c.subjectId && c.detailPath && c.title;
  const seen = new Set(), rows = [], banner = [];
  for (const o of ops) {
    if (o.type === "BANNER" && o.banner) {
      for (const b of o.banner.items || []) {
        if (!b.subject) continue;
        const c = fromSubject(b.subject);
        c.backdrop = safeUrl(b.image && b.image.url);
        if (playable(c)) banner.push(c);
      }
      continue;
    }
    if (!Array.isArray(o.subjects) || !o.subjects.length || o.type === "APPOINTMENT_LIST") continue;
    const title = cleanText(o.title, 60);
    if (!title || seen.has(title)) continue;
    seen.add(title);
    rows.push({ title, items: o.subjects.map(fromSubject).filter(playable) });
  }
  const searches = ((trending && trending.data && trending.data.everyoneSearch) || []).map((x) => cleanText(x.title, 80)).filter(Boolean).slice(0, 12);
  const extra = [...(slRows || []).filter((r) => r.title !== "Featured"), { title: "Top rated", items: slTop || [] }, { title: "Anime", items: slAnime || [] }];
  for (const r of extra) if (r.items.length && !seen.has(r.title)) rows.push({ title: r.title, items: r.items.slice(0, 20) });
  if (fbHome) {
    try { for (const r of fb.rowsFrom(fbHome).slice(0, 2)) if (!seen.has(r.title)) rows.push({ title: "Filmbase · " + r.title, items: r.items.slice(0, 20) }); } catch {}
  }
  send(res, { banner: banner.slice(0, 8), rows: rows.filter((r) => r.items.length), searches });
});
