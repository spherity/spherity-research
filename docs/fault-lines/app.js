// Reading the Fault Lines: standalone weekly map with a time journey.
// Plain browser JavaScript, no dependencies. Data: ./data/register.json.
// All data is written to the page with textContent or attributes, never as HTML.
(() => {
  "use strict";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const root = document.getElementById("fault-lines-app");
  if (!root) return;

  const $ = selector => root.querySelector(selector);
  const el = (tag, attrs = {}, text) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== null) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const svgEl = (tag, attrs = {}) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const safeUrl = url => (/^https:\/\//.test(url) ? url : null);
  const DAY = 86400000;
  const parseDate = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const fmtDate = ms => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

  const state = { data: null, theme: "all", kinds: new Set(["incident", "response", "capability"]), region: "world", step: 0, steps: [], selected: null, playing: null };

  // ------------------------------------------------------------- projection
  let P, MAP_H;
  const project = (lon, lat) => [(lon - P.west) * (P.width / (P.east - P.west)), (P.north - lat) * (P.width / (P.east - P.west))];
  const REGIONS = {
    world: { label: "World", box: null },
    "north-america": { label: "North America", lon: [-128, -62], latCenter: 37 },
    europe: { label: "Europe", lon: [-12, 36], latCenter: 46.3 }
  };
  const regionBox = id => {
    const region = REGIONS[id];
    if (!region.lon) return [0, 0, P.width, MAP_H];
    const [x0] = project(region.lon[0], 0);
    const [x1] = project(region.lon[1], 0);
    const w = x1 - x0;
    const h = w * (MAP_H / P.width);
    const [, yc] = project(0, region.latCenter);
    return [x0, Math.max(0, yc - h / 2), w, h];
  };

  // ----------------------------------------------------------------- render
  const map = $("#fl-map");
  const markerLayer = svgEl("g", { class: "markers" });
  const themeById = id => state.data.themes.find(theme => theme.id === id);

  const matches = item => state.kinds.has(item.kind) && (state.theme === "all" || item.themes.includes(state.theme));
  const stepEnd = () => state.steps[state.step] + 6 * DAY;
  const inTime = item => parseDate(item.date) <= stepEnd();

  function glyph(item, k) {
    const g = svgEl("g");
    if (item.kind === "incident") {
      const r = [2.4, 3.2, 4.1, 5][item.severity - 1] * k;
      if (item.burst) g.append(svgEl("circle", { r: r + 1.9 * k, fill: "none", stroke: "#f8a86b", "stroke-width": 0.9 * k }));
      g.append(svgEl("circle", { r, fill: item.ai_stated ? "#f8a86b" : "#0b2f4a", stroke: "#f8a86b", "stroke-width": 1.1 * k }));
      return [g, r + (item.burst ? 1.9 * k : 0)];
    }
    if (item.kind === "response") {
      const s = 3.3 * k;
      g.append(svgEl("rect", { x: -s, y: -s, width: 2 * s, height: 2 * s, transform: "rotate(45)", fill: "#2ef0bf", stroke: "#0b2f4a", "stroke-width": 0.6 * k }));
      return [g, s * 1.42];
    }
    const s = 3.4 * k;
    g.append(svgEl("rect", { x: -s, y: -s, width: 2 * s, height: 2 * s, rx: 0.8 * k, fill: "#8fd0ff", stroke: "#0b2f4a", "stroke-width": 0.6 * k }));
    g.append(svgEl("path", { d: `M${-s * 0.55} 0H${s * 0.55}M0 ${-s * 0.55}V${s * 0.55}`, stroke: "#0b2f4a", "stroke-width": 0.9 * k }));
    return [g, s * 1.42];
  }

  function renderMap() {
    const box = regionBox(state.region);
    map.setAttribute("viewBox", box.map(n => n.toFixed(2)).join(" "));
    const zoom = P.width / box[2];
    const k = 1.55 / Math.pow(zoom, 0.72);
    const focusedId = document.activeElement?.closest?.(".marker")?.dataset.id;
    markerLayer.replaceChildren();

    const items = state.data.cases.filter(inTime);
    // Spread markers that would overlap, with a leader line to the true place.
    const placed = items.map(item => ({ item, xy: project(item.lon, item.lat) }));
    const groups = [];
    const near = 7 * k;
    for (const entry of placed) {
      const group = groups.find(g => Math.hypot(g.xy[0] - entry.xy[0], g.xy[1] - entry.xy[1]) < near);
      if (group) group.members.push(entry); else groups.push({ xy: entry.xy, members: [entry] });
    }
    const leaders = svgEl("g");
    const glyphs = svgEl("g");
    for (const group of groups) {
      const n = group.members.length;
      group.members.forEach((entry, index) => {
        let [x, y] = entry.xy;
        if (n > 1) {
          const angle = -Math.PI / 2 + (2 * Math.PI * index) / n;
          const radius = (5.5 + n * 1.3) * k;
          x = group.xy[0] + radius * Math.cos(angle);
          y = group.xy[1] + radius * Math.sin(angle);
          leaders.append(svgEl("line", { class: "leader", x1: entry.xy[0], y1: entry.xy[1], x2: x, y2: y }));
        }
        const { item } = entry;
        const [shape, extent] = glyph(item, k);
        const marker = svgEl("g", {
          class: "marker", transform: `translate(${x.toFixed(2)} ${y.toFixed(2)})`, tabindex: "0", role: "button",
          "data-id": item.id, "aria-label": `${item.title}. ${item.place}. ${item.date_label}. ${labelFor("kinds", item.kind)}.`
        });
        marker.append(svgEl("circle", { class: "hit", r: Math.max(extent + 1.2 * k, 6.5 * k), fill: "transparent" }));
        marker.append(shape);
        if (!matches(item)) marker.classList.add("is-dim");
        if (state.selected === item.id) marker.classList.add("is-selected");
        glyphs.append(marker);
      });
      if (n > 1) leaders.append(svgEl("circle", { cx: group.xy[0], cy: group.xy[1], r: 1 * k, fill: "#eef3f7" }));
    }
    markerLayer.append(leaders, glyphs);
    if (focusedId) markerLayer.querySelector(`[data-id="${CSS.escape(focusedId)}"]`)?.focus();
  }

  const labelFor = (list, id) => state.data[list].find(entry => entry.id === id)?.label || id;

  function renderDetail() {
    const panel = $("#fl-detail");
    panel.replaceChildren();
    const item = state.data.cases.find(c => c.id === state.selected);
    if (!item) {
      const visible = state.data.cases.filter(c => inTime(c) && matches(c));
      panel.append(el("p", { class: "kicker" }, "This view"));
      panel.append(el("h3", {}, state.theme === "all" ? "All themes" : themeById(state.theme).label));
      if (state.theme !== "all") panel.append(el("p", {}, themeById(state.theme).summary));
      panel.append(el("p", {}, `${visible.length} entries on the map for this view. Select a marker or a row in the list to read the case and its sources.`));
      return;
    }
    panel.append(el("p", { class: "kicker" }, labelFor("kinds", item.kind)));
    panel.append(el("h3", {}, item.title));
    panel.append(el("p", { class: "row" }, `${item.date_label} · ${item.place}`));
    const badges = el("p", { class: "row" });
    badges.append(el("span", { class: `badge ${item.evidence}` }, labelFor("evidence_labels", item.evidence)));
    if (item.kind === "incident") {
      const sev = state.data.severity_scale.find(s => s.level === item.severity);
      badges.append(document.createTextNode(` Severity ${item.severity}: ${sev.label}. ${item.ai_stated ? "AI use stated by victim or authority." : "AI use not stated."}${item.burst ? " Part of a burst." : ""}`));
    }
    panel.append(badges);
    if (parseDate(item.date) < state.steps[0]) panel.append(el("p", { class: "row" }, "Dated before the register window; shown as context from the first week."));
    if (item.precision !== "city") panel.append(el("p", { class: "row" }, item.precision === "country" ? "Placed at the country, not a site." : "Placed at the organisation's headquarters."));
    panel.append(el("p", {}, item.summary));
    if (item.themes.length) {
      const tags = el("div", { class: "theme-tags" });
      for (const id of item.themes) { const t = themeById(id); tags.append(el("span", { class: "theme-tag" }, `${t.number} ${t.label}`)); }
      panel.append(tags);
    }
    panel.append(el("p", { class: "row" }, "Sources"));
    const list = el("ul");
    for (const source of item.sources) {
      const li = el("li");
      const url = safeUrl(source.url);
      if (url) li.append(el("a", { href: url, rel: "external noopener", target: "_blank" }, source.label)); else li.textContent = source.label;
      list.append(li);
    }
    panel.append(list);
  }

  function renderList() {
    const body = $("#fl-list tbody");
    body.replaceChildren();
    const rows = state.data.cases.filter(c => inTime(c) && matches(c)).sort((a, b) => b.date.localeCompare(a.date));
    for (const item of rows) {
      const tr = el("tr");
      tr.append(el("td", { class: "mono" }, item.date_label));
      const name = el("td");
      const button = el("button", { type: "button", "data-id": item.id }, item.title);
      name.append(button);
      tr.append(name, el("td", {}, item.place), el("td", {}, labelFor("kinds", item.kind)), el("td", {}, item.themes.map(id => themeById(id).number).join(", ") || "–"), el("td", {}, labelFor("evidence_labels", item.evidence)));
      body.append(tr);
    }
    $("#fl-list-count").textContent = `${rows.length} entries`;
  }

  // ------------------------------------------------------------ time journey
  function buildSteps() {
    const t = state.data.map.timeline;
    const start = parseDate(t.start);
    const last = Math.max(parseDate(state.data.map.last_updated), ...state.data.cases.map(c => parseDate(c.date)));
    state.steps = [];
    for (let ms = start; ms <= last; ms += t.step_days * DAY) state.steps.push(ms);
  }

  function series() {
    const counted = new Set(state.data.map.timeline.counted_sectors);
    const edition = state.data.editions.find(e => e.number === state.data.map.current_edition);
    const weekly = new Map(edition.weekly_counts.map(w => [parseDate(w.week_start), w.total]));
    let register = 0;
    return state.steps.map(ms => {
      const end = ms + 6 * DAY;
      const known = weekly.has(ms);
      if (known) register += weekly.get(ms);
      const registerToDate = register;
      const mapped = state.data.cases.filter(c => c.kind === "incident" && counted.has(c.sector) && parseDate(c.date) <= end).length;
      const defence = state.data.cases.filter(c => c.kind === "capability" && parseDate(c.date) <= end).length;
      return { ms, register: known ? register : null, registerToDate, mapped, defence };
    });
  }

  function renderJourney() {
    const s = series();
    const now = s[state.step];
    $("#fl-week").textContent = `Week of ${fmtDate(now.ms)} (${state.step + 1} of ${state.steps.length})`;
    $("#fl-stat-mapped").textContent = now.mapped;
    $("#fl-stat-register").textContent = now.register ?? `${now.registerToDate}*`;
    $("#fl-stat-register-note").textContent = now.register === null ? "* This week is counted in the next edition; total so far." : "";
    $("#fl-stat-defence").textContent = now.defence;
    const slider = $("#fl-slider");
    slider.value = state.step;
    slider.setAttribute("aria-valuetext", `Week of ${fmtDate(now.ms)}`);

    const chart = $("#fl-chart");
    chart.replaceChildren();
    const W = 640, H = 170, L = 34, B = 26, T = 12;
    const max = Math.max(5, ...s.map(p => p.register ?? 0), ...s.map(p => p.mapped));
    const xw = (W - L - 8) / s.length;
    const y = v => H - B - ((H - B - T) * v) / max;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-labelledby": "fl-chart-title" });
    const title = svgEl("title", { id: "fl-chart-title" });
    title.textContent = `Cumulative by week: ${s.map(p => `${fmtDate(p.ms)} register ${p.register ?? "not yet counted"}, mapped critical-infrastructure and government incidents ${p.mapped}`).join("; ")}.`;
    svg.append(title);
    for (const tick of [0, Math.round(max / 2), max]) {
      svg.append(svgEl("line", { x1: L, x2: W - 8, y1: y(tick), y2: y(tick), stroke: "#2a6a96", "stroke-width": 0.6 }));
      const label = svgEl("text", { x: L - 6, y: y(tick) + 3, "text-anchor": "end", class: "axis" });
      label.textContent = tick;
      svg.append(label);
    }
    s.forEach((p, i) => {
      const x = L + i * xw + xw * 0.18;
      const current = i === state.step;
      if (p.register !== null) {
        svg.append(svgEl("rect", { x, y: y(p.register), width: xw * 0.64, height: H - B - y(p.register), fill: current ? "#f8a86b" : "none", stroke: "#f8a86b", "stroke-width": 1.2, opacity: i > state.step ? 0.35 : 1 }));
        const v = svgEl("text", { x: x + xw * 0.32, y: y(p.register) - 4, "text-anchor": "middle", class: "axis" });
        v.textContent = p.register;
        svg.append(v);
      }
      const label = svgEl("text", { x: x + xw * 0.32, y: H - 8, "text-anchor": "middle", class: "axis", "font-weight": current ? "700" : "400" });
      label.textContent = new Date(p.ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
      svg.append(label);
    });
    const points = s.slice(0, state.step + 1).map((p, i) => `${L + i * xw + xw * 0.5},${y(p.mapped)}`).join(" ");
    svg.append(svgEl("polyline", { points, fill: "none", stroke: "#2ef0bf", "stroke-width": 2.4 }));
    s.slice(0, state.step + 1).forEach((p, i) => svg.append(svgEl("circle", { cx: L + i * xw + xw * 0.5, cy: y(p.mapped), r: 3.2, fill: "#2ef0bf" })));
    chart.append(svg);
  }

  function setStep(step) {
    state.step = Math.max(0, Math.min(state.steps.length - 1, step));
    renderAll();
  }

  function togglePlay() {
    const button = $("#fl-play");
    if (state.playing) {
      clearInterval(state.playing);
      state.playing = null;
      button.textContent = "▶ Play";
      button.setAttribute("aria-pressed", "false");
      return;
    }
    if (state.step >= state.steps.length - 1) setStep(0);
    button.textContent = "❚❚ Pause";
    button.setAttribute("aria-pressed", "true");
    const delay = matchMedia("(prefers-reduced-motion: reduce)").matches ? 2200 : 1300;
    state.playing = setInterval(() => {
      if (state.step >= state.steps.length - 1) return togglePlay();
      setStep(state.step + 1);
    }, delay);
  }

  // ----------------------------------------------------------- controls/URL
  function writeUrl() {
    const params = new URLSearchParams();
    if (state.theme !== "all") params.set("theme", state.theme);
    if (state.region !== "world") params.set("region", state.region);
    if (state.step !== state.steps.length - 1) params.set("week", String(state.step + 1));
    if (state.selected) params.set("case", state.selected);
    const query = params.toString();
    history.replaceState(null, "", query ? `?${query}` : location.pathname);
  }

  function readUrl() {
    const params = new URLSearchParams(location.search);
    const theme = params.get("theme");
    if (theme && state.data.themes.some(t => t.id === theme)) state.theme = theme;
    const region = params.get("region");
    if (region && REGIONS[region]) state.region = region;
    const week = Number.parseInt(params.get("week") || "", 10);
    state.step = Number.isInteger(week) && week >= 1 && week <= state.steps.length ? week - 1 : state.steps.length - 1;
    const id = params.get("case");
    if (id && state.data.cases.some(c => c.id === id)) state.selected = id;
  }

  function renderControls() {
    root.querySelectorAll("[data-theme]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.theme === state.theme)));
    root.querySelectorAll("[data-kind]").forEach(b => b.setAttribute("aria-pressed", String(state.kinds.has(b.dataset.kind))));
    root.querySelectorAll("[data-region]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.region === state.region)));
  }

  function renderAll() {
    renderControls();
    renderMap();
    renderDetail();
    renderList();
    renderJourney();
    writeUrl();
  }

  function buildControls() {
    const themes = $("#fl-themes");
    const all = el("button", { type: "button", class: "chip", "data-theme": "all" }, "All themes");
    themes.append(all);
    for (const theme of state.data.themes) {
      const button = el("button", { type: "button", class: "chip", "data-theme": theme.id, "data-tone": theme.tone, title: theme.summary });
      button.append(el("span", { class: "num", "aria-hidden": "true" }, String(theme.number)), document.createTextNode(theme.label));
      themes.append(button);
    }
    const kinds = $("#fl-kinds");
    for (const kind of state.data.kinds) kinds.append(el("button", { type: "button", class: "chip", "data-kind": kind.id, title: kind.meaning }, kind.label));
    const regions = $("#fl-regions");
    for (const [id, region] of Object.entries(REGIONS)) regions.append(el("button", { type: "button", class: "btn", "data-region": id }, region.label));
    const slider = $("#fl-slider");
    slider.max = String(state.steps.length - 1);

    root.addEventListener("click", event => {
      const target = event.target.closest("button, .marker");
      if (!target || !root.contains(target)) return;
      if (target.dataset.theme) { state.theme = target.dataset.theme; state.selected = null; }
      else if (target.dataset.kind) {
        if (state.kinds.has(target.dataset.kind) && state.kinds.size > 1) state.kinds.delete(target.dataset.kind); else state.kinds.add(target.dataset.kind);
      } else if (target.dataset.region) state.region = target.dataset.region;
      else if (target.id === "fl-play") return togglePlay();
      else if (target.dataset.id) { state.selected = state.selected === target.dataset.id ? null : target.dataset.id; }
      else return;
      renderAll();
      if (target.closest("#fl-list") && state.selected) $("#fl-detail").focus();
    });
    root.addEventListener("keydown", event => {
      const marker = event.target.closest?.(".marker");
      if (marker && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); marker.dispatchEvent(new MouseEvent("click", { bubbles: true })); }
    });
    slider.addEventListener("input", () => setStep(Number(slider.value)));
  }

  // ------------------------------------------------------------------ start
  async function start() {
    const response = await fetch(root.dataset.src || "data/register.json", { credentials: "same-origin" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.data = await response.json();
    P = state.data.map.projection;
    MAP_H = Math.round((P.north - P.south) * (P.width / (P.east - P.west)) * 10) / 10;
    const base = svgEl("image", { href: root.dataset.basemap || "world-basemap.svg", x: 0, y: 0, width: P.width, height: MAP_H, preserveAspectRatio: "none" });
    map.append(base, markerLayer);
    buildSteps();
    readUrl();
    buildControls();
    root.classList.add("is-ready");
    renderAll();
  }

  start().catch(error => {
    const status = $("#fl-status");
    status.hidden = false;
    status.textContent = `The map data could not be loaded (${error.message}). The case list below the map and the data file remain available.`;
  });
})();
