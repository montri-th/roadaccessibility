/** The people who can drive in: the page adds them up by side and by area from the bits, and says what lies between. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {scene} from './people-stub.js';
import {h3} from './helpers.js';
import {between, circleOf, linesNear, metresBetween, openPeople, openRoutes, peersOf, readSite, shareOf, sixth, topPlaces} from '../js/catchment.js';

const north = c => c.side < 0 || [5, 0, 1].includes(c.side);

test('a side is a sixth of the compass, centred on north', () => {
  assert.deepEqual([[1, 0], [1, 1], [-0.2, 1], [-1, 0], [-0.2, -1], [1, -1]].map(([dy, dx]) => sixth(0, 0, dy, dx)), [0, 1, 2, 3, 4, 5]);
  assert.equal(sixth(16, 102, 17, 102 - 0.01), 0, 'just west of north is still north');
});

test('the people of a circle and of those reached are added up from the cells: by side, by area, coming in and going out', () => {
  const s = scene({live: c => (c.side === 3 ? 200 : 100), into: north, out: () => true, unit: c => (c.side === 3 ? 'KKN/S/400102' : 'KKN/S/400101')}), site = readSite(s, {cell: s.cell});
  assert.equal(site.all, s.circle.reduce((n, c) => n + (c.side === 3 ? 200 : 100), 0));
  assert.equal(site.got, 100 * s.circle.filter(north).length);
  assert.equal(site.in3, site.got, 'the figure of the file is the sum the page makes');
  assert.deepEqual(site.sides.map(x => x.got > 0), [true, true, false, false, false, true]);
  assert.equal(site.sides[3].units[0].at, 'KKN/S/400102');
  assert.equal(site.sides.reduce((n, x) => n + x.all, 0) + 100, site.all, 'the six sides and the own cell make the circle');
  const leaving = readSite(s, {cell: s.cell, out: true});
  assert.equal(leaving.got, leaving.all);
  assert.equal(leaving.out3, leaving.got);
});

test('each side of a divided road has its own people; the road as a whole has both', () => {
  const s = scene({bearing: 90, into: (c, side) => (side === 'a' ? north(c) : side === 'b' ? !north(c) || c.side < 0 : true)}), [both, a, b] = ['', 'a', 'b'].map(side => readSite(s, {cell: s.cell, side}));
  assert.equal(both.got, both.all);
  assert.ok(a.got < both.got && b.got < both.got);
  assert.deepEqual([both.both.bearing, both.both.a.in3, both.both.b.in3], [90, a.got, b.got]);
  assert.equal(readSite(scene(), {cell: s.cell, side: 'a'}).side, '', 'an undivided road has no sides');
});

test('a cell without a road to start from is no place; a file that does not fit its people is refused', () => {
  const s = scene(), beside = s.h3.gridDisk(s.cell, 1).find(c => c !== s.cell);
  assert.equal(readSite(s, {cell: beside}), null);
  assert.equal(readSite(s, {cell: '8964a4b1147ffff'}), null);
  assert.throws(() => openPeople({meta: {schema: 'other'}, tables: {}}), {phase: 'data-schema'});
  assert.throws(() => openRoutes({meta: {schema: 'other'}, tables: {}}, s.people), {phase: 'data-schema'});
});

test('what lies between is the line that most of the people who are not reached stand behind, and nothing where it is open', () => {
  const river = {kind: 1, name: 2, path: [[-4000, -500], [4000, -500]]}, names = [['', ''], ['ถนนมิตรภาพ', ''], ['แม่น้ำชี', 'Chi River']];
  const s = scene({into: north, lines: [river], names}), site = readSite(s, {cell: s.cell}), cuts = between(site, linesNear(s.routes, s.people, site));
  assert.deepEqual(cuts.map(c => c?.name[0] || ''), ['', '', 'แม่น้ำชี', 'แม่น้ำชี', 'แม่น้ำชี', '']);
  const beyond = scene({into: north, lines: [{...river, path: [[-4000, -2600], [4000, -2600]]}], names}), far = readSite(beyond, {cell: beyond.cell});
  assert.equal(between(far, linesNear(beyond.routes, beyond.people, far))[3], null, 'a river with few people behind it is not named');
  const open = scene({lines: [river], names}), all = readSite(open, {cell: open.cell});
  assert.deepEqual(between(all, linesNear(open.routes, open.people, all)), Array(6).fill(null));
});

test('an area lies between only where the way passes through it: not round the place itself, not where a corner is clipped', () => {
  const cuts = (path, more = {}) => { const s = scene({into: c => c.side < 0, lines: [{kind: 10, name: 0, path: [...path, path[0]]}], ...more}), site = readSite(s, {cell: s.cell}); return between(site, linesNear(s.routes, s.people, site)).map(c => c?.kind || 0); };
  assert.deepEqual(cuts([[-900, -900], [900, -900], [900, 900], [-900, 900]]), Array(6).fill(0), 'the place stands inside it');
  assert.deepEqual(cuts([[-2500, 300], [2500, 300], [2500, 900], [-2500, 900]]), [10, 10, 0, 0, 0, 10], 'a park to the north');
  assert.deepEqual(cuts([[-2500, 300], [2500, 300], [2500, 380], [-2500, 380]]), Array(6).fill(0), 'a strip 80 m wide');
});

test('what lies between is read from where the place is entered, not from the middle of its cell', () => {
  const canal = [{kind: 2, name: 0, path: [[-4000, 60], [4000, 60]]}], south = start => { const s = scene({into: c => c.side < 0 || [5, 0, 1].includes(c.side), lines: canal, start}), site = readSite(s, {cell: s.cell}); return between(site, linesNear(s.routes, s.people, site)).map(c => c?.kind || 0); };
  assert.deepEqual(south([0, 100]), [0, 0, 2, 2, 2, 0], 'entered north of the canal: it lies between the place and the south');
  assert.deepEqual(south([0, 20]), Array(6).fill(0), 'entered south of it: it does not');
});

test('a share needs a thousand people; similar places are those with about as many around, thirty at least', () => {
  assert.deepEqual([shareOf(500, 999), shareOf(500, 1000), shareOf(0, 5000)], [null, 50, 0]);
  const many = (n, all3, share) => Array.from({length: n}, () => [all3, all3 * share]), rows = [[10000, 2000], ...many(20, 9000, 0.5), ...many(20, 11000, 0.3), ...many(50, 40000, 0.9)], people = {n: rows.length, places: {all3: rows.map(r => r[0]), in3: rows.map(r => r[1])}};
  assert.deepEqual(peersOf(people, 0), {n: 40, middle: 30, rank: 0});
  assert.equal(peersOf({...people, n: 21}, 0), null, 'twenty are too few to say');
  assert.equal(peersOf({n: 40, places: {all3: Array(40).fill(900), in3: Array(40).fill(100)}}, 0), null);
});

test('the list of an area keeps its places apart and to the area', () => {
  const lib = h3(), s = scene({live: () => 100}), row = s.people.rowOf[0], [top] = topPlaces(lib, s.people, {within: at => at === 'KKN/S/400101'});
  assert.deepEqual([top.cell, top.at, top.in3], [s.cell, s.people.unitOf(row), s.people.places.in3[0]]);
  assert.deepEqual(topPlaces(lib, s.people, {within: () => false}), []);
  assert.ok(circleOf(lib, s.people, row).cells.every(c => c.metres <= 3000) && metresBetween(0, 0, 0, 1) > 111000);
});
