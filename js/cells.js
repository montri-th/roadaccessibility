/**
 * CityMETER · Road Accessibility — the reader of the release files (pure; no map, no page).
 *
 * The contract is docs/data-contract.md (`roadaccessibility-cells/1`): gzip around “RAC1” · uint32 length · a JSON head ·
 * columns aligned to 8 bytes, so every column opens as a typed array on the file's own bytes and nothing is copied. A
 * uint64 column (the ids of parent cells) opens as pairs of uint32, low word first, which is also how h3-js takes an id.
 *
 * Cells are stored as their position among the children of a parent cell. The id is put together here with the bit layout
 * of H3 (resolution in bits 52–55, one 3-bit digit per resolution), the same arithmetic as pipeline/ra_pack.py
 * `child_from_pos`; tests/cells.test.js compares it with the H3 library and with the pipeline's own fixture.
 *
 * Sentinels never leave this file as numbers: 255 and 65535 become null, a capped value says it is capped.
 */
export const CONTRACT = 'roadaccessibility-cells/1';
/** Release 0.1.0 names the streets round a cell by two axes at once: FABRIC[t][p] → FT1–FT8. The page draws the patterns of js/streets.js instead. */
export const FABRIC = Object.freeze([[8, 7, 6, 5], [8, 4, 4, 5], [1, 2, 3, 3], [1, 2, 3, 3]].map(Object.freeze));
const VIEWS = {uint8: Uint8Array, int8: Int8Array, uint16: Uint16Array, int16: Int16Array, uint32: Uint32Array, uint64: Uint32Array};

const fault = message => Object.assign(new Error(message), {phase: 'data-schema'});

/** The bytes inside a .gz file; a server that already unpacked it (Content-Encoding) is read as it is. */
export async function gunzip(buffer) {
  const b = new Uint8Array(buffer);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buffer;
  if (typeof DecompressionStream !== 'function') throw Object.assign(new Error('This browser cannot unpack gzip (DecompressionStream)'), {phase: 'browser'});
  return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** Unpacked bytes → {meta, tables: {name: {n, column: typed array}}}. Throws when the bytes are not the contract. */
export function parseRac(buffer) {
  if (buffer.byteLength < 8 || new TextDecoder('latin1').decode(new Uint8Array(buffer, 0, 4)) !== 'RAC1') throw fault('Not a RAC1 file');
  const length = new DataView(buffer).getUint32(4, true), base = 8 + length;
  if (base % 8 || base > buffer.byteLength) throw fault('RAC1 head is cut');
  let meta;
  try { meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, length))); } catch { throw fault('RAC1 head is not JSON'); }
  const tables = {};
  for (const [name, table] of Object.entries(meta.tables || {})) {
    const out = {n: table.n};
    for (const [column, {type, offset}] of Object.entries(table.columns)) {
      const View = VIEWS[type], count = type === 'uint64' ? 2 * table.n : table.n;
      if (!View) throw fault(`Unknown column type ${type}`);
      if (base + offset + count * View.BYTES_PER_ELEMENT > buffer.byteLength) throw fault(`Column ${name}.${column} is cut`);
      out[column] = new View(buffer, base + offset, count);
    }
    tables[name] = out;
  }
  const {tables: _, ...head} = meta;
  return {meta: head, tables};
}
/** A fetched .bin.gz → its tables. */
export const readRac = async buffer => parseRac(await gunzip(buffer));

/* ---------- ids: [low, high] 32-bit words of an H3 index ---------- */
const u32 = n => n >>> 0;
export const hexOf = ([lo, hi]) => (hi >>> 0).toString(16) + (lo >>> 0).toString(16).padStart(8, '0');
export const splitOf = hex => [parseInt(hex.slice(-8), 16) >>> 0, parseInt(hex.slice(0, -8), 16) >>> 0];
export const resolutionOf = ([, hi]) => (hi >>> 20) & 15;
const withResolution = (hi, res) => u32((hi & ~(15 << 20)) | (res << 20));
/** Bits of the digit of resolution r. Digits 6–15 stand in the low word, which holds every resolution this page reads. */
const shift = r => 3 * (15 - r);

/** The parent of a cell at resolution `res` (6–15 below, 5 and up through the low word's upper bits). */
export function parentId([lo, hi], res) {
  let l = lo;
  for (let r = res + 1; r <= resolutionOf([lo, hi]); r++) l |= 7 << shift(r);
  return [u32(l), withResolution(hi, res)];
}
/** The child of a parent cell at a position in H3's child order (no pentagon lies in Thailand). */
export function childId([lo, hi], position, childRes) {
  let l = lo, rest = position;
  for (let r = childRes; r > resolutionOf([lo, hi]); r--) {
    l = (l & ~(7 << shift(r))) | ((rest % 7) << shift(r));
    rest = Math.floor(rest / 7);
  }
  return [u32(l), withResolution(hi, childRes)];
}
/** Position of a cell among the children of its parent at `parentRes`. */
export function childPosition([lo, hi], parentRes) {
  let position = 0;
  for (let r = parentRes + 1; r <= resolutionOf([lo, hi]); r++) position = position * 7 + ((lo >>> shift(r)) & 7);
  return position;
}

/** The place of an id in a sorted column of pairs, or −1. */
function findPair(pairs, [lo, hi]) {
  let a = 0, b = pairs.length / 2 - 1;
  while (a <= b) {
    const m = (a + b) >> 1, h = pairs[2 * m + 1], l = pairs[2 * m];
    if (h === hi && l === lo) return m;
    if (h < hi || (h === hi && l < lo)) a = m + 1; else b = m - 1;
  }
  return -1;
}
/** The row of `value` in the sorted slice [from, to) of a column, or −1. */
function findIn(column, value, from = 0, to = column.length) {
  let a = from, b = to - 1;
  while (a <= b) {
    const m = (a + b) >> 1;
    if (column[m] === value) return m;
    if (column[m] < value) a = m + 1; else b = m - 1;
  }
  return -1;
}

/* ---------- one province: data/cells/<CODE>.bin.gz ---------- */
/**
 * Cells kept as positions under sorted parent cells, the way every table of the releases holds them: the rows of a parent, the
 * id of a row, and the row of an id (−1 when the table does not hold it).
 */
export function underParents(parents, pos, n, level, parentLevel) {
  const pair = i => [parents.cell[2 * i], parents.cell[2 * i + 1]], rows = i => [parents.start[i], i + 1 < parents.n ? parents.start[i + 1] : n];
  const parentAt = row => { let a = 0, b = parents.n - 1; while (a < b) { const m = (a + b + 1) >> 1; if (parents.start[m] <= row) a = m; else b = m - 1; } return a; };
  return {
    parents: parents.n, parentId: pair, rows,
    childOf: (i, row) => childId(pair(i), pos[row], level),
    id: row => childId(pair(parentAt(row)), pos[row], level),
    find(id) { const i = findPair(parents.cell, parentId(id, parentLevel)); return i < 0 ? -1 : findIn(pos, childPosition(id, parentLevel), ...rows(i)); },
  };
}

export const REACH_STATES = Object.freeze(['measured', 'not_yet', 'few_targets', 'not_connected', 'no_start_road']);
const missing = (v, none) => (v === none ? null : v);

export function openCells({meta, tables}) {
  const {parents, l9, l10, side9, axis10} = tables;
  if (!parents || !l9 || !l10) throw fault('Not a province file');
  const pair = i => [parents.cell[2 * i], parents.cell[2 * i + 1]];
  const rows9 = i => [parents.start9[i], i + 1 < parents.n ? parents.start9[i + 1] : l9.n];
  const rows10 = i => [parents.start10[i], i + 1 < parents.n ? parents.start10[i + 1] : l10.n];
  const find = (id, column, rows) => {
    const i = findPair(parents.cell, parentId(id, 7));
    return i < 0 ? -1 : findIn(column, childPosition(id, 7), ...rows(i));
  };

  return {
    code: meta.province || '', release: meta.release || '', parents: parents.n, n9: l9.n, n10: l10.n, l9, l10,
    parentId: pair, rows9, rows10,
    parentIndex: id => findPair(parents.cell, id),
    id9: (i, row) => childId(pair(i), l9.pos[row], 9),
    id10: (i, row) => childId(pair(i), l10.pos[row], 10),
    find9: id => find(id, l9.pos, rows9),
    find10: id => find(id, l10.pos, rows10),
    /** The streets round a place, and what can be reached from it. */
    read9(row) {
      const tp = l9.tp[row], state = l9.state[row], t = tp & 3, p = (tp >> 2) & 3, reachState = REACH_STATES[(state >> 1) & 7] || 'not_yet', measured = reachState === 'measured';
      // few_targets says there are too few cells inside 3 km; the 1 and 5 km circles still carry their own value or none.
      // not_connected stores 0 and is a sentence, never a number.
      const own = v => (measured || reachState === 'few_targets' ? missing(v, 255) : null), reach = v => (measured ? missing(v, 255) : null), detour = reach(l9.detour3[row]);
      return {
        t, p, fabric: FABRIC[t][p], serviceOnly: Boolean(state & 1),
        mainJunction: Boolean(tp & 16), accessControlled: Boolean(tp & 32), edge: Boolean(tp & 64), agencyLineMissing: Boolean(tp & 128),
        junctions: l9.junctions[row], fourWay: l9.four_way[row], deadEnds: l9.dead_ends[row], exits: l9.exits[row], density: l9.density[row] / 10,
        reachState, reach1: own(l9.reach1[row]), reach3: reach(l9.reach3[row]), reach5: own(l9.reach5[row]),
        sectors: [0, 1, 2, 3, 4, 5].map(k => reach(l9[`s${k}`][row])),
        oneway1: own(l9.oneway1[row]), oneway3: reach(l9.oneway3[row]),
        detour3: detour === null ? null : {ratio: 1 + detour / 50, capped: detour === 254},
      };
    },
    /** The roads of one cell about 143 m wide. */
    read10(row) {
      const type = l10.type[row], mask = l10.mask[row], junction = missing(l10.junction[row], 255), interchange = missing(l10.interchange[row], 255);
      return {
        frontage: type & 7, single: Boolean(type & 8), dividedMain: Boolean(type & 16), opposite: Boolean(type & 32), counted: Boolean(type & 64), unconnected: Boolean(type & 128),
        kinds: [1, 2, 3, 4, 5, 6, 7].filter(k => mask & (1 << (k - 1))), top: l10.top[row],
        depthMain: missing(l10.depth_main[row], 65535), exitDepth: missing(l10.exit_depth[row], 65535),
        enclaveKm: l10.enclave[row] ? {km: l10.enclave[row] * 0.05, capped: l10.enclave[row] === 255} : null,
        nextJunction: junction === null ? null : {metres: junction * 20, capped: junction === 254},
        interchange: interchange === null ? null : {km: interchange * 0.2, capped: interchange === 254},
      };
    },
    /** The two sides of a divided main road in a cell of the wider grid, or null. A: the left side facing `bearing`. */
    sides(row9) {
      const i = side9 ? findIn(side9.row, row9) : -1;
      if (i < 0) return null;
      const bearing = side9.bearing[i], turn = v => missing(v, 65535);
      return {
        bearing,
        a: {towards: bearing, reach1: missing(side9.reach1a[i], 255), reach3: missing(side9.reach3a[i], 255), turn: turn(side9.turn_ab[i])},
        b: {towards: (bearing + 180) % 360, reach1: missing(side9.reach1b[i], 255), reach3: missing(side9.reach3b[i], 255), turn: turn(side9.turn_ba[i])},
      };
    },
    /** The centre line of a divided main road in a frontage cell: its bearing and how far it lies right of the cell's centre. */
    axis(row10) {
      const i = axis10 ? findIn(axis10.row, row10) : -1;
      return i < 0 ? null : {bearing: axis10.bearing[i], offset: axis10.offset[i]};
    },
  };
}

/** Which side of a divided road a point is on: 'a' (left, facing the bearing) or 'b'; null within 6 m of the centre line. */
export function sideOf(point, centre, {bearing, offset}) {
  const b = (bearing * Math.PI) / 180, k = Math.cos((centre[1] * Math.PI) / 180);
  const east = (point[0] - centre[0]) * 111320 * k, north = (point[1] - centre[1]) * 110574;
  const right = east * Math.cos(b) - north * Math.sin(b) - offset;
  return Math.abs(right) < 6 ? null : right > 0 ? 'b' : 'a';
}

/* ---------- the country: data/occupancy.bin.gz and data/overview.bin.gz ---------- */
export const ROAD_STATES = Object.freeze(['road', 'service_or_track_only', 'no_road_in_source']);

/** Straight-line kilometres to the nearest road: 0 the road is in this cell, 254 that far or farther. */
const nearest = v => (v === 255 ? null : {km: v, capped: v === 254});

/**
 * The 1 km index of every cell in the country, with the cells just over the border line that hold a road inside it
 * (`borderCells`): they answer like any other, and the national totals leave them out.
 */
export function openIndex({meta, tables}) {
  const {parents, cells8} = tables, provinces = meta.provinces || [];
  if (!parents || !cells8 || !provinces.length) throw fault('Not the 1 km index');
  const pair = i => [parents.cell[2 * i], parents.cell[2 * i + 1]];
  const rows = i => [parents.start[i], i + 1 < parents.n ? parents.start[i + 1] : cells8.n];
  return {
    parents: parents.n, n: cells8.n, cells8, provinces, parentId: pair, rows,
    id8: (i, row) => childId(pair(i), cells8.pos[row], 8),
    /** The row of a cell of the index, −1 outside the country. */
    find(id) { const i = findPair(parents.cell, parentId(id, 5)); return i < 0 ? -1 : findIn(cells8.pos, childPosition(id, 5), ...rows(i)); },
    read: row => ({state: ROAD_STATES[cells8.state[row]], top: missing(cells8.top[row], 255), distAny: nearest(cells8.dist_any[row]), distMain: nearest(cells8.dist_main[row]), province: provinces[cells8.province[row]] || ''}),
  };
}

/** data/road-links.bin.gz: the record of the Road dataset whose counted section passes a frontage cell. Ids only, no counts. */
export function openLinks({meta, tables}) {
  const {parents, links10} = tables, sections = meta.sections;
  if (!parents || !links10 || !Array.isArray(sections)) throw fault('Not the road links');
  return {
    n: links10.n,
    find(id10) {
      const i = findPair(parents.cell, parentId(id10, 7));
      const row = i < 0 ? -1 : findIn(links10.pos, childPosition(id10, 7), parents.start[i], i + 1 < parents.n ? parents.start[i + 1] : links10.n);
      return row < 0 ? '' : sections[links10.section[row]] || '';
    },
  };
}

/** One level of the country view (7 km or 2.6 km cells): columns, and the rows cut into blocks that share a parent. */
export function openOverview({tables}) {
  const level = table => {
    if (!table) throw fault('Not the country view');
    const {cell, n} = table, order = Uint32Array.from({length: n}, (_, i) => i);
    let sorted = true;
    for (let i = 1; i < n && sorted; i++) sorted = cell[2 * i + 1] > cell[2 * i - 1] || (cell[2 * i + 1] === cell[2 * i - 1] && cell[2 * i] > cell[2 * i - 2]);
    if (!sorted) order.sort((a, b) => cell[2 * a + 1] - cell[2 * b + 1] || cell[2 * a] - cell[2 * b]);
    const id = row => [cell[2 * row], cell[2 * row + 1]], blocks = [];
    for (let k = 0; k < n; k++) {
      const parent = parentId(id(order[k]), 5), last = blocks.at(-1);
      if (last && last.parent[0] === parent[0] && last.parent[1] === parent[1]) last.to = k + 1;
      else blocks.push({parent, from: k, to: k + 1});
    }
    return {n, top: table.top, fabric: table.fabric, share: table.share, density: table.density, order, blocks, id, find: target => { const at = sorted ? findPair(cell, target) : -1; return at >= 0 ? at : sorted ? -1 : order.find(r => cell[2 * r] === target[0] && cell[2 * r + 1] === target[1]) ?? -1; }};
  };
  return {6: level(tables.cells6), 7: level(tables.cells7)};
}
