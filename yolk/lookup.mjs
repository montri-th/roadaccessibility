// Read the road access of one point from the Yolk import pack: one file per point.
// usage: node yolk/lookup.mjs <pack dir> <lat> <lon>          one point
//        node yolk/lookup.mjs <pack dir> --fixtures <file>    check every point of a fixture file
import { readFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";
import { latLngToCell, cellToParent, cellToLatLng } from "h3-js";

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

/** Everything the pack knows about a point. `load(name)` returns the uncompressed bytes of a file of the pack, or null. */
export function lookup(lat, lon, load) {
  const c10 = latLngToCell(lat, lon, 10), bytes = load(cellToParent(c10, 5) + ".bin.gz");
  if (!bytes) return { state: "outside" };
  const { head, tables: t } = decode(bytes), k8 = find(t.cells8.cell, latLngToCell(lat, lon, 8));
  if (k8 < 0) return { state: "outside" };
  const out = { state: "no_road_in_source", release: head.release, asOf: head.asOf, source: head.source, h3_10: c10,
    nearest_road_km: t.cells8.dist_any[k8] || null, nearest_main_road_km: t.cells8.dist_main[k8] || null };
  const k10 = find(t.l10.cell, c10), k9 = find(t.l9.cell, latLngToCell(lat, lon, 9));
  if (k10 >= 0) {
    const x = t.l10, v = x.type[k10], type = v & 7;
    out.state = x.top[k10] <= 5 ? "road" : "service_or_track_only";
    out.frontage = { type: "F" + type, top_class: CLASSES[x.top[k10]], single_entrance: !!(v >> 3 & 1), divided_main: !!(v >> 4 & 1), both_directions_here: !!(v >> 5 & 1), counted_section: !!(v >> 6 & 1), main_not_connected: !!(v >> 7 & 1),
      depth_from_main_m: value(x.depth_main[k10], 65535), dead_end_depth_m: value(x.exit_depth[k10], 65535), enclave_km: (v >> 3 & 1) ? x.enclave[k10] / 20 : null,
      next_junction_m: x.junction[k10] >= 254 ? null : x.junction[k10] * 20, interchange_km: x.interchange[k10] >= 254 ? null : x.interchange[k10] / 5, interchange_beyond_30_km: x.interchange[k10] === 254 };
    const a = Array.prototype.indexOf.call(t.axis10.row, k10);
    if (a >= 0) out.frontage.side = side(lat, lon, c10, t.axis10.bearing[a], t.axis10.offset[a]);
  } else if (k9 >= 0) out.state = t.l9.state[k9] & 1 ? "no_road_here_service_or_track_near" : "no_road_here_road_near";
  if (k9 >= 0) {
    const x = t.l9, tp = x.tp[k9], T = tp & 3, P = tp >> 2 & 3, st = ["measured", "not_yet", "few_targets", "not_connected", "no_start"][x.state[k9] >> 1 & 7], ok = st === "measured";
    if (!(x.state[k9] & 1)) out.fabric = { type: "FT" + FABRIC[T][P], t: "T" + T, p: "P" + P, junctions: x.junctions[k9], four_way: x.four_way[k9], dead_ends: x.dead_ends[k9], exits: x.exits[k9], road_km_per_km2: x.density[k9] / 10, access_controlled_road: !!(tp >> 5 & 1), window_at_edge: !!(tp >> 6 & 1) };
    out.reach = { state: st, reference_grid_percent: 64, share_1km: ok ? value(x.reach1[k9], 255) : null, share_3km: ok ? value(x.reach3[k9], 255) : null, share_5km: ok ? value(x.reach5[k9], 255) : null,
      sectors_3km: ok ? [0, 1, 2, 3, 4, 5].map((k) => value(x["s" + k][k9], 255)) : null, oneway_penalty_1km: ok ? value(x.oneway1[k9], 255) : null, oneway_penalty_3km: ok ? value(x.oneway3[k9], 255) : null, detour_3km: ok && x.detour3[k9] < 254 ? 1 + x.detour3[k9] / 50 : null };
    const s = Array.prototype.indexOf.call(t.side9.row, k9);
    if (s >= 0) {
      const y = t.side9;
      out.reach.sides = { bearing: y.bearing[s], A: { share_1km: value(y.reach1a[s], 255), share_3km: value(y.reach3a[s], 255) }, B: { share_1km: value(y.reach1b[s], 255), share_3km: value(y.reach3b[s], 255) }, turnaround_ab_m: value(y.turn_ab[s], 65535), turnaround_ba_m: value(y.turn_ba[s], 65535) };
    }
  }
  return out;
}

/** Which side of a divided road a point stands on, and the direction of the traffic that reaches it (Thailand drives on the left). */
export function side(lat, lon, cell, bearing, offset) {
  const [cLat, cLon] = cellToLatLng(cell), rad = Math.PI / 180, k = rad * EARTH_R_M, a = bearing * rad;
  const x = (lon - cLon) * k * Math.cos(cLat * rad), y = (lat - cLat) * k, right = x * Math.cos(a) - y * Math.sin(a) - offset;
  return right > 0 ? { side: "B", traffic_heading_deg: (bearing + 180) % 360 } : { side: "A", traffic_heading_deg: bearing % 360 };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const [dir, a, b] = process.argv.slice(2), load = (n) => (existsSync(join(dir, n)) ? gunzipSync(readFileSync(join(dir, n))) : null);
  if (a === "--fixtures") {
    const f = JSON.parse(readFileSync(b, "utf8")); let bad = 0;
    for (const p of f.points) { const got = JSON.stringify(lookup(p.lat, p.lon, load)), same = got === JSON.stringify(p.expected); if (!same) { bad++; console.log("DIFFERENT", p.id, got); } }
    console.log(`${f.points.length - bad} / ${f.points.length} points equal`); process.exit(bad ? 1 : 0);
  }
  console.log(JSON.stringify(lookup(Number(a), Number(b), load), null, 1));
}
