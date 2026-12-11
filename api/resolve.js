const { send, route, HttpError } = require("../lib/util");
const fb = require("../lib/filmbase");

// Turns a Filmbase offer id into real download link(s) (calls POST /v1/offers/{id}/resolve upstream).
module.exports = route(async (req, res, p) => {
  const offer = p.get("offer") || "";
  if (!fb.OFFER_RE.test(offer)) throw new HttpError(400, "Invalid offer");
  let links;
  try { links = await fb.resolve(offer); } catch { throw new HttpError(404, "Couldn’t get a download link"); }
  if (!links.length) throw new HttpError(404, "Couldn’t get a download link");
  send(res, { links }, 200, "s-maxage=60");
});
