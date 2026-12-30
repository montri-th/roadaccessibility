/** What stands round a place is counted in the same cells as its people: reached or not, by side; the names of the sides come from the same pack. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {offset, scene} from './people-stub.js';
import {MAGNETS, placesAround, readSite, sideNames, SHOPS} from '../js/catchment.js';
import {decodePoints} from '../js/shell/market.js';

/** The family's pack of points for a few places given in metres east and north. */
const packed = (sets, more = {}) => {
  const code = list => { let x = 0, y = 0; return list.flatMap(([e, n]) => { const [lat, lng] = offset(e, n), px = Math.round(lng * 1e5), py = Math.round(lat * 1e5), d = [px - x, py - y]; x = px; y = py; return d; }); };
  return decodePoints({schema: 'citymeter-market/1', sets: Object.fromEntries(Object.entries(sets).map(([id, list]) => [id, {xy: code(list), ...(list[0].length > 2 ? {w: list.map(p => p[2])} : {})}])), ...more});
};

test('a place counts as reached when its cell is, and only within the circle', () => {
  const s = scene({into: c => c.side < 0 || c.side === 0}), site = readSite(s, {cell: s.cell}), found = placesAround(s.h3, packed({school: [[0, 1500, 800], [0, -1500, 300], [0, 4000, 900]], pharmacy: [[0, 900], [900, 0]]}), site);
  assert.deepEqual([found.school.all, found.school.got, found.school.weight, found.school.weightGot], [2, 1, 1100, 800]);
  assert.deepEqual([found.pharmacy.all, found.pharmacy.got], [2, 1]);
  assert.deepEqual([found.school.sides[0], found.school.sides[3]], [{all: 1, got: 1}, {all: 1, got: 0}]);
  assert.equal(found.hospital, undefined, 'a set the pack lacks is absent, not zero');
});

test('a side is named by its nearest neighbourhood, by a centre only where there is none, and not by the one the place is in', () => {
  const at = (e, n) => { const [lat, lng] = offset(e, n); return [lng, lat]; }, hood = (th, e, n, area = 200000) => [th, th, '', ...at(e, n), area], venue = (th, e, n) => [th, th, 'Centre', 0, ...at(e, n)];
  const s = scene(), site = readSite(s, {cell: s.cell}), {sides, here} = sideNames({hoods: [hood('ไกล', 0, 2500), hood('ใกล้', 0, 1200), hood('ที่ยืนอยู่', 50, 50), hood('นอกวง', 0, -5000)], venues: [venue('ศูนย์เหนือ', 0, 800), venue('ศูนย์ใต้', 0, -900)]}, site);
  assert.deepEqual(sides.map(x => x?.th || ''), ['ใกล้', '', '', 'ศูนย์ใต้', '', '']);
  assert.equal(here.th, 'ที่ยืนอยู่');
  assert.deepEqual(sideNames(null, site).sides, Array(6).fill(null));
});

test('the two lists do not overlap: what draws people is not counted again as a shop', () => {
  assert.deepEqual(MAGNETS.map(m => m[0]).filter(id => SHOPS.includes(id)), []);
});
