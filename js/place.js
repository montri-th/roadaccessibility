/**
 * CityMETER · Road Accessibility — everything the release says about one place (pure; the page's words are js/site-card.js).
 *
 * A place is a point in a cell about 143 m wide (H3 level 10). The cell says which roads pass through it, not which of them
 * the point touches. The streets round it and the circles belong to the wider cell it lies in (level 9, about 380 m), so
 * the page says which is which. A place whose cell has no road that can be entered (none, or only F1 or F7) is answered by
 * the nearest road that can: its kind, its way out and its circles, always named as that road's. Only when there is none
 * within the search does the page give the whole kilometres of the 1 km index.
 */
import {sideOf, splitOf} from './cells.js';
import {between} from './format.js';

const RINGS = 14; // about 2 km: the index answers from there on
const angle = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const flip = side => (side === 'a' ? 'b' : side === 'b' ? 'a' : null);
export const centreOf = (h3, cell) => { const [lat, lng] = h3.cellToLatLng(cell); return [lng, lat]; };
/** The smallest cell under [lng, lat]. */
export const cellAt = (h3, [lng, lat]) => h3.latLngToCell(lat, lng, 10);
/** Whether a cell has a road that a plot can open onto: F2–F6. */
export const canEnter = front => Boolean(front) && front.frontage >= 2 && front.frontage <= 6;

/**
 * The provinces whose files a place needs: its own and those of the 1 km cells round it; [] outside the country. One ring
 * covers the cells the page lists beside a place, three cover the search for the nearest road.
 */
export function provincesOf(cell, {h3, index}, rings = 1) {
  const eight = h3.cellToParent(cell, 8), own = index.find(splitOf(eight));
  if (own < 0) return [];
  return [...new Set([own, ...h3.gridDisk(eight, rings).map(c => index.find(splitOf(c))).filter(r => r >= 0)].map(r => index.read(r).province))];
}

function rowIn(files, find, id) { for (const file of files) { const row = file[find](id); if (row >= 0) return {file, row}; } return null; }
const frontOf = (files, cell) => { const hit = rowIn(files, 'find10', splitOf(cell)); return hit ? hit.file.read10(hit.row) : null; };
/** The wider cell a small cell lies in, or null: the streets round it and its circles. */
const streetsOf = (files, h3, cell) => { const hit = rowIn(files, 'find9', splitOf(h3.cellToParent(cell, 9))); return hit ? hit.file.read9(hit.row) : null; };

/**
 * The nearest cell with a road that can be entered, among the files in memory: {cell, centre, metres (to 10 m, from the
 * point to the middle of that cell), bearing, front, streets}, or null within the search. Ring by ring; after the first hit
 * in ring k a cell as far out as ring ⌈1.16 k⌉ + 1 can still be nearer, so those are read too.
 */
export function nearestRoad(cell, from, {h3, files, rings = RINGS}) {
  let best = null, last = rings;
  for (let k = 1; k <= last; k++) {
    for (const c of h3.gridRing(cell, k)) {
      const front = frontOf(files, c);
      if (!canEnter(front)) continue;
      const centre = centreOf(h3, c), way = between(from, centre);
      if (!best || way.metres < best.metres) best = {cell: c, centre, front, ...way};
    }
    if (best && last === rings) last = Math.min(rings, Math.ceil(k * 1.16) + 1);
  }
  return best && {...best, metres: Math.round(best.metres / 10) * 10, streets: streetsOf(files, h3, best.cell)};
}

/**
 * One place: {cell, centre, point, province, state, front, streets, sides, side, near, far, link, read, from}.
 *   state   road (F2–F6 in the cell) · service (only ways that are not ordinary roads) · closed (only roads no plot can open
 *           onto) · none (no road in the source) · outside
 *   side    'a' | 'b' when the point lies on one side of a divided main road, null when it lies too close to its centre line
 *   near    the nearest road that can be entered, for every state but `road`
 *   read    {front, streets} the ways out and the circles are read from: the place's own, or the nearest road's
 *   from    the point the circles are drawn round
 */
export function readPlace({cell, point = null}, {h3, index, files, links = null}) {
  const centre = centreOf(h3, cell), at = point || centre, eight = index.find(splitOf(h3.cellToParent(cell, 8)));
  if (eight < 0) return {cell, centre, point: at, from: at, state: 'outside'};
  const around = index.read(eight), id = splitOf(cell), front = frontOf(files, cell), streets = streetsOf(files, h3, cell), own = canEnter(front);
  const ten = own ? rowIn(files, 'find10', id) : null, axis = ten ? ten.file.axis(ten.row) : null, nine = axis ? rowIn(files, 'find9', splitOf(h3.cellToParent(cell, 9))) : null;
  // the shares of each side belong to the wider cell and need both directions in it; when the other carriageway lies in
  // the next one, only the direction of the traffic on each side is known
  const sides = (nine && nine.file.sides(nine.row)) || (axis && front.opposite ? {bearing: axis.bearing, directionOnly: true, a: {towards: axis.bearing}, b: {towards: (axis.bearing + 180) % 360}} : null);
  // the exact point tells the side; a side is named by the way it receives traffic, so it is turned when the two cells
  // write the bearing of the same road from opposite ends (179° and 2°)
  const seen = axis && point ? sideOf(point, centre, axis) : null, side = sides && seen ? (angle(axis.bearing, sides.bearing) > 90 ? flip(seen) : seen) : seen;
  const near = own ? null : nearestRoad(cell, at, {h3, files});
  return {
    cell, centre, point: at, province: around.province, state: own ? 'road' : !front ? 'none' : front.frontage === 1 ? 'closed' : 'service', front, streets, sides, side, near,
    far: {any: around.distAny, main: around.distMain}, link: front?.counted && links ? links.find(id) : '',
    read: own ? {front, streets} : {front: near?.front || null, streets: near?.streets || null}, from: near ? near.centre : at,
  };
}

/** The cells round a place for the table: itself, then each ring by direction from north. */
export function cellsAround(cell, {h3, index, files, rings = 2}) {
  const centre = centreOf(h3, cell), out = [];
  for (let k = 0; k <= rings; k++) {
    const ring = (k ? h3.gridRing(cell, k) : [cell]).map(c => ({cell: c, ...(k ? between(centre, centreOf(h3, c)) : {metres: 0, bearing: 0}), ring: k}));
    out.push(...ring.sort((a, b) => a.bearing - b.bearing));
  }
  return out.map(c => (index.find(splitOf(h3.cellToParent(c.cell, 8))) < 0 ? {...c, outside: true, front: null, streets: null} : {...c, front: frontOf(files, c.cell), streets: streetsOf(files, h3, c.cell)}));
}
