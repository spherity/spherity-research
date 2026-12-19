#!/usr/bin/env node
// Generates the static world basemap for the Reading the Fault Lines map.
//
// Input: a Natural Earth country TopoJSON file from the world-atlas package
// (ISC licence; the geometry is Natural Earth, public domain). It is not a
// project dependency, so fetch it once into a scratch directory:
//
//   npm pack world-atlas@2.0.2 && tar xzf world-atlas-2.0.2.tgz
//   node scripts/generate-fault-lines-basemap.mjs package/countries-50m.json
//
// Output: docs/fault-lines/world-basemap.svg in an equirectangular
// projection. docs/fault-lines/app.js uses the same
// constants (see PROJECTION) to place cases, so keep both in sync.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const PROJECTION = { width: 1000, west: -180, east: 180, north: 84, south: -58 };
const scale = PROJECTION.width / (PROJECTION.east - PROJECTION.west);
const height = Math.round((PROJECTION.north - PROJECTION.south) * scale * 10) / 10;

const project = ([lon, lat]) => [
  (lon - PROJECTION.west) * scale,
  (PROJECTION.north - Math.max(PROJECTION.south, Math.min(PROJECTION.north, lat))) * scale
];

const input = process.argv[2];
if (!input) {
  console.error("Usage: node scripts/generate-fault-lines-basemap.mjs <countries-50m.json>");
  process.exit(2);
}
const topology = JSON.parse(await readFile(path.resolve(input), "utf8"));
const { scale: [kx, ky], translate: [dx, dy] } = topology.transform;

// Decode delta-encoded, quantized arcs into longitude/latitude pairs.
const arcs = topology.arcs.map(arc => {
  let x = 0, y = 0;
  return arc.map(([ax, ay]) => { x += ax; y += ay; return [x * kx + dx, y * ky + dy]; });
});
const arcPoints = index => (index < 0 ? arcs[~index].slice().reverse() : arcs[index]);
const ringPoints = ring => ring.flatMap((index, n) => (n === 0 ? arcPoints(index) : arcPoints(index).slice(1)));

const fmt = value => (Math.round(value * 10) / 10).toString();
const ringPath = ring => {
  // Drop points closer than MIN_STEP map units to the last kept point. This
  // keeps coastlines legible at the 6x regional zoom without a 1 MB file.
  const MIN_STEP = 0.8;
  let last = null;
  const parts = [];
  for (const point of ringPoints(ring)) {
    const [px, py] = project(point);
    if (last && Math.hypot(px - last[0], py - last[1]) < MIN_STEP) continue;
    parts.push(`${fmt(px)},${fmt(py)}`);
    last = [px, py];
  }
  return parts.length > 3 ? `M${parts.join("L")}Z` : "";
};

const countries = topology.objects.countries.geometries
  .filter(geometry => geometry.properties?.name !== "Antarctica" && geometry.arcs)
  .map(geometry => {
    const polygons = geometry.type === "Polygon" ? [geometry.arcs] : geometry.arcs;
    const d = polygons.flatMap(polygon => polygon.map(ringPath)).join("");
    return d ? `<path d="${d}"/>` : "";
  })
  .filter(Boolean);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PROJECTION.width} ${height}" width="${PROJECTION.width}" height="${height}" role="img" aria-labelledby="t d">
<title id="t">World basemap</title>
<desc id="d">Country outlines in an equirectangular projection from ${PROJECTION.north}° north to ${-PROJECTION.south}° south. Made with Natural Earth (public domain) via world-atlas 2.0.2.</desc>
<g fill="#1b5a86" stroke="#3f7fac" stroke-width="0.3" stroke-linejoin="round">
${countries.join("\n")}
</g>
</svg>
`;

const output = path.resolve("docs/fault-lines/world-basemap.svg");
await writeFile(output, svg);
console.log(`Wrote ${output} (${countries.length} countries, ${(svg.length / 1024).toFixed(0)} KB, ${PROJECTION.width}×${height})`);
