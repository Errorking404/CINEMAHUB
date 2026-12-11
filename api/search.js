const fb = require("../lib/filmbase");
const sl = require("../lib/streamlabs");
const { SITES, getJSON, settle, cleanQuery, cleanText, intParam, safeUrl, fromSubject, send, route, HttpError, hedged } = require("../lib/util");

module.exports = route(async (req, res, p) => {
  const kw = cleanQuery(p.get("q"));
  if (kw.length < 1) throw new HttpError(400, "Enter a search term");
  const page = intParam(p.get("page"), 1, 1, 50);
  const e = encodeURIComponent(kw);

  // Main source gets the long timeout; the extras get short ones so a slow extra never delays the page.
  const [mb, cf, imdb, fbr, slr] = await Promise.all([
    settle(hedged(
      `${SITES.OMEGA}/api/movie/MovieBox-pro?action=search&keyword=${e}&page=${page}`,
      `${SITES.MOVIE_LAB}/api-omegatech/api/movie/MovieBox-pro?action=search&keyword=${e}&page=${page}`, 9000)),
    page === 1 ? settle(getJSON(`${SITES.CINEFIND}/api/v1/search?q=${e}&page=1&pageSize=6`, 2500)) : null,
    page === 1 ? settle(getJSON(`${SITES.IMDB}/suggestion/t/${encodeURIComponent(kw.toLowerCase())}.json`, 2500)) : null,
    page === 1 ? settle(fb.search(kw, 4000)) : null,
    page === 1 ? settle(sl.search(kw, 1, 4000)) : null,
  ]);
  if (!mb && !cf && !imdb && !fbr && !slr) throw new Error("all sources failed");

  // Omegatech has shipped two envelopes over time: { data: { results } } and
  // { data: { data: { items, pager } } }. Accept both so a valid upstream
  // response never becomes an empty frontend state.
  const envelope = (mb && mb.data) || {};
  const d = (envelope && envelope.data && typeof envelope.data === "object") ? envelope.data : envelope;
  const rawResults = Array.isArray(d.results) ? d.results : (Array.isArray(d.items) ? d.items : []);
  const results = rawResults.filter((s) => s && s.subjectType !== 6).map(fromSubject).filter((c) => c.subjectId && c.title);

  // StreamLabs titles MovieBox doesn't have (they open through the match step on the watch page).
  const haveSl = new Set(results.map((r) => sl.key(r.title) + (r.year || "")));
  for (const x of ((slr && slr.items) || [])) if (!haveSl.has(sl.key(x.title) + (x.year || ""))) { results.push(x); haveSl.add(sl.key(x.title) + (x.year || "")); }

  // Filmbase-only titles (download mode): skip ones MovieBox already has, those get Filmbase data on the watch page.
  const have = new Set(results.map((r) => fb.key(r.title) + (r.year || "")));
  const haveT = new Set(results.map((r) => fb.key(r.title)));
  for (const x of (fbr || [])) if (!haveT.has(fb.key(x.title)) && !have.has(fb.key(x.title) + (x.year || ""))) results.push(x);

  const related = [];
  for (const x of (imdb && Array.isArray(imdb.d) ? imdb.d : [])) {
    if (!x.l || !["movie", "tvSeries", "tvMiniSeries"].includes(x.qid)) continue;
    related.push({ source: "imdb", title: cleanText(x.l, 160), year: Number.isInteger(x.y) ? x.y : null, poster: safeUrl(x.i && x.i.imageUrl), type: x.qid === "movie" ? "movie" : "series", cast: cleanText(x.s, 120) });
  }
  for (const x of (cf && Array.isArray(cf.data) ? cf.data : [])) {
    if (!x.title) continue;
    related.push({ source: "cinefind", title: cleanText(x.title, 160), year: Number.isInteger(x.year) ? x.year : null, poster: safeUrl(x.imageUrl), type: x.type === "series" ? "series" : "movie" });
  }

  send(res, { query: kw, page, total: Number(d.total || (d.pager && d.pager.totalCount)) || results.length, hasMore: !!(d.hasMore || (d.pager && d.pager.hasMore)), results, related });
});
