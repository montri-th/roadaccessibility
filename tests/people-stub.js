/** People in memory for the tests: a plain of cells round one place, where the test says who lives there and who can drive in. */
import {h3, pack} from './helpers.js';
import {parseRac, splitOf, childPosition} from '../js/cells.js';
import {CONTRACT, metresBetween, openPeople, openRoutes, sixth} from '../js/catchment.js';

const u8 = 'uint8', u16 = 'uint16', u32 = 'uint32', i16 = 'int16', JOB = ['in3', 'near3', 'out3', 'all5', 'in5', 'all1', 'in1'];
const PART1 = {parents: {cell: 'uint64', start: u32}, ground: {pos: u8, tenths: u16, unit: u16, place: u8}, places: {all3: u32, in3: u32, front: u16, cls: u8}};
const PART2 = {jobs: {...Object.fromEntries(JOB.map(k => [k, u32])), n3: u16, dirs: u16, road0: u16, road1: u16, road2: u16, road3: u16, part0: u8, part1: u8, part2: u8, part3: u8, part4: u8, sx: 'int8', sy: 'int8'},
  sides: {place: u32, bearing: u8, road: u16, own: u8}, bits: {into: u8, out: u8}, lines: {kind: u8, name: u16, x0: u32, y0: u32, start: u32}, steps: {dx: i16, dy: i16}};
export const HERE = [16.4322, 102.8236];
/** A point so many metres east and north of the place. */
export const offset = (east, north, [lat, lng] = HERE) => [lat + north / 111194.93, lng + east / (111194.93 * Math.cos((lat * Math.PI) / 180))];

/**
 * `live(c)` people and `into(c, side)`, `out(c, side)` for each cell c = {cell, lat, lng, metres, side: 0–5, −1 for its own};
 * `side` is '', 'a' or 'b' where the road is divided (`bearing`); `own` says whether the place is entered from it, `start` where, in
 * even metres east and north of the middle. Lines are [{kind, name, path: [[east, north], …]}].
 */
export function scene({live = () => 100, into = () => true, out = into, unit = () => 'KKN/S/400101', near = null, bearing = null, own = true, start = [0, 0], roads = [], lines = [], names = [['', ''], ['ถนนมิตรภาพ', 'Mittraphap Road']], figures = {}} = {}) {
  const lib = h3(), middle = lib.latLngToCell(...HERE, 9), [lat, lng] = lib.cellToLatLng(middle), key = cell => { const [lo, hi] = splitOf(cell); return hi * 4294967296 + lo; };
  const cells = lib.gridDisk(middle, 14).map(cell => { const [y, x] = lib.cellToLatLng(cell), metres = metresBetween(lat, lng, y, x); return {cell, lat: y, lng: x, metres, side: cell === middle ? -1 : sixth(lat, lng, y, x)}; })
    .sort((a, b) => key(a.cell) - key(b.cell));
  const units = ['', ...new Set(cells.map(unit))], parents = [], circle = cells.filter(c => c.metres <= 3000), sum = list => list.reduce((s, c) => s + Math.round(live(c) * 10), 0), half = t => Math.floor(t / 10 + 0.5);
  const ground = cells.map((c, i) => { const parent = lib.cellToParent(c.cell, 7); if (parents.at(-1)?.id !== parent) parents.push({id: parent, cell: splitOf(parent), start: i}); return {pos: childPosition(splitOf(c.cell), 7), tenths: Math.round(live(c) * 10), unit: units.indexOf(unit(c)), place: c.cell === middle ? 2 : 1}; });
  const jobs = [], bits = [], maskBytes = 64;
  for (const side of bearing === null ? [''] : ['', 'a', 'b']) {
    const inward = circle.filter(c => into(c, side)), outward = new Set(circle.filter(c => out(c, side))), reached = new Set(inward), row = {into: new Uint8Array(maskBytes), out: new Uint8Array(maskBytes)};
    circle.forEach((c, i) => { if (reached.has(c)) row.into[i >> 3] |= 1 << (i & 7); if (reached.has(c) !== outward.has(c)) row.out[i >> 3] |= 1 << (i & 7); });
    for (let i = 0; i < maskBytes; i++) bits.push({into: row.into[i], out: row.out[i]});
    const in3 = half(sum(inward)), all = half(sum(circle));
    jobs.push({in3, near3: near ?? all, out3: half(sum([...outward])), all5: all * 2, in5: in3 * 2, all1: half(sum(circle.filter(c => c.metres <= 1000))), in1: half(sum(inward.filter(c => c.metres <= 1000))), n3: circle.length,
      dirs: roads.reduce((s, r, i) => s | (r.from << (3 * i)), 0), part4: 0, sx: start[0] / 2, sy: start[1] / 2, ...Object.fromEntries(roads.flatMap((r, i) => [[`road${i}`, r.name], [`part${i}`, r.share]])), ...figures});
  }
  const steps = [], drawn = lines.map(({kind, name, path}) => { const at = path.map(([e, n]) => { const [y, x] = offset(e, n, [lat, lng]); return [Math.round(x * 1e5), Math.round(y * 1e5)]; }), start = steps.length; at.slice(1).forEach(([x, y], i) => steps.push({dx: x - at[i][0], dy: y - at[i][1]})); return {kind, name, x0: at[0][0], y0: at[0][1], start}; });
  const head = {schema: CONTRACT, release: '0.2.0', province: 'KKN'};
  const people = openPeople(parseRac(pack({...head, part: 1, units, names}, PART1, {parents, ground, places: [{all3: jobs[0].in3 && half(sum(circle)), in3: jobs[0].in3, front: 1, cls: 2}]})));
  const routes = openRoutes(parseRac(pack({...head, part: 2, maskBytes, places: 1}, PART2, {jobs, sides: bearing === null ? [] : [{place: 0, bearing, road: 1, own: Number(own)}], bits, lines: drawn, steps})), people);
  return {h3: lib, people, routes, cell: middle, circle};
}
