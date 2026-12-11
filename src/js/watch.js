import { $, app, esc, url, num, api, store, KEY_RE, hasStream, keyOf, go, infoPath } from "./core.js";

export async function watch(key) {
  let it = KEY_RE.test(key) ? store.get(key) : null;
  if (!it) return go("#/");
  if (it.slid && !hasStream(it) && !it.tried) {
    app.innerHTML = `<a class="back" href="#/">← Back</a><div class="watch"><div><div class="player"><div class="over"><div class="spin"></div>Finding stream…</div></div><h1 class="title">${esc(it.title)}</h1></div></div>`;
    try {
      const r = await api(`sl?t=match&id=${encodeURIComponent(it.slid)}&title=${encodeURIComponent(it.title)}&year=${encodeURIComponent(it.year || "")}`, 600000);
      if (location.hash !== "#/watch/" + key) return; // user navigated away
      if (r.found && r.item) { const nk = keyOf(r.item); store.set(nk, r.item); return void location.replace("#/watch/" + nk); }
    } catch {}
    if (location.hash !== "#/watch/" + key) return;
    it = { ...it, tried: 1 }; store.set(key, it);
  }
  let se = num(it.season), ep = it.type === "series" ? 1 : 0, quality = null, info = null, meta = null;
  const series = it.type === "series";
  document.title = `${it.title} — CineStream`;
  const pills = [it.year, it.genre, it.country].filter(Boolean).map((x) => `<span class="pill">${esc(x)}</span>`).join("") + (it.rating ? `<span class="pill star">IMDb ${esc(it.rating)}</span>` : "");
  app.innerHTML = `<a class="back" href="#/">← Back</a><div class="watch"><div>
    <div class="player" id="pl"><div class="over"><div class="spin"></div>Loading stream…</div></div>
    <h1 class="title">${esc(it.title)}</h1><div class="pills">${pills}</div>
    <div id="dl"></div><div id="fb"></div><p class="desc" id="desc">${esc(it.overview)}</p><div id="extra"></div></div>
    <aside class="side" id="side" aria-label="Playback options"></aside></div>`;

  const side = () => {
    let h = `<span class="k">Quality</span><div class="chips">${(info ? info.qualities : []).map((x) => `<button class="chip" data-q="${esc(x.quality)}" aria-pressed="${x.quality === quality}">${esc(x.quality)}</button>`).join("") || `<span class="pill">—</span>`}</div>`;
    if (series) {
      const seasons = meta && meta.seasons.length ? meta.seasons : null;
      const maxEp = seasons ? ((seasons.find((s) => s.season === se) || {}).max_episodes || 0) : 0;
      h += `<span class="k">Season</span>`;
      h += seasons ? `<div class="chips">${seasons.map((s) => `<button class="chip" data-s="${s.season}" aria-pressed="${s.season === se}">${s.season}</button>`).join("")}</div>` : `<div class="chips"><span class="pill">Season ${se || 1}</span></div>`;
      h += `<span class="k">Episode</span>`;
      h += maxEp ? `<div class="eps">${Array.from({ length: maxEp }, (_, i) => `<button class="chip" data-e="${i + 1}" aria-pressed="${i + 1 === ep}">${i + 1}</button>`).join("")}</div>`
        : `<div class="stepper"><button class="chip" data-e="${Math.max(1, ep - 1)}" aria-label="Previous episode">‹</button><b>${ep}</b><button class="chip" data-e="${ep + 1}" aria-label="Next episode">›</button></div>`;
    }
    $("#side").innerHTML = h;
  };

  const play = () => {
    const q = info.qualities.find((x) => x.quality === quality) || info.qualities[0];
    quality = q.quality;
    const old = $("#pl video"), t = old ? old.currentTime : 0;
    const pl = $("#pl"); pl.textContent = "";
    const v = document.createElement("video");
    v.controls = true; v.autoplay = true; v.playsInline = true; v.preload = "metadata"; v.setAttribute("controlslist", "nodownload"); v.src = q.streamUrl;
    if (t > 1) v.addEventListener("loadedmetadata", () => { v.currentTime = t; }, { once: true });
    v.onerror = () => { pl.innerHTML = `<div class="over"><b>This stream couldn’t be played</b>Try another quality${series ? " or episode" : ""}.</div>`; };
    if (series) v.onended = () => { ep++; load(); };
    pl.append(v);
    renderDl();
    side();
  };

  // Download list: every quality that has a link (not only the one playing), plus a fallback link.
  const fmt = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : Math.round(b / 1e6) + " MB");
  const renderDl = () => {
    const box = $("#dl"); if (!box || !info) return;
    const links = info.qualities.filter((x) => url(x.downloadUrl)).map((x) => `<a class="dlchip" href="${esc(url(x.downloadUrl))}" target="_blank" rel="noopener noreferrer">Download ${esc(x.quality)}${x.size ? ` · ${fmt(x.size)}` : ""}</a>`);
    if (!links.length && url(info.fallbackDownload)) links.push(`<a class="dlchip" href="${esc(url(info.fallbackDownload))}" target="_blank" rel="noopener noreferrer">Download</a>`);
    box.innerHTML = links.length ? `<span class="k">Download${series ? ` · Episode ${ep}` : ""}</span><div class="dlrow">${links.join("")}</div>` : "";
  };

  const stream = hasStream(it);
  const load = async () => {
    $("#pl").innerHTML = `<div class="over"><div class="spin"></div>Loading stream…</div>`; $("#dl").textContent = "";
    try { info = await api(infoPath(it, se, ep), 120000); play(); }
    catch (e) { info = null; side(); $("#pl").innerHTML = `<div class="over"><b>${series ? `Episode ${ep} isn’t available` : "No stream available"}</b>${series ? "Pick another episode." : "Try again later."}</div>`; }
  };

  $("#side").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.q) { quality = b.dataset.q; play(); }
    else if (b.dataset.s) { se = num(b.dataset.s); ep = 1; load(); }
    else if (b.dataset.e) { ep = Math.min(999, Math.max(1, num(b.dataset.e, 1))); load(); }
  });
  if (stream) { side(); load(); }
  else {
    const p = url(it.poster);
    $("#pl").innerHTML = `${p ? `<img class="pbg" src="${esc(p)}" alt="" referrerpolicy="no-referrer">` : ""}<div class="over"><b>No in-site stream found</b>Download options appear below when available.</div>`;
  }

  // Trailer + download offers from Filmbase (matched by id, or by title + year for MovieBox titles).
  const fbq = it.fid ? `fb?id=${encodeURIComponent(it.fid)}` : `fb?title=${encodeURIComponent(it.title)}&year=${encodeURIComponent(it.year || "")}`;
  api(fbq, 300000).then((d) => {
    const box = $("#fb"); if (!box || !d.found) return;
    let h = "";
    const tr = url(d.trailer);
    if (tr) {
      const direct = /\.(mp4|webm|m4v|mov)(\?|$)/i.test(tr);
      h += `<div class="fbrow"><a class="dl" href="${esc(tr)}" target="_blank" rel="noopener noreferrer">Watch trailer</a>${direct ? `<a class="dl" href="${esc(tr)}" download target="_blank" rel="noopener noreferrer">Download trailer</a>` : ""}</div>`;
    }
    const offers = (d.offers || []).filter((o) => o.url || o.id);
    if (offers.length) {
      h += `<span class="k">More download options</span><div class="offers">${offers.map((o, i) => {
        const label = [o.label, o.quality, o.size].filter(Boolean).join(" · ") || `Option ${i + 1}`;
        const u = url(o.url);
        return `<div class="offer"><span>${esc(label)}</span>${u ? `<a class="dl" href="${esc(u)}" target="_blank" rel="noopener noreferrer">Download</a>` : `<button class="dl" data-o="${esc(o.id)}">Get link</button>`}</div>`;
      }).join("")}</div>`;
    }
    box.innerHTML = h;
  }).catch(() => {});
  $("#fb").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-o]"); if (!b || b.disabled) return;
    b.disabled = true; b.textContent = "Getting link…";
    try {
      const r = await api(`resolve?offer=${encodeURIComponent(b.dataset.o)}`);
      const links = (r.links || []).map((l) => ({ ...l, url: url(l.url) })).filter((l) => l.url);
      if (!links.length) throw new Error("none");
      b.outerHTML = links.slice(0, 6).map((l, i) => `<a class="dl" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">Download ${esc([l.label, l.quality, l.size].filter(Boolean).join(" · ") || "Link " + (i + 1))}</a>`).join(" ");
    } catch { b.disabled = false; b.textContent = "Link unavailable — retry"; }
  });

  if (!stream) return;
  api(`meta?title=${encodeURIComponent(it.title)}`, 600000).then((m) => {
    if (!m.found || !$("#extra")) return;
    meta = m;
    if (!it.overview && m.description) $("#desc").textContent = m.description;
    const row = (k, a) => (a.length ? `<span class="k">${k}</span><p class="desc">${esc(a.join(", "))}</p>` : "");
    $("#extra").innerHTML = row("Cast", m.cast) + row("Audio", m.dubs) + row("Subtitles", m.subtitles);
    if (info) side();
  }).catch(() => {});
}
