/** The reader of the release files: the bytes of the contract, the ids of H3, and no sentinel that leaves as a number. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {h3, LAYOUT, pack, readBytes, readJSON} from './helpers.js';
import {childId, childPosition, gunzip, hexOf, openCells, openIndex, openLinks, openOverview, parentId, parseRac, readRac, resolutionOf, sideOf, splitOf} from '../js/cells.js';

const slice = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const FIXTURE = 'pipeline/tests/fixtures/cells-sample';
const CELL = h3().latLngToCell(13.75, 100.5, 10), id = r => h3().cellToParent(CELL, r), pos = (cell, r) => h3().cellToChildPos(cell, r);

test('the made-up fixture of the pipeline reads to the values its encoder was given', async () => {
  const expected = readJSON(`${FIXTURE}.expected.json`), rac = await readRac(slice(readBytes(`${FIXTURE}.bin.gz`))), cells = openCells(rac);
  assert.deepEqual([cells.parents, cells.n9, cells.n10, rac.tables.side9.n, rac.tables.axis10.n], ['parents', 'l9', 'l10', 'side9', 'axis10'].map(k => expected.counts[k]));
  assert.deepEqual(expected.parents.map((_, i) => hexOf(cells.parentId(i))), expected.parents);
  for (const [list, table, idOf, find] of [[expected.l9First, cells.l9, cells.id9, cells.find9], [expected.l10First, cells.l10, cells.id10, cells.find10]]) list.forEach(({cell, ...values}, row) => {
    assert.equal(hexOf(idOf(0, row)), cell);
    assert.equal(find(splitOf(cell)), row);
    for (const [column, value] of Object.entries(values)) assert.equal(table[column][row], value, `${cell} ${column}`);
  });
  for (let i = 0; i < cells.parents; i++) { const [a, b] = cells.rows10(i); for (let r = a; r < b; r += 17) assert.equal(cells.find10(cells.id10(i, r)), r); }
});

test('ids: parents, children and positions agree with the H3 library at every resolution the page uses', () => {
  for (const r of [6, 7, 8, 9, 10]) {
    const cell = id(r), split = splitOf(cell);
    assert.equal(hexOf(split), cell);
    assert.equal(resolutionOf(split), r);
    for (let p = 5; p < r; p++) {
      const parent = h3().cellToParent(cell, p);
      assert.equal(hexOf(parentId(split, p)), parent, `${r} in ${p}`);
      assert.equal(childPosition(split, p), pos(cell, p));
      assert.equal(hexOf(childId(splitOf(parent), pos(cell, p), r)), cell);
    }
  }
  assert.equal(h3().latLngToCell(13.75, 100.5, 10), '8a64a4b11487fff', 'the library in vendor/ is the one the ids are made for');
});

test('a file the server already unpacked is read as it is; a cut or foreign file says so', async () => {
  const raw = pack({schema: 'x'}, LAYOUT.links, {}), packed = slice(gzipSync(Buffer.from(raw)));
  assert.equal((await gunzip(packed)).byteLength, raw.byteLength);
  assert.equal(await gunzip(raw), raw);
  for (const bad of [new ArrayBuffer(4), new TextEncoder().encode('<!doctype html>').buffer, raw.slice(0, 40)]) assert.throws(() => parseRac(bad), e => e.phase === 'data-schema');
  const long = pack({}, LAYOUT.links, {links10: Array.from({length: 40}, () => ({}))});
  assert.throws(() => parseRac(long.slice(0, long.byteLength - 16)), /is cut/);
});

const place = (l9, l10, more = {}) => openCells(parseRac(pack({province: 'BKK', release: 'T'}, LAYOUT.cells, {parents: [{cell: splitOf(id(7)), start9: 0, start10: 0}], l9: [{pos: pos(id(9), 7), ...l9}], l10: [{pos: pos(id(10), 7), ...l10}], ...more})));
const NONE9 = {reach1: 255, reach3: 255, reach5: 255, s0: 255, s1: 255, s2: 255, s3: 255, s4: 255, s5: 255, oneway1: 255, oneway3: 255, detour3: 255};

test('no value is null and a cap says it is a cap: 255 and 65535 never leave the reader', () => {
  const p = place({...NONE9, state: 4 << 1 | 1}, {type: 7 | 128, mask: 64, top: 7, depth_main: 65535, exit_depth: 65535, junction: 255, interchange: 254}), streets = p.read9(0), front = p.read10(0);
  assert.equal(streets.reachState, 'no_start_road');
  assert.equal(streets.serviceOnly, true);
  assert.deepEqual([streets.reach1, streets.reach3, streets.reach5, ...streets.sectors, streets.oneway3, streets.detour3], Array(11).fill(null));
  assert.deepEqual([front.depthMain, front.exitDepth, front.enclaveKm, front.nextJunction], [null, null, null, null]);
  assert.equal(front.interchange.capped, true);
  assert.deepEqual([front.frontage, front.kinds, front.unconnected], [7, [7], true]);
});

test('a measured zero stays a zero; “not connected” keeps no number; “few targets” keeps the other circles', () => {
  assert.deepEqual(place({state: 0, reach1: 40, reach3: 12, s2: 0}, {}).read9(0).sectors, [0, 0, 0, 0, 0, 0]);
  const alone = place({state: 3 << 1, reach1: 30, reach3: 0, reach5: 0}, {}).read9(0);
  assert.deepEqual([alone.reachState, alone.reach1, alone.reach3, alone.reach5, alone.sectors[0]], ['not_connected', null, null, null, null]);
  const few = place({...NONE9, state: 2 << 1, reach5: 22}, {}).read9(0);
  assert.deepEqual([few.reachState, few.reach1, few.reach3, few.reach5], ['few_targets', null, null, 22]);
});

test('bits and units: axes, flags, distances', () => {
  const p = place({tp: 2 | 1 << 2 | 16 | 64, junctions: 12, four_way: 3, dead_ends: 14, exits: 4, density: 153, detour3: 20}, {type: 2 | 8 | 16 | 32 | 64, mask: 2 | 32, top: 1, depth_main: 0, exit_depth: 180, enclave: 48, junction: 11, interchange: 15},
    {side9: [{row: 0, bearing: 90, reach1a: 50, reach1b: 255, reach3a: 40, reach3b: 33, turn_ab: 1200, turn_ba: 65535}], axis10: [{row: 0, bearing: 90, offset: -12}]}), s = p.read9(0), f = p.read10(0);
  assert.deepEqual([s.t, s.p, s.fabric, s.mainJunction, s.accessControlled, s.edge, s.agencyLineMissing], [2, 1, 2, true, false, true, false]);
  assert.deepEqual([s.junctions, s.fourWay, s.deadEnds, s.exits, s.density, s.detour3.ratio], [12, 3, 14, 4, 15.3, 1.4]);
  assert.deepEqual([f.frontage, f.single, f.dividedMain, f.opposite, f.counted, f.kinds], [2, true, true, true, true, [2, 6]]);
  assert.deepEqual([f.depthMain, f.exitDepth, f.nextJunction.metres], [0, 180, 220]);
  assert.ok(Math.abs(f.enclaveKm.km - 2.4) < 1e-9 && Math.abs(f.interchange.km - 3) < 1e-9);
  assert.deepEqual(p.axis(0), {bearing: 90, offset: -12});
  assert.deepEqual(p.sides(0), {bearing: 90, a: {towards: 90, reach1: 50, reach3: 40, turn: 1200}, b: {towards: 270, reach1: null, reach3: 33, turn: null}});
  assert.equal(place({}, {}).sides(0), null);
});

test('the side of a point: left of the bearing is A, right is B, and nothing is said close to the centre line', () => {
  const centre = [100.5, 13.75], north = m => [100.5, 13.75 + m / 110574], east = m => [100.5 + m / (111320 * Math.cos(13.75 * Math.PI / 180)), 13.75];
  assert.equal(sideOf(east(40), centre, {bearing: 0, offset: 0}), 'b', 'road to the north, point to the east: right side');
  assert.equal(sideOf(east(-40), centre, {bearing: 0, offset: 0}), 'a');
  assert.equal(sideOf(north(40), centre, {bearing: 90, offset: 0}), 'a', 'road to the east, point to the north: left side');
  assert.equal(sideOf(east(40), centre, {bearing: 0, offset: 60}), 'a', 'the centre line lies 60 m to the right of the cell');
  assert.equal(sideOf(east(2), centre, {bearing: 0, offset: 0}), null);
});

test('the 1 km index: state, province and distances; a point outside the table is outside the country', () => {
  const index = openIndex(parseRac(pack({provinces: ['BKK', 'KBI']}, LAYOUT.index, {parents: [{cell: splitOf(id(5)), start: 0}], cells8: [{pos: pos(id(8), 5), state: 2, top: 255, dist_any: 3, dist_main: 254, province: 1}]})));
  const row = index.find(splitOf(id(8)));
  assert.equal(row, 0);
  assert.deepEqual(index.read(row), {state: 'no_road_in_source', top: null, distAny: {km: 3, capped: false}, distMain: {km: 254, capped: true}, province: 'KBI'});
  assert.equal(index.find(splitOf(h3().latLngToCell(10, 95, 8))), -1);
  assert.equal(hexOf(index.id8(0, 0)), id(8));
});

test('road links give the record id of the Road dataset, or nothing', () => {
  const links = openLinks(parseRac(pack({sections: ['A:1', 'B:2']}, LAYOUT.links, {parents: [{cell: splitOf(id(7)), start: 0}], links10: [{pos: pos(id(10), 7), section: 1}]})));
  assert.equal(links.find(splitOf(id(10))), 'B:2');
  assert.equal(links.find(splitOf(h3().gridDisk(id(10), 1)[1])), '');
});

test('the country view finds its cells whether or not the rows are in order', () => {
  const cells = h3().gridDisk(id(7), 2), row = (cell, i) => ({cell: splitOf(cell), top: 1, fabric: 1 + (i % 8), share: 50, density: i});
  for (const list of [[...cells].sort(), [...cells].sort().reverse()]) {
    const level = openOverview(parseRac(pack({}, LAYOUT.overview, {cells6: [row(id(6), 0)], cells7: list.map(row)})))[7];
    assert.equal(level.blocks.reduce((n, b) => n + b.to - b.from, 0), cells.length);
    list.forEach((cell, i) => assert.equal(level.find(splitOf(cell)), i));
    assert.equal(level.find(splitOf(h3().latLngToCell(7, 99, 7))), -1);
  }
});
