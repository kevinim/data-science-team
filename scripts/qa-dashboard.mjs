import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const directory = JSON.parse(readFileSync(new URL('../docs/district-schools-2026.json', import.meta.url), 'utf8'));
const ratings = JSON.parse(readFileSync(new URL('../docs/ratings2026.json', import.meta.url), 'utf8'));
const zips = JSON.parse(readFileSync(new URL('../docs/zips.geojson', import.meta.url), 'utf8'));
const plano = JSON.parse(readFileSync(new URL('../docs/plano-attendance-2025.geojson', import.meta.url), 'utf8'));
const legacySchools = JSON.parse(readFileSync(new URL('../docs/schools.json', import.meta.url), 'utf8'));

let tests = 0;
const check = (name, action) => { action(); tests++; console.log('PASS ' + name); };
const inline = Array.from(html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)).map(m => m[1]).filter(Boolean).join('\n');

check('inline JavaScript is valid', () => new Script(inline, {filename: 'docs/index.html'}));
check('all 6 districts are selectable', () => ['FISD','PISD','AISD','PROSPER','LISD','CFB'].forEach(d => assert.ok(html.includes('<option value="' + d + '">'), d)));
check('district filtering is actually wired', () => assert.ok(inline.includes("el('districtFilter').onchange=")));
check('2026-27 catalog year', () => assert.equal(directory.schoolYear, '2026–27'));
check('84 campuses, 53 LISD and 31 CFB', () => {
 assert.equal(directory.schools.length, 84);
 assert.equal(directory.schools.filter(s => s.district === 'LISD').length, 53);
 assert.equal(directory.schools.filter(s => s.district === 'CFB').length, 31);
});
check('no duplicated district campus names', () => {
 const names = directory.schools.map(s => s.district + '/' + s.name.toLowerCase());
 assert.equal(new Set(names).size, names.length);
});
check('no invented coordinates', () => assert.ok(directory.schools.every(s => !s.ll && !s.address)));
check('all 2026 CFB ratings valid', () => {
 assert.equal(directory.ratings.length, 31);
 assert.ok(directory.ratings.every(r => r.year === 2026 && Number.isInteger(r.score) && r.score >= 0 && r.score <= 100));
 assert.ok(directory.ratings.every(r => r.rating === (r.score >= 90 ? 'A' : r.score >= 80 ? 'B' : r.score >= 70 ? 'C' : r.score >= 60 ? 'D' : 'F')));
});
check('CFB scores reference official evidence', () => assert.ok(directory.ratings.every(r => r.official === directory.sources.CFBratings)));
check('every compared ZIP has a geometry', () => {
 assert.equal(zips.type, 'FeatureCollection');
 const zipSet = new Set(zips.features.map(f => String(f.properties?.ZCTA5CE20)));
 const compared = [...html.matchAll(/^\{z:'(\d{5})'/gm)].map(m => m[1]);
 for (const zip of ['75093','75024','75025','75035','75034','75036','75033','75013','75002','75078','75056','75010']) assert.ok(compared.includes(zip),zip);
 assert.deepEqual([...zipSet].sort(), [...compared].sort()); // the page refuses to draw any ZIP when these differ
});
check('existing A-only ratings are valid', () => assert.ok(ratings.data.every(r => r.year === 2026 && r.rating === 'A' && r.score >= 90)));
check('boundary status disclaimers', () => ['공식 SchoolFinder 서비스와 동일','2026–27 공식 연도 표기 없음','2019/2023 과거 도형','GIS 미검증'].forEach(x => assert.ok(html.includes(x), x)));
check('Plano official 2025-26 source clearly marked historical', () => {
 assert.equal(plano.type,'FeatureCollection');
 assert.equal(plano.metadata.sourceYear,'2025–26');
 assert.equal(plano.metadata.validForCurrent2026_27,false);
 assert.ok(inline.includes("./plano-attendance-2025.geojson"));
 assert.ok(!inline.includes("./plano-attendance-2019.geojson"));
 assert.ok(plano.features.every(f => f.properties.current === false && f.properties.sourceVintage === '2025–26' && f.properties.sourceDistrict === 'PISD'));
});
check('64 complete Plano attendance polygons by level', () => {
 assert.equal(plano.features.length,64);
 for (const [level,count] of Object.entries({elementary:44,middle:11,high:6,senior:3})) assert.equal(plano.features.filter(f => f.properties.gradeLevel===level).length,count);
 assert.ok(plano.features.every(f => ['Polygon','MultiPolygon'].includes(f.geometry.type)));
});
check('Plano polygon coordinates valid WGS84 in study area', () => {
 let vertices=0;
 function walk(c){if(typeof c[0]==='number'){const [lng,lat]=c;assert.ok(lng>-97.5&&lng< -96.3&&lat>32.6&&lat<33.5);vertices++;return;}c.forEach(walk);}
 plano.features.forEach(f=>walk(f.geometry.coordinates));
 assert.ok(vertices>30000);
});
check('official Plano polygon names match campus directory', () => {
 const key=s=>String(s||'').toLowerCase().replace(/\b(dr|doctor|elementary|middle|senior|sr|high|school|campus)\b/g,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
 const campuses=legacySchools.schools.filter(s=>s.district==='PISD');
 const matches=campuses.filter(s=>plano.features.some(f=>(s.type==='high'?['senior','high']:s.type==='middle'?['middle']:['elementary']).includes(f.properties.gradeLevel)&&key(f.properties.school)===key(s.name)));
 assert.equal(matches.length,61);
});
check('Lewisville source-year mismatch is visible', () => assert.ok(html.includes('고등 경계 2025–26 / 초·중등 연도 미검증')));
check('compact map', () => assert.ok(html.includes('#map{height:420px;max-height:62vh}')));
check('new school directory is loaded', () => assert.ok(inline.includes('.then(loadDistrictCatalogs)')));
check('HTML IDs have no duplicates', () => {
 const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(x => x[1]);
 assert.equal(new Set(ids).size, ids.length);
});
// --- Home address lookup -------------------------------------------------
const geoSandbox = {};
new Script(readFileSync(new URL('../docs/geo-utils.js', import.meta.url), 'utf8'), {filename: 'docs/geo-utils.js'}).runInNewContext(geoSandbox);
const G = geoSandbox.GeoUtils;
check('geo-utils loads before the inline script', () => assert.ok(html.indexOf('src="./geo-utils.js"') > -1 && html.indexOf('src="./geo-utils.js"') < html.indexOf("'use strict';")));
check('address lookup UI is present and wired', () => {
 for (const id of ['addrForm','homeAddress','homeAddressBtn','homeAddressClear','addrResult']) assert.ok(html.includes('id="' + id + '"'), id);
 assert.ok(inline.includes("el('addrForm').onsubmit=lookupHomeAddress"));
 assert.ok(inline.includes("el('homeAddressClear').onclick=clearHomeAddress"));
});
check('point-in-polygon handles holes', () => {
 const square = [[0,0],[10,0],[10,10],[0,10],[0,0]], hole = [[4,4],[6,4],[6,6],[4,6],[4,4]];
 const poly = {type:'Polygon', coordinates:[square, hole]};
 assert.equal(G.geometryContains(poly, [2, 2]), true);   // [lat,lng]
 assert.equal(G.geometryContains(poly, [5, 5]), false);  // inside the hole
 assert.equal(G.geometryContains(poly, [12, 5]), false);
 assert.equal(G.geometryContains({type:'MultiPolygon', coordinates:[[square]]}, [5, 5]), true);
});
check('a West Plano point resolves to exactly ZIP 75093', () => {
 const hits = zips.features.filter(f => G.geometryContains(f.geometry, [33.019, -96.815])).map(f => String(f.properties.ZCTA5CE20));
 assert.deepEqual(hits, ['75093']);
});
check('Plano campuses fall inside their own 2025–26 zone (>=95%)', () => {
 const key=s=>String(s||'').toLowerCase().replace(/\b(dr|doctor|elementary|middle|senior|sr|high|school|campus)\b/g,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
 const campuses = legacySchools.schools.filter(s => s.district === 'PISD' && Array.isArray(s.ll));
 const own = campuses.filter(s => plano.features.some(f => (s.type==='high'?['high','senior']:[s.type]).includes(f.properties.gradeLevel) && key(f.properties.school) === key(s.name) && G.geometryContains(f.geometry, s.ll)));
 assert.ok(own.length / campuses.length >= 0.95, own.length + '/' + campuses.length);
});
check('study-area bounds reject far-away geocodes', () => {
 assert.equal(G.inStudyArea([33.019, -96.815]), true);
 assert.equal(G.inStudyArea([40.95, -73.96]), false);  // NJ
 assert.equal(G.inStudyArea(['x', 1]), false);
});
check('catalog loader no longer hard-fails on exact counts', () => {
 assert.ok(!inline.includes("valid.length!==84"));
 assert.ok(!inline.includes("verified.length!==31"));
});
check('route overlay ignores stale responses', () => assert.ok(inline.includes('if(seq!==routeSeq)return')));

// --- Frisco 2026–27 local snapshot -------------------------------------------
const frisco = JSON.parse(readFileSync(new URL('../docs/frisco-borders-2627.json', import.meta.url), 'utf8'));
check('Frisco snapshot carries provenance metadata', () => {
 assert.equal(frisco.metadata.schoolYear, '2026–27');
 assert.equal(frisco.metadata.sourceUrl, 'https://static.friscoisd.org/js/json/school.borders.2627.json');
 assert.match(frisco.metadata.retrievedAt, /^\d{4}-\d{2}-\d{2}$/);
 assert.match(frisco.metadata.sha256, /^[0-9a-f]{64}$/);
 assert.equal(frisco.metadata.features, frisco.data.length);
});
check('Frisco snapshot passes the dashboard converter', () => {
 const src = inline.match(/function zoneNameKey[\s\S]*?\n\}\nfunction convertFriscoZones[\s\S]*?\n\}\n/);
 assert.ok(src, 'convertFriscoZones not found');
 const ctx = {};
 new Script(src[0] + 'this.out = convertFriscoZones(DATA);').runInNewContext(Object.assign(ctx, {DATA: frisco.data}));
 assert.equal(ctx.out.length, frisco.data.length);
 for (const [lvl, min] of Object.entries({elementary: 40, middle: 15, high: 10})) assert.ok(ctx.out.filter(f => f.properties.gradeLevel === lvl).length >= min, lvl);
});
check('Frisco loader falls back to the local snapshot', () => {
 assert.ok(inline.includes("fallback:'./frisco-borders-2627.json'"));
 assert.ok(inline.includes('로컬 스냅샷'));
});
check('Plano is labelled as an official-finder match, never as current', () => {
 assert.equal(plano.metadata.liveServiceCheck.result, 'identical');
 assert.match(plano.metadata.liveServiceCheck.checkedOn, /^\d{4}-\d{2}-\d{2}$/);
 assert.ok(inline.includes("ZONE_STATUS={FISD:'current',PISD:'official',AISD:'ref'}"));
 assert.ok(inline.includes('공식 검색기 동일'));
 assert.ok(!/PISD:'current'/.test(inline));
});
// --- Self-hosted Leaflet and retired copies -----------------------------------
check('Leaflet JS is self-hosted and matches its pinned SRI hash', () => {
 assert.ok(!html.includes('unpkg.com'), 'no CDN script');
 const tag = html.match(/<script src="\.\/vendor\/leaflet-1\.9\.4\.js" integrity="sha256-([^"]+)">/);
 assert.ok(tag, 'local Leaflet script tag');
 const digest = createHash('sha256').update(readFileSync(new URL('../docs/vendor/leaflet-1.9.4.js', import.meta.url))).digest('base64');
 assert.equal(digest, tag[1]);
});
check('retired reviewed.html only redirects to the dashboard', () => {
 const old = readFileSync(new URL('../docs/reviewed.html', import.meta.url), 'utf8');
 assert.ok(old.includes('http-equiv="refresh"') && old.includes('url=./'));
 assert.ok(!old.includes('<script'));
});
// --- Official TEA 2026 scores ---------------------------------------------------
const teaFile = JSON.parse(readFileSync(new URL('../docs/tea-2026-campus-ratings.json', import.meta.url), 'utf8'));
check('TEA 2026 file covers all six districts with provenance', () => {
 assert.equal(teaFile.metadata.year, 2026);
 assert.match(teaFile.metadata.sha256, /^[0-9a-f]{64}$/);
 assert.ok(teaFile.metadata.sourceUrl.startsWith('https://tea.texas.gov/'));
 for (const d of ['FISD','PISD','AISD','PROSPER','LISD','CFB']) assert.ok(teaFile.campuses.filter(c => c.district === d).length >= 20, d);
 assert.ok(teaFile.campuses.every(c => /^\d{9}$/.test(c.id) && (c.score === null ? c.rating === 'Not Rated' : Number.isInteger(c.score) && c.score >= 0 && c.score <= 100)));
 assert.ok(teaFile.campuses.every(c => c.score === null || c.rating === (c.score >= 90 ? 'A' : c.score >= 80 ? 'B' : c.score >= 70 ? 'C' : c.score >= 60 ? 'D' : 'F')));
});
check('every DFWChild A-list score agrees with TEA by campus id', () => {
 const byId = new Map(teaFile.campuses.map(c => [c.id, c]));
 for (const r of ratings.data) {
  const id = r.official.match(/id=(\d{9})/)?.[1];
  assert.ok(byId.has(id), r.name);
  assert.equal(byId.get(id).score, r.score, r.name);
 }
});
check('Plano West Senior High gets its official TEA score', () => {
 const pw = teaFile.campuses.find(c => c.id === '043910010');
 assert.equal(pw.name, 'PLANO WEST SENIOR H S');
 assert.equal(pw.rating, 'B');
 assert.equal(pw.score, 88);
});
check('TEA scores load ahead of the A-list and CFB fallback', () => {
 assert.ok(inline.includes('state.ratings=[...tea,...aList]'));
 assert.ok(inline.includes('if(!state.teaLoaded)state.ratings.push(...verified)'));
 assert.ok(!inline.includes('A_ONLY_DISTRICTS'));
});
check('Frisco Bright zone school maps to TEA Bright Academy', () => {
 const bright = teaFile.campuses.find(c => c.id === '043905108');
 assert.ok(bright.aliases.includes('Bright Elementary'));
 const zone = frisco.data.find(z => z.name === 'Bright Elementary');
 assert.ok(zone.address.startsWith('7600 Woodstream Dr'));
});

// --- Allen scores and the complete school list ------------------------------------
const allen = JSON.parse(readFileSync(new URL('../docs/allen-attendance-historical.geojson', import.meta.url), 'utf8'));
const app = {}; // the page's own functions, without a DOM
{
 const take = name => { const m = inline.match(new RegExp('^function ' + name + '\\([\\s\\S]*?(?=^(?:async )?function |^// |^window\\.)', 'm')); assert.ok(m, name); return m[0]; };
 const src = ['canonical','scoreRecord','score','zoneNameKey','schoolForZone','addSchool','teaDisplayName','addMissingTeaSchools','mergeSameCampuses','applyCampusLocations'].map(take).join('\n');
 const rows = teaFile.campuses.flatMap(c => [c.name, ...c.aliases].map(name => ({id:c.id, campus:c.name, type:c.type, grades:c.grades, name, district:c.district, score:c.score})));
 const schools = ratings.data.filter(r => ['AISD','PROSPER'].includes(r.district)).map(r => ({name:r.name, district:r.district, type:/elementary/i.test(r.name) ? 'elementary' : /middle/i.test(r.name) ? 'middle' : 'high'}));
 Object.assign(app, {state:{ratings:rows, schools}, GeoUtils:G, drawSchools(){}, drawList(){}});
 new Script(src + '\naddMissingTeaSchools();').runInNewContext(app);
}
check('every Allen zone school gets its TEA score and opens its own campus', () => {
 const names = new Set(allen.features.map(f => f.properties.school + '|' + f.properties.gradeLevel));
 assert.equal(names.size, 20);
 for (const n of names) {
  const [school, level] = n.split('|'), zone = {district:'AISD', level, school};
  const want = app.score(school, 'AISD'), hit = app.schoolForZone(zone);
  assert.ok(Number.isInteger(want), school + ' has no score');
  assert.ok(hit, school + ' has no list entry');
  assert.equal(app.score(hit.name, 'AISD'), want, school);
 }
 assert.equal(app.score('Story Elementary School', 'AISD'), 70);
});
check('Allen and Prosper elementaries are listed whatever their grade', () => {
 for (const d of ['AISD','PROSPER']) {
  const ids = app.state.schools.filter(s => s.district === d && s.type === 'elementary').map(s => app.scoreRecord(s.name, d)?.id);
  const want = teaFile.campuses.filter(c => c.district === d && c.type === 'Elementary' && c.grades !== 'EE - PK').map(c => c.id);
  assert.equal(new Set(ids).size, ids.length, d + ' duplicate');
  for (const id of want) assert.ok(ids.includes(id), d + ' ' + id);
  assert.ok(!app.state.schools.some(s => s.source === 'TEA 2026' && /early childhood/i.test(s.name)), d + ' preschool listed as elementary');
 }
});
check('school list and map markers are not cut off', () => assert.ok(!/items\.slice\(/.test(inline)));
const nces = JSON.parse(readFileSync(new URL('../docs/nces-campus-locations.json', import.meta.url), 'utf8'));
check('one TEA campus is listed once', () => {
 app.state.schools = [
  {name:'Curtis Middle School', type:'middle', district:'AISD'},
  {name:'Walter & Lois Curtis Middle School', type:'middle', district:'AISD', address:'A'},
  {name:'VANDERVENTER MIDDLE SCHOOL', type:'middle', district:'FISD', ll:[33.128364,-96.752211]},
  {name:'Vandeventer Middle School', type:'middle', district:'FISD'}];
 app.mergeSameCampuses();
 assert.deepEqual(Array.from(app.state.schools, s => s.name), ['Walter & Lois Curtis Middle School','Vandeventer Middle School']);
 assert.deepEqual(Array.from(app.state.schools[1].ll), [33.128364,-96.752211]);
});
check('NCES positions are sourced, in area, and never replace an existing one', () => {
 assert.ok(nces.metadata.sourceUrl.startsWith('https://nces.ed.gov/'));
 const ids = new Set(teaFile.campuses.map(c => c.id));
 assert.equal(new Set(nces.schools.map(s => s.id)).size, nces.schools.length);
 for (const s of nces.schools) assert.ok(ids.has(s.id) && /^48\d{10}$/.test(s.nces) && s.ll[0] > 32.8 && s.ll[0] < 33.4 && s.ll[1] > -97.2 && s.ll[1] < -96.5, s.name);
 app.state.schools = [{name:'Boyd Elementary', type:'elementary', district:'AISD'}, {name:'Story Elementary School', type:'elementary', district:'AISD', ll:[1,2]}];
 app.applyCampusLocations(nces.schools);
 assert.ok(app.state.schools[0].ll[0] > 33 && app.state.schools[0].address);
 assert.deepEqual(app.state.schools[1].ll, [1,2]);
});

console.log('Dashboard QA: ' + tests + ' checks passed.');
