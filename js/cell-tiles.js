/**
 * CityMETER · Road Accessibility — the cells of a view as vector tiles, made in the page.
 *
 * MapLibre asks for the tiles of the view; each one is put together here from the release files already in memory and
 * handed over as a Mapbox Vector Tile. So only the cells of the viewport ever become shapes, a tile that is in the cache
 * is not made twice, a tile the reader has moved away from is dropped (its signal), and a change of colour or of the one
 * kind on view repaints without making anything again. The work is cut into short slices, so a phone keeps answering.
 *
 * Layers of a tile: `p` the cells (hexagons), `c` their centres (for the shape of a kind; a centre belongs to one tile),
 * `n` the cells with no road in the source (made only while that pattern is on). Every cell carries two small numbers, by what
 * the map is about:
 *   streets  (levels 6, 7, 9)   k the pattern 1–6 of the streets (js/kinds.js PATTERNS), 9 = service ways or tracks only
 *   roads    (6, 7, 8, 10)      k the biggest road 1–5 (CLASS_KINDS), at level 10 the frontage 1–7; (6, 7, 9) d the sample 0–40
 *                               of the road length per km², 63 where the level has none
 *   people   (6, 7, 9)          k the sample 0–40 of the people who can drive in, d that of their share of the circle, 63 where
 *                               too few people live around for a share
 * Each comes from files of its own, read only while it is on view.
 */
import {childId, childPosition, parentId, splitOf} from './cells.js';
import {shareOf} from './catchment.js';
import {accessIndex, densityIndex, peopleIndex} from './scales.js';
import {CLASS_KINDS} from './kinds.js';

export const EXTENT = 4096;
export const SERVICE_ONLY = 9;
export const NO_DENSITY = 63;
/** Which kind a road class takes at the 1 km level, by its number in the files. */
export const CLASS_OF = Object.freeze(Array.from({length: 8}, (_, top) => CLASS_KINDS.findIndex(k => k.of.includes(top)) + 1));

/* ---------- a small writer of vector tiles ---------- */
class Bytes {
  constructor(size = 1024) { this.b = new Uint8Array(size); this.n = 0; }
  room(k) { if (this.n + k > this.b.length) { const b = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); b.set(this.b.subarray(0, this.n)); this.b = b; } }
  varint(v) { this.room(5); while (v > 127) { this.b[this.n++] = (v & 127) | 128; v >>>= 7; } this.b[this.n++] = v; }
  block(tag, bytes) { this.varint(tag); this.varint(bytes.n); this.room(bytes.n); this.b.set(bytes.b.subarray(0, bytes.n), this.n); this.n += bytes.n; }
  text(tag, s) { const t = new TextEncoder().encode(s), w = new Bytes(t.length); w.b.set(t); w.n = t.length; this.block(tag, w); }
}
const zigzag = v => ((v << 1) ^ (v >> 31)) >>> 0;

/** One layer of small integers `k` and `d` on polygons or points; coordinates are tile units. */
function layerWriter(name) {
  const features = new Bytes(65536), geometry = new Bytes(256), tags = new Bytes(16), one = new Bytes(320);
  let count = 0;
  const feature = (type, k, d) => {
    tags.n = 0; tags.varint(0); tags.varint(k); tags.varint(1); tags.varint(d);
    one.n = 0; one.block(0x12, tags); one.varint(0x18); one.varint(type); one.block(0x22, geometry);
    features.block(0x12, one);
    count++;
  };
  return {
    get count() { return count; },
    /** A ring of n points in xy (x0, y0, x1, …), not closed. */
    polygon(xy, n, k, d) {
      geometry.n = 0; geometry.varint(9); geometry.varint(zigzag(xy[0])); geometry.varint(zigzag(xy[1])); geometry.varint(((n - 1) << 3) | 2);
      for (let i = 1; i < n; i++) { geometry.varint(zigzag(xy[2 * i] - xy[2 * i - 2])); geometry.varint(zigzag(xy[2 * i + 1] - xy[2 * i - 1])); }
      geometry.varint(15);
      feature(3, k, d);
    },
    point(x, y, k, d) { geometry.n = 0; geometry.varint(9); geometry.varint(zigzag(x)); geometry.varint(zigzag(y)); feature(1, k, d); },
    finish(tile) {
      if (!count) return;
      const layer = new Bytes(features.n + 512), value = new Bytes(4);
      layer.varint(0x78); layer.varint(2); layer.text(0x0a, name);
      layer.room(features.n); layer.b.set(features.b.subarray(0, features.n), layer.n); layer.n += features.n;
      layer.text(0x1a, 'k'); layer.text(0x1a, 'd');
      for (let v = 0; v < 64; v++) { value.n = 0; value.varint(0x28); value.varint(v); layer.block(0x22, value); }
      layer.varint(0x28); layer.varint(EXTENT);
      tile.block(0x1a, layer);
    },
  };
}

/* ---------- tile arithmetic ---------- */
const RAD = Math.PI / 180;
export const worldX = lng => (lng + 180) / 360;
export const worldY = lat => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / Math.PI) / 2;
const latOf = y => (360 / Math.PI) * Math.atan(Math.exp(Math.PI * (1 - 2 * y))) - 90;
/** [west, south, east, north] of a tile, grown by `margin` degrees. */
export const tileBox = ({z, x, y}, margin = 0) => { const n = 2 ** z; return [(x / n) * 360 - 180 - margin, latOf((y + 1) / n) - margin, ((x + 1) / n) * 360 - 180 + margin, latOf(y / n) + margin]; };
export const boxesTouch = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
/** How far a block reaches from the centre of its parent cell, in degrees, with room for the children that overhang. */
const REACH = Object.freeze({5: 0.13, 7: 0.02});

/** Work in slices of `budget` ms: `await pause()` gives the page its turn when the slice is used up, and stops a dropped tile. */
export function slices(signal, {budget = 8, now = () => performance.now(), turn = nextTurn} = {}) {
  let from = now();
  return async () => {
    if (signal?.aborted) throw Object.assign(new Error('dropped'), {name: 'AbortError'});
    if (now() - from < budget) return;
    await turn();
    if (signal?.aborted) throw Object.assign(new Error('dropped'), {name: 'AbortError'});
    from = now();
  };
}
const nextTurn = () => (globalThis.scheduler?.yield ? scheduler.yield() : new Promise(done => setTimeout(done, 0)));

/**
 * The maker of tiles. `source` gives the data: overview() → {6, 7}, index() → the 1 km index, cells(box) → the province
 * files whose cells may lie in a box, inside([lng, lat]) → whether a point is in the country. `keep` cells of outlines
 * stay in memory for the next tile, zoom or pattern.
 */
export function createTiler({h3, source, keep = 45000}) {
  const outlines = new Map(), centres = new WeakMap();
  let held = 0;

  /** Outlines of a block of cells in world units: {n, at: start of each cell, xy, c: centres}; the last ones are kept. */
  function shapes(key, n, idOf) {
    let block = outlines.get(key);
    if (block) { outlines.delete(key); outlines.set(key, block); return block; }
    const at = new Uint32Array(n + 1), c = new Float64Array(2 * n);
    let xy = new Float64Array(14 * n), used = 0;
    for (let i = 0; i < n; i++) {
      const id = idOf(i), ring = h3.cellToBoundary(id);
      if (used + 2 * ring.length > xy.length) { const more = new Float64Array(Math.max(xy.length * 1.5, used + 2 * ring.length)); more.set(xy); xy = more; }
      let sx = 0, sy = 0;
      for (const [lat, lng] of ring) { const x = worldX(lng), y = worldY(lat); xy[used++] = x; xy[used++] = y; sx += x; sy += y; }
      at[i + 1] = used / 2; c[2 * i] = sx / ring.length; c[2 * i + 1] = sy / ring.length;
    }
    block = {n, at, xy, c};
    outlines.set(key, block);
    held += n;
    for (const [old, b] of outlines) { if (held <= keep || old === key) break; outlines.delete(old); held -= b.n; }
    return block;
  }
  /** Centres of the parent cells of a file, once per file. */
  function parentCentres(file, n, idOf) {
    if (!centres.has(file)) centres.set(file, Float64Array.from({length: 2 * n}, (_, k) => { const [lat, lng] = h3.cellToLatLng(idOf(k >> 1)); return k & 1 ? lat : lng; }));
    return centres.get(file);
  }
  const inBox = (c, i, b) => c[2 * i] >= b[0] && c[2 * i] <= b[2] && c[2 * i + 1] >= b[1] && c[2 * i + 1] <= b[3];

  /** The parts of a level inside a tile: [{key, n, idOf, read(i) → [k, d]}]. */
  async function parts(level, tile, only) {
    const out = [];
    if (level === 6 || level === 7) {
      const table = (await source.overview())[level], box = tileBox(tile, REACH[5]), c = parentCentres(table, table.blocks.length, i => table.blocks[i].parent);
      table.blocks.forEach((b, i) => {
        if (inBox(c, i, box)) out.push({key: `${level}/${i}`, n: b.to - b.from, idOf: k => table.id(table.order[b.from + k]), read: k => { const r = table.order[b.from + k]; return [CLASS_OF[table.top[r]] || SERVICE_ONLY, densityIndex(table.density[r] / 10)]; }});
      });
    } else if (level === 8) {
      const index = await source.index(), box = tileBox(tile, REACH[5]), c = parentCentres(index, index.parents, index.parentId);
      for (let i = 0; i < index.parents; i++) if (inBox(c, i, box)) {
        const [from, to] = index.rows(i), rows = [];
        for (let r = from; r < to; r++) if (index.cells8.top[r] !== 255) rows.push(r);
        out.push({key: `8/${i}`, n: rows.length, idOf: k => index.id8(i, rows[k]), read: k => [CLASS_OF[index.cells8.top[rows[k]]], NO_DENSITY]});
      }
    } else {
      const box = tileBox(tile, REACH[7]);
      for (const file of await source.cells(tileBox(tile, 0.004), only)) {
        const c = parentCentres(file, file.parents, file.parentId), nine = level === 9;
        for (let i = 0; i < file.parents; i++) if (inBox(c, i, box)) {
          const [from, to] = nine ? file.rows9(i) : file.rows10(i), t = nine ? file.l9 : file.l10;
          out.push({key: `${level}/${file.code}/${file.release}/${i}`, n: to - from, idOf: k => (nine ? file.id9 : file.id10)(i, from + k),
            read: nine ? k => { const r = from + k, none = t.state[r] & 1; return [none ? SERVICE_ONLY : 0, none ? NO_DENSITY : densityIndex(t.density[r] / 10)]; }
              : k => [t.type[from + k] & 7, NO_DENSITY]});
        }
      }
    }
    return out;
  }

  /** The pattern of the streets: the one with the most street length in a wide cell (6, 7), or the one round a cell (9). */
  async function streetParts(level, tile, only) {
    const out = [];
    if (level <= 7) {
      const table = (await source.streetsOverview())[level], box = tileBox(tile, REACH[5]), c = parentCentres(table, table.parents, table.parentId);
      for (let i = 0; i < table.parents; i++) if (inBox(c, i, box)) { const [from, to] = table.rows(i); out.push({key: `streets${level}/${i}`, n: to - from, idOf: k => table.childOf(i, from + k), read: k => [table.kind[from + k], NO_DENSITY]}); }
      return out;
    }
    const box = tileBox(tile, REACH[7]);
    for (const file of await source.streets(tileBox(tile, 0.004), only)) {
      const c = parentCentres(file, file.parents, file.parentId);
      for (let i = 0; i < file.parents; i++) if (inBox(c, i, box)) { const [from, to] = file.rows(i); out.push({key: `streets9/${file.code}/${i}`, n: to - from, idOf: k => file.childOf(i, from + k), read: k => [file.kindAt(from + k) || SERVICE_ONLY, NO_DENSITY]}); }
    }
    return out;
  }

  /** The people who can drive in, by the middle place of a wide cell (6, 7) or by place (9). */
  async function peopleParts(level, tile, only) {
    const out = [], sample = share => (share === null || share === 255 ? NO_DENSITY : accessIndex(share));
    if (level <= 7) {
      const table = (await source.peopleOverview())[level], box = tileBox(tile, REACH[5]), c = parentCentres(table, table.parents, table.parentId);
      for (let i = 0; i < table.parents; i++) if (inBox(c, i, box)) { const [from, to] = table.rows(i); out.push({key: `people${level}/${i}`, n: to - from, idOf: k => table.childOf(i, from + k), read: k => [peopleIndex(table.in3[from + k]), sample(table.share[from + k])]}); }
      return out;
    }
    const box = tileBox(tile, REACH[7]);
    for (const file of await source.people(tileBox(tile, 0.004), only)) {
      const c = parentCentres(file, file.parents, file.parentId), {all3, in3} = file.places;
      for (let i = 0; i < file.parents; i++) if (inBox(c, i, box)) {
        const [from, to] = file.rows(i), rows = [];
        for (let r = from; r < to; r++) if (file.placeAt(r) >= 0) rows.push(r);
        if (rows.length) out.push({key: `people9/${file.code}/${i}`, n: rows.length, idOf: k => file.childOf(i, rows[k]), read: k => { const place = file.placeAt(rows[k]); return [peopleIndex(in3[place]), sample(shareOf(in3[place], all3[place]))]; }});
      }
    }
    return out;
  }

  /** The cells with no road in the source, as whole cells of the level on view (or of the 1 km index where that is enough). */
  async function emptyParts(level, tile, only) {
    const index = await source.index(), box = tileBox(tile, REACH[5]), c = parentCentres(index, index.parents, index.parentId), out = [], {pos, state} = index.cells8;
    const files = level >= 9 ? await source.cells(tileBox(tile, 0.004), only) : [], view = tileBox(tile, 0.012);
    for (let i = 0; i < index.parents; i++) if (inBox(c, i, box)) {
      const [from, to] = index.rows(i), parent = index.parentId(i), ids = [];
      if (level <= 7) { // a larger cell counts when every 1 km cell of the country inside it has no road
        const inner = 7 ** (8 - level);
        for (let r = from; r < to;) { const group = Math.floor(pos[r] / inner); let none = true; for (; r < to && Math.floor(pos[r] / inner) === group; r++) none &&= state[r] === 2; if (none) ids.push(childId(parent, group, level)); }
      } else if (level === 8) { for (let r = from; r < to; r++) if (state[r] === 2) ids.push(index.id8(i, r)); }
      else {
        for (let r = from; r < to; r++) {
          const id8 = index.id8(i, r), [lat, lng] = h3.cellToLatLng(id8);
          if (lng < view[0] || lng > view[2] || lat < view[1] || lat > view[3]) continue;
          if (state[r] === 2) { ids.push(id8); continue; }
          const border = h3.gridDisk(id8, 1).some(n => index.find(splitOf(n)) < 0);
          for (let k = 0; k < 7 ** (level - 8); k++) {
            const id = childId(id8, k, level);
            if (files.some(f => (level === 9 ? f.find9(id) : f.find10(id)) >= 0)) continue;
            if (border) { const [y, x] = h3.cellToLatLng(id); if (!source.inside([x, y])) continue; }
            ids.push(id);
          }
        }
      }
      if (ids.length) out.push({key: `n${level}/${i}${level >= 9 ? `/${tile.z}/${tile.x}/${tile.y}` : ''}`, n: ids.length, idOf: k => ids[k], read: () => [0, NO_DENSITY]});
    }
    return out;
  }

  /** One tile of a level (or of its cells with no road), as the bytes MapLibre reads. */
  async function make(level, tile, {what = 'streets', only = '', signal = null} = {}) {
    const pause = slices(signal), scale = 2 ** tile.z * EXTENT, x0 = tile.x * EXTENT, y0 = tile.y * EXTENT, xy = new Int32Array(24);
    const cells = layerWriter(what === 'none' ? 'n' : 'p'), points = layerWriter('c'), maker = {none: emptyParts, people: peopleParts, streets: streetParts, roads: parts}[what];
    for (const part of await maker(level, tile, only)) {
      await pause();
      const {at, xy: world, c} = shapes(part.key, part.n, part.idOf);
      for (let i = 0; i < part.n; i++) {
        let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
        const from = at[i], n = at[i + 1] - from;
        for (let v = 0; v < n; v++) {
          const x = Math.round(world[2 * (from + v)] * scale - x0), y = Math.round(world[2 * (from + v) + 1] * scale - y0);
          xy[2 * v] = x; xy[2 * v + 1] = y;
          if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y;
        }
        if (right < 0 || left > EXTENT || bottom < 0 || top > EXTENT) continue;
        const [k, d] = part.read(i);
        cells.polygon(xy, n, k, d);
        if (what === 'none' || what === 'people') continue;
        const cx = Math.round(c[2 * i] * scale - x0), cy = Math.round(c[2 * i + 1] * scale - y0);
        if (cx >= 0 && cx < EXTENT && cy >= 0 && cy < EXTENT) points.point(cx, cy, k, d);
      }
    }
    await pause();
    const tileBytes = new Bytes(1024);
    cells.finish(tileBytes);
    points.finish(tileBytes);
    return tileBytes.b.slice(0, tileBytes.n);
  }
  return {make, get held() { return held; }};
}

/**
 * The level a view reads. An open province is drawn cell by cell from farther out (`near`: a phone waits a little longer, since
 * each cell is a shape to draw). `roads`: the road through each cell has the 1 km level and the 143 m one instead of level 9.
 */
export function levelFor(zoom, {open = false, roads = false, near = 9} = {}) {
  if (zoom < (open ? 7 : 7.6)) return 6;
  if (roads) return zoom >= 13.4 ? 10 : zoom >= 9.1 ? 8 : 7;
  return zoom >= (open ? near : 10.5) ? 9 : 7;
}
/** How wide a cell of a level is, in metres, as the page says it (rounded; Thailand). */
export const CELL_METRES = Object.freeze({6: 7000, 7: 2600, 8: 1000, 9: 380, 10: 143});
export {childPosition, parentId};
