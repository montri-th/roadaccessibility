/** Tiles of cells: read back with the shared tile reader; every cell once by its centre, no cell of another place. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {h3, LAYOUT, pack} from './helpers.js';
import {childPosition, openCells, openIndex, parseRac, splitOf} from '../js/cells.js';
import {openStreets, openStreetsOverview} from '../js/streets.js';
import {streetsFile, streetsOverviewFile} from './streets-stub.js';
import {CLASS_OF, createTiler, EXTENT, levelFor, NO_DENSITY, SERVICE_ONLY, slices, tileBox, worldX, worldY} from '../js/cell-tiles.js';
import {parseVectorTile} from '../js/shell/mvt.js';

const lib = h3(), HERE = [13.75, 100.5], parent7 = lib.latLngToCell(...HERE, 7), nines = lib.cellToChildren(parent7, 9), parent5 = lib.cellToParent(parent7, 5);
const posIn = (cell, r) => childPosition(splitOf(cell), r);
const file = openCells(parseRac(pack({province: 'BKK', release: 'T'}, LAYOUT.cells, {parents: [{cell: splitOf(parent7), start9: 0, start10: 0}],
  l9: nines.slice(0, 40).map((c, i) => ({pos: posIn(c, 7), tp: i % 4, state: i === 5 ? 1 : 0, density: i * 10})).sort((a, b) => a.pos - b.pos), l10: lib.cellToChildren(nines[0], 10).map(c => ({pos: posIn(c, 7), type: 3})).sort((a, b) => a.pos - b.pos)})));
const eights = lib.cellToChildren(parent7, 8), index = openIndex(parseRac(pack({provinces: ['BKK']}, LAYOUT.index, {parents: [{cell: splitOf(parent5), start: 0}],
  cells8: eights.map((c, i) => ({pos: posIn(c, 5), state: i < 5 ? 0 : 2, top: i < 5 ? 4 : 255, province: 0})).sort((a, b) => a.pos - b.pos)})));
const streets = openStreets(parseRac(streetsFile([[parent7, nines.slice(0, 40).map((cell, i) => ({cell, kind: (i % 6 + 1) | (i === 5 ? 8 : 0)}))]]))), wide = openStreetsOverview(parseRac(streetsOverviewFile({7: [[parent5, [{cell: parent7, kind: 5, share: 60}]]]})));
const source = {index: async () => index, cells: async () => [file], inside: () => true, overview: async () => ({}), streets: async () => [streets], streetsOverview: async () => wide};
const tileAt = z => ({z, x: Math.floor(worldX(HERE[1]) * 2 ** z), y: Math.floor(worldY(HERE[0]) * 2 ** z)});
const around = z => { const t = tileAt(z); return [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => ({z, x: t.x + dx, y: t.y + dy}))); };
const read = bytes => Object.fromEntries(Object.values(parseVectorTile(bytes).layers).map(l => [l.name, l.features]));

test('every cell of the file comes back: once by its centre, and in each tile its outline touches', async () => {
  const tiler = createTiler({h3: lib, source}), centres = [];
  for (const tile of around(12)) { const {p = [], c = []} = read(await tiler.make(9, tile, {what: 'streets'})); centres.push(...c); assert.ok(p.length >= c.length); }
  assert.equal(centres.length, 40);
  assert.equal(centres.filter(f => f.properties.k === SERVICE_ONLY).length, 1, 'service ways only: a state of its own');
  assert.equal(centres.find(f => f.properties.k === SERVICE_ONLY).properties.d, NO_DENSITY);
  assert.deepEqual([...new Set(centres.map(f => f.properties.k))].sort(), [1, 2, 3, 4, 5, 6, SERVICE_ONLY], 'the six patterns');
});

test('from farther out a wide cell carries the pattern with the most street; the length of road has no place among the streets', async () => {
  const tiler = createTiler({h3: lib, source}), far = [], roads = [];
  for (const tile of around(8)) { far.push(...(read(await tiler.make(7, tile)).c || [])); }
  for (const tile of around(12)) roads.push(...(read(await tiler.make(9, tile, {what: 'roads'})).c || []));
  assert.deepEqual(far.map(f => f.properties), [{k: 5, d: NO_DENSITY}]);
  assert.equal(roads.length, 40);
  assert.ok(roads.some(f => f.properties.d < 41) && roads.every(f => f.properties.k === 0 || f.properties.k === SERVICE_ONLY), 'the roads of a 380 m cell are a length, not a kind');
});

test('an outline is the cell of the H3 library, to a tile unit', async () => {
  const tile = tileAt(10), {p} = read(await createTiler({h3: lib, source}).make(9, tile)), scale = 2 ** tile.z * EXTENT;
  const want = new Set(nines.map(c => lib.cellToBoundary(c).map(([lat, lng]) => `${Math.round(worldX(lng) * scale - tile.x * EXTENT)},${Math.round(worldY(lat) * scale - tile.y * EXTENT)}`).join(' ')));
  assert.ok(p.length > 10);
  for (const f of p) { const ring = f.rings()[0]; assert.ok(want.has(ring.slice(0, -1).map(q => q.join(',')).join(' ')), 'a ring of the library'); }
});

test('cells with no road in the source are made only when asked for, and never as a kind', async () => {
  const tiler = createTiler({h3: lib, source}), empty = [], full = [];
  for (const tile of around(11)) { empty.push(...(read(await tiler.make(8, tile, {what: 'none'})).n || [])); full.push(...(read(await tiler.make(8, tile, {what: 'roads'})).c || [])); }
  assert.equal(new Set(empty.map(f => JSON.stringify(f.rings()))).size > 0, true);
  assert.ok(empty.every(f => f.properties.k === 0));
  assert.equal(full.length, 5);
  assert.ok(full.every(f => f.properties.k === CLASS_OF[4] && f.properties.d === NO_DENSITY));
});

test('the outlines are kept for the next tile and given up beyond the limit', async () => {
  let calls = 0;
  const counting = {...lib, cellToBoundary: (...a) => { calls++; return lib.cellToBoundary(...a); }}, tiler = createTiler({h3: counting, source, keep: 60});
  await tiler.make(9, tileAt(12));
  const first = calls;
  await tiler.make(9, tileAt(13));
  assert.equal(calls, first, 'the same block at another zoom is not outlined again');
  await tiler.make(8, tileAt(11), {what: 'roads'}); await tiler.make(10, tileAt(14), {what: 'roads'}); await tiler.make(8, tileAt(11), {what: 'none'});
  assert.ok(tiler.held <= 60 + 40);
});

test('a dropped tile stops at the next slice; a long one gives the page its turn', async () => {
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(createTiler({h3: lib, source}).make(9, tileAt(12), {signal: stop.signal}), e => e.name === 'AbortError');
  let clock = 0, turns = 0;
  const pause = slices(null, {budget: 8, now: () => clock, turn: async () => { turns++; }});
  await pause(); clock = 7; await pause(); clock = 9; await pause(); clock = 12; await pause();
  assert.equal(turns, 1);
});

test('the level a view reads: smaller cells closer in, an open province sooner; the road through a cell has levels of its own', () => {
  assert.deepEqual([5, 7.5, 8, 9.5, 10.6, 13, 14].map(z => levelFor(z)), [6, 6, 7, 7, 9, 9, 9]);
  assert.deepEqual([6.9, 7.2, 8.9, 9.1, 14].map(z => levelFor(z, {open: true})), [6, 7, 7, 9, 9]);
  assert.deepEqual([9.1, 9.8].map(z => levelFor(z, {open: true, near: 9.7})), [7, 9], 'a phone waits a little longer');
  assert.deepEqual([5, 8, 9.5, 13, 14].map(z => levelFor(z, {roads: true})), [6, 7, 8, 8, 10], 'the biggest road by the kilometre, then the road in front of a place');
  const [w, s, e, n] = tileBox({z: 10, x: 797, y: 473});
  assert.ok(w < 100.6 && e > 100.2 && s < 13.9 && n > 13.5);
});
