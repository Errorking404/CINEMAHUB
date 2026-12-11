import { $, app, esc, url, num, api, store, keyOf, card, empty, whenNear, ICON_PLAY } from "./core.js";

const skeleton = () => `<div class="skel hero-s"></div><div class="skel line"></div><div class="row">${'<div class="skel poster"></div>'.repeat(8)}</div>`;

const featured = () => `<section class="feature" id="feat" aria-label="Featured titles"></section>`;

function drawFeature(el, list, i) {
  const it = list[i], key = keyOf(it); store.set(key, it);
  const img = url(it.backdrop) || url(it.poster);
  const meta = [it.type === "series" ? "Series" : "Film", it.year, String(it.genre || "").split(",").slice(0, 2).join(", "), it.rating ? "IMDb " + it.rating : ""].filter(Boolean);
  el.innerHTML = `<div class="fimg">${img ? `<img src="${esc(img)}" alt="" fetchpriority="high" decoding="async" referrerpolicy="no-referrer">` : ""}</div>
    <div class="ftxt"><p class="eyebrow">Featured</p><h1>${esc(it.title)}</h1><p class="fmeta">${meta.map(esc).join(" · ")}</p>${it.overview ? `<p class="fdesc">${esc(it.overview)}</p>` : ""}
    <a class="btn" href="#/watch/${esc(key)}">${ICON_PLAY} Watch</a></div>
    ${list.length > 1 ? `<div class="fnav" role="group" aria-label="Choose featured title">${list.map((_, j) => `<button data-i="${j}" aria-pressed="${j === i}" aria-label="Featured ${j + 1} of ${list.length}">${j + 1}</button>`).join("")}</div>` : ""}`;
}

// Rows are filled in as they approach the viewport: the first screen paints fast, the rest costs nothing until needed.
function lazyRow(r) {
  return `<section class="rowsec" data-n="${r.items.length}"><h2 class="sec">${esc(r.title)}</h2><div class="row" data-fill></div></section>`;
}

export async function home() {
  app.innerHTML = skeleton();
  let d;
  try { d = await api("home", 300000); }
  catch { app.innerHTML = empty("The catalogue didn’t load", "Our movie sources may be down for a moment. You can still search for a title.", "Try again"); $("[data-reload]").onclick = home; return; }
  if (location.hash && !/^#\/?$/.test(location.hash)) return; // user already navigated away

  const banner = (d.banner || []).filter((b) => b.title).slice(0, 5);
  const rows = (d.rows || []).filter((r) => r.items && r.items.length);
  if (!banner.length && !rows.length) { app.innerHTML = empty("Nothing to show yet", "The catalogue came back empty. Try again in a minute.", "Reload"); $("[data-reload]").onclick = home; return; }

  let html = banner.length ? featured() : "";
  if (d.searches && d.searches.length) html += `<div class="trend"><span>Trending searches</span>${d.searches.slice(0, 10).map((s) => `<a href="#/search/${encodeURIComponent(s)}">${esc(s)}</a>`).join("")}</div>`;
  html += rows.map(lazyRow).join("");
  app.innerHTML = html;

  if (banner.length) {
    const el = $("#feat"); let i = 0;
    drawFeature(el, banner, i);
    el.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (!b) return; i = num(b.dataset.i); drawFeature(el, banner, i); el.querySelector(`[data-i="${i}"]`).focus(); });
  }

  const secs = [...app.querySelectorAll(".rowsec")];
  secs.forEach((sec, n) => {
    const fill = () => { const box = $("[data-fill]", sec); if (box) { box.innerHTML = rows[n].items.map(card).join(""); box.removeAttribute("data-fill"); } };
    n < 2 ? fill() : whenNear(sec, fill);
  });
}
