/** Streets in memory for the tests: the first part of a province file and of the country's (docs/data-contract.md, data/access/). */
import {pack} from './helpers.js';
import {childPosition, splitOf} from '../js/cells.js';
import {CONTRACT} from '../js/streets.js';
import {PARTS} from '../js/kinds.js';

const u8 = 'uint8', u16 = 'uint16', u32 = 'uint32', ids = PARTS.map(([id]) => id);
const CELLS = {pos: u8, kind: u8, ...Object.fromEntries(ids.map(id => [id, u8])), blocks: u8, loop: u8, square: u8, ways: u8, length: u16};
const byParent = (groups, res, row) => { const parents = [], cells = []; for (const [parent, list] of groups) { parents.push({cell: splitOf(parent), start: cells.length}); cells.push(...list.map(c => ({pos: childPosition(splitOf(c.cell), res), ...row(c)})).sort((a, b) => a.pos - b.pos)); } return {parents, cells}; };
/** groups: [[a cell of level 7, [{cell of level 9, kind, small, large, …, blocks, loop in metres, square, ways, km}]]]. */
export const streetsFile = (groups, meta = {}) => pack({schema: CONTRACT, release: '0.2.0', province: 'BKK', part: 0, ...meta}, {parents: {cell: 'uint64', start: u32}, cells: CELLS},
  byParent(groups, 7, ({cell, loop = 0, km = 0, ...c}) => ({...c, loop: loop / 20, length: km * 10})));
/** {6: groups, 7: groups} of [[a cell of level 5, [{cell, kind, share}]]]. */
export function streetsOverviewFile(levels) {
  const layout = {}, rows = {};
  for (const res of [6, 7]) { const {parents, cells} = byParent(levels[res] || [], 5, ({kind, share}) => ({kind, share})); Object.assign(layout, {[`parents${res}`]: {cell: 'uint64', start: u32}, [`cells${res}`]: {pos: u8, kind: u8, share: u8}}); Object.assign(rows, {[`parents${res}`]: parents, [`cells${res}`]: cells}); }
  return pack({schema: CONTRACT, release: '0.2.0', part: 0}, layout, rows);
}
/** The totals of an area as the release writes them, in kilometres. */
export const streetsOf = ({grid = 0, blocks = 0, mixed = 0, deadends = 0, gated = 0, few = 0}, parts = [grid, blocks, few + mixed / 2, deadends + mixed / 2, gated], divided = 0) => ({k: [grid, blocks, mixed, deadends, gated, few].map(v => Math.round(v * 10)), p: parts.map(v => Math.round(v * 10)), d: Math.round(divided * 10)});
