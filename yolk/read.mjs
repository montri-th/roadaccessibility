// Read the road access of one point from the Yolk import pack: one file per point; a point with no road of its own may need the files next to it.
// A file holds one level-4 cell, or one level-5 cell where the level-4 cell is in the list `split` of manifest.json.
// Nothing but h3-js is needed here, so a server, a worker or a page can import this file. The command line is lookup.mjs.
import { latLngToCell, cellToParent, cellToLatLng, gridRingUnsafe } from "h3-js";

const EARTH_R_M = 6371008.8, CLASSES = ["C1", "C2", "C3", "C4", "C5", "C6", "S", "U"];
const FABRIC = [[8, 7, 6, 5], [8, 4, 4, 5], [1, 2, 3, 3], [1, 2, 3, 3]];
const VIEW = { uint8: Uint8Array, int8: Int8Array, uint16: Uint16Array, int16: Int16Array, uint32: Uint32Array, uint64: BigUint64Array };

export function decode(bytes) {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), n = new DataView(buffer).getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n))), base = 8 + n, tables = {};
  for (const [name, t] of Object.entries(head.tables)) {
    tables[name] = Object.fromEntries(Object.entries(t.columns).map(([c, d]) => [c, new VIEW[d.type](buffer, base + d.offset, t.n)]));
  }
  return { head, tables };
}

const find = (cells, id) => {
  const key = BigInt("0x" + id); let lo = 0, hi = cells.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (cells[m] === key) return m; if (cells[m] < key) lo = m + 1; else hi = m - 1; }
  return -1;
};
const value = (x, none) => (x === none ? null : x);
/** The name of the file that holds a cell, without its extension. */
export const areaOf = (cell, split) => { const wide = cellToParent(cell, 4); return split.has(wide) ? cellToParent(cell, 5) : wide; };
const RINGS = 14; // about 1.7 km around the point

const metres = (a, b, c, d) => {
  const r = Math.PI / 180, p = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 2 * EARTH_R_M * Math.asin(Math.sqrt(p));
};

/** The nearest cell with a road that can be entered (frontage F2–F6), or null within RINGS rings. */
function nearestRoad(lat, lon, c10, openFor) {
  let best = null, last = RINGS;
  for (let k = 1; k <= last; k++) {
    for (const c of gridRingUnsafe(c10, k)) {
      const t = openFor(c); if (!t) continue;
      const i = find(t.l10.cell, c); if (i < 0) continue;
      const type = t.l10.type[i] & 7; if (type < 2 || type > 6) continue;
      const d = metres(lat, lon, ...cellToLatLng(c)); if (!best || d < best.d) best = { d, c, t, i, type };
    }
    if (best && last === RINGS) last = Math.min(RINGS, Math.ceil(k * 1.16) + 1); // a farther ring can still hold a nearer centre
  }
  if (!best) return null;
  const x = best.t.l10, k9 = find(best.t.l9.cell, cellToParent(best.c, 9)), y = best.t.l9, ok = k9 >= 0 && (y.state[k9] >> 1 & 7) === 0;
  return { distance_m: Math.round(best.d / 10) * 10, h3_10: best.c, type: "F" + best.type, top_class: CLASSES[x.top[best.i]], depth_from_main_m: value(x.depth_main[best.i], 65535), single_entrance: !!(x.type[best.i] >> 3 & 1),
    share_1km: ok ? value(y.reach1[k9], 255) : null, share_3km: ok ? value(y.reach3[k9], 255) : null, share_5km: ok ? value(y.reach5[k9], 255) : null };
}

/** Everything the pack knows about a point. `load(name)` returns the uncompressed bytes of a file of the pack, or null. `split` is the set of `split` in manifest.json. */
export function lookup(lat, lon, load, split) {
  const c10 = latLngToCell(lat, lon, 10), files = new Map();
  const openFor = (cell) => { const area = areaOf(cell, split); if (!files.has(area)) { const b = load(area + ".bin.gz"); files.set(area, b ? decode(b) : null); } return files.get(area)?.tables; };
  const t = openFor(c10);
  if (!t) return { state: "outside" };
  const { head } = files.get(areaOf(c10, split)), k8 = find(t.cells8.cell, latLngToCell(lat, lon, 8));
  if (k8 < 0) return { state: "outside" };
  const out = { state: "no_road_in_source", release: head.release, asOf: head.asOf, source: head.source, h3_10: c10,
    nearest_road_km: t.cells8.dist_any[k8] || null, nearest_main_road_km: t.cells8.dist_main[k8] || null };
  let axis = null;
  const near = () => { const r = nearestRoad(lat, lon, c10, openFor); if (r) out.nearest_road = r; };
  const k10 = find(t.l10.cell, c10), k9 = find(t.l9.cell, latLngToCell(lat, lon, 9));
  if (k10 >= 0) {
    const x = t.l10, v = x.type[k10], type = v & 7;
    // a yes-or-no answer is null where it was not worked out: ways out need a road that cars can use, counted sections were looked up on main roads only
    const ways = x.exit_depth[k10] !== 65535, main = (x.mask[k10] & 6) > 0, apart = !!(v >> 7 & 1);
    out.state = x.top[k10] <= 5 ? "road" : "service_or_track_only";
    out.frontage = { type: "F" + type, types_in_cell: [1, 2, 3, 4, 5, 6, 7].filter((n) => x.mask[k10] >> (n - 1) & 1).map((n) => "F" + n), top_class: CLASSES[x.top[k10]], single_entrance: ways ? !!(v >> 3 & 1) : null, divided_main: !!(v >> 4 & 1), both_directions_here: !!(v >> 5 & 1), counted_section: main ? !!(v >> 6 & 1) : null, main_not_connected: apart || x.depth_main[k10] !== 65535 ? apart : null,
      depth_from_main_m: value(x.depth_main[k10], 65535), dead_end_depth_m: value(x.exit_depth[k10], 65535), enclave_km: (v >> 3 & 1) ? x.enclave[k10] / 20 : null,
      next_junction_m: x.junction[k10] >= 254 ? null : x.junction[k10] * 20, interchange_km: x.interchange[k10] >= 254 ? null : x.interchange[k10] / 5, interchange_beyond_30_km: x.interchange[k10] === 254 };
    const a = Array.prototype.indexOf.call(t.axis10.row, k10);
    if (a >= 0) { axis = t.axis10.bearing[a]; out.frontage.side = side(lat, lon, c10, axis, t.axis10.offset[a]); }
    if (type === 1 || type === 7) near();
  } else {
    near();
    if (out.nearest_road) out.state = "no_road_here_road_near";
    else if (k9 >= 0) out.state = "no_road_here_service_or_track_near";
  }
  if (k9 >= 0) {
    const x = t.l9, tp = x.tp[k9], T = tp & 3, P = tp >> 2 & 3, st = ["measured", "not_yet", "few_targets", "not_connected", "no_start"][x.state[k9] >> 1 & 7], ok = st === "measured";
    if (!(x.state[k9] & 1)) out.fabric = { type: "FT" + FABRIC[T][P], t: "T" + T, p: "P" + P, junctions: x.junctions[k9], four_way: x.four_way[k9], dead_ends: x.dead_ends[k9], exits: x.exits[k9], road_km_per_km2: x.density[k9] / 10, access_controlled_road: !!(tp >> 5 & 1), window_at_edge: !!(tp >> 6 & 1) };
    out.reach = { state: st, reference_grid_percent: 64, share_1km: ok ? value(x.reach1[k9], 255) : null, share_3km: ok ? value(x.reach3[k9], 255) : null, share_5km: ok ? value(x.reach5[k9], 255) : null,
      sectors_3km: ok ? [0, 1, 2, 3, 4, 5].map((k) => value(x["s" + k][k9], 255)) : null, oneway_penalty_1km: ok ? value(x.oneway1[k9], 255) : null, oneway_penalty_3km: ok ? value(x.oneway3[k9], 255) : null, detour_3km: ok && x.detour3[k9] < 254 ? (100 + 2 * x.detour3[k9]) / 100 : null };
    const s = Array.prototype.indexOf.call(t.side9.row, k9);
    if (s >= 0) {
      const y = t.side9;
      out.reach.sides = { bearing: y.bearing[s], A: { share_1km: value(y.reach1a[s], 255), share_3km: value(y.reach3a[s], 255) }, B: { share_1km: value(y.reach1b[s], 255), share_3km: value(y.reach3b[s], 255) }, turnaround_ab_m: value(y.turn_ab[s], 65535), turnaround_ba_m: value(y.turn_ba[s], 65535) };
      // the two tables can write one road's bearing from opposite ends (179 and 2 degrees): the point keeps the letter of the sides above
      if (axis !== null && Math.abs(axis - y.bearing[s]) > 90) out.frontage.side.side = out.frontage.side.side === "A" ? "B" : "A";
    }
  }
  return out;
}

/** The same answer when files arrive over a network: `fetchBytes(name)` resolves to the uncompressed bytes of a file, or null. It asks for the point's own file first, then for the files next to it when they are needed. */
export async function lookupAsync(lat, lon, fetchBytes, split) {
  const have = new Map();
  for (;;) {
    const missing = [], answer = lookup(lat, lon, (name) => { if (!have.has(name)) missing.push(name); return have.get(name) ?? null; }, split);
    if (!missing.length) return answer;
    await Promise.all(missing.map(async (name) => have.set(name, await fetchBytes(name))));
  }
}

/** Which side of a divided road a point stands on, and the direction of the traffic that reaches it (Thailand drives on the left). */
export function side(lat, lon, cell, bearing, offset) {
  const [cLat, cLon] = cellToLatLng(cell), rad = Math.PI / 180, k = rad * EARTH_R_M, a = bearing * rad;
  const x = (lon - cLon) * k * Math.cos(cLat * rad), y = (lat - cLat) * k, right = x * Math.cos(a) - y * Math.sin(a) - offset;
  return right > 0 ? { side: "B", traffic_heading_deg: (bearing + 180) % 360 } : { side: "A", traffic_heading_deg: bearing % 360 };
}
