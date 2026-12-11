# CinemaHub
Movie search + watch site for Vercel. Developed by Errorking404.

- `src/` – frontend source (readable). `npm run build` → `dist/` (minified CSS, **obfuscated JS**) which Vercel serves.
- `api/` – serverless backend. `lib/util.js` – validation/sanitising/rate-limit/security helpers.

Deploy: `vercel --prod` (build runs automatically; no env vars). Local: `npm i && npm start`.

## Security
- Strict CSP (`script-src 'self'`, no inline JS/CSS, `media-src` limited to the stream host), HSTS, X-Frame-Options DENY, nosniff, no-referrer, Permissions-Policy, COOP.
- Inputs whitelisted: query chars/length, numeric params clamped, IDs/paths regex-validated; upstream hosts are fixed (no SSRF) and redirects disabled.
- Outputs: all upstream text stripped of control chars and length-capped; URLs must be https (stream URLs only on the stream host). Frontend escapes everything and has no inline handlers.
- GET/HEAD only, per-IP rate limit (best effort per instance), generic error messages.
- Note: obfuscation only slows down reading the code; it is not a security control.

## Deploy on any Node host (Railway, Render, Fly, VPS…)
- Build: `npm install && npm run build` (optional – `dist/` is already built and committed)
- Start: `npm start` (runs `node server.js`, listens on `$PORT`, default 8080)
- No env vars needed. Vercel still works as before.

## Filmbase integration
- `lib/filmbase.js` adapter (uses the normalized `/v1` endpoints). `api/fb.js` = trailer + download offers, `api/resolve.js` = offer -> real download link.
- `api/fbdebug.js?path=/v1/home` shows raw Filmbase JSON (to check field names). Delete it when done.
- Speed: upstream cache + request de-dupe + short timeouts on optional sources (server), in-memory cache + hover/touch prefetch (client), lighter obfuscation.

## Live tab (News · Entertainment · World TV · Football)
- Pakistani channels come from the "Old Studio TV" source: `data/channels.json` (72 HLS channels that passed a real-connection test: 30 news and 42 entertainment: 31 drama plus movies, kids, music, sports, religious and documentary; the 21 dead/locked ones are parked in `data/channels.offline.json`), served by `lib/pktv.js` at `/api/sl?t=news` and `/api/sl?t=entertainment`. Only https `.m3u8` URLs on that project's allow-listed hosts are ever returned.
- Playback is identical to the old site: the browser plays the stream directly (no proxy/token) with hls.js 1.5.7 and the same settings, with `Referrer-Policy: no-referrer`.
- Diagnostics: the in-app **Channel test** (`#/live/test`, linked under the channel lists) checks every channel from the viewer's own connection and can hide the offline ones. The player's "Check this channel" does the same for one channel. `/api/streamcheck` runs on Vercel's servers instead: the channel CDN is Pakistan-hosted and refuses datacenter IPs (403), so its results do not reflect what viewers in Pakistan get.
- hls.js loads from `/hls.min.js` (run `npm i && npm run build` to self-host it), with a pinned jsDelivr fallback allowed in the CSP `script-src`. Remove that CSP entry once self-hosted.
- Favorites are stored in the browser (localStorage key `cs_fav`).
- `style.css` is organised in numbered sections. Add new rules to the matching section instead of appending overrides.

### If every channel suddenly stops working
Almost all channels share one stream path (`/YlUHeDQb7a/` on `cdn12isb.tamashaweb.com`). If that path/key is rotated by the provider, every channel fails at once: run the in-app Channel test, then update the path in `data/channels.json`. Channels under `/jazzauth/` need Jazz authentication and can't be played without it.
