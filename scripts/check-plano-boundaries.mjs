// Compare docs/plano-attendance-2025.geojson with Plano ISD's live SchoolFinder service.
// Usage: node scripts/check-plano-boundaries.mjs
// Exit 0 = identical. Exit 1 = the district changed something: review before keeping the "공식 검색기 동일" label.
import { readFileSync } from 'node:fs';

const BASE = 'https://services4.arcgis.com/uBV8NRVfoRJv7qWn/arcgis/rest/services/Plano_ISD_School_Districts/FeatureServer';
const LEVELS = { 'Senior High': 'senior', 'High': 'high', 'Middle': 'middle', 'Elementary': 'elementary' };
const local = JSON.parse(readFileSync(new URL('../docs/plano-attendance-2025.geojson', import.meta.url), 'utf8'));

const key = s => String(s || '').toLowerCase().replace(/\b(elementary|middle|senior|high|school)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const vertices = c => typeof c[0] === 'number' ? 1 : c.reduce((n, x) => n + vertices(x), 0);
const getJson = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`); return r.json(); };

const problems = [];
const service = await getJson(`${BASE}?f=json`);
const live = new Map();
for (const layer of service.layers || []) {
  const m = layer.name.match(/^(Senior High|High|Middle|Elementary) (\d{4})$/);
  if (!m) { problems.push(`Unexpected layer name: "${layer.name}"`); continue; }
  if (m[2] !== '2526') problems.push(`Layer "${layer.name}" is no longer 2526 — the district may have published new boundaries.`);
  const info = await getJson(`${BASE}/${layer.id}?f=json`);
  const edited = info.editingInfo?.dataLastEditDate ? new Date(info.editingInfo.dataLastEditDate).toISOString().slice(0, 10) : 'unknown';
  console.log(`${layer.name}: data last edited ${edited}`);
  const fc = await getJson(`${BASE}/${layer.id}/query?where=1%3D1&outFields=*&outSR=4326&f=geojson`);
  for (const f of fc.features) {
    const name = Object.entries(f.properties).find(([k]) => /\d{4}$/.test(k))?.[1];
    live.set(LEVELS[m[1]] + '|' + key(name), vertices(f.geometry.coordinates));
  }
}

const mine = new Map(local.features.map(f => [f.properties.gradeLevel + '|' + key(f.properties.school), vertices(f.geometry.coordinates)]));
for (const k of live.keys()) if (!mine.has(k)) problems.push(`New zone on the live service: ${k}`);
for (const k of mine.keys()) if (!live.has(k)) problems.push(`Zone missing from the live service: ${k}`);
for (const [k, n] of mine) if (live.has(k) && live.get(k) !== n) problems.push(`Geometry changed: ${k} (${n} → ${live.get(k)} vertices)`);

if (problems.length) {
  console.error('\nPlano boundaries differ from the live service:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log(`\nIdentical: ${mine.size} zones match the live Plano ISD SchoolFinder service.`);
