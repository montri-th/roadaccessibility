/**
 * CityMETER · Road Accessibility — what the page reads, and when.
 *
 * The release (docs/data-contract.md) comes from data/: index.json first, which lists every other file with its size and
 * SHA-256. Each file is asked for by its own hash (?v=<12 hex>), so a page never pairs files of two releases, and its
 * bytes are checked before use. Outlines and names come from two sibling demos by relative address. Files arrive when a
 * view needs them:
 *
 *   index, areas/provinces, overview     the first view
 *   occupancy                            the 1 km level, a picked place, the “no road in the source” pattern
 *   cells/<CODE>                         a province in view up close, a picked place; the last few are kept
 *   areas/units, outlines of a province  an open province
 *   road-links                           a picked place on a road an agency counts
 *
 * How a place is reached — the pattern of the streets round it, and the people who can drive in — is a release of its own in
 * data/access/ with its own index.json: totals by area and by city, a country view, and one file per province. A file with
 * parts is read as it arrives: the streets come first, so the map answers from them while the people still travel.
 *
 *   access/index, areas, TH              the first view
 *   access/<CODE>                        an open province, a province in view up close, a picked place
 *   access/units                         an open province
 *
 * No release yet: index.json is not there (or the host answers with a page) and `index()` gives null; the page then says
 * that it has no data. That is a state of its own, never an empty map that could read as “no roads”.
 */
import {readRac, openCells, openIndex, openLinks, openOverview} from './cells.js';
import {openPeople, openPeopleOverview, openRoutes} from './catchment.js';
import {openStreets, openStreetsOverview} from './streets.js';

export const ACCESS_CONTRACT = 'roadaccessibility-access/1';

/** Right after a release a large file can take tens of seconds to arrive, so each may take 90 s (citymeter-shell 0.7.1). */
export const DATA_WAIT_MS = 90000;
export const OUTLINES = '../administrativearea/data/provinces.geojson';
export const FRAMES = '../pharmacy/data/frames/';
export const PLACES = '../pharmacy/data/area-index.json';
/** The outlines of the municipalities of a province, as the Administrative Area demo draws them. */
export const CITY_FRAMES = '../administrativearea/data/frames/';

const problem = (message, more) => Object.assign(new Error(message), more);
/** A file that is not there: HTTP 404 or 410, or a host that answers a missing path with its home page. */
export const isMissing = error => Boolean(error?.missing);

async function get(path, {fetcher, cache}) {
  let response;
  try { response = await fetcher(path, {cache, signal: AbortSignal.timeout(DATA_WAIT_MS)}); } catch (cause) { throw problem(`${path}: ${cause.message}`, {phase: 'data', resource: path, cause}); }
  if (!response.ok) throw problem(`${path}: HTTP ${response.status}`, {phase: 'data', resource: path, status: response.status, missing: response.status === 404 || response.status === 410});
  if (/text\/html/i.test(response.headers.get('content-type') || '')) throw problem(`${path}: a page, not a file`, {phase: 'data', resource: path, status: 404, missing: true});
  try { return await response.arrayBuffer(); } catch (cause) { throw problem(`${path}: ${cause.message}`, {phase: 'data', resource: path, cause}); }
}
const parse = (buffer, path) => { try { return JSON.parse(new TextDecoder().decode(buffer)); } catch { throw problem(`${path}: not JSON`, {phase: 'data-schema', resource: path}); } };
const hex = buffer => Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('');

export function createStore({base = 'data/', fetcher = (...a) => fetch(...a), keep = 6, onFail = () => {}} = {}) {
  let head = null;
  const once = new Map(), provinces = new Map(), opened = new Map(), reached = new Map(), openedStreets = new Map(), openedPeople = new Map();

  /** One task per key; a failed one is forgotten, so the next view that needs the file asks again. */
  const task = (map, key, work) => {
    if (map.has(key)) return map.get(key);
    const run = work().catch(error => { if (map.get(key) === run) map.delete(key); onFail(key, error); throw error; });
    map.set(key, run);
    return run;
  };
  /** A file of the release: listed in the index, asked for by its hash, its bytes checked. */
  async function file(name) {
    const entry = head?.files?.[name];
    if (!entry) throw problem(`${name}: not in this release`, {phase: 'data', resource: name, status: 404, missing: true});
    const path = `${base}${name}?v=${String(entry.sha256).slice(0, 12)}`, buffer = await get(path, {fetcher, cache: 'default'});
    // a server may unpack .gz on its own; then the bytes are not the listed ones and the reader checks the content
    const asListed = !name.endsWith('.gz') || new Uint8Array(buffer, 0, 1)[0] === 0x1f;
    if (asListed && globalThis.crypto?.subtle && hex(await crypto.subtle.digest('SHA-256', buffer)) !== entry.sha256) throw problem(`${name}: not the file of this release`, {phase: 'data', resource: path});
    return buffer;
  }
  const json = async (name, schema) => {
    const doc = parse(await file(name), name);
    if (doc?.schema !== schema) throw problem(`${name}: not ${schema}`, {phase: 'data-schema', resource: name});
    return doc;
  };
  /* ---------- how a place is reached: data/access/ ---------- */
  let access = null;
  const ACCESS = `${base}access/`, checked = async (bytes, sha, path) => {
    if (globalThis.crypto?.subtle && hex(await crypto.subtle.digest('SHA-256', bytes)) !== sha) throw problem(`${path}: not the file of this release`, {phase: 'data', resource: path});
    return bytes;
  };
  const accessEntry = name => { const entry = access?.files?.[name]; if (!entry) throw problem(`access/${name}: not in this release`, {phase: 'data', resource: name, status: 404, missing: true}); return {entry, path: `${ACCESS}${name}?v=${String(entry.sha256).slice(0, 12)}`}; };
  const accessJson = async name => {
    const {entry, path} = accessEntry(name), doc = parse(await checked(await get(path, {fetcher, cache: 'default'}), entry.sha256, path), name);
    if (doc?.schema !== ACCESS_CONTRACT) throw problem(`${name}: not ${ACCESS_CONTRACT}`, {phase: 'data-schema', resource: name});
    return doc;
  };
  /** A file in parts → one promise per part, each settled with its tables as soon as its own bytes are in. */
  function inParts(name) {
    const {entry, path} = accessEntry(name), ends = entry.parts.reduce((list, p) => [...list, (list.at(-1) || 0) + p.bytes], []), waiting = entry.parts.map(() => { let settle; const bytes = new Promise((resolve, reject) => { settle = {resolve, reject}; }); return {...settle, bytes}; });
    const parts = waiting.map(async (w, i) => readRac(await checked(await w.bytes, entry.parts[i].sha256, path)));
    for (const p of parts) p.catch(() => {});
    (async () => {
      try {
        const response = await fetcher(path, {cache: 'default', signal: AbortSignal.timeout(DATA_WAIT_MS)});
        if (!response.ok) throw problem(`${path}: HTTP ${response.status}`, {phase: 'data', resource: path, status: response.status, missing: response.status === 404 || response.status === 410});
        const all = new Uint8Array(entry.bytes), reader = response.body?.getReader?.();
        let at = 0, told = 0;
        const take = chunk => {
          if (at + chunk.length > all.length) throw problem(`${path}: longer than its release says`, {phase: 'data', resource: path});
          all.set(chunk, at); at += chunk.length;
          for (; told < ends.length && at >= ends[told]; told++) waiting[told].resolve(all.slice(ends[told] - entry.parts[told].bytes, ends[told]).buffer);
        };
        if (reader) for (;;) { const {done, value} = await reader.read(); if (done) break; take(value); } else take(new Uint8Array(await response.arrayBuffer()));
        if (at !== all.length) throw problem(`${path}: cut short`, {phase: 'data', resource: path});
      } catch (error) { for (const w of waiting) w.reject(error); }
    })();
    return parts;
  }
  const sibling = async path => parse(await get(path, {fetcher, cache: 'default'}), path);

  return {
    get head() { return head; },
    /** The head of the release, or null when there is no release yet. */
    index: () => task(once, 'index', async () => {
      const path = `${base}index.json`;
      let doc;
      try { doc = parse(await get(path, {fetcher, cache: 'no-cache'}), path); } catch (error) { if (isMissing(error)) return null; throw error; }
      if (doc?.schema !== 'roadaccessibility-index/1' || !doc.files || !doc.release) throw problem(`${path}: not a release of this page`, {phase: 'data-schema', resource: path});
      // the day the roads were read: the release names it, else the time stamp of the country file it was made from
      head = {...doc, asOf: doc.asOf || doc.input?.osmReplicationTimestamp || ''};
      return head;
    }),
    country: () => task(once, 'areas', () => json('areas/provinces.json', 'roadaccessibility-areas/1')),
    units: () => task(once, 'units', () => json('areas/units.json', 'roadaccessibility-areas/1')),
    overview: () => task(once, 'overview', async () => openOverview(await readRac(await file('overview.bin.gz')))),
    occupancy: () => task(once, 'occupancy', async () => openIndex(await readRac(await file('occupancy.bin.gz')))),
    links: () => task(once, 'links', async () => openLinks(await readRac(await file('road-links.bin.gz')))),
    /** The cells of one province; the few used last stay in memory. */
    cells(code) {
      const run = task(provinces, code, async () => { const cells = openCells(await readRac(await file(`cells/${code}.bin.gz`))); opened.set(code, cells); return cells; });
      provinces.delete(code); provinces.set(code, run); // the newest at the end
      for (const old of provinces.keys()) { if (provinces.size <= keep) break; if (old !== code && opened.has(old)) { provinces.delete(old); opened.delete(old); } }
      return run;
    },
    get accessHead() { return access; },
    /** The head of the release of the streets and the people, or null when it is not there: the page then has the roads alone. */
    accessIndex: () => task(once, 'access', async () => {
      const path = `${ACCESS}index.json`;
      let doc;
      try { doc = parse(await get(path, {fetcher, cache: 'no-cache'}), path); } catch (error) { if (isMissing(error)) return null; throw error; }
      if (doc?.schema !== ACCESS_CONTRACT || !doc.files || !doc.release) throw problem(`${path}: not a release of this page`, {phase: 'data-schema', resource: path});
      return (access = doc);
    }),
    /** The totals of the country, the provinces and the cities; those of districts and subdistricts. */
    accessAreas: () => task(once, 'access-areas', () => accessJson('areas.json')),
    accessUnits: () => task(once, 'access-units', () => accessJson('units.json')),
    countryParts: () => task(once, 'access-country', async () => inParts('TH.bin')),
    streetsOverview() { return this.countryParts().then(async ([streets]) => openStreetsOverview(await streets)); },
    peopleOverview() { return this.countryParts().then(async ([, people]) => openPeopleOverview(await people)); },
    /** One province: {streets, people, routes}, three promises that settle one after the other; the few used last stay in memory. */
    reach(code) {
      const run = task(reached, code, async () => {
        const [a, b, c] = inParts(`${code}.bin`), streets = a.then(openStreets), people = b.then(openPeople), routes = Promise.all([people, c]).then(([head, tables]) => openRoutes(tables, head));
        for (const [part, name] of [[people, 'people'], [routes, 'people']]) part.catch(error => { if (reached.get(code) === run) reached.delete(code); onFail(`${name}/${code}`, error); });
        people.then(p => { if (reached.get(code) === run) openedPeople.set(code, p); }, () => {});
        openedStreets.set(code, await streets);
        return {streets, people, routes};
      });
      reached.delete(code); reached.set(code, run); // the newest at the end
      for (const old of reached.keys()) { if (reached.size <= keep) break; if (old !== code && openedStreets.has(old)) { reached.delete(old); openedStreets.delete(old); openedPeople.delete(old); } }
      return run;
    },
    /** How the streets join round every cell of a province; who lives where in it; the same with what one place needs. */
    streets(code) { return this.reach(code).then(r => r.streets); },
    people(code) { return this.reach(code).then(r => r.people); },
    async routes(code) { const r = await this.reach(code); return {people: await r.people, routes: await r.routes}; },
    openedStreets: () => [...openedStreets.values()],
    openedPeople: () => [...openedPeople.values()],
    accessCodes: () => Object.keys(access?.provinces || {}),
    /** The provinces in memory, for a reading that cannot wait (a tip under the pointer). */
    opened: () => [...opened.values()],
    openedAt: code => opened.get(code) || null,
    /** The province codes this release has cells for, with the box of each: [west, south, east, north]. */
    boxes: () => Object.entries(head?.provinces || {}).map(([code, p]) => [code, p.bounds]).filter(([, b]) => Array.isArray(b)),
    outlines: () => task(once, 'outlines', () => sibling(OUTLINES)),
    frame: code => task(once, `frame/${code}`, async () => {
      const doc = await sibling(`${FRAMES}${code}.json`);
      if (!Array.isArray(doc?.areas?.features) || !Array.isArray(doc?.districts?.features)) throw problem(`${code}: not an outline file`, {phase: 'data-schema', resource: `${FRAMES}${code}.json`});
      return doc;
    }),
    /** The outline of a municipality, found by its box, since the file has no codes; null when the file has none like it. */
    cityOutline: (code, box) => task(once, `cities/${code}`, () => sibling(`${CITY_FRAMES}${code}.json`)).then(doc => byBox(doc?.units?.features || [], box)),
    places: () => task(once, 'places', () => sibling(PLACES)),
  };
}

/** The outline whose box is the nearest to [west, south, east, north], or null when none is within about 1 km on every side. */
export function byBox(features, box) {
  let best = null, off = 0.01; // the 226 municipalities lie within 0.008 degrees of their own box and over 0.011 from any other
  for (const f of features) {
    const g = f.geometry, polygons = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [], b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [outer] of polygons) for (const [x, y] of outer) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
    const d = Math.max(...b.map((v, i) => Math.abs(v - box[i])));
    if (d < off) { off = d; best = f; }
  }
  return best;
}

/* ---------- the H3 library, one pinned file kept in this repository ---------- */
/*
 * vendor/h3-js-4.5.0.umd.js is dist/h3-js.umd.js of the npm package h3-js 4.5.0 (Uber Technologies, Apache-2.0; its notice and
 * licence stand beside it), byte for byte: the smallest build that runs in a browser. It is loaded when the map or a place
 * first needs it, the way js/shell/vendors.js loads MapLibre: a script element with the file's SHA-384, so a file that differs
 * does not run, and a failed load can be tried again. The library turns a point into a cell and a cell into its outline; the
 * ids themselves are put together in js/cells.js.
 */
export const H3_VERSION = '4.5.0';
export const H3_FILE = `vendor/h3-js-${H3_VERSION}.umd.js`;
export const H3_INTEGRITY = 'sha384-btAksX4N/Qw1lEPyJQdtZC59TR3dvM7HgYngL8bCs7Dtysie9D3TiJ0GGFZBbXAy';
const TIMEOUT_MS = 30000;

const ready = () => (['latLngToCell', 'cellToLatLng', 'cellToBoundary', 'gridDisk'].every(name => typeof globalThis.h3?.[name] === 'function') ? globalThis.h3 : null);
let task = null;

export function loadH3() {
  if (ready()) return Promise.resolve(ready());
  task ||= new Promise((resolve, reject) => {
    const script = document.createElement('script'), fail = () => { clearTimeout(timer); script.remove(); task = null; reject(Object.assign(new Error(`${H3_FILE} did not load`), {phase: 'library', resource: H3_FILE})); };
    const timer = setTimeout(fail, TIMEOUT_MS);
    script.src = new URL(`../${H3_FILE}`, import.meta.url).href;
    script.integrity = H3_INTEGRITY;
    script.crossOrigin = 'anonymous';
    script.onload = () => { clearTimeout(timer); if (ready()) resolve(ready()); else fail(); };
    script.onerror = fail;
    document.head.append(script);
  });
  return task;
}
