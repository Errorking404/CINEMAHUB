// Entry point: tiny. Each page is its own chunk, loaded the first time it is needed.
import { $, app, esc } from "./core.js";

const views = {
  home: () => import("./home.js"),
  search: () => import("./search.js"),
  watch: () => import("./watch.js"),
  live: () => import("./live.js"),
};
let nav = 0, liveMod = null;

async function route() {
  const my = ++nav;
  if (liveMod) { liveMod.stopLive(); liveMod = null; }
  document.title = "Cinestream — search & watch movies";
  const [, r, arg] = location.hash.split("/");
  window.scrollTo(0, 0);
  document.body.classList.toggle("is-live", r === "live");
  const nl = $(".navlink"); if (nl) { if (r === "live") nl.setAttribute("aria-current", "page"); else nl.removeAttribute("aria-current"); }
  const name = r === "search" && arg ? "search" : r === "watch" && arg ? "watch" : r === "live" ? "live" : "home";
  if (name === "home") $("#q").value = "";
  try {
    const mod = await views[name]();
    if (my !== nav) return; // a newer navigation won
    if (name === "live") liveMod = mod;
    await mod[name](arg);
  } catch (e) {
    if (my !== nav) return;
    app.innerHTML = `<div class="msg"><h3>This page didn’t load</h3><p>Check your connection and try again.</p><button class="btn ghost" id="again">Reload</button></div>`;
    $("#again").onclick = () => location.reload();
  }
  app.focus({ preventScroll: true });
}

const navEl = $("#nav");
if ("ResizeObserver" in window) new ResizeObserver(() => document.documentElement.style.setProperty("--nav-h", navEl.offsetHeight + "px")).observe(navEl);
addEventListener("hashchange", route);
addEventListener("scroll", () => navEl.classList.toggle("scrolled", scrollY > 8), { passive: true });

// Search box: the dropdown code is only fetched when someone actually uses the box.
const box = $("#q"), list = $("#suggest");
$("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); const v = box.value.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 100); list.hidden = true; if (v) location.hash = "#/search/" + encodeURIComponent(v); box.blur(); });
let suggestReady = null;
const loadSuggest = () => suggestReady || (suggestReady = import("./suggest.js").then((m) => {
  const s = m.initSuggest(box, list);
  if (box.value.trim().length >= 2) box.dispatchEvent(new Event("input")); // typed before the chunk arrived
  return s;
}));
box.addEventListener("focus", loadSuggest, { once: true });
box.addEventListener("pointerdown", loadSuggest, { once: true });

route();
// After the first page is up, quietly fetch the other chunks so later navigation is instant.
(window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => { views.search(); views.watch(); import("./suggest.js"); });
