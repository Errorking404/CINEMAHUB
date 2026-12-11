// Anti-DevTools deterrent: blocks shortcuts + right-click, and locks the page while DevTools is open.
// NOTE: client-side only, so it raises the effort bar but can't truly prevent inspection.
(() => {
  "use strict";
  const block = (e) => { e.preventDefault(); e.stopPropagation(); };

  // F12, Ctrl/Cmd+Shift+I/J/C/K/E, Ctrl+U (view-source), Cmd+Opt+I/J/C/U
  addEventListener("keydown", (e) => {
    const k = String(e.key || "").toLowerCase(), c = e.ctrlKey || e.metaKey;
    if (e.key === "F12" || (c && e.shiftKey && "ijcke".includes(k)) || (c && k === "u") || (e.metaKey && e.altKey && "ijcu".includes(k))) block(e);
  }, true);
  addEventListener("contextmenu", block, true);

  // Detection: a `debugger` statement only pauses while DevTools is open, so a long pause means it is.
  let locked = false;
  const probe = () => { const t = performance.now(); debugger; return performance.now() - t > 100; };
  const lock = () => {
    if (locked) return; locked = true;
    document.body.innerHTML = '<main class="lock"><h1>Developer tools detected</h1><p>Close them to continue.</p></main>';
  };
  setInterval(() => {
    if (probe()) lock();
    else if (locked) location.reload(); // DevTools closed again -> restore the app
  }, 1000);
})();
