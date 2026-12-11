const { SITES, getJSON, send, route, HttpError } = require("../lib/util");

// DEBUG helper: shows the raw Filmbase JSON so you can check field names, e.g. /api/fbdebug?path=/v1/home
// Safe (GET only, one fixed host, path whitelist). Delete this file once everything works.
module.exports = route(async (req, res, p) => {
  const path = p.get("path") || "/v1/health";
  if (!/^\/(v1|api)\/[\w\-./?=&%+]{0,200}$/.test(path) || path.includes("..")) throw new HttpError(400, "Bad path");
  const j = await getJSON(SITES.FILMBASE + path, 15000, { ttl: 0 });
  const text = JSON.stringify(j, null, 1);
  send(res, { path, truncated: text.length > 20000, json: text.length > 20000 ? text.slice(0, 20000) : j }, 200, "max-age=0");
});
