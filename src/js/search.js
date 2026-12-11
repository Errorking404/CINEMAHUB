import { $, app, esc, url, num, clean, api, card, linkFor, empty, skelGrid, go, whenNear } from "./core.js";

let run = 0;

const TYPES = [["all", "All"], ["movie", "Films"], ["series", "Series"]];

function relatedRow(x) {
  const p = url(x.poster);
  const meta = [x.year, x.type === "series" ? "Series" : "Film", x.cast].filter(Boolean).join(" · ");
  return `<li><a href="#/search/${encodeURIComponent(clean(x.title))}">${p ? `<img loading="lazy" src="${esc(p)}" alt="" width="40" height="60" referrerpolicy="no-referrer">` : `<span class="ph"></span>`}<span><b>${esc(x.title)}</b><small>${esc(meta)}</small></span></a></li>`;
}

export async function search(raw) {
  const my = ++run;
  let qs; try { qs = clean(decodeURIComponent(raw)); } catch { qs = ""; }
  if (!qs) return go("#/");
  const box = $("#q"); if (box) box.value = qs;
  document.title = `${qs} — Cinestream`;
  app.innerHTML = `<h1 class="sec">Searching for “${esc(qs)}”</h1>${skelGrid()}`;

  let page = 1, hasMore = false, loading = false, total = 0, type = "all", stopWatch = () => {};
  const items = [];

  const fetchPage = async (n) => api(`search?q=${encodeURIComponent(qs)}&page=${n}`, 180000);
  let first;
  try { first = await fetchPage(1); }
  catch (e) { if (my !== run) return; app.innerHTML = empty("Search didn’t go through", "The sources may be busy. Try again in a moment.", "Try again"); $("[data-reload]").onclick = () => search(raw); return; }
  if (my !== run) return;

  items.push(...first.results); hasMore = !!first.hasMore; total = num(first.total, items.length);
  const related = first.related || [];

  app.innerHTML = `<div class="shead"><h1 class="sec">Results for “${esc(qs)}”</h1><p class="count" id="cnt" aria-live="polite"></p></div>
    <div class="seg" role="group" aria-label="Filter by type">${TYPES.map(([k, l]) => `<button data-t="${k}" aria-pressed="${k === "all"}">${l}</button>`).join("")}</div>
    <div class="grid" id="res"></div><div class="more" id="more"></div>
    ${related.length ? `<h2 class="sec">Also matching</h2><ul class="rel">${related.slice(0, 8).map(relatedRow).join("")}</ul>` : ""}`;

  const visible = () => items.filter((x) => type === "all" || x.type === type);
  let drawn = 0;
  const paint = (reset) => {
    const list = visible(), res = $("#res"); if (!res) return;
    if (reset) { res.innerHTML = ""; drawn = 0; }
    // Draw in chunks of 24 so a long result list never blocks the main thread.
    const chunk = list.slice(drawn, drawn + 24); drawn += chunk.length;
    res.insertAdjacentHTML("beforeend", chunk.map(card).join(""));
    $("#cnt").textContent = list.length ? `${list.length}${hasMore ? "+" : ""} title${list.length === 1 ? "" : "s"}` : "";
    if (!list.length) res.innerHTML = empty("Nothing watchable found", related.length ? "Check the matches listed below." : "Try another spelling or a different title.");
    sentinel();
  };
  const sentinel = () => {
    stopWatch();
    const more = $("#more"); if (!more) return;
    const list = visible();
    if (drawn < list.length) { more.innerHTML = `<button class="btn ghost" id="mb">Show more</button>`; stopWatch = whenNear(more, () => paint(false), "500px"); }
    else if (hasMore) { more.innerHTML = `<button class="btn ghost" id="mb">Load more</button>`; stopWatch = whenNear(more, nextPage, "500px"); }
    else more.innerHTML = "";
    const mb = $("#mb"); if (mb) mb.onclick = () => (drawn < list.length ? paint(false) : nextPage());
  };
  const nextPage = async () => {
    if (loading || !hasMore) return; loading = true;
    const mb = $("#mb"); if (mb) { mb.disabled = true; mb.textContent = "Loading…"; }
    try {
      const d = await fetchPage(++page); if (my !== run) return;
      const seen = new Set(items.map((x) => x.title + x.year));
      for (const x of d.results) if (!seen.has(x.title + x.year)) items.push(x);
      hasMore = !!d.hasMore;
    } catch { hasMore = false; }
    loading = false; paint(false);
  };

  $(".seg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-t]"); if (!b) return;
    type = b.dataset.t; stopWatch();
    app.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    paint(true);
  });
  paint(true);
}
