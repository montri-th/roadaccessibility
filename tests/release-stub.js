/** A few cells of a made-up release for the tests of what the page says: one province, one main road with two sides, one lane. */
import {h3, LAYOUT, pack} from './helpers.js';
import {childPosition, openCells, openIndex, openLinks, parseRac, splitOf} from '../js/cells.js';

export const lib = h3();
export const CELL = lib.latLngToCell(13.75, 100.5, 10), NINE = lib.cellToParent(CELL, 9), SEVEN = lib.cellToParent(CELL, 7), EIGHT = lib.cellToParent(CELL, 8), FIVE = lib.cellToParent(CELL, 5);
const posIn = (cell, r) => childPosition(splitOf(cell), r), order = (a, b) => a.pos - b.pos;
export const LANE = lib.gridDisk(CELL, 1).find(c => c !== CELL), BLANK = lib.gridRing(CELL, 5)[0];
const nine = {tp: 2 | 2 << 2, junctions: 39, four_way: 4, dead_ends: 18, exits: 5, density: 188, reach1: 17, reach3: 24, reach5: 39, s0: 32, s1: 43, s2: 8, s3: 0, s4: 9, s5: 49, oneway1: 9, oneway3: 11, detour3: 34};

/** The stub with some values changed: {nine, ten, lane, sides, axis, index}; `sides: null` leaves the shares of each side out. */
export function stub(change = {}) {
  const l9 = [{pos: posIn(NINE, 7), ...nine, ...change.nine}], tens = [[CELL, {type: 2 | 16 | 32 | 64, mask: 2 | 16, top: 1, depth_main: 0, exit_depth: 0, junction: 5, interchange: 4, ...change.ten}], [LANE, {type: 6 | 8, mask: 32, top: 5, depth_main: 420, exit_depth: 180, enclave: 48, junction: 255, interchange: 254, ...change.lane}]]
    .filter(([c]) => lib.cellToParent(c, 7) === SEVEN).map(([c, v]) => ({cell: c, pos: posIn(c, 7), ...v})).sort(order);
  const row = tens.findIndex(t => t.cell === CELL);
  const file = openCells(parseRac(pack({province: 'BKK', release: 'T'}, LAYOUT.cells, {parents: [{cell: splitOf(SEVEN), start9: 0, start10: 0}], l9, l10: tens,
    side9: change.sides === null ? [] : [{row: 0, bearing: 100, reach1a: 17, reach1b: 5, reach3a: 23, reach3b: 9, turn_ab: 4721, turn_ba: 65535, ...change.sides}], axis10: [{row, bearing: 100, offset: 0, ...change.axis}]})));
  const eights = [...new Set([...lib.gridDisk(EIGHT, 2)])].filter(c => lib.cellToParent(c, 5) === FIVE).map(c => ({pos: posIn(c, 5), state: c === EIGHT ? 0 : 2, top: c === EIGHT ? 1 : 255, dist_any: c === EIGHT ? 0 : 3, dist_main: c === EIGHT ? 0 : 28, province: 0, ...(change.index || {})})).sort(order);
  const index = openIndex(parseRac(pack({provinces: ['BKK']}, LAYOUT.index, {parents: [{cell: splitOf(FIVE), start: 0}], cells8: eights})));
  const links = openLinks(parseRac(pack({sections: ['ROADOBS:TEST:1']}, LAYOUT.links, {parents: [{cell: splitOf(SEVEN), start: 0}], links10: [{pos: posIn(CELL, 7), section: 0}]})));
  return {h3: lib, index, files: [file], links};
}
const mix = (keys, values) => Object.fromEntries(keys.map((k, i) => [k, values[i] ?? 0]));
/** The totals of an area as the release writes them. */
export const totals = ({road = 100, only = 20, none = 30, ft = [5, 2, 40, 20, 3, 15, 10, 5], f = [1, 20, 20, 30, 80, 40, 9], reach = [20, 30, 44, 100]} = {}) => ({cells9: {road, service_or_track_only: only, no_road_in_source: none}, km: mix(['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'S', 'U'], [0, 12.4, 3, 8, 20, 180.6, 30, 12]),
  fabric: mix(['FT1', 'FT2', 'FT3', 'FT4', 'FT5', 'FT6', 'FT7', 'FT8'], ft), frontage10: mix(['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7'], f), reach3: reach ? {p25: reach[0], p50: reach[1], p75: reach[2], n: reach[3]} : {p25: null, p50: null, p75: null, n: 0}});
