// Refresh the local fallback copy of Frisco ISD's 2026–27 attendance zones.
// Usage: node scripts/refresh-frisco-snapshot.mjs
// The dashboard loads the live file first; docs/frisco-borders-2627.json is used only if that fails.
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const SOURCE = 'https://static.friscoisd.org/js/json/school.borders.2627.json';
const OUT = new URL('../docs/frisco-borders-2627.json', import.meta.url);
const TYPES = new Set(['Elementary', 'Middle School', 'High School']);

const res = await fetch(SOURCE, { headers: { Accept: 'application/json' } });
if (!res.ok) throw new Error(`Frisco ISD returned HTTP ${res.status}`);
const raw = Buffer.from(await res.arrayBuffer());
const data = JSON.parse(raw.toString('utf8'));

// Same rules as convertFriscoZones() in docs/index.html, so a bad download never replaces a good snapshot.
if (!Array.isArray(data) || data.length < 50) throw new Error(`Unexpected zone count: ${data?.length}`);
data.forEach((z, i) => {
  if (!z.name || !z.grades || !TYPES.has(z.type) || !Array.isArray(z.border) || !z.border.length) throw new Error(`Bad zone ${i}`);
  for (const poly of z.border) for (const ring of poly) {
    if (!Array.isArray(ring) || ring.length < 3) throw new Error(`Bad ring in zone ${i}`);
    for (const [lng, lat] of ring) if (!(lng > -98 && lng < -96 && lat > 32 && lat < 34)) throw new Error(`Coordinate out of range in zone ${i}`);
  }
});

const snapshot = {
  metadata: {
    district: 'FISD',
    schoolYear: '2026–27',
    source: 'Frisco ISD official zone finder',
    sourceUrl: SOURCE,
    retrievedAt: new Date().toISOString().slice(0, 10),
    sha256: createHash('sha256').update(raw).digest('hex'),
    features: data.length,
    note: 'Fallback copy. The dashboard loads the live file first and uses this snapshot only if the live file fails.'
  },
  data
};
writeFileSync(OUT, JSON.stringify(snapshot));
console.log(`Saved ${data.length} Frisco zones (${snapshot.metadata.retrievedAt}) to docs/frisco-borders-2627.json`);
