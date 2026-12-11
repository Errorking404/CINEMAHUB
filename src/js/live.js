import { $, app, esc, url, clean, api, empty, ICON_PLAY } from "./core.js";

// ---------- live: TV · News · Football ----------
const HLS_MIME = "application/vnd.apple.mpegurl";
const HLS_SRC = ["/hls.min.js"]; // self-hosted only (CSP: script-src 'self')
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
  document.title = "Channel test — CineStream";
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

export async function live(arg) {
  if (arg === "test") return liveTest();
  testRun++;
  const tab = LIVE_TABS.some((t) => t[0] === arg) ? arg : "news";
  const [, label, , blurb] = LIVE_TABS.find((t) => t[0] === tab);
  document.title = `Live ${label} — CineStream`;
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
      $("#cc").innerHTML = cs.map((c) => `<button class="chip" data-c="${esc(c)}" aria-pressed="${!st.fav && st.cat === c}">${esc(c)}</button>`).join("") + (favs.size ? `<button class="chip" data-fav aria-pressed="${st.fav}">Favourites</button>` : "");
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

export { stopLive };
