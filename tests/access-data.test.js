/**
 * The release of the streets and the people: every file and part is the listed one, the pattern of every cell follows from its
 * own shares and the limits of the release, old towns are grids and estates are not, areas and cities add up, and the page's
 * reader gives what the calculation gave for 160 places picked at random. The documents say what the data says. Skipped in a
 * copy without data/access/.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {join} from 'node:path';
import {h3, plain, readBytes, readJSON, readText, ROOT, sha256} from './helpers.js';
import {hexOf, parentId, readRac, splitOf} from '../js/cells.js';
import {between, KINDS, LEAST_PEOPLE, linesNear, openPeople, openPeopleOverview, openRoutes, readSite} from '../js/catchment.js';
import {cityCounts, FIRST_CITIES, leading, MOST, openStreets, openStreetsOverview, patternShare, regionsOf, streetKm} from '../js/streets.js';
import {limitsText, PATTERN_PLACES} from '../js/panel.js';
import {patternOf, PATTERNS, PARTS} from '../js/kinds.js';
import {pct} from '../js/format.js';

const has = path => existsSync(join(ROOT, path)), here = has('data/access/index.json');
const needs = (...paths) => ({skip: [here ? '' : 'data/access/', ...paths.filter(p => !has(p))].filter(Boolean).map(p => `no ${p} in this copy`).join(' · ') || false});
const DIR = 'data/access/', index = here ? readJSON(`${DIR}index.json`) : null, areas = here ? readJSON(`${DIR}areas.json`) : null, units = here ? readJSON(`${DIR}units.json`) : null;
const bytes = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), num = v => v.toLocaleString('en-US'), sum = list => list.reduce((s, v) => s + v, 0);
/** The tables of one part of a file. */
async function part(name, i) { const file = readBytes(DIR + name), {parts} = index.files[name], from = sum(parts.slice(0, i).map(p => p.bytes)); return readRac(bytes(gunzipSync(file.subarray(from, from + parts[i].bytes)))); }
const opened = new Map(), streetsAt = new Map();
async function open(code) { if (!opened.has(code)) { const people = openPeople(await part(`${code}.bin`, 1)); opened.set(code, {people, routes: openRoutes(await part(`${code}.bin`, 2), people)}); } return opened.get(code); }
async function streetsOf(code) { if (!streetsAt.has(code)) streetsAt.set(code, openStreets(await part(`${code}.bin`, 0))); return streetsAt.get(code); }
async function patternAt([lng, lat], code) { const s = await streetsOf(code), row = s.find(splitOf(h3().latLngToCell(lat, lng, 9))); return row < 0 ? '' : patternOf(s.kindAt(row))?.code || ''; }

test('every file is listed with its size and SHA-256; a province file is its three parts, the streets first and small', needs(), () => {
  assert.deepEqual(readdirSync(join(ROOT, DIR)).filter(n => n !== 'index.json').sort(), Object.keys(index.files).sort());
  let first = 0;
  for (const [name, entry] of Object.entries(index.files)) {
    const file = readBytes(DIR + name);
    assert.deepEqual([file.length, sha256(file)], [entry.bytes, entry.sha256], name);
    if (!entry.parts) continue;
    assert.equal(entry.parts.length, name === 'TH.bin' ? 2 : 3, name);
    let at = 0;
    for (const p of entry.parts) { assert.equal(sha256(file.subarray(at, at + p.bytes)), p.sha256, name); at += p.bytes; }
    assert.equal(at, file.length, name);
    first = Math.max(first, entry.parts[0].bytes);
  }
  assert.equal(Object.keys(index.files).filter(n => /^[A-Z]{3}\.bin$/.test(n)).length, 77);
  assert.ok(first < 6e5, `the streets of the largest province: ${first} bytes`);
  assert.ok(Math.max(...Object.values(index.files).map(f => f.bytes)) < 25e6);
});

test('the release names its sources, their dates and their licence, the same roads as the road release, and nothing private', needs(), () => {
  assert.match(index.source.join(' '), /OpenStreetMap contributors \(ODbL 1\.0\).*Resident \(ODbL 1\.0\)/);
  assert.equal(index.asOf.roads, readJSON('data/index.json').asOf);
  assert.match(index.asOf.people, /^\d{4}-\d{2}$/);
  assert.match(index.inputs.cities.commit, /^[0-9a-f]{40}$/);
  assert.equal(index.least, LEAST_PEOPLE);
  assert.deepEqual(index.lines, [...KINDS]);
  assert.deepEqual([index.streets.kinds, index.streets.shares], [['', ...PATTERNS.map(k => k.code)], PARTS.map(p => p[0])]);
  for (const [k, v] of Object.entries(readJSON('pipeline/streets.json'))) if (k in index.streets.limits) assert.equal(index.streets.limits[k], v, k);
  assert.match(limitsText(index.streets.limits), /เป็นตาราง/, 'the page can print the limits from the release');
  for (const name of ['index.json', 'areas.json']) assert.doesNotMatch(readText(DIR + name), /google\.com|\/Users\/|\/home\/|file:\/\//, name);
});

test('the pattern of every cell follows from its own shares and the limits of the release', needs(), async () => {
  const {majorityPct: most, gridMinBlocks, fewMetres} = index.streets.limits, wrong = {}, count = Array(7).fill(0), no = what => { wrong[what] = (wrong[what] || 0) + 1; };
  let few = 0, long = 0;
  for (const code of Object.keys(index.provinces)) {
    const s = await streetsOf(code), c = s.cells;
    assert.equal(s.release, index.release);
    for (let r = 0; r < s.n; r++) {
      const kind = c.kind[r] & 7, all = c.small[r] + c.large[r] + c.wide[r] + c.stub[r] + c.group[r], longer = c.large[r] + c.wide[r], ends = c.stub[r] + c.group[r];
      count[kind]++;
      if (kind > 6 || (kind === 0 && !(c.kind[r] & 8))) no('kind'); // without any street around, the cell itself has none
      if (all !== 0 && all !== 100) no('shares');
      if (!all || !kind) continue;
      if (kind === 6) { few++; long += c.length[r] * 100 > fewMetres + 50; continue; }
      if (c.length[r] * 100 < fewMetres / 7 - 50) no('length'); // at least one of the seven cells is land
      if (kind !== (c.small[r] + longer >= most ? (c.small[r] >= longer && c.blocks[r] >= gridMinBlocks ? 1 : 2) : ends >= most ? (c.group[r] > c.stub[r] ? 5 : 4) : 3)) no(PATTERNS[kind - 1].code);
    }
  }
  assert.ok(long < few / 1000, `${long} of ${few} cells with few roads hold more street than the limit: they have fewer junctions than it asks for`);
  assert.deepEqual(wrong, {});
  if (has('receipts/access.json')) assert.equal(sum(count), readJSON('receipts/access.json').streets.cells);
  if (has('receipts/access.json')) assert.deepEqual(Object.fromEntries(PATTERNS.map(k => [k.code, count[k.id]])), Object.fromEntries(PATTERNS.map(k => [k.code, readJSON('receipts/access.json').streets.cellsByKind[k.code]])));
});

test('what the page says of the limits is what the release used', needs(), () => {
  const {majorityPct, fewMetres} = index.streets.limits, html = readText('index.html'), said = [...html.matchAll(/ถ้าถนนตั้งแต่ (\d+)% ทะลุออกไปได้|ถ้าตั้งแต่ (\d+)% เป็นทางตัน/g)].map(m => +(m[1] || m[2]));
  assert.deepEqual(said, [majorityPct, majorityPct]); assert.equal(MOST, majorityPct, 'a place and a city mean the same by most');
  const [, , mixed, , , few] = PATTERNS; assert.match(mixed.th + mixed.read(), new RegExp(`ไม่มีฝั่งไหนถึง ${majorityPct}%`));
  const spacing = +few.read().match(/ห่างกันเกิน (\d+) ม\./)[1]; // a road at that distance both ways, over the area of the seven cells, from the south of the country to the north
  for (const [lat, lng] of [[6.5, 101.3], [13.75, 100.5], [20, 100]]) { const area = 7 * h3().cellArea(h3().latLngToCell(lat, lng, 9), 'km2'), metres = (2 * 1000 * 1000 / spacing) * area; assert.ok(Math.abs(metres / fewMetres - 1) < 0.1, `${lat} ${area} ${metres}`); }
});

test('old towns, Suan Luang to Sam Yan and the markets of Roi Et are grids, whatever main road runs through; estates and orchards are not', needs(), async () => {
  const GRID = [['Rattanakosin', 'BKK', 100.5005, 13.752], ['Yaowarat', 'BKK', 100.5085, 13.7405], ['Suan Luang Square', 'BKK', 100.5245, 13.7405], ['Banthat Thong', 'BKK', 100.523, 13.744], ['Sam Yan', 'BKK', 100.529, 13.733], ['Nong Khaen market, Roi Et', 'RET', 103.649082, 16.051095], ['Thung Charoen market, Roi Et', 'RET', 103.655662, 16.058838],
    ['Chiang Mai, inside the moat', 'CMI', 98.9853, 18.7883], ['Nan', 'NAN', 100.771, 18.776], ['Phrae', 'PRE', 100.14, 18.144], ['Lamphun', 'LPN', 99.008, 18.577], ['Phuket old town', 'PKT', 98.388, 7.885], ['Songkhla old town', 'SKA', 100.592, 7.199], ['Nakhon Si Thammarat', 'NST', 99.963, 8.432], ['Udon Thani', 'UDN', 102.787, 17.406], ['Yala', 'YLA', 101.283, 6.542]];
  for (const [name, code, lng, lat] of GRID) assert.equal(await patternAt([lng, lat], code), 'grid', name);
  assert.equal(await patternAt([100.67, 13.99], 'PTE'), 'gated', 'Rangsit Khlong Sam');
  assert.equal(await patternAt([100.565, 13.69], 'SPK'), 'few', 'Bang Kachao');
});

test('the places the page offers to see are what it says they are', needs(), async () => {
  const code = {gated: 'PTE', few: 'SPK'};
  for (const [pattern, [point]] of Object.entries(PATTERN_PLACES)) assert.equal(await patternAt(point, code[pattern] || 'BKK'), pattern, pattern);
});

test('street length adds up: subdistricts to provinces, districts of Bangkok to Bangkok, provinces to the country', needs(), () => {
  const subs = Object.entries(units.subdistricts), add = list => list.reduce((s, a) => a.streets.k.map((v, i) => s[i] + v), Array(6).fill(0)), near = (a, b, slack, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= slack, `${what}: ${a} · ${b}`));
  for (const p of areas.provinces) { const mine = subs.filter(([at]) => at.startsWith(p.code)).map(x => x[1]).filter(a => a.streets); const part = sum(add(mine)) / sum(p.streets.k); assert.ok(part > 0.985 && part < 1.001, `${p.code} ${part}`); } // on the border a cell can have its centre outside every subdistrict
  near(add(areas.provinces), areas.national.streets.k, 77, 'the country');
  near(add(areas.cities.filter(c => c.kind === 'khet')), areas.cities.find(c => c.id === 'BKK').streets.k, 50, 'Bangkok');
  for (const a of [areas.national, ...areas.provinces, ...areas.cities]) assert.ok(Math.abs(sum(a.streets.k) - sum(a.streets.p) - a.streets.d) <= 8, 'the pattern lengths are the five parts and the divided roads');
});

test('every city of the country once: 30 city and 195 town municipalities, Pattaya, Bangkok and its 50 districts, each with a name in both languages', needs(), () => {
  const kinds = areas.cities.reduce((s, c) => ({...s, [c.kind]: (s[c.kind] || 0) + 1}), {});
  assert.deepEqual(kinds, {town: 195, city: 30, special: 1, capital: 1, khet: 50});
  assert.equal(new Set(areas.cities.map(c => c.id)).size, 277);
  for (const c of areas.cities) {
    assert.ok(sum(c.streets.k) > 0 && c.rose.length === 18 && c.cells <= c.all, c.id);
    if (['khet', 'capital'].includes(c.kind)) continue; // named by the family's outlines
    assert.ok(c.full.endsWith(c.name) && c.name && /^[A-Z][A-Za-z .'()–-]+$/.test(c.en), `${c.id} ${c.name} ${c.en}`);
    assert.ok(c.box[0] < c.at[0] && c.at[0] < c.box[2] && c.box[1] < c.at[1] && c.at[1] < c.box[3], c.id);
  }
  assert.ok(FIRST_CITIES.every(id => areas.cities.some(c => c.id === id)));
});

test('cities differ as their maps do: old planned towns lead with the grid, Bangkok and its ring with one way in', needs(), () => {
  const of = id => areas.cities.find(c => c.id === id), lead = id => leading(of(id).streets).code;
  for (const id of ['CMI/M/03500102', 'UDN/M/03410102', 'RET/M/04450102', 'NAN/M/04550102', 'SKA/M/03901101']) assert.equal(lead(id), 'grid', id);
  for (const id of ['BKK', 'NBI/M/03120102']) assert.equal(lead(id), 'gated', id);
  assert.equal(lead('BKK/D/1001'), 'grid', 'Phra Nakhon');
});

test('in every province: who can drive in is part of who lives there, farther reaches more, two sides together no fewer than one', needs(), async () => {
  let places = 0, sides = 0;
  for (const code of Object.keys(index.provinces)) {
    const {people, routes} = await open(code), {all3, in3} = people.places, j = routes.jobs, wrong = {};
    const no = what => { wrong[what] = (wrong[what] || 0) + 1; };
    for (let i = 0; i < people.n; i++) {
      if (in3[i] > all3[i] || j.in3[i] !== in3[i]) no('in3');
      if (j.near3[i] < j.in3[i] || j.near3[i] > all3[i]) no('near3');
      if (j.out3[i] > all3[i] || j.in1[i] > j.all1[i] || j.in5[i] > j.all5[i] || all3[i] > j.all5[i] + 1 || j.in3[i] > j.in5[i] + 1) no('rings');
      if (j.part0[i] + j.part1[i] + j.part2[i] + j.part3[i] + j.part4[i] > 103) no('roads');
      if (Math.abs(j.sx[i]) > 120 || Math.abs(j.sy[i]) > 120) no('entry');
      const s = routes.sidesOf(i);
      if (s) { sides++; if (s.own && j.in3[i] + 1 < Math.max(j.in3[s.a], j.in3[s.b])) no('sides'); }
    }
    assert.deepEqual(wrong, {}, code);
    places += people.n;
  }
  assert.ok(places > 1.3e6 && sides > 6e4, `${places} places, ${sides} divided`);
});

test('the page reads 160 places picked at random as the calculation has them: streets, all, reached, going out, six directions, roads', needs('receipts/access.json'), async () => {
  const lib = h3(), qa = readJSON('receipts/access.json'), tenths = (site, keep = () => true) => { const out = Array(6).fill(0); for (const c of site.cells) if (keep(c)) out[c.side < 0 ? 0 : c.side] += Math.round(c.people * 10); return out; };
  assert.equal(qa.samples.length, 160);
  for (const s of qa.samples) {
    const file = await open(s.province), site = readSite({h3: lib, ...file}, {cell: s.cell}), leaving = readSite({h3: lib, ...file}, {cell: s.cell, out: true});
    assert.deepEqual([site.all, site.got, site.in3, site.near3, leaving.got], [s.all3, s.in3, s.in3, s.near3, s.out3], s.cell);
    assert.deepEqual([tenths(site), tenths(site, c => c.reached), tenths(leaving, c => c.reached)], [s.all, s.in, s.out], s.cell);
    assert.deepEqual([site.roads.list.map(r => [r.name[0], r.from, r.share]), site.start], [s.roads, s.start], s.cell);
    assert.deepEqual(site.both && {road: site.both.road[0], own: site.both.own, in3: [site.both.a.in3, site.both.b.in3]}, s.divided, s.cell);
    assert.equal(between(site, linesNear(file.routes, file.people, site)).length, 6);
  }
  for (const s of qa.streets.samples) {
    const file = await streetsOf(s.province), x = file.read(file.find(splitOf(s.cell)));
    assert.deepEqual([x.kind, x.own, x.parts, x.blocks, x.loop, x.square, x.ways, Math.round(x.km * 10)], [s.kind, s.own, PARTS.map(([id]) => s[id]), s.blocks, s.loop_m, s.square, s.ways, s.length], s.cell);
  }
});

test('areas: places add up to provinces and the country, middle values keep their order, a small area has none', needs(), () => {
  const add = list => list.reduce((s, a) => [s[0] + a.n, s[1] + a.m], [0, 0]), subs = Object.entries(units.subdistricts), of = (list, code) => list.filter(([at]) => at.startsWith(code)).map(x => x[1]);
  assert.deepEqual([areas.provinces.length, Object.keys(units.districts).length, subs.length], [77, 928, 7436]);
  let outside = 0;
  for (const p of areas.provinces) {
    const inside = add(of(subs, p.code));
    assert.deepEqual(add(of(Object.entries(units.districts), p.code)), inside, p.code);
    assert.ok(inside[0] <= p.n && inside[1] <= p.m, p.code);
    outside += p.n - inside[0];
  }
  if (has('receipts/access.json')) assert.equal(outside, readJSON('receipts/access.json').placesOutsideSubdistricts, 'places on the border whose cell has its centre outside every subdistrict');
  assert.deepEqual(add(areas.provinces), [areas.national.n, areas.national.m]);
  for (const a of [areas.national, ...areas.provinces, ...Object.values(units.districts), ...subs.map(x => x[1])]) {
    if (!a.m) { assert.deepEqual([a.share, a.in3, a.near], [undefined, undefined, undefined]); continue; }
    for (const k of ['all3', 'in3', 'share']) assert.ok(a[k][0] <= a[k][1] && a[k][1] <= a[k][2], k);
    assert.ok(a.share[2] <= 100 && a.near <= 100 && a.near >= a.share[1] && a.all3[0] >= LEAST_PEOPLE);
  }
  assert.ok(areas.national.top.every((t, i, all) => t.in3 <= t.all3 && (!i || t.in3 <= all[i - 1].in3)));
});

test('the country view: how the towns and villages of each wide cell join up, and its middle place, a share only where enough people live around', needs(), async () => {
  const streets = openStreetsOverview(await part('TH.bin', 0)), far = openPeopleOverview(await part('TH.bin', 1)), count = t => t.places.reduce((s, v) => s + v, 0);
  const settled = {6: new Set(), 7: new Set()};
  for (const code of Object.keys(index.provinces)) { const s = await streetsOf(code); for (let r = 0; r < s.n; r++) if (s.kindAt(r) % 6) for (const level of [6, 7]) settled[level].add(hexOf(parentId(s.id(r), level))); }
  for (const level of [6, 7]) {
    const t = streets[level], few = t.kind.filter(k => k === 6).length; let odd = 0;
    for (let r = 0; r < t.n; r++) { assert.ok(t.kind[r] >= 1 && t.kind[r] <= 6 && t.share[r] >= (t.kind[r] === 6 ? 100 : 20) && t.share[r] <= 100, `level ${level}: the largest of five, or few roads all over`); odd += (t.kind[r] === 6) === settled[level].has(hexOf(t.id(r))); }
    assert.ok(odd <= t.n / 200 && few < t.n * 0.6, `level ${level}: ${odd} of ${t.n} say few roads beside a town or the other way round; ${few} have few roads`);
  }
  assert.equal(count(far[6]), count(far[7]));
  assert.ok(far[7].n > far[6].n && far[6].n > 1000);
  for (const t of [far[6], far[7]]) for (let r = 0; r < t.n; r++) { assert.ok(t.in3[r] <= t.all3[r] && (t.share[r] <= 100 || t.share[r] === 255)); if (t.all3[r] > LEAST_PEOPLE * 1.005) assert.notEqual(t.share[r], 255); } // the share is the middle of the places with enough people, the figures that of all places
  assert.equal(typeof hexOf(streets[7].id(0)), 'string');
});

test('the reading of places off a map: the names of this release are the ones it is held against, and the document prints its shares', needs('receipts/pattern-eye-check.json'), async () => {
  const {places} = readJSON('receipts/pattern-eye-check.json'), now = index.release, side = {grid: 'T', blocks: 'T', deadends: 'E', gated: 'E', mixed: 'M', few: 'F'}, method = readText('DATA_METHOD.md'), first = places.filter(p => p.round < 3), fresh = places.filter(p => p.round === 3 && !p.again), again = places.filter(p => p.again);
  for (const p of places) { assert.ok(side[p.read] && side[p.names[now]], p.id); assert.equal(sum(p.parts), 100); }
  for (const p of places) assert.equal(await patternAt([p.lng, p.lat], p.province), p.names[now], p.id);
  const row = (list, name, near = p => p.second) => { const share = f => `${Math.round((100 * list.filter(f).length) / list.length)}%`; return `| ${list.length} | ${share(p => name(p) === p.read)} | ${share(p => name(p) === p.read || near(p) === name(p) || (p.again && near(places.find(q => q.id === p.again)) === p.read))} |`; };
  for (const want of [row(first, p => p.names['0.2.0']), row(first, p => p.names[now]), row(fresh, p => p.names[now]), row(again, p => places.find(q => q.id === p.again).read)]) assert.ok(method.includes(want), want);
});

test('the figures printed in the documents are the ones of this release', needs('receipts/access.json'), () => {
  const nation = areas.national, bangkok = areas.provinces.find(a => a.code === 'BKK'), qa = readJSON('receipts/access.json'), n = cityCounts(areas.cities), of = id => areas.cities.find(c => c.id === id).streets, share = (s, code) => pct(patternShare(s, code));
  const round = v => { const step = v < 1000 ? 10 : 10 ** (Math.floor(Math.log10(v)) - 2); return num(Math.round(v / step) * step); }, chiangMai = of('CMI/M/03500102'), capital = of('BKK');
  const method = readText('DATA_METHOD.md'), statement = readText('PRODUCT_STATEMENT.md'), llms = readText('llms.txt'), rows = (text, name, n = 2) => text.split('\n').filter(l => l.startsWith(`| ${name} |`)).map(l => l.split('|').slice(2, -1).map(x => x.trim())).find(r => r.length === n);
  // how the streets join
  for (const k of PATTERNS) assert.deepEqual(rows(method, k.th, 3), [share(nation.streets, k.code), share(chiangMai, k.code), share(capital, k.code)], k.code);
  for (const [name, text] of [['DATA_METHOD.md', method], ['PRODUCT_STATEMENT.md', statement]]) for (const v of [`${num(Math.round(streetKm(nation.streets)))} กม.`, `${n.all} เมือง`, `${n.through} เมือง`, `${n.closed} เมือง`, `${n.rest} เมือง`]) assert.ok(text.includes(v), `${name}: ${v}`);
  const regions = regionsOf(code => areas.provinces.find(p => p.code === code)?.streets), lead = id => { const r = regions.find(x => x.id === id); return [r.lead.code, pct(r.share)]; };
  assert.deepEqual(regions.map(r => rows(method, r.th, 5)), regions.map(r => r.k.map(v => pct((100 * v) / r.all))), 'the table of the regions'); assert.deepEqual([lead('northeast')[0], lead('centre')[0], lead('capital')[0]], ['grid', 'blocks', 'gated']);
  assert.match(statement, new RegExp(`ภาคอีสานเป็นตาราง ${lead('northeast')[1]} ภาคกลางเป็นบล็อกใหญ่ ${lead('centre')[1]} กรุงเทพฯ และปริมณฑลใช้ทางเข้าเดียว ${lead('capital')[1]}`)); for (const id of ['northeast', 'centre', 'capital']) assert.ok(llms.includes(lead(id)[1]), id);
  assert.match(statement, new RegExp(`ถนน ${share(chiangMai, 'grid')} ในเทศบาลนครเชียงใหม่.*กรุงเทพฯ มี ${share(capital, 'grid')}`));
  assert.match(llms, new RegExp(`${share(chiangMai, 'grid')} of the streets in the city of Chiang Mai.*in Bangkok ${share(capital, 'grid')}`));
  for (const v of [n.all, n.through, n.closed, n.rest]) assert.ok(llms.includes(` ${v} `), `llms.txt: ${v}`);
  // the people who can drive in
  assert.deepEqual(rows(method, 'คนในวงรัศมี 3 กม.'), [round(nation.all3[1]), round(bangkok.all3[1])]);
  assert.deepEqual(rows(method, 'ขับไม่เกิน 3 กม. มาถึงได้'), [round(nation.in3[1]), round(bangkok.in3[1])]);
  assert.deepEqual(rows(method, 'มาถึงได้คิดเป็น'), [`${nation.share[1]}%`, `${bangkok.share[1]}%`]);
  assert.deepEqual(rows(method, 'มาถึงได้ถ้ายอมขับถึง 5 กม.'), [`${nation.near}%`, `${bangkok.near}%`]);
  assert.deepEqual(rows(method, 'จำนวนทำเล'), [num(nation.m), num(bangkok.m)]);
  for (const text of [num(qa.places), num(Math.round(qa.peoplePlaced)), num(qa.divided), `ราว ${Math.round(100 * qa.weakerSide[2])}% ของอีกฝั่ง`]) assert.ok(method.includes(text), text);
  assert.ok(plain(statement).includes('ไม่ได้คาดการณ์จำนวนผู้มาเยือน'));
});
