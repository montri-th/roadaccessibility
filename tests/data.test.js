/**
 * The release itself: every file is the listed one, areas add up to the country, a missing value is never a number, the
 * documents say what the data says, and the page answers the reference points as the reference lookup does. Skipped in a
 * copy without data/ (receipts/ and yolk/ likewise, each where it is needed).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {h3, readBytes, readJSON, readText, ROOT, sha256} from './helpers.js';
import {openCells, openIndex, openLinks, openOverview, readRac} from '../js/cells.js';
import {FABRIC} from '../js/kinds.js';
import {limitsText} from '../js/panel.js';
import {cellAt, provincesOf, readPlace} from '../js/place.js';

const has = path => existsSync(join(ROOT, path)), here = has('data/index.json');
const needs = (...paths) => ({skip: [here ? '' : 'data/', ...paths.filter(p => !has(p))].filter(Boolean).map(p => `no ${p} in this copy`).join(' · ') || false});
const index = here ? readJSON('data/index.json') : null, country = here ? readJSON('data/areas/provinces.json') : null, units = here ? readJSON('data/areas/units.json') : null;
const walk = dir => readdirSync(join(ROOT, dir), {withFileTypes: true}).flatMap(e => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
const pack = async name => { const b = readBytes(`data/${name}`); return readRac(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
/** A share 0–1 as the documents print it. */
const percent = v => String(Math.round(v * 1000) / 10);

test('every file of data/ is listed with its size and SHA-256, and the index is the one of the receipt', needs(), () => {
  const listed = Object.keys(index.files).sort(), found = walk('data').map(p => p.slice(5)).filter(p => !['index.json', 'freshness.json'].includes(p)).sort();
  assert.deepEqual(found, listed);
  for (const name of listed) { const b = readBytes(`data/${name}`); assert.deepEqual([b.length, sha256(b)], [index.files[name].bytes, index.files[name].sha256], name); }
  assert.equal(listed.filter(n => /^cells\/[A-Z]{3}\.bin\.gz$/.test(n)).length, 77);
  if (has('receipts/release.json')) assert.equal(sha256(readBytes('data/index.json')), readJSON('receipts/release.json').indexSha256);
});

test('the data carries its licence and its date, and no private address, sheet or path', needs(), () => {
  assert.match(index.source, /OpenStreetMap contributors/);
  assert.equal(index.license, 'ODbL-1.0');
  assert.match(index.asOf, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  for (const name of ['index.json', 'areas/provinces.json', 'areas/units.json']) assert.doesNotMatch(readText(`data/${name}`), /google\.com|\/Users\/|\/home\/|file:\/\//, name);
});

test('subdistricts add up to districts, provinces and the country; every area has a road or says it has none', needs(), () => {
  const sum = (list, field) => list.reduce((s, a) => { for (const [k, v] of Object.entries(a[field])) s[k] = (s[k] || 0) + v; return s; }, {});
  const provinces = country.provinces, districts = Object.entries(units.districts), subs = Object.entries(units.subdistricts);
  assert.deepEqual([provinces.length, districts.length, subs.length], [77, 928, 7436]);
  assert.ok(districts.every(([at]) => /^[A-Z]{3}\/D\/\d{4}$/.test(at)) && subs.every(([at]) => /^[A-Z]{3}\/S\/\d{6}$/.test(at)));
  const same = (a, b, slack, what) => { for (const k of Object.keys(b)) assert.ok(Math.abs(a[k] - b[k]) <= slack, `${what} ${k}: ${a[k]} · ${b[k]}`); };
  for (const field of ['cells9', 'fabric', 'frontage10']) {
    same(sum(provinces, field), country.national[field], 0, `country ${field}`);
    for (const p of provinces) {
      same(sum(districts.filter(([at]) => at.startsWith(p.code)).map(d => d[1]), field), p[field], 0, `${p.code} ${field} by district`);
      same(sum(subs.filter(([at]) => at.startsWith(p.code)).map(d => d[1]), field), p[field], 0, `${p.code} ${field} by subdistrict`);
    }
  }
  same(sum(provinces, 'km'), country.national.km, 5, 'country km'); // each length is rounded to 0.1 km
  assert.deepEqual(index.country.areas, country.national);
  for (const a of [country.national, ...provinces, ...districts.map(d => d[1]), ...subs.map(s => s[1])]) {
    const {p25, p50, p75, n} = a.reach3;
    assert.equal(Object.values(a.fabric).reduce((s, v) => s + v, 0), a.cells9.road);
    if (n) assert.ok(p25 >= 0 && p25 <= p50 && p50 <= p75 && p75 <= 100); else assert.deepEqual([p25, p50, p75], [null, null, null]);
  }
});

test('in every province file a share is there only when it was measured, and the main kind of a cell is one that touches it', needs(), async () => {
  let n9 = 0, n10 = 0;
  for (const code of Object.keys(index.provinces)) {
    const rac = await pack(`cells/${code}.bin.gz`), file = openCells(rac), {l9, l10} = file;
    assert.deepEqual([file.code, rac.meta.release, rac.meta.asOf], [code, index.release, index.asOf]);
    let bad9 = 0, bad10 = 0, alone = -1;
    for (let r = 0; r < file.n9; r++) {
      const state = (l9.state[r] >> 1) & 7, v = l9.reach3[r];
      if (!(state === 0 ? v <= 100 : state === 3 ? v === 0 : v === 255)) bad9++;
      if (state === 3) alone = r;
    }
    for (let r = 0; r < file.n10; r++) { const type = l10.type[r] & 7; if (!type || !(l10.mask[r] & (1 << (type - 1))) || l10.top[r] > 7) bad10++; }
    assert.deepEqual([bad9, bad10], [0, 0], code);
    if (alone >= 0) assert.deepEqual([file.read9(alone).reach3, file.read9(alone).reachState], [null, 'not_connected'], 'the stored zero is a state, not a share');
    n9 += file.n9; n10 += file.n10;
  }
  assert.deepEqual([n9, n10], [index.packed.cells9, index.packed.cells10]);
});

test('the 1 km index: a road here is no distance, no road here is at least one kilometre; the overview holds both levels', needs(), async () => {
  const eight = openIndex(await pack('occupancy.bin.gz')), {state, dist_any: any, dist_main: main} = eight.cells8;
  assert.deepEqual([...eight.provinces].sort(), Object.keys(index.provinces).sort());
  let wrong = 0;
  for (let r = 0; r < eight.n; r++) if ((state[r] === 0) !== (any[r] === 0) || main[r] < any[r]) wrong++;
  assert.equal(wrong, 0);
  const far = openOverview(await pack('overview.bin.gz'));
  assert.ok(far[6].n > 1000 && far[7].n > far[6].n);
  assert.ok(far[7].fabric.every(f => f >= 1 && f <= 8));
});

test('links to counted road sections are record ids of the Road dataset, each once, with no count beside them', needs(), async () => {
  const rac = await pack('road-links.bin.gz'), {sections} = rac.meta;
  assert.equal(new Set(sections).size, sections.length);
  assert.ok(sections.every(id => /^ROADOBS:(DOH|DRR|EXAT):/.test(id)));
  assert.deepEqual(Object.keys(rac.tables.links10).filter(k => k !== 'n').sort(), ['pos', 'section']);
  assert.ok(openLinks(rac).n > sections.length);
});

test('the figures printed in the documents are the ones of this release', needs(), () => {
  const statement = readText('PRODUCT_STATEMENT.md'), method = readText('DATA_METHOD.md'), llms = readText('llms.txt'), p = index.parameters;
  const bangkok = country.provinces.find(a => a.code === 'BKK').reach3.p50, nation = country.national.reach3.p50;
  assert.deepEqual([/กรุงเทพมหานคร รถเข้ามาถึงได้จากไม่เกิน (\d+)%/.exec(statement)[1], /ค่าเดียวกันของทั้งประเทศคือ (\d+)%/.exec(statement)[1]].map(Number), [bangkok, nation]);
  assert.deepEqual(/at most (\d+)% of the 3 km circle; in the whole country from at most (\d+)%/.exec(llms).slice(1).map(Number), [bangkok, nation]);
  for (const text of [method, llms]) assert.ok(text.includes(index.asOf), 'the date of the source');
  const one = (pattern, value) => assert.equal(Number(pattern.exec(method)?.[1]), value, String(pattern));
  one(/มีทางแยกไม่ถึง (\d+) แห่ง \(P0\)/, p.p0MaxJunctions); one(/ตั้งแต่ ([\d.]+)% ของปลายซอยตันรวมกับทางแยก \(P1\)/, 100 * p.p1MinDeadEndShare);
  one(/ปลายซอยตันต่ำกว่า ([\d.]+)%/, 100 * p.p3MaxDeadEndShare); one(/สี่แยกตั้งแต่ ([\d.]+)% ของทางแยก/, 100 * p.p3MinFourWayShare); one(/มีทางแยกตั้งแต่ (\d+) แห่ง \(P3\)/, p.p3MinJunctions);
  one(/ห่างกันไม่เกิน (\d+) ม\. นับเป็นแห่งเดียว/, p.junctionMergeM); one(/ยาวรวมไม่เกิน (\d+) กม\./, p.singleEntranceMaxKm); one(/ทางขึ้นลงหาไกลสุด (\d+) กม\./, p.interchangeCapKm); one(/ไม่ถึง (\d+) ช่อง/, p.reachMinTargets);
  assert.match(limitsText(p), /เป็นตาราง/, 'the page can print the limits from the release');
});

test('the checks against other sources are printed as the receipts have them', needs('receipts/calibration.json', 'receipts/coverage.json'), () => {
  const {againstAgencyLines: lines, againstBangkokRoadMap: map} = readJSON('receipts/calibration.json'), near = readJSON('receipts/coverage.json').agencyLines.byAgency;
  const kinds = [map.kinds['สายหลัก'].mainShare, map.kinds['สายรอง'].mainOrCollectorShare, map.kinds['ซอย'].holdsALaneShare].map(percent), main = percent(lines.doh.mainShare);
  for (const [name, text] of [['DATA_METHOD.md', readText('DATA_METHOD.md')], ['index.html', readText('index.html')], ['llms.txt', readText('llms.txt')], ['js/lang-en.js', readText('js/lang-en.js')]])
    for (const v of [main, ...kinds]) assert.ok(text.includes(`${v}%`), `${name}: ${v}%`);
  for (const v of [near.doh, near.drr, near.exat].map(a => percent(a.withinMatchShare))) assert.ok(readText('DATA_METHOD.md').includes(` ${v}%`), v);
});

test('the reference points get the answers of the reference lookup, the nearest road included', needs('yolk/probe-points.json'), async () => {
  const lib = h3(), eight = openIndex(await pack('occupancy.bin.gz')), files = new Map();
  for (const {id, lat, lon, expected: e} of readJSON('yolk/probe-points.json').points) {
    const point = [lon, lat], cell = cellAt(lib, point), codes = provincesOf(cell, {h3: lib, index: eight}, 3);
    for (const code of codes) if (!files.has(code)) files.set(code, openCells(await pack(`cells/${code}.bin.gz`)));
    const x = readPlace({cell, point}, {h3: lib, index: eight, files: codes.map(c => files.get(c))}), shares = s => [s?.reach1 ?? null, s?.reach3 ?? null, s?.reach5 ?? null];
    if (e.state === 'outside') { assert.equal(x.state, 'outside', id); continue; }
    assert.equal(cell, e.h3_10, id);
    if (e.frontage) assert.deepEqual([`F${x.front.frontage}`, x.front.kinds.map(k => `F${k}`), x.front.depthMain, x.front.single], [e.frontage.type, e.frontage.types_in_cell, e.frontage.depth_from_main_m, e.frontage.single_entrance], id);
    else assert.equal(x.front, null, id);
    if (e.fabric) { const t = Number(e.fabric.t[1]), p = Number(e.fabric.p[1]); assert.deepEqual([FABRIC[t][p], x.streets.junctions, x.streets.deadEnds], [Number(e.fabric.type.slice(2)), e.fabric.junctions, e.fabric.dead_ends], id); }
    if (x.state === 'road') assert.deepEqual(shares(x.read.streets), [e.reach.share_1km, e.reach.share_3km, e.reach.share_5km], id);
    const n = e.nearest_road;
    if (n) assert.deepEqual([x.near.metres, `F${x.near.front.frontage}`, x.near.cell, ...shares(x.near.streets)], [n.distance_m, n.type, n.h3_10, n.share_1km, n.share_3km, n.share_5km], id);
    else assert.equal(x.near, null, id);
  }
});
