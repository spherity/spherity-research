// Reading the Fault Lines, the nine patterns: refreshes the "recent entries" lists and counts from ../data/register.json.
// Plain browser JavaScript, no dependencies. The page carries a static copy of the same lists, so it works without this file.
// All data is written with textContent or attributes, never as HTML.
(() => {
  "use strict";
  const RECENT = 5;
  const el = (tag, attrs = {}, text) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== null) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const safeUrl = url => (/^https:\/\//.test(url) ? url : null);
  const countText = n => `${n} ${n === 1 ? "entry" : "entries"} in this register`;

  function render(data) {
    const patterns = data.patterns || [];
    const patternsOf = c => c.patterns || (c.pattern ? patterns.filter(p => p.label === c.pattern).map(p => p.id) : []);
    const evidence = id => (data.evidence_labels.find(e => e.id === id) || {}).label || id;
    for (const list of document.querySelectorAll("[data-pp-cases]")) {
      const id = list.dataset.ppCases;
      if (!patterns.some(p => p.id === id)) continue;
      const all = data.cases.filter(c => patternsOf(c).includes(id)).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
      const items = all.slice(0, RECENT).map(c => {
        const li = el("li");
        const main = el("span", { class: "pp-main" });
        main.append(el("a", { href: `../?case=${encodeURIComponent(c.id)}` }, c.title), document.createTextNode(" "), el("span", { class: "pp-place" }, c.place));
        const meta = el("span", { class: "pp-meta" });
        meta.append(el("span", { class: `badge ${c.evidence}` }, evidence(c.evidence)));
        const src = (c.sources || []).find(s => safeUrl(s.url));
        if (src) meta.append(document.createTextNode(" "), el("a", { class: "pp-src", href: src.url, rel: "external noopener" }, src.label));
        li.append(el("span", { class: "pp-date" }, c.date_label), main, meta);
        return li;
      });
      list.replaceChildren(...items);
      const n = all.length;
      const count = document.querySelector(`[data-pp-count="${CSS.escape(id)}"]`);
      if (count) count.textContent = countText(n) + (n ? ` · the ${Math.min(n, RECENT)} most recent` : "");
      const none = document.querySelector(`[data-pp-none="${CSS.escape(id)}"]`);
      if (none) none.hidden = n !== 0;
      const link = document.querySelector(`[data-pp-all="${CSS.escape(id)}"]`);
      if (link) { link.hidden = n === 0; link.textContent = `Show all ${n} on the map`; }
    }
  }

  fetch("../data/register.json", { credentials: "same-origin" })
    .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then(render)
    .catch(() => { /* keep the static lists */ });
})();
