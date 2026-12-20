#!/usr/bin/env node
// Reading the Fault Lines: validate the weekly register and render the static
// (crawler and no-JavaScript) parts of docs/fault-lines/index.html from it.
//
//   node scripts/fault-lines.mjs           validate, then rewrite the static blocks
//                                          and the ?v= asset versions of the four pages
//   node scripts/fault-lines.mjs --check   validate and fail if the blocks are stale
//
// The register docs/fault-lines/data/register.json is the single source of truth.
// FAULT-LINES-WEEKLY-UPDATE.md describes the weekly procedure.

import { readFile, writeFile, access } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = path.join(root, "docs/fault-lines/data/register.json");
const htmlPath = path.join(root, "docs/fault-lines/index.html");
const check = process.argv.includes("--check");

const data = JSON.parse(await readFile(dataPath, "utf8"));
const errors = [];
const fail = message => errors.push(message);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isDate = value => ISO.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const exists = async file => access(file).then(() => true, () => false);

// ---------------------------------------------------------------- validation
const { map, editions, themes, kinds, evidence_labels: evidence, severity_scale: severity, watches, cases } = data;
if (!map || !isDate(map.last_updated)) fail("map.last_updated must be an ISO date.");
const P = map?.projection;
if (!P || P.west !== -180 || P.east !== 180 || P.width !== 1000 || !(P.north > P.south)) fail("map.projection must match world-basemap.svg (west -180, east 180, width 1000).");
if (!editions?.some(e => e.number === map.current_edition)) fail("map.current_edition must name an edition.");

for (const edition of editions || []) {
  if (!isDate(edition.date)) fail(`edition ${edition.number}: date must be ISO.`);
  if (edition.date > map.last_updated) fail(`edition ${edition.number}: date is after map.last_updated.`);
  for (const key of ["pdf", "cover"]) {
    if (!edition[key]?.startsWith("/")) fail(`edition ${edition.number}: ${key} must be a site path.`);
    else if (!(await exists(path.join(root, "docs", edition[key])))) fail(`edition ${edition.number}: ${key} ${edition[key]} does not exist in docs/.`);
  }
  for (const week of edition.weekly_counts || []) {
    if (!isDate(week.week_start)) fail(`edition ${edition.number}: weekly count ${week.week} needs an ISO week_start.`);
    else if ((Date.parse(week.week_start) - Date.parse(map.timeline.start)) % (map.timeline.step_days * 86400000) !== 0) fail(`edition ${edition.number}: week_start ${week.week_start} is not aligned with the timeline.`);
    if (!(Number.isInteger(week.total) && week.total >= 0 && Number.isInteger(week.ai_stated) && week.ai_stated <= week.total)) fail(`edition ${edition.number}: weekly count ${week.week} has invalid numbers.`);
  }
}
if (!isDate(map?.timeline?.start) || !(map.timeline.step_days > 0)) fail("map.timeline needs an ISO start and step_days.");

const ids = list => new Set((list || []).map(entry => entry.id));
const themeIds = ids(themes), kindIds = ids(kinds), evidenceIds = ids(evidence);
const numbers = new Set();
for (const theme of themes || []) {
  if (!ID.test(theme.id)) fail(`theme ${theme.id}: invalid id.`);
  if (numbers.has(theme.number)) fail(`theme ${theme.id}: duplicate number ${theme.number}.`);
  numbers.add(theme.number);
  if (!["deck", "added"].includes(theme.origin)) fail(`theme ${theme.id}: origin must be deck or added.`);
  if (theme.origin === "added" && !theme.added_because) fail(`theme ${theme.id}: an added theme must say why.`);
  if (!["pressure", "response", "positive"].includes(theme.tone)) fail(`theme ${theme.id}: invalid tone.`);
}
for (const watch of watches || []) {
  if (!(Number.isInteger(watch.level) && watch.level >= 0 && watch.level < watch.steps.length)) fail(`watch ${watch.id}: level outside its steps.`);
  for (const field of ["level_qualifier", "change_note"]) {
    if (field in watch && !(typeof watch[field] === "string" && watch[field].trim())) fail(`watch ${watch.id}: ${field} must be a non-empty string.`);
  }
}

const seen = new Set();
for (const item of cases || []) {
  const where = `case ${item.id}`;
  if (!ID.test(item.id || "")) fail(`${where}: invalid id.`);
  if (seen.has(item.id)) fail(`${where}: duplicate id.`);
  seen.add(item.id);
  for (const key of ["title", "place", "date_label", "summary"]) if (typeof item[key] !== "string" || !item[key].trim()) fail(`${where}: ${key} is required.`);
  if (!editions.some(e => e.number === item.edition)) fail(`${where}: unknown edition.`);
  if (!kindIds.has(item.kind)) fail(`${where}: unknown kind ${item.kind}.`);
  if (!evidenceIds.has(item.evidence)) fail(`${where}: unknown evidence label ${item.evidence}.`);
  if (!["city", "headquarters", "country"].includes(item.precision)) fail(`${where}: precision must be city, headquarters or country.`);
  if (!(typeof item.lat === "number" && item.lat <= P.north && item.lat >= P.south)) fail(`${where}: latitude outside the map.`);
  if (!(typeof item.lon === "number" && item.lon >= -180 && item.lon <= 180)) fail(`${where}: invalid longitude.`);
  if (!isDate(item.date)) fail(`${where}: date must be ISO.`);
  else if (item.date > map.last_updated) fail(`${where}: dated after map.last_updated.`);
  if (!Array.isArray(item.themes) || item.themes.some(id => !themeIds.has(id))) fail(`${where}: unknown theme.`);
  if (item.kind === "incident") {
    if (![1, 2, 3, 4].includes(item.severity)) fail(`${where}: incidents need severity 1 to 4.`);
    if (typeof item.ai_stated !== "boolean" || typeof item.burst !== "boolean") fail(`${where}: incidents need ai_stated and burst.`);
    if (!ID.test(item.sector || "")) fail(`${where}: incidents need a sector.`);
  }
  if (item.kind === "capability" && !item.themes.includes("ai-for-defence")) fail(`${where}: capabilities belong to the AI for Defence theme.`);
  if (!Array.isArray(item.sources) || item.sources.length === 0) fail(`${where}: at least one source is required.`);
  for (const source of item.sources || []) {
    if (!source.label?.trim()) fail(`${where}: source without a label.`);
    try { if (new URL(source.url).protocol !== "https:") fail(`${where}: source URLs must use https.`); } catch { fail(`${where}: invalid source URL.`); }
  }
}
for (const sector of map.timeline.counted_sectors) if (!ID.test(sector)) fail(`timeline: invalid counted sector ${sector}.`);

if (errors.length) {
  console.error(`Fault Lines register: ${errors.length} problem(s)\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

// ------------------------------------------------------------ static blocks
const esc = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// A watch at its top level has no step up: its "next" says what moves it down,
// so it is shown without the "Next:" prefix.
const watchText = watch => {
  const top = watch.steps.length - 1;
  const level = `Level ${watch.level} of ${top}: ${esc(watch.level_label)}${watch.level_qualifier ? `, ${esc(watch.level_qualifier)}` : ""}.`;
  const change = watch.change_note ? ` ${esc(watch.change_note)}` : "";
  const next = watch.level === top ? ` ${esc(watch.next)}` : ` Next: ${esc(watch.next)}`;
  return level + change + next;
};
const label = (list, id) => list.find(entry => entry.id === id)?.label ?? id;
const edition = editions.find(e => e.number === map.current_edition);
const fmt = iso => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const blocks = {
  meta: `<span>Edition ${edition.number} · ${esc(fmt(edition.date))} · map updated ${esc(fmt(map.last_updated))}</span> <a href="..${esc(edition.pdf)}">Edition ${edition.number} deck (PDF, ${edition.pages} pages)</a> <a href="data/register.json">Data (JSON)</a>`,
  cases: [...cases].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).map(item =>
    `<tr><td class="mono">${esc(item.date_label)}</td><td><a href="?case=${esc(item.id)}">${esc(item.title)}</a></td><td>${esc(item.place)}</td><td>${esc(label(kinds, item.kind))}</td><td>${esc(item.themes.map(id => themes.find(t => t.id === id).number).join(", ") || "–")}</td><td>${esc(label(evidence, item.evidence))}</td></tr>`
  ).join(""),
  themes: `<ol class="themes-list">${themes.map(theme => `<li><strong>${theme.number} · ${esc(theme.label)}</strong> ${esc(theme.summary)} <a href="?theme=${esc(theme.id)}">Show on map</a>${theme.added_because ? `<span class="added">${esc(theme.added_because)}</span>` : ""}</li>`).join("")}</ol>`,
  watches: `<p>Levels set in edition ${edition.number}, ${esc(fmt(edition.date))}. A level moves only when its named next step is documented.</p><ul class="watches">${watches.map(watch => `<li><strong>${esc(watch.label)}</strong><span class="steps" aria-hidden="true">${watch.steps.map((_, i) => `<span class="${i < watch.level ? "on" : ""}${i === watch.level ? ` now${watch.level >= 3 ? " hot" : ""}` : ""}">${i}</span>`).join("")}</span><span>${watchText(watch)}</span></li>`).join("")}</ul>`,
  severity: `<ul>${severity.map(s => `<li><strong>${s.level}</strong> ${esc(s.label)}</li>`).join("")}</ul>`,
  evidence: `<ul>${evidence.map(e => `<li><span class="badge ${esc(e.id)}">${esc(e.label)}</span> ${esc(e.meaning)}</li>`).join("")}</ul>`
};

let html = await readFile(htmlPath, "utf8");
const original = html;
for (const [name, content] of Object.entries(blocks)) {
  const pattern = new RegExp(`(<!-- fault-lines:${name}:start -->)[\\s\\S]*?(<!-- fault-lines:${name}:end -->)`);
  if (!pattern.test(html)) { console.error(`index.html: missing fault-lines:${name} markers.`); process.exit(1); }
  html = html.replace(pattern, (_, start, end) => `${start}${content}${end}`);
}

// ------------------------------------------------------------ asset versions
// Each page links its own stylesheet and scripts with ?v=<content hash>, so a
// browser never pairs a new page with an app.css or app.js still in its cache.
// Line endings are normalised first, so Windows and Linux compute the same hash.
const faultLinesDir = path.join(root, "docs/fault-lines");
const pagePaths = ["index.html", "patterns/index.html", "crypto-emergency/index.html", "business-wallet/index.html"]
  .map(page => path.join(faultLinesDir, page));
const hashes = new Map();
const versionOf = async file => {
  if (!hashes.has(file)) hashes.set(file, createHash("sha256").update((await readFile(file, "utf8")).replace(/\r\n/g, "\n")).digest("hex").slice(0, 10));
  return hashes.get(file);
};
const ASSET = /(<(?:link|script)\b[^>]*?\b(?:href|src)=")([^"?#:]+\.(?:css|js))(?:\?v=[0-9a-f]+)?(")/g;
const versioned = async (page, text) => {
  const dir = path.dirname(page);
  let out = "", last = 0;
  for (const m of text.matchAll(ASSET)) {
    const file = path.resolve(dir, m[2]);
    if (!file.startsWith(faultLinesDir + path.sep) || !(await exists(file))) continue;
    out += text.slice(last, m.index) + m[1] + m[2] + "?v=" + (await versionOf(file)) + m[3];
    last = m.index + m[0].length;
  }
  return out + text.slice(last);
};
const pages = [];
for (const page of pagePaths) {
  if (!(await exists(page))) { console.error(`${path.relative(root, page)} is missing.`); process.exit(1); }
  const before = page === htmlPath ? original : await readFile(page, "utf8");
  pages.push({ page, before, after: await versioned(page, page === htmlPath ? html : before) });
}
const stale = pages.filter(p => p.after !== p.before).map(p => path.relative(root, p.page).split(path.sep).join("/"));
if (check) {
  if (stale.length) { console.error(`Stale: ${stale.join(", ")}. Run: node scripts/fault-lines.mjs`); process.exit(1); }
  console.log(`Fault Lines register valid: ${cases.length} entries, edition ${edition.number}; static page and asset versions are current.`);
} else {
  for (const p of pages) if (p.after !== p.before) await writeFile(p.page, p.after);
  console.log(`Fault Lines register valid: ${cases.length} entries. ${stale.length ? `Updated: ${stale.join(", ")}.` : "Nothing to update."}`);
}
