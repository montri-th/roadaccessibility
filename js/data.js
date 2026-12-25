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
 * No release yet: index.json is not there (or the host answers with a page) and `index()` gives null; the page then says
 * that it has no data. That is a state of its own, never an empty map that could read as “no roads”.
 */
import {readRac, openCells, openIndex, openLinks, openOverview} from './cells.js';

/** Right after a release a large file can take tens of seconds to arrive, so each may take 90 s (citymeter-shell 0.7.1). */
export const DATA_WAIT_MS = 90000;
export const OUTLINES = '../administrativearea/data/provinces.geojson';
export const FRAMES = '../pharmacy/data/frames/';
export const PLACES = '../pharmacy/data/area-index.json';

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
  const once = new Map(), provinces = new Map(), opened = new Map();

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
    places: () => task(once, 'places', () => sibling(PLACES)),
  };
}
