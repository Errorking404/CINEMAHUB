// Shared helpers. Everything user- or upstream-supplied goes through esc() / url() before it touches the DOM.
export const $ = (s, r = document) => r.querySelector(s);
export const app = $("#app");

export const esc = (s) => String(s ?? "").replace(/[&<>"'`=\/]/g, (c) => "&#" + c.charCodeAt(0) + ";");
// Only absolute https URLs may reach src/href.
export const url = (u) => { try { const x = new URL(String(u)); return x.protocol === "https:" && !x.username && !x.password ? x.href : ""; } catch { return ""; } };
export const num = (n, d = 0) => (Number.isFinite(+n) ? +n : d);
export const clean = (s) => String(s ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 100);
export const go = (h) => { location.hash = h; };

export const KEY_RE = /^[mbfs]\w{1,60}(-\d{1,2})?$/;
export const SLID_RE = /^[\w-]{10,120}$/;
export const FID_RE = /^[\w.~:-]{1,120}$/;
export const hasStream = (it) => /^\d+$/.test(it.subjectId || "") && /^[\w-]+$/.test(it.detailPath || "");
export const keyOf = (it) => (hasStream(it) ? `m${it.subjectId}-${num(it.season)}` : it.slid ? `s${String(it.slid).replace(/[^\w]/g, "_").slice(0, 60)}-0` : `f${String(it.fid || "").replace(/[^\w]/g, "_").slice(0, 50)}-0`);

// ---------- network: promise cache so concurrent calls share one request ----------
const mem = new Map();
export const api = (path, ttl = 0) => {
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

// Items live in sessionStorage so #/watch/<key> can be opened without another lookup.
export const store = {
  set(k, v) { try { sessionStorage.setItem("c:" + k, JSON.stringify(v)); } catch {} },
  get(k) {
    try {
      const v = JSON.parse(sessionStorage.getItem("c:" + k));
      return v && typeof v === "object" && (hasStream(v) || FID_RE.test(v.fid || "") || SLID_RE.test(v.slid || "")) ? v : null;
    } catch { return null; }
  },
};

export const infoPath = (it, se, ep) => `info?subjectId=${encodeURIComponent(it.subjectId)}&detailPath=${encodeURIComponent(it.detailPath)}&se=${se}&ep=${ep}`;

// ---------- templates ----------
export const ICON_PLAY = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>`;

export function linkFor(it) {
  const playable = hasStream(it) || FID_RE.test(it.fid || "") || SLID_RE.test(it.slid || "");
  if (playable) { const key = keyOf(it); store.set(key, it); return `#/watch/${key}`; }
  return `#/search/${encodeURIComponent(clean(it.title))}`;
}

export function card(it) {
  const p = url(it.poster);
  const img = p ? `<img class="pimg" loading="lazy" decoding="async" width="300" height="450" src="${esc(p)}" alt="" referrerpolicy="no-referrer">` : `<div class="nop">${esc(it.title)}</div>`;
  const meta = [it.year, it.type === "series" ? "Series" : "Film"].filter(Boolean).join(" · ");
  const rating = it.rating ? `<span class="r">${esc(num(it.rating))}</span>` : "";
  return `<a class="card" href="${esc(linkFor(it))}"><div class="poster">${img}</div><div class="t">${esc(it.title)}</div><div class="s">${esc(meta)}${rating}</div></a>`;
}

export const skelGrid = (n = 12) => `<div class="grid">${'<div class="skel poster"></div>'.repeat(n)}</div>`;
export const empty = (h, p, btn) => `<div class="msg"><h3>${esc(h)}</h3><p>${esc(p)}</p>${btn ? `<button class="btn ghost" data-reload>${esc(btn)}</button>` : ""}</div>`;

// ---------- image handling (no inline handlers: CSP-safe) ----------
// Posters fade in once loaded; broken ones turn into a text placeholder. load/error don't bubble, so use capture.
const imgDone = (e) => {
  const t = e.target; if (!t || t.tagName !== "IMG") return;
  if (e.type === "error") {
    if (t.dataset.fb) { const s = document.createElement("span"); s.className = "chn"; s.textContent = t.dataset.fb; t.replaceWith(s); return; }
    if (t.classList.contains("pimg")) { const d = document.createElement("div"); d.className = "nop"; d.textContent = t.closest("a.card") ? (t.closest("a.card").querySelector(".t") || {}).textContent || "No image" : "No image"; t.replaceWith(d); return; }
  }
  t.classList.add("ld");
};
document.addEventListener("load", imgDone, true);
document.addEventListener("error", imgDone, true);

// Start the stream lookup the moment a finger/mouse touches a card, so the player starts faster.
const warm = (e) => {
  const a = e.target.closest && e.target.closest("a.card"); if (!a) return;
  const key = (a.getAttribute("href") || "").split("/")[2];
  const it = KEY_RE.test(key || "") ? store.get(key) : null;
  if (it && hasStream(it)) api(infoPath(it, num(it.season), it.type === "series" ? 1 : 0), 120000).catch(() => {});
};
addEventListener("pointerover", warm, { passive: true });
addEventListener("touchstart", warm, { passive: true });

// Run fn when el is about to scroll into view (or immediately where IntersectionObserver is missing).
export function whenNear(el, fn, margin = "600px") {
  if (!("IntersectionObserver" in window)) { fn(); return () => {}; }
  const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: margin });
  io.observe(el);
  return () => io.disconnect();
}
