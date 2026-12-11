const { send, route, HttpError } = require("../lib/util");
const pktv = require("../lib/pktv");

// SERVER-SIDE diagnostics for the Pakistani live channels (only allow-listed hosts). NOTE: this runs on Vercel's
// servers, not on the viewer's device. The channel CDN is hosted in Pakistan and appears to refuse datacenter /
// foreign IPs (403), so a failure here does NOT mean viewers in Pakistan are blocked. For a real answer use the
// in-app "Channel test" (#/live/test), which checks from the viewer's own connection.
//   /api/streamcheck?id=n-geo-news          one channel
//   /api/streamcheck?group=news             all news channels   (also: entertainment, all)
// "corsOk" matters most: if a playlist answers but sends no matching Access-Control-Allow-Origin header,
// browsers will refuse to play it on your site. (Result is from the server's region, so a geo-block there
// doesn't always mean viewers are blocked.)
async function probe(c, origin, variant = {}) {
  const ctl = new AbortController(), t0 = Date.now(), timer = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(c.url, { signal: ctl.signal, redirect: "manual", headers: { "user-agent": variant.ua || "Mozilla/5.0", accept: "*/*", ...(variant.noOrigin ? {} : { origin }), ...(variant.referer ? { referer: variant.referer } : {}) } });
    const text = (await r.text()).slice(0, 6000);
    const acao = r.headers.get("access-control-allow-origin");
    const playlist = /^#EXTM3U/.test(text);
    const corsOk = acao === "*" || acao === origin;
    return {
      id: c.id, title: c.title, variant: variant.name, status: r.status, ms: Date.now() - t0, playlist, corsOk, acao,
      verdict: !r.ok ? `server answered ${r.status} to this server` : !playlist ? "answered, but not an HLS playlist" : !corsOk ? "playlist OK but NO matching CORS header (browsers may block it)" : "OK",
    };
  } catch (e) {
    return { id: c.id, title: c.title, status: 0, ms: Date.now() - t0, playlist: false, corsOk: false, acao: null, verdict: e.name === "AbortError" ? "timed out" : "unreachable from server" };
  } finally { clearTimeout(timer); }
}

module.exports = route(async (req, res, p) => {
  const origin = "https://" + String(req.headers.host || "localhost").split(",")[0].slice(0, 100);
  const id = p.get("id"), group = p.get("group");
  let list;
  if (id) { const c = pktv.find(id); if (!c) throw new HttpError(404, "Unknown channel"); list = [c]; }
  else if (group === "news" || group === "entertainment") list = pktv.all().filter((c) => c.group === group);
  else if (group === "all") list = pktv.all();
  else throw new HttpError(400, "Use ?id=… or ?group=news|entertainment|all");
  const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
  // Single channel: try header variants. If every variant is refused, the block is on the server's IP/region, not on headers.
  if (id) {
    const variants = [{ name: "plain, with your site's Origin" }, { name: "browser User-Agent, no Origin", ua: BROWSER_UA, noOrigin: true }, { name: "browser User-Agent + Origin + Referer", ua: BROWSER_UA, referer: origin + "/" }];
    const rs = await Promise.all(variants.map((v) => probe(list[0], origin, v)));
    const anyOk = rs.some((r) => r.verdict === "OK");
    return send(res, { region: process.env.VERCEL_REGION || null, origin, conclusion: anyOk ? "At least one header combination works from the server, so headers matter." : "Every variant was refused from this server, which points to an IP/region restriction rather than a header rule. Test from the browser instead (#/live/test).", results: rs }, 200, "max-age=0");
  }
  const results = await Promise.all(list.map((c) => probe(c, origin)));
  const ok = results.filter((r) => r.verdict === "OK").length;
  send(res, { note: "Checked from the SERVER (not your device). Use #/live/test for a real answer.", region: process.env.VERCEL_REGION || null, checked: results.length, ok, problems: results.length - ok, origin, results: results.sort((a, b) => (a.verdict === "OK") - (b.verdict === "OK")) }, 200, "max-age=0");
});
