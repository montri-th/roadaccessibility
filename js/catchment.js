/**
 * CityMETER · Road Accessibility — the people who can drive in to a place (pure; no map, no page).
 *
 * The contract is docs/data-contract.md (`roadaccessibility-catchment/1`), written by pipeline/23_catchment_pack.py. A
 * province file is two parts: the first has the people of every cell that counts in a circle of the province and the totals
 * the map shows; the second has what one place needs, among it one bit for every cell of its 3 km circle: whether people
 * there can drive in within 3 km. The page adds the people of those cells up by direction and by area itself, so what it
 * writes and what it draws are the same count.
 *
 * What lies between: a side is said to have a river, a railway and so on between it and the place when the straight lines from
 * where the place is entered to at least half of its people who are not reached cross that line, or pass through that area for
 * at least 200 m. It says what lies there, not that it is the cause.
 */
import {hexOf, splitOf, underParents} from './cells.js';

export const CONTRACT = 'roadaccessibility-catchment/1';
export const INNER_M = 3000, OUTER_M = 5000;
/** A share of people is read only where at least this many live in the circle. */
export const LEAST_PEOPLE = 1000;
/** Rings of cells that hold every centre within 3 km (a cell is 0.33 km from the next at least). */
const RINGS = 12;
const EARTH_M = 6371008.8, RAD = Math.PI / 180;
const fault = message => Object.assign(new Error(message), {phase: 'data-schema'});
const persons = tenths => Math.floor(tenths / 10 + 0.5);

/** The great-circle distance in metres, as the pipeline measures it. */
export function metresBetween(lat1, lng1, lat2, lng2) {
  const h = Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lng2 - lng1) * RAD) / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.sqrt(h));
}
/** 0–5: north, north-east, south-east, south, south-west, north-west, each 60 degrees wide. */
export const sixth = (lat1, lng1, lat2, lng2) => Math.floor((((Math.atan2((lng2 - lng1) * Math.cos(lat1 * RAD), lat2 - lat1) / RAD) + 390) % 360) / 60);

/* ---------- the first part: who lives where, and what the map shows ---------- */
export function openPeople({meta, tables}) {
  const {parents, ground, places} = tables;
  if (meta.schema !== CONTRACT || meta.part !== 1 || !parents || !ground || !places) throw fault('Not the people of a province');
  const placeOf = new Int32Array(ground.n + 1), rowOf = new Uint32Array(places.n);
  let own = 0;
  for (let r = 0; r < ground.n; r++) { placeOf[r] = ground.place[r] === 2 ? own : -1; if (ground.place[r] === 2) rowOf[own++] = r; }
  if (own !== places.n) throw fault('Places do not match the ground');
  return {
    ...underParents(parents, ground.pos, ground.n, 9, 7), // `find`: −1 when nobody lives there and no road starts there
    code: meta.province, release: meta.release, units: meta.units, names: meta.names, n: places.n, ground, places, rowOf,
    placeAt: row => placeOf[row],
    unitOf: row => meta.units[ground.unit[row]] || '',
    roadName: place => meta.names[places.front[place]] || ['', ''],
  };
}

/** The share of the people of the circle who can drive in, 0–100, or null where too few live. */
export const shareOf = (got, all) => (all >= LEAST_PEOPLE ? Math.floor((100 * got) / all + 0.5) : null);

/* ---------- the second part: one place in detail ---------- */
export function openRoutes({meta, tables}, people) {
  const {jobs, sides, bits, lines, steps} = tables, stride = meta.maskBytes, n = meta.places, m = sides?.n || 0;
  if (meta.schema !== CONTRACT || meta.part !== 2 || !jobs || !bits || !lines || !steps || meta.province !== people.code || n !== people.n || jobs.n !== n + 2 * m) throw fault('Not the routes of this province');
  return {
    code: meta.province, jobs, lines, steps,
    /**
     * The two sides of the divided main road in the cell of a place: {bearing, road, own, a, b: their rows}, or null. Side A meets
     * traffic heading `bearing`. `own`: the place itself is entered from that road, from both sides together; else its nearest
     * road is another one.
     */
    sidesOf(place) { let a = 0, b = m - 1; while (a <= b) { const k = (a + b) >> 1; if (sides.place[k] === place) return {bearing: sides.bearing[k], road: sides.road[k], own: Boolean(sides.own[k]), a: n + k, b: n + m + k}; if (sides.place[k] < place) a = k + 1; else b = k - 1; } return null; },
    /** Whether the i-th cell of the circle is reached: by drivers coming in, or going out. */
    reaches(job, out) { const at = job * stride; return i => { const byte = bits.into[at + (i >> 3)] ^ (out ? bits.out[at + (i >> 3)] : 0); return Boolean((byte >> (i & 7)) & 1); }; },
    /**
     * The roads people come in by, the largest first: [{name, id, from (0–7, eight directions from north), share}], each the last
     * named main road of the way other than the one in front, or that one for those who use no other; and the share that uses
     * no named main road at all.
     */
    roadsOf(job) {
      const list = [];
      for (let i = 0; i < 4; i++) { const name = jobs[`road${i}`][job], share = jobs[`part${i}`][job]; if (name && share) list.push({name: people.names[name], id: name, from: (jobs.dirs[job] >> (3 * i)) & 7, share}); }
      return {list, none: jobs.part4[job]};
    },
  };
}

/** The cells within 3 km of a place in the order of the bits: [{row, lat, lng, metres, side}]. */
export function circleOf(h3, people, row) {
  const hex = hexOf(people.id(row)), [lat, lng] = h3.cellToLatLng(hex), out = [];
  for (const cell of h3.gridDisk(hex, RINGS)) {
    const r = people.find(splitOf(cell));
    if (r < 0) continue;
    const [y, x] = h3.cellToLatLng(cell), metres = metresBetween(lat, lng, y, x);
    if (metres <= INNER_M) out.push({row: r, cell, lat: y, lng: x, metres, side: r === row ? -1 : sixth(lat, lng, y, x)});
  }
  return {lat, lng, cells: out.sort((a, b) => a.row - b.row)};
}

/**
 * One place: {cell (15 digits), side: 'a' | 'b' | '' (both carriageways), out: whether vehicles leave the place}.
 * → {job, all, got, near, …, sides: [{all, got, units: [{at, all, got}]}] × 6, cells: [{cell, people, reached, side, …}], roads}
 */
export function readSite({h3, people, routes}, {cell, side = '', out = false}) {
  const row = people.find(splitOf(cell)), place = row < 0 ? -1 : people.placeAt(row);
  if (place < 0) return null;
  const pair = routes.sidesOf(place), job = side && pair ? pair[side] : place, {jobs} = routes, circle = circleOf(h3, people, row);
  if (circle.cells.length !== jobs.n3[job]) throw fault(`The circle has ${circle.cells.length} cells, not ${jobs.n3[job]}`);
  const reach = routes.reaches(job, out), sides = Array.from({length: 6}, () => ({all: 0, got: 0, units: new Map()}));
  let all = 0, got = 0;
  const cells = circle.cells.map((c, i) => {
    const people10 = people.ground.tenths[c.row], reached = reach(i), at = people.unitOf(c.row);
    all += people10; if (reached) got += people10;
    if (c.side >= 0) {
      const s = sides[c.side], u = s.units.get(at) || {at, all: 0, got: 0};
      s.all += people10; u.all += people10;
      if (reached) { s.got += people10; u.got += people10; }
      s.units.set(at, u);
    }
    return {...c, people: people10 / 10, reached, at};
  });
  const figures = j => Object.fromEntries(['in3', 'near3', 'out3', 'all5', 'in5', 'all1', 'in1'].map(k => [k, jobs[k][j]]));
  const frontId = side && pair ? pair.road : people.places.front[place];
  return {
    cell, row, place, job, side: side && pair ? side : '', out, lat: circle.lat, lng: circle.lng, start: [jobs.sx[job] * 2, jobs.sy[job] * 2], at: people.unitOf(row), front: people.names[frontId] || ['', ''], frontId, frontClass: people.places.cls[place],
    all: persons(all), got: persons(got), ...figures(job), all3: people.places.all3[place],
    sides: sides.map((s, k) => ({k, all: persons(s.all), got: persons(s.got), units: [...s.units.values()].map(u => ({at: u.at, all: persons(u.all), got: persons(u.got)})).sort((a, b) => b.all - a.all || (a.at < b.at ? -1 : 1))})),
    both: pair ? {bearing: pair.bearing, road: people.names[pair.road] || ['', ''], own: pair.own, a: figures(pair.a), b: figures(pair.b)} : null, cells, roads: routes.roadsOf(job),
  };
}

/* ---------- what lies between ---------- */
export const KINDS = Object.freeze(['', 'river', 'canal', 'rail', 'motorway', 'coast', 'water', 'airfield', 'military', 'campus', 'park']);
/** Areas are outlines: a place inside one is not cut off by it. */
const AREA = new Set([6, 7, 8, 9, 10]);
/** Between two lines crossed by about as many people, the one that is harder to cross is named. */
const WEIGHT = [0, 1, 0.75, 0.95, 0.95, 1, 0.95, 1, 1, 0.9, 0.9];
/** Lines within 3 km of a place in metres from it: [{key, kind, name, path: [[x, y], …]}]. */
export function linesNear(routes, people, {lat, lng}, reach = INNER_M) {
  const {lines, steps} = routes, kx = EARTH_M * RAD * Math.cos(lat * RAD), ky = EARTH_M * RAD, out = [];
  for (let i = 0; i < lines.n; i++) {
    const to = i + 1 < lines.n ? lines.start[i + 1] : steps.n, path = [];
    let x = lines.x0[i], y = lines.y0[i], left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
    for (let k = lines.start[i]; k <= to; k++) {
      const px = (x / 1e5 - lng) * kx, py = (y / 1e5 - lat) * ky;
      path.push([px, py]);
      if (px < left) left = px; if (px > right) right = px; if (py < low) low = py; if (py > high) high = py;
      if (k < to) { x += steps.dx[k]; y += steps.dy[k]; }
    }
    if (left > reach || right < -reach || low > reach || high < -reach) continue;
    const kind = lines.kind[i], name = lines.name[i];
    out.push({key: `${kind}/${name}`, kind, name: people.names[name] || ['', ''], path});
  }
  return out;
}
/** Where the segment from the start (0, 0) to (x, y) crosses the segment a–b, as a share of its length, or −1. */
function crossing(x, y, [ax, ay], [bx, by]) {
  const d = x * (by - ay) - y * (bx - ax);
  if (d === 0) return -1;
  const t = (ax * (by - ay) - ay * (bx - ax)) / d, u = (ax * y - ay * x) / d;
  return t > 0 && t < 1 && u >= 0 && u < 1 ? t : -1;
}
/** An area lies between only when the way passes through it for this long: a corner that is clipped does not. */
const THROUGH_M = 200;
/** How many metres of a way of length `metres` lie inside an outline it crosses at these shares; it starts outside. */
const within = (at, metres) => { at.sort((a, b) => a - b); let sum = 0; for (let i = 0; i < at.length; i += 2) sum += (at[i + 1] ?? 1) - at[i]; return sum * metres; };
/** Is the start inside the outline drawn by these lines (counted along a line to the east). */
const inside = paths => { let n = 0; for (const path of paths) for (let i = 1; i < path.length; i++) { const [[ax, ay], [bx, by]] = [path[i - 1], path[i]]; if (ay > 0 !== by > 0 && ax + ((0 - ay) / (by - ay)) * (bx - ax) > 0) n++; } return n % 2 === 1; };
/**
 * For each of the six sides: what lies between the place and most of its people who are not reached, or null.
 * → [{key, kind, name, people (of that side, not reached, behind it)} | null] × 6
 */
export function between(site, near) {
  const groups = new Map(), kx = EARTH_M * RAD * Math.cos(site.lat * RAD), ky = EARTH_M * RAD, [sx, sy] = site.start;
  for (const l of near) { const g = groups.get(l.key) || {kind: l.kind, name: l.name, paths: []}; g.paths.push(l.path.map(([x, y]) => [x - sx, y - sy])); groups.set(l.key, g); }
  for (const [key, g] of groups) if (AREA.has(g.kind) && inside(g.paths)) groups.delete(key);
  const lost = site.cells.filter(c => !c.reached && c.people > 0 && c.side >= 0).map(c => ({side: c.side, people: c.people, x: (c.lng - site.lng) * kx - sx, y: (c.lat - site.lat) * ky - sy}));
  const total = Array(6).fill(0), behind = Array.from({length: 6}, () => new Map());
  for (const c of lost) total[c.side] += c.people;
  for (const [key, g] of groups) {
    const area = AREA.has(g.kind);
    for (const c of lost) {
      const l = Math.min(0, c.x), r = Math.max(0, c.x), b = Math.min(0, c.y), t = Math.max(0, c.y), at = [];
      search: for (const path of g.paths) for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], z = path[i];
        if ((a[0] < l && z[0] < l) || (a[0] > r && z[0] > r) || (a[1] < b && z[1] < b) || (a[1] > t && z[1] > t)) continue;
        const share = crossing(c.x, c.y, a, z);
        if (share >= 0) { at.push(share); if (!area) break search; }
      }
      if (area ? within(at, Math.hypot(c.x, c.y)) >= THROUGH_M : at.length) behind[c.side].set(key, (behind[c.side].get(key) || 0) + c.people);
    }
  }
  return behind.map((m, k) => {
    let best = null;
    for (const [key, v] of m) { const {kind, name} = groups.get(key), score = v * WEIGHT[kind]; if (v >= total[k] / 2 && (!best || score > best.score || (score === best.score && key < best.key))) best = {key, kind, name, people: Math.round(v), score}; }
    return best;
  });
}

/* ---------- beside other places ---------- */
/** Places of the province with about as many people around (within a fifth): how the share of this one stands among theirs. */
export function peersOf(people, place) {
  const {all3, in3} = people.places, mine = all3[place], own = in3[place] / Math.max(mine, 1), low = mine / 1.2, high = mine * 1.2, shares = [];
  if (mine < LEAST_PEOPLE) return null;
  for (let i = 0; i < people.n; i++) if (i !== place && all3[i] >= low && all3[i] <= high) shares.push(in3[i] / all3[i]);
  if (shares.length < 30) return null;
  shares.sort((a, b) => a - b);
  const under = shares.filter(s => s < own).length;
  return {n: shares.length, middle: Math.floor(100 * shares[(shares.length - 1) >> 1] + 0.5), rank: Math.round((100 * under) / shares.length)};
}

/** The places of an area by the people who can drive in: the largest, none nearer to another than `metres`. `within(unit)` keeps the area. */
export function topPlaces(h3, people, {within, most = 5, metres = 1000, value = i => people.places.in3[i], keep = () => true}) {
  const rows = [];
  for (let i = 0; i < people.n; i++) if (keep(i) && within(people.unitOf(people.rowOf[i]))) rows.push(i);
  rows.sort((a, b) => value(b) - value(a) || a - b);
  const out = [];
  for (const i of rows) {
    if (value(i) <= 0 || out.length === most) break;
    const cell = hexOf(people.id(people.rowOf[i])), [lat, lng] = h3.cellToLatLng(cell);
    if (out.every(o => metresBetween(lat, lng, o.lat, o.lng) >= metres)) out.push({cell, place: i, lat, lng, at: people.unitOf(people.rowOf[i]), road: people.roadName(i), all3: people.places.all3[i], in3: people.places.in3[i]});
  }
  return out;
}

/* ---------- the country view ---------- */
/** The people's part of data/access/TH.bin → {6, 7}: the middle place of each wide cell, under parents of level 5 (js/cell-tiles.js). */
export function openPeopleOverview({meta, tables}) {
  if (meta.schema !== CONTRACT) throw fault('Not the country view of the people');
  const level = res => {
    const table = tables[`cells${res}`], parents = tables[`parents${res}`];
    if (!table || !parents) throw fault('Not the country view of the people');
    return {...underParents(parents, table.pos, table.n, res, 5), n: table.n, in3: table.in3, all3: table.all3, share: table.share, places: table.places};
  };
  return {6: level(6), 7: level(7)};
}

/* ---------- what stands round a place ---------- */
/*
 * The family's public pack of points (../administrativearea/data/market/points/<CODE>.json, schema citymeter-market/1) has
 * the places of its registers with a weight where the register counts one: pupils, beds, rooms, workers, homes. Here each is
 * put in its cell of the 3 km circle, so it is either reached or not, the way its people are. A point is a record of a
 * register, never a number of customers; a set that the province lacks is absent, not zero. The same pack names the
 * neighbourhoods and the centres, which name the six sides of a place better than a compass does.
 */
export const POINTS = '../administrativearea/data/market/points/';
export const POINTS_INDEX = '../administrativearea/data/market/index.json';
/** Places that draw people, with the word for what their register counts; `min` keeps a figure too small to say out. */
export const MAGNETS = Object.freeze([
  ['school', 'นักเรียน', 'pupils'], ['university', '', ''], ['hospital', 'เตียง', 'beds'], ['office', '', ''], ['transit', '', ''], ['hotel', 'ห้อง', 'rooms'],
  ['factory', 'คนงาน', 'workers'], ['condominium', 'ยูนิต', 'homes'], ['housingestate', 'หลัง', 'homes'], ['shoppingcenter', '', ''], ['touristdestination', '', ''],
].map(Object.freeze));
/** Kinds of shops the reader can count among the reached cells; the order of the list. */
export const SHOPS = Object.freeze(['restaurant', 'grocery', 'pharmacy', 'bank', 'carservice', 'beautystores', 'beautyclinic', 'fitness', 'apparel', 'furniture', 'goldshops', 'opticalshops', 'hobbystores', 'sportstores', 'pet', 'playground', 'salonbarber', 'massagespa', 'nail', 'camera', 'marketfoodcourt']);

/** Every set within the circle of a site: {id: {all, got, weight, weightGot, sides: [{all, got} × 6]}}. `points` is what js/shell/market.js decodePoints gives. */
export function placesAround(h3, points, site) {
  const cells = new Map(site.cells.map(c => [c.cell, c])), out = {}, band = (INNER_M + 400) / 111000, wide = band / Math.cos((site.lat * Math.PI) / 180);
  for (const part of [points.sets, points.edge]) for (const [id, set] of Object.entries(part || {})) {
    if (id.includes('.')) continue;                                     // a kind of a set, made on demand by the shared reader
    for (let i = firstFrom(set.lat, site.lat - band); i < set.n && set.lat[i] <= site.lat + band; i++) {
      const lat = set.lat[i], lng = set.lon[i];
      if (lng < site.lng - wide || lng > site.lng + wide) continue;
      const cell = h3.latLngToCell(lat, lng, 9);
      let c = cells.get(cell);
      if (!c) { const [y, x] = h3.cellToLatLng(cell); c = {reached: false, side: metresBetween(site.lat, site.lng, y, x) <= INNER_M ? sixth(site.lat, site.lng, y, x) : -2}; cells.set(cell, c); }
      if (c.side === -2) continue;
      const r = (out[id] ||= {all: 0, got: 0, weight: 0, weightGot: 0, sides: Array.from({length: 6}, () => ({all: 0, got: 0}))}), w = set.w?.[i] || 0;
      r.all++; r.weight += w;
      if (c.side >= 0) r.sides[c.side].all++;
      if (c.reached) { r.got++; r.weightGot += w; if (c.side >= 0) r.sides[c.side].got++; }
    }
  }
  return out;
}
function firstFrom(sorted, value) { let a = 0, b = sorted.length; while (a < b) { const m = (a + b) >> 1; if (sorted[m] < value) a = m + 1; else b = m; } return a; }

/**
 * A name for each of the six sides from the neighbourhoods and centres that lie there, or null: the nearest neighbourhood
 * between 400 m and 3.2 km, else the nearest centre. → [{th, en, metres} | null] × 6, and the neighbourhood the place is in.
 */
export function sideNames(points, site) {
  const near = Array(6).fill(null);
  let here = null;
  const place = (list, at) => { for (const x of list || []) { const {th, en, lng, lat, area} = at(x), metres = metresBetween(site.lat, site.lng, lat, lng); if (metres < 400 || metres < Math.sqrt((area || 0) / Math.PI)) { if (area && (!here || metres < here.metres)) here = {th, en, metres}; continue; } if (metres > 3200) continue; const k = sixth(site.lat, site.lng, lat, lng); if (!near[k] || (near[k].from === list && metres < near[k].metres)) near[k] = {th, en, metres, from: list}; } };
  place(points?.hoods, h => ({th: h[1], en: h[2], lng: h[3], lat: h[4], area: h[5]}));
  place(points?.venues, v => ({th: v[1], en: v[2], lng: v[4], lat: v[5]}));
  return {sides: near.map(n => n && {th: n.th, en: n.en || '', metres: n.metres}), here};
}
