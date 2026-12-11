"use strict";
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const app = $("#app");

  // ---------- safety helpers ----------
  // Escape for both text and quoted-attribute contexts.
  const esc = (s) => String(s ?? "").replace(/[&<>"'`=\/]/g, (c) => "&#" + c.charCodeAt(0) + ";");
  // Only absolute https URLs may reach src/href/CSS.
  const url = (u) => { try { const x = new URL(String(u)); return x.protocol === "https:" && !x.username && !x.password ? x.href : ""; } catch { return ""; } };
  const num = (n, d = 0) => (Number.isFinite(+n) ? +n : d);
  const KEY_RE = /^[mbfs]\w{1,60}(-\d{1,2})?$/;
  // Posters fade in once loaded (capture phase: load/error don't bubble). Avoids the pop-in flash.
  const imgDone = (e) => {
    const t = e.target; if (!t || t.tagName !== "IMG") return;
    if (e.type === "error" && t.dataset.fb) { const s = document.createElement("span"); s.className = "chn"; s.textContent = t.dataset.fb; t.replaceWith(s); return; }
    t.classList.add("ld");
  };
  document.addEventListener("load", imgDone, true); document.addEventListener("error", imgDone, true);
  const SLID_RE = /^[\w-]{10,120}$/;
  const FID_RE = /^[\w.~:-]{1,120}$/;
  const hasStream = (it) => /^\d+$/.test(it.subjectId || "") && /^[\w-]+$/.test(it.detailPath || "");
  const keyOf = (it) => (hasStream(it) ? `m${it.subjectId}-${num(it.season)}` : it.slid ? `s${String(it.slid).replace(/[^\w]/g, "_").slice(0, 60)}-0` : `f${String(it.fid || "").replace(/[^\w]/g, "_").slice(0, 50)}-0`);
  const clean = (s) => String(s ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 100);

  // Small in-memory cache (promise-based, so concurrent calls share one request). Makes back-navigation instant.
  const mem = new Map();
  const api = (path, ttl = 0) => {
    const h = mem.get(path);
    if (ttl && h && Date.now() - h.t < ttl) return h.p;
    const p = fetch("/api/" + path, { headers: { accept: "application/json" }, credentials: "omit" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof j.error === "string" ? j.error : "Request failed");
      return j;
    });
    if (ttl) { mem.set(path, { t: Date.now(), p }); p.catch(() => mem.delete(path)); if (mem.size > 80) mem.delete(mem.keys().next().value); }
    return p;
  };

  const store = {
    set(k, v) { try { sessionStorage.setItem("c:" + k, JSON.stringify(v)); } catch {} },
    get(k) {
      try {
        const v = JSON.parse(sessionStorage.getItem("c:" + k));
        return v && typeof v === "object" && (hasStream(v) || FID_RE.test(v.fid || "") || SLID_RE.test(v.slid || "")) ? v : null;
      } catch { return null; }
    },
  };

  // ---------- templates ----------
  const ICON_PLAY = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="#14110a"/></svg>`;
  function card(it) {
    const playable = hasStream(it) || FID_RE.test(it.fid || "") || SLID_RE.test(it.slid || "");
    let href = "";
    if (playable) { const key = keyOf(it); store.set(key, it); href = `#/watch/${key}`; }
    const p = url(it.poster);
    const img = p ? `<img class="pimg" loading="lazy" decoding="async" src="${esc(p)}" alt="" referrerpolicy="no-referrer">` : `<div class="nop">${esc(it.title)}</div>`;
    const sub = [it.year, String(it.genre || it.cast || "").split(",")[0]].filter(Boolean).join(" · ");
    const tag = playable ? (it.type === "series" ? "SERIES" : "MOVIE") : "INFO";
    const body = `<div class="poster">${img}<span class="tag">${tag}</span>${it.rating ? `<span class="rate">★ ${esc(num(it.rating))}</span>` : ""}<div class="ov"><span class="play">${playable ? ICON_PLAY : "i"}</span></div></div><div class="t">${esc(it.title)}</div><div class="s">${esc(sub)}</div>`;
    return playable ? `<a class="card" href="${esc(href)}" aria-label="${esc(it.title)}">${body}</a>` : `<article class="card info-card" aria-label="${esc(it.title)}">${body}</article>`;
  }
  const skelGrid = (n = 14) => `<div class="grid">${'<div class="skel poster"></div>'.repeat(n)}</div>`;
  const empty = (h, p) => `<div class="msg"><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`;
  const go = (h) => { location.hash = h; };

  // broken posters -> placeholder (no inline handlers, CSP-safe)
  addEventListener("error", (e) => {
    const t = e.target;
    if (t && t.tagName === "IMG" && t.classList.contains("pimg")) {
      const d = document.createElement("div"); d.className = "nop"; d.textContent = "No image"; t.replaceWith(d);
    }
  }, true);

  // ---------- home ----------
  let heroTimer;
  async function home() {
    app.innerHTML = `<div class="skel hero-s"></div><div class="skel line"></div>${skelGrid(8)}`;
    let d;
    try { d = await api("home", 300000); } catch (e) { return void (app.innerHTML = empty("Couldn’t load the home page", "Try searching for a title instead.")); }
    let html = d.banner.length ? `<section class="hero" id="hero" aria-roledescription="carousel"></section>` : "";
    if (d.searches.length) html += `<h2 class="sec">Trending searches</h2><div class="chips">${d.searches.map((s) => `<a class="chip" href="#/search/${encodeURIComponent(s)}">${esc(s)}</a>`).join("")}</div>`;
    for (const r of d.rows) html += `<h2 class="sec">${esc(r.title)}</h2><div class="row">${r.items.map(card).join("")}</div>`;
    app.innerHTML = html;
    if (!d.banner.length) return;
    let i = 0;
    const draw = () => {
      const hero = $("#hero"); if (!hero) return clearInterval(heroTimer);
      const it = d.banner[i];
      const key = keyOf(it); store.set(key, it);
      const bg = url(it.backdrop) || url(it.poster);
      hero.style.backgroundImage = bg ? `url("${bg}")` : "";
      hero.innerHTML = `<div class="in"><span class="badge">${it.type === "series" ? "Series" : "Movie"}</span><h1>${esc(it.title)}</h1>
        <div class="pills">${it.year ? `<span class="pill">${esc(it.year)}</span>` : ""}${it.genre ? `<span class="pill">${esc(it.genre.split(",").slice(0, 3).join(" · "))}</span>` : ""}${it.rating ? `<span class="pill star">★ ${esc(it.rating)}</span>` : ""}</div>
        ${it.overview ? `<p>${esc(it.overview)}</p>` : ""}<a class="btn" href="#/watch/${esc(key)}">${ICON_PLAY} Watch now</a></div>
        <div class="dots" role="tablist">${d.banner.map((_, j) => `<button data-i="${j}" aria-label="Slide ${j + 1}" aria-current="${j === i}"></button>`).join("")}</div>`;
    };
    draw();
    $("#hero").addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) { i = num(b.dataset.i); draw(); } });
    heroTimer = setInterval(() => { i = (i + 1) % d.banner.length; draw(); }, 7000);
  }

  // ---------- search ----------
  async function search(raw, page = 1, append = false) {
    let qs; try { qs = clean(decodeURIComponent(raw)); } catch { qs = ""; }
    if (!qs) return go("#/");
    $("#q").value = qs;
    document.title = `${qs} — CinemaHub`;
    if (!append) app.innerHTML = `<h2 class="sec">Searching “${esc(qs)}”…</h2>${skelGrid()}`;
    let d;
    try { d = await api(`search?q=${encodeURIComponent(qs)}&page=${page}`, 180000); }
    catch (e) { return void (app.innerHTML = empty("Search failed", e.message)); }
    if (!append) {
      app.innerHTML = `<h2 class="sec">Results for “${esc(qs)}” <small>${num(d.total)} found</small></h2><div class="grid" id="res"></div><div class="more" id="more"></div><div id="rel"></div>`;
      if (!d.results.length) $("#res").outerHTML = empty("Nothing watchable found", d.related.length ? "Check the related matches below." : "Try another spelling or title.");
      if (d.related.length) $("#rel").innerHTML = `<h2 class="sec">Related matches <small>tap to find a watchable copy</small></h2><div class="grid">${d.related.map(card).join("")}</div>`;
    }
    const res = $("#res"); if (res) res.insertAdjacentHTML("beforeend", d.results.map(card).join(""));
    $("#more").innerHTML = d.hasMore ? `<button class="btn ghost" id="moreBtn">Load more</button>` : "";
    const mb = $("#moreBtn"); if (mb) mb.onclick = () => { mb.disabled = true; search(encodeURIComponent(qs), page + 1, true); };
  }

  // ---------- watch ----------
  async function watch(key) {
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
    document.title = `${it.title} — CinemaHub`;
    const pills = [it.year, it.genre, it.country].filter(Boolean).map((x) => `<span class="pill">${esc(x)}</span>`).join("") + (it.rating ? `<span class="pill star">★ ${esc(it.rating)}</span>` : "");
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
          : `<div class="stepper"><button class="chip" data-e="${Math.max(1, ep - 1)}" aria-label="Previous episode">◀</button><b>${ep}</b><button class="chip" data-e="${ep + 1}" aria-label="Next episode">▶</button></div>`;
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
      const links = info.qualities.filter((x) => url(x.downloadUrl)).map((x) => `<a class="dlchip" href="${esc(url(x.downloadUrl))}" target="_blank" rel="noopener noreferrer">⬇ ${esc(x.quality)}${x.size ? ` · ${fmt(x.size)}` : ""}</a>`);
      if (!links.length && url(info.fallbackDownload)) links.push(`<a class="dlchip" href="${esc(url(info.fallbackDownload))}" target="_blank" rel="noopener noreferrer">⬇ Download</a>`);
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
        h += `<div class="fbrow"><a class="dl" href="${esc(tr)}" target="_blank" rel="noopener noreferrer">▶ Watch trailer</a>${direct ? `<a class="dl" href="${esc(tr)}" download target="_blank" rel="noopener noreferrer">⬇ Download trailer</a>` : ""}</div>`;
      }
      const offers = (d.offers || []).filter((o) => o.url || o.id);
      if (offers.length) {
        h += `<span class="k">More download options</span><div class="offers">${offers.map((o, i) => {
          const label = [o.label, o.quality, o.size].filter(Boolean).join(" · ") || `Option ${i + 1}`;
          const u = url(o.url);
          return `<div class="offer"><span>${esc(label)}</span>${u ? `<a class="dl" href="${esc(u)}" target="_blank" rel="noopener noreferrer">⬇ Download</a>` : `<button class="dl" data-o="${esc(o.id)}">⬇ Get link</button>`}</div>`;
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
        b.outerHTML = links.slice(0, 6).map((l, i) => `<a class="dl" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">⬇ ${esc([l.label, l.quality, l.size].filter(Boolean).join(" · ") || "Download " + (i + 1))}</a>`).join(" ");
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

  const infoPath = (it, se, ep) => `info?subjectId=${encodeURIComponent(it.subjectId)}&detailPath=${encodeURIComponent(it.detailPath)}&se=${se}&ep=${ep}`;
  // Warm the stream lookup as soon as a finger/mouse touches a card, so the player starts faster.
  const warm = (e) => {
    const a = e.target.closest && e.target.closest("a.card"); if (!a) return;
    const key = (a.getAttribute("href") || "").split("/")[2];
    const it = KEY_RE.test(key || "") ? store.get(key) : null;
    if (it && hasStream(it)) api(infoPath(it, num(it.season), it.type === "series" ? 1 : 0), 120000).catch(() => {});
  };
  addEventListener("pointerover", warm, { passive: true });
  addEventListener("touchstart", warm, { passive: true });


  // ---------- live: TV · News · Football ----------
  const HLS_MIME = "application/vnd.apple.mpegurl";
  const HLS_SRC = ["/hls.min.js", "https://cdn.jsdelivr.net/npm/hls.js@1.5.7/dist/hls.min.js"]; // self-hosted first, pinned CDN as fallback
  let hlsLib = null, hlsInst = null, watchdog = 0;
  const addScript = (src) => new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => { sc.remove(); no(); }; document.head.appendChild(sc); });
  const loadHls = () => hlsLib || (hlsLib = (async () => {
    if (window.Hls) return window.Hls;
    for (const s of HLS_SRC) { try { await addScript(s); if (window.Hls) return window.Hls; } catch {} }
    throw new Error("hls");
  })().catch((e) => { hlsLib = null; throw e; }));
  const stopLive = () => { clearTimeout(watchdog); if (hlsInst) { try { hlsInst.destroy(); } catch {} hlsInst = null; } };

  const ICON_STAR = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" stroke-linejoin="round"/></svg>`;
  const ICON_FIND = `<svg class="ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4"/></svg>`;
  const favStore = {
    get() { try { const a = JSON.parse(localStorage.getItem("cs_fav") || "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string").slice(0, 100) : []; } catch { return []; } },
    set(a) { try { localStorage.setItem("cs_fav", JSON.stringify(a.slice(0, 100))); } catch {} },
  };
  const logoOf = (c, cls = "") => (url(c.logo) ? `<img${cls} loading="lazy" decoding="async" src="${esc(url(c.logo))}" alt="" referrerpolicy="no-referrer" data-fb="${esc(c.title.slice(0, 2))}">` : `<span class="chn">${esc(c.title.slice(0, 2))}</span>`);

  // Player: native HLS where available (Safari/iOS), hls.js elsewhere. Same hls.js settings as the Old Studio TV site.
  // Always gives feedback: loading → playing | specific error + retry (+ optional server-side channel check).
  const hlsReason = (d) => {
    const code = d && d.response && d.response.code;
    if (code === 401 || code === 403) return ["Access denied", `The channel’s server refused this connection or website (HTTP ${code}). Some channels only work from Pakistan.`];
    if (code === 404) return ["Channel offline", "This stream isn’t available right now (HTTP 404)."];
    if (d && d.type === "networkError") return ["Can’t reach the channel", "Its server didn’t answer, or doesn’t allow this website."];
    if (d && d.type === "mediaError") return ["Playback problem", "This stream’s format couldn’t be played here."];
    return ["Stream unavailable", "The channel may be offline, or this browser blocked it."];
  };
  async function playLive(pl, src, title, onNote) {
    stopLive();
    pl.innerHTML = `<video playsinline></video><div class="over" role="status"><div class="spin"></div>Loading ${esc(title)}…</div>`;
    const v = pl.querySelector("video"), ov = pl.querySelector(".over");
    const note = (t) => { if (onNote) onNote(t); };
    let dead = false, mediaTry = false, netTry = false;
    const fail = (head, text, detail) => {
      if (dead) return; dead = true; clearTimeout(watchdog);
      v.pause(); v.hidden = true; ov.hidden = false;
      ov.innerHTML = `<b>${esc(head)}</b><span>${esc(text)}</span>${detail ? `<small class="dbg">${esc(detail)}</small>` : ""}<div class="chips"><button class="btn sm" data-retry>Try again</button><button class="btn ghost sm" data-check>Check this channel</button></div>`;
    };
    // Sound first; if the browser blocks that, start muted; if even that fails, show the controls.
    const start = () => {
      v.muted = false;
      v.play().catch(() => { v.muted = true; note("Muted — tap the speaker icon for sound"); return v.play(); }).catch(() => { v.controls = true; note("Tap play to start"); });
    };
    v.addEventListener("loadedmetadata", () => { v.controls = true; });
    v.addEventListener("playing", () => { v.controls = true; clearTimeout(watchdog); ov.hidden = true; if (!v.muted) note(""); });
    v.addEventListener("waiting", () => { if (!dead && !v.paused && started()) note("Buffering…"); });
    const started = () => v.currentTime > 0;
    v.addEventListener("error", () => fail(...hlsReason({ type: "mediaError" })));
    watchdog = setTimeout(() => fail("Taking too long to start", "The channel isn’t responding. Try again or pick another."), 25000);
    if (v.canPlayType(HLS_MIME)) { v.src = src; start(); return; }
    try {
      const Hls = await loadHls();
      if (dead || !pl.contains(v)) return;
      if (!Hls.isSupported()) return fail("Can’t play live streams here", "Try Safari, Chrome or Firefox.");
      hlsInst = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 30, maxBufferLength: 30, maxMaxBufferLength: 60 });
      hlsInst.on(Hls.Events.MANIFEST_PARSED, () => { if (v.paused || v.readyState < 2) start(); });
      hlsInst.on(Hls.Events.ERROR, (_, d) => {
        if (!d || !d.fatal) return;
        if (d.type === Hls.ErrorTypes.NETWORK_ERROR && !netTry) { netTry = true; hlsInst.startLoad(); return; }      // one quiet retry for blips
        if (d.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaTry) { mediaTry = true; hlsInst.recoverMediaError(); return; }
        const [h, t] = hlsReason(d); fail(h, t, `${d.type} · ${d.details}${d.response && d.response.code ? " · HTTP " + d.response.code : ""}`);
      });
      hlsInst.loadSource(src); hlsInst.attachMedia(v); start();
    } catch { fail("Live player couldn’t load", "Check your connection, then try again."); }
  }

  const when = (ms) => (ms ? new Date(ms).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" }) : "");
  const LIVE_TABS = [["news", "News", "#/live/news", "Pakistani and international news, live."], ["entertainment", "Entertainment", "#/live/entertainment", "Pakistani drama, entertainment, movies, kids, music and more."], ["tv", "World TV", "#/live/tv", "Channels from around the world."], ["football", "Football", "#/live/football", "Matches happening now and coming up."]];

  // Checks a stream the same way the player loads it: from THIS browser/connection (no server in between).
  async function probeStream(u, ms = 8000) {
    const ctl = new AbortController(), t0 = performance.now(), timer = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(u, { signal: ctl.signal, referrerPolicy: "no-referrer", credentials: "omit", cache: "no-store" });
      const text = r.ok ? (await r.text()).slice(0, 4000) : "";
      const pl = /^#EXTM3U/.test(text);
      return { ok: r.ok && pl, status: r.status, ms: Math.round(performance.now() - t0), note: !r.ok ? `HTTP ${r.status}${r.status === 403 ? " (refused — may need authorization)" : r.status === 404 ? " (channel removed)" : ""}` : pl ? "Playlist OK" : "Answered, but not an HLS playlist" };
    } catch (e) {
      return { ok: false, status: 0, ms: Math.round(performance.now() - t0), note: e.name === "AbortError" ? "Timed out" : "Unreachable (network or CORS)" };
    } finally { clearTimeout(timer); }
  }
  const deadStore = {
    get() { try { const a = JSON.parse(localStorage.getItem("cs_dead") || "[]"); return new Set(Array.isArray(a) ? a.filter((x) => typeof x === "string").slice(0, 300) : []); } catch { return new Set(); } },
    set(a) { try { if (a.length) localStorage.setItem("cs_dead", JSON.stringify(a.slice(0, 300))); else localStorage.removeItem("cs_dead"); } catch {} },
  };
  let testRun = 0;
  async function liveTest() {
    const run = ++testRun;
    document.title = "Channel test — CinemaHub";
    app.innerHTML = `<a class="back" href="#/live/news">← Back to Live</a><h2 class="sec">Channel test</h2>
      <p class="sub">Checks every Pakistani channel from your own connection, the same way the player loads it. Takes about a minute.</p>
      <div class="tools"><button class="btn" id="tt">Start test</button><span class="count" id="tp" aria-live="polite"></span></div>
      <div class="bar" hidden><i id="tb"></i></div><div id="tsum"></div><div class="tbox" id="tr" hidden></div>`;
    $("#tt").onclick = async () => {
      const btn = $("#tt"); btn.disabled = true; btn.textContent = "Testing…";
      let list;
      try { const [a, b] = await Promise.all([api("sl?t=news", 3600000), api("sl?t=entertainment", 3600000)]); list = [...a.channels, ...b.channels]; }
      catch { btn.disabled = false; btn.textContent = "Start test"; $("#tp").textContent = "Couldn’t load the channel list."; return; }
      const box = $("#tr"), bar = $(".bar"); box.hidden = false; bar.hidden = false; box.innerHTML = "";
      const dead = []; let done = 0, good = 0, i = 0;
      const row = (c, r) => { const d = document.createElement("div"); d.className = "trow"; d.innerHTML = `<span class="ti ${r.ok ? "ok" : "bad"}" aria-hidden="true">${r.ok ? "✓" : "✕"}</span><b>${esc(c.title)}</b><small>${esc(r.note)}${r.ok ? ` · ${r.ms} ms` : ""}</small>`; (r.ok ? box.appendChild(d) : box.prepend(d)); };
      const worker = async () => {
        while (i < list.length && run === testRun) {
          const c = list[i++], r = await probeStream(url(c.url));
          if (run !== testRun) return;
          done++; r.ok ? good++ : dead.push(c.id); row(c, r);
          $("#tp").textContent = `${done} / ${list.length} checked · ${good} working`; $("#tb").style.width = Math.round((done / list.length) * 100) + "%";
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      if (run !== testRun) return;
      btn.textContent = "Test again"; btn.disabled = false;
      $("#tsum").innerHTML = `<div class="msg tsum"><h3>${good} of ${list.length} channels work on this connection</h3><p>${dead.length ? "Hide the offline ones so the lists only show channels that play for you." : "Everything responded."}</p><div class="chips">${dead.length ? `<button class="btn" data-hide>Hide ${dead.length} offline channel${dead.length === 1 ? "" : "s"}</button>` : ""}${deadStore.get().size ? `<button class="btn ghost" data-reset>Show all channels again</button>` : ""}</div></div>`;
      $("#tsum").onclick = (e) => {
        if (e.target.closest("[data-hide]")) { deadStore.set(dead); $("#tsum").innerHTML = `<div class="msg tsum"><h3>Done</h3><p>${dead.length} channels hidden. <a class="dl" href="#/live/news">Back to Live</a></p></div>`; }
        else if (e.target.closest("[data-reset]")) { deadStore.set([]); $("#tsum").innerHTML = `<div class="msg tsum"><h3>All channels are visible again</h3><p><a class="dl" href="#/live/news">Back to Live</a></p></div>`; }
      };
    };
  }

  async function live(arg) {
    if (arg === "test") return liveTest();
    testRun++;
    const tab = LIVE_TABS.some((t) => t[0] === arg) ? arg : "news";
    const [, label, , blurb] = LIVE_TABS.find((t) => t[0] === tab);
    document.title = `Live ${label} — CinemaHub`;
    app.innerHTML = `<h2 class="sec">Live</h2><p class="sub">${esc(blurb)}</p>
      <nav class="tabs" aria-label="Live categories">${LIVE_TABS.map(([k, l, h]) => `<a class="tab" href="${h}"${k === tab ? ' aria-current="page"' : ""}>${l}</a>`).join("")}</nav>
      <div class="livewrap" id="lw">
        <section class="lp" id="lp" aria-label="Player" hidden><div class="player" id="lpv"></div><div class="np" id="lpn" aria-live="polite"></div></section>
        <div class="lcol" id="lcol"><div class="chgrid">${'<div class="skel ch-s"></div>'.repeat(10)}</div></div>
      </div>
      ${tab === "football" ? "" : `<p class="count testlink">Channel not playing? <a class="dl" href="#/live/test">Test channels on your connection</a></p>`}`;
    const lw = $("#lw"), lp = $("#lp"), lpv = $("#lpv"), lpn = $("#lpn"), col = $("#lcol");
    let cur = null;

    const mark = () => col.querySelectorAll(".ch").forEach((b) => (cur && b.dataset.id === cur.id ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    const openPlayer = (c) => {
      cur = c; lp.hidden = false; lw.classList.add("has-player");
      lpn.innerHTML = `${c.logo !== undefined ? logoOf(c) : ""}<div><b>${esc(c.title)}</b><span class="livebadge">LIVE</span> <small>${esc(c.meta || "")}</small></div><button class="btn ghost sm" data-close>Close</button>`;
      playLive(lpv, c.url, c.title, (t) => { const sm = lpn.querySelector("small"); if (sm) sm.textContent = t || c.meta || ""; }); mark();
    };
    lp.addEventListener("click", (e) => {
      if (e.target.closest("[data-retry]") && cur) return openPlayer(cur);
      const ck = e.target.closest("[data-check]");
      if (ck && cur) { checkChannel(ck, cur); return; }
      if (e.target.closest("[data-close]")) { stopLive(); lpv.innerHTML = ""; lp.hidden = true; lw.classList.remove("has-player"); cur = null; mark(); }
    });
    // "Check this channel": fetches the playlist from this browser (same connection the player uses) and explains the result.
    const checkChannel = async (btn, c) => {
      btn.disabled = true; btn.textContent = "Checking…";
      const r = await probeStream(url(c.url));
      const box = btn.closest(".over"), old = box.querySelector(".chk"); if (old) old.remove();
      const p = document.createElement("small"); p.className = "dbg chk"; p.textContent = `Check from your connection: ${r.note}${r.status ? ` (${r.ms} ms)` : ""}`;
      box.insertBefore(p, box.querySelector(".chips"));
      btn.disabled = false; btn.textContent = "Check again";
    };
    const failed = () => { col.innerHTML = `<div class="msg"><h3>Couldn’t load ${esc(label)}</h3><p>The source may be down for a moment.</p><button class="btn" data-reload>Try again</button></div>`; col.querySelector("[data-reload]").onclick = () => live(arg); };

    // ----- TV + News: searchable, filterable channel grid with favourites
    const channelsView = (list) => {   // eslint-disable-line
      const dead = deadStore.get(); if (dead.size) list = list.filter((c) => !dead.has(c.id));
      if (!list.length) return void (col.innerHTML = empty("No channels available", "Check back later, or reset hidden channels in the channel test."));
      const cats = [...new Set(list.map((c) => c.category))]; if (tab === "tv") cats.sort();   // Pakistani tabs keep the curated order
      const st = { cat: "All", q: "", fav: false };
      let favs = new Set(favStore.get());
      col.innerHTML = `<div class="tools"><label class="find">${ICON_FIND}<input id="cf" type="search" maxlength="60" placeholder="Find a channel…" aria-label="Find a channel" enterkeyhint="search" autocomplete="off"></label><div class="chips" id="cc" role="group" aria-label="Filter channels"></div></div><p class="count" id="cn" aria-live="polite"></p><div class="chgrid" id="cg"></div>`;
      const chips = () => {
        const cs = cats.length > 1 ? ["All", ...cats] : [];
        $("#cc").innerHTML = cs.map((c) => `<button class="chip" data-c="${esc(c)}" aria-pressed="${!st.fav && st.cat === c}">${esc(c)}</button>`).join("") + (favs.size ? `<button class="chip" data-fav aria-pressed="${st.fav}">★ Favorites</button>` : "");
      };
      const draw = () => {
        const q = st.q.toLowerCase();
        const rows = list.map((c, i) => [c, i]).filter(([c]) => (st.fav ? favs.has(c.id) : st.cat === "All" || c.category === st.cat) && (!q || c.title.toLowerCase().includes(q)));
        $("#cn").textContent = `${rows.length} channel${rows.length === 1 ? "" : "s"}`;
        $("#cg").innerHTML = rows.length ? rows.map(([c, i]) => {
          const f = favs.has(c.id);
          return `<div class="chw"><button class="ch" data-i="${i}" data-id="${esc(c.id)}" aria-label="Play ${esc(c.title)}"${cur && cur.id === c.id ? ' aria-current="true"' : ""}>${logoOf(c)}<b>${esc(c.title)}</b><small>${esc(c.category)}</small></button><button class="fav" data-f="${esc(c.id)}" aria-pressed="${f}" aria-label="${f ? "Remove" : "Add"} ${esc(c.title)} ${f ? "from" : "to"} favorites">${ICON_STAR}</button></div>`;
        }).join("") : `<div class="msg"><h3>No channels found</h3><p>${st.fav ? "You haven’t starred any channels yet." : "Try a different name or category."}</p><button class="btn ghost sm" data-clear>Clear filters</button></div>`;
      };
      chips(); draw();
      $("#cf").addEventListener("input", (e) => { st.q = clean(e.target.value); draw(); });
      col.addEventListener("click", (e) => {
        const t = e.target;
        let b;
        if ((b = t.closest("[data-c]"))) { st.cat = b.dataset.c; st.fav = false; chips(); draw(); }
        else if (t.closest("[data-fav]")) { st.fav = !st.fav; chips(); draw(); }
        else if (t.closest("[data-clear]")) { st.cat = "All"; st.q = ""; st.fav = false; $("#cf").value = ""; chips(); draw(); }
        else if ((b = t.closest("[data-f]"))) {
          const id = b.dataset.f; favs.has(id) ? favs.delete(id) : favs.add(id); favStore.set([...favs]);
          if (st.fav || !favs.size) { if (!favs.size) st.fav = false; chips(); draw(); } else { chips(); const on = favs.has(id); b.setAttribute("aria-pressed", on); }
        }
        else if ((b = t.closest("[data-i]"))) { const c = list[+b.dataset.i]; if (c && url(c.url)) openPlayer({ ...c, url: url(c.url), meta: c.category }); }
      });
    };

    // ----- Football
    const footballView = (matches) => {
      if (!matches.length) return void (col.innerHTML = empty("No matches right now", "Check back closer to kick-off."));
      const counts = {}; matches.forEach((m) => { counts[m.league] = (counts[m.league] || 0) + 1; });
      const leagues = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 8);
      let lg = "All";
      col.innerHTML = `${leagues.length > 1 ? `<div class="tools"><div class="chips" id="cc" role="group" aria-label="Filter by league"></div></div>` : ""}<div class="matches" id="mg"></div>`;
      const state = (m) => {
        const now = Date.now();
        if (/live|play|progress|half|1st|2nd/i.test(m.status) && (!m.start || m.start <= now + 60000)) return ["live", `<span class="livebadge">LIVE</span>`];
        if (m.start > now) return ["up", `<span class="st up">${esc(when(m.start))}</span>`];
        return ["end", `<span class="st end">${/end|finish|ft|full/i.test(m.status) ? "Ended" : esc(when(m.start))}</span>`];
      };
      const draw = () => {
        const cc = $("#cc"); if (cc) cc.innerHTML = ["All", ...leagues].map((l) => `<button class="chip" data-l="${esc(l)}" aria-pressed="${l === lg}">${esc(l)}</button>`).join("");
        $("#mg").innerHTML = matches.map((m, i) => [m, i]).filter(([m]) => lg === "All" || m.league === lg).map(([m, i]) => {
          const [k, badge] = state(m), score = k !== "up";
          return `<article class="match"><div class="lg"><span>${esc(m.league)}</span>${badge}</div>${[m.team1, m.team2].map((t) => `<div class="team">${url(t.logo) ? `<img loading="lazy" src="${esc(url(t.logo))}" alt="" referrerpolicy="no-referrer">` : ""}<span>${esc(t.name)}</span>${score ? `<b>${esc(t.score || "0")}</b>` : ""}</div>`).join("")}${url(m.url) ? `<button class="btn sm" data-m="${i}">${ICON_PLAY} Watch</button>` : `<span class="pill">Stream not available yet</span>`}</article>`;
        }).join("");
      };
      draw();
      col.addEventListener("click", (e) => {
        let b;
        if ((b = e.target.closest("[data-l]"))) { lg = b.dataset.l; draw(); }
        else if ((b = e.target.closest("[data-m]"))) { const m = matches[+b.dataset.m]; if (m && url(m.url)) openPlayer({ id: "m" + m.id, title: `${m.team1.name} vs ${m.team2.name}`, url: url(m.url), meta: m.league }); }
      });
    };

    try {
      if (tab === "football") footballView((await api("sl?t=football", 30000)).matches);
      else channelsView((await api(tab === "tv" ? "sl?t=live" : `sl?t=${tab}`, tab === "tv" ? 300000 : 3600000)).channels);
    } catch { failed(); }
  }

  // ---------- router ----------
  function route() {
    clearInterval(heroTimer);
    stopLive();
    document.title = "CinemaHub — search & watch movies";
    const [, r, arg] = location.hash.split("/");
    window.scrollTo(0, 0);
    document.body.classList.toggle("is-live", r === "live");
    const nl = $(".navlink"); if (nl) { if (r === "live") nl.setAttribute("aria-current", "page"); else nl.removeAttribute("aria-current"); }
    if (r === "search" && arg) search(arg);
    else if (r === "watch" && arg) watch(arg);
    else if (r === "live") live(arg);
    else { $("#q").value = ""; home(); }
    app.focus({ preventScroll: true });
  }
  const navEl = $("#nav");
  if ("ResizeObserver" in window) new ResizeObserver(() => document.documentElement.style.setProperty("--nav-h", navEl.offsetHeight + "px")).observe(navEl);
  addEventListener("hashchange", route);
  addEventListener("scroll", () => $("#nav").classList.toggle("scrolled", scrollY > 8), { passive: true });

  // ---------- search box + suggestions ----------
  const box = $("#q"), sug = $("#suggest");
  let timer, idx = -1, reqId = 0;
  $("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); const v = clean(box.value); sug.hidden = true; if (v) go("#/search/" + encodeURIComponent(v)); });
  box.addEventListener("input", () => {
    clearTimeout(timer);
    const v = clean(box.value);
    if (v.length < 2) { sug.hidden = true; return; }
    timer = setTimeout(async () => {
      const my = ++reqId;
      try {
        const { items } = await api("suggest?q=" + encodeURIComponent(v));
        if (my !== reqId) return;
        idx = -1;
        sug.innerHTML = items.map((x) => `<li role="option" data-t="${esc(x.title)}">${url(x.poster) ? `<img src="${esc(url(x.poster))}" alt="" referrerpolicy="no-referrer">` : `<span class="ph"></span>`}<div><div class="t">${esc(x.title)}</div><small>${esc([x.year, x.cast].filter(Boolean).join(" · "))}</small></div></li>`).join("");
        sug.hidden = !items.length;
      } catch { sug.hidden = true; }
    }, 250);
  });
  box.addEventListener("keydown", (e) => {
    const li = [...sug.children];
    if (e.key === "Escape") { sug.hidden = true; return; }
    if (!li.length || sug.hidden || !["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    idx = (idx + (e.key === "ArrowDown" ? 1 : -1) + li.length) % li.length;
    li.forEach((x, i) => x.classList.toggle("on", i === idx));
    box.value = li[idx].dataset.t;
  });
  sug.addEventListener("mousedown", (e) => { const li = e.target.closest("li"); if (li) { e.preventDefault(); sug.hidden = true; go("#/search/" + encodeURIComponent(clean(li.dataset.t))); } });
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) sug.hidden = true; });

  route();
})();
