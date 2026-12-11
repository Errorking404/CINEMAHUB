// Search-as-you-type dropdown. Built with DOM APIs (no innerHTML) so nothing from upstream can inject markup.
import { url, clean, go } from "./core.js";

const cache = new Map();

function highlight(el, text, q) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0 || !q) { el.textContent = text; return; }
  el.append(text.slice(0, i));
  const m = document.createElement("mark"); m.textContent = text.slice(i, i + q.length); el.append(m);
  el.append(text.slice(i + q.length));
}

export function initSuggest(box, list) {
  let items = [], active = -1, timer = 0, ctl = null, shown = "";

  const close = () => { list.hidden = true; box.setAttribute("aria-expanded", "false"); box.removeAttribute("aria-activedescendant"); active = -1; };
  const open = () => { list.hidden = false; box.setAttribute("aria-expanded", "true"); };
  const pick = (title) => { close(); box.blur(); go("#/search/" + encodeURIComponent(clean(title))); };

  const setActive = (n) => {
    const li = [...list.children].filter((x) => x.dataset.t !== undefined);
    li.forEach((x) => { x.removeAttribute("aria-selected"); x.classList.remove("on"); });
    active = li.length ? (n + li.length) % li.length : -1;
    if (active < 0) return;
    li[active].setAttribute("aria-selected", "true"); li[active].classList.add("on");
    box.setAttribute("aria-activedescendant", li[active].id);
    li[active].scrollIntoView({ block: "nearest" });
  };

  const note = (text) => { list.replaceChildren(); const li = document.createElement("li"); li.className = "note"; li.setAttribute("role", "presentation"); li.textContent = text; list.append(li); open(); };

  const render = (q, data) => {
    list.replaceChildren(); active = -1;
    if (!data.length) return note(`No matches for “${q}”. Press Enter to search anyway.`);
    data.forEach((x, n) => {
      const li = document.createElement("li"); li.id = "sg" + n; li.setAttribute("role", "option"); li.dataset.t = x.title;
      const p = url(x.poster);
      if (p) { const im = document.createElement("img"); im.src = p; im.alt = ""; im.width = 36; im.height = 54; im.loading = "lazy"; im.referrerPolicy = "no-referrer"; li.append(im); }
      else { const ph = document.createElement("span"); ph.className = "ph"; li.append(ph); }
      const txt = document.createElement("div");
      const t = document.createElement("div"); t.className = "t"; highlight(t, x.title, q);
      const s = document.createElement("small"); s.textContent = [x.year, x.type === "series" ? "Series" : x.type === "movie" ? "Film" : "", x.cast].filter(Boolean).join(" · ");
      txt.append(t, s); li.append(txt); list.append(li);
    });
    const all = document.createElement("li"); all.className = "all"; all.id = "sgAll"; all.setAttribute("role", "option"); all.dataset.t = q; all.textContent = `See all results for “${q}”`;
    list.append(all); open();
  };

  const lookup = async (q) => {
    if (cache.has(q)) { items = cache.get(q); shown = q; return render(q, items); }
    if (ctl) ctl.abort(); ctl = new AbortController();
    note("Searching…");
    try {
      const r = await fetch("/api/suggest?q=" + encodeURIComponent(q), { signal: ctl.signal, credentials: "omit", headers: { accept: "application/json" } });
      if (!r.ok) throw new Error();
      const j = await r.json();
      items = Array.isArray(j.items) ? j.items.slice(0, 6) : [];
      cache.set(q, items); if (cache.size > 40) cache.delete(cache.keys().next().value);
      shown = q; render(q, items);
    } catch (e) { if (e.name !== "AbortError") close(); }
  };

  box.setAttribute("role", "combobox"); box.setAttribute("aria-expanded", "false");
  box.addEventListener("input", () => {
    clearTimeout(timer);
    const v = clean(box.value);
    if (v.length < 2) { if (ctl) ctl.abort(); close(); return; }
    timer = setTimeout(() => lookup(v), 180);
  });
  box.addEventListener("focus", () => { const v = clean(box.value); if (v.length >= 2 && v === shown && items.length) render(v, items); });
  box.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { close(); return; }
    if (list.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setActive(active + (e.key === "ArrowDown" ? 1 : -1)); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); const li = [...list.children].filter((x) => x.dataset.t !== undefined)[active]; if (li) pick(li.dataset.t); }
  });
  list.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-t]"); if (li) { e.preventDefault(); pick(li.dataset.t); } });
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) close(); });
  return { close };
}
