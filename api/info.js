const { SITES, getJSON, intParam, safeUrl, STREAM_HOSTS, ID_RE, PATH_RE, send, route, HttpError } = require("../lib/util");

// Stream qualities for a title/episode. Only https URLs on the stream host are ever returned.
module.exports = route(async (req, res, p) => {
  const subjectId = p.get("subjectId") || "", detailPath = p.get("detailPath") || "";
  if (!ID_RE.test(subjectId) || !PATH_RE.test(detailPath)) throw new HttpError(400, "Invalid title reference");
  const se = intParam(p.get("se"), 0, 0, 99), ep = intParam(p.get("ep"), 0, 0, 999);
  let j;
  try { j = await getJSON(`${SITES.STREAM}/info?subjectId=${subjectId}&detailPath=${detailPath}&se=${se}&ep=${ep}`); }
  catch { throw new HttpError(404, "No streams available"); }
  const qualities = (Array.isArray(j.qualities) ? j.qualities : []).map((x) => ({
    quality: /^\d{3,4}p$/.test(x.quality) ? x.quality : "",
    resolution: intParam(String(x.resolution || 0), 0, 0, 9999),
    size: Number(x.size) > 0 ? Math.floor(Number(x.size)) : 0,
    streamUrl: safeUrl(x.streamUrl, STREAM_HOSTS),
    downloadUrl: safeUrl(x.downloadUrl, STREAM_HOSTS),
  })).filter((x) => x.quality && x.streamUrl).sort((a, b) => b.resolution - a.resolution);
  if (!qualities.length) throw new HttpError(404, "No streams available");
  const fallbackDownload = `${SITES.STREAM}/download?subjectId=${subjectId}&detailPath=${detailPath}&se=${se}&ep=${ep}`;
  send(res, { season: se, episode: ep, qualities, fallbackDownload }, 200, "s-maxage=600");
});
