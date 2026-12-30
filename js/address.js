/**
 * CityMETER · Road Accessibility — what the address holds, and the places a reader can paste (pure).
 *
 * The production grammar of js/shell/url.js plus this page's own words:
 *   at       the area: none = Thailand · BKK · BKK/D/1039 · BKK/S/103902 · a municipality CMI/M/03500102
 *   e        the picked place: cell:<15-digit id of its cell, about 143 m wide>
 *   pt       the exact point of the pick (lat,lng to 5 decimals): it says which side of a divided road the point is on; alone it
 *            picks the place at that point, so a link can be written from coordinates
 *   m        what the map reads: none = the pattern of the streets · road = the road through each cell · share = how much of the
 *            circle can come · people = the people who can drive in · density = the length of road per km²
 *   f.only   one kind on the map: grid blocks mixed deadends gated few (the patterns), F1–F7 (frontage), C1 C2 C5 C6 S (the
 *            biggest road)
 *   f.none   1 = the map shows where the source has no road
 *   view     table
 *   way      out = the picked place is read leaving it, not coming to it
 *   bank     a | b = one side of the divided road at the picked place · both = the two together
 *   t        a period, marked on the context charts
 * CityMETER production has no dataset of this kind yet, so the page writes no `d`.
 */
import {kindOf, provinceOf, codeOf} from './areas.js';

export const MEASURES = Object.freeze(['type', 'road', 'density', 'share', 'people']);
const PATTERN = /^(grid|blocks|mixed|deadends|gated|few)$/, ROAD = /^(F[1-7]|C[1256]|S)$/;
/** The measure that paints a kind, '' for a word that names none. */
export const measureOf = only => (PATTERN.test(only) ? 'type' : ROAD.test(only) ? 'road' : '');
const CELL = /^8a[0-9a-f]{13}$/;
export const isCellId = id => CELL.test(String(id || ''));

/** Options of the shared codec: `provinceOfDigits` knows the province of a district or subdistrict code. */
export const codecOptions = provinceOfDigits => ({
  dataset: '', levels: ['P', 'D', 'S', 'M'], place: {province: 'province', D: 'district', S: 'sub', M: 'lao'}, items: {cell: 'cell'},
  // the code of a municipality ends in province, district and number: 03500102 lies in province 50, 3200408 in province 20
  filters: ['only', 'none'], provinceOf: (code, kind) => (kind === 'D' || kind === 'S' ? provinceOfDigits(code) : kind === 'M' ? provinceOfDigits(code.slice(-6)) : ''),
});

export function writeAddress({at, pick, measure, only, none, tableOpen, t, way = 'in', bank = null}) {
  const p = new URLSearchParams(), kind = kindOf(at);
  if (kind === 'province') p.set('province', at);
  if (kind === 'district') p.set('district', codeOf(at));
  if (kind === 'subdistrict') p.set('sub', codeOf(at));
  if (kind === 'city') p.set('lao', codeOf(at));
  if (pick?.cell) p.set('cell', pick.cell);
  if (measure && measure !== 'type') p.set('metric', measure);
  if (only) p.set('only', only);
  if (none) p.set('none', '1');
  if (tableOpen) p.set('view', 'table');
  if (t) p.set('t', t);
  if (pick && way === 'out') p.set('way', 'out');
  if (pick && bank !== null) p.set('bank', bank || 'both');
  if (pick?.point) p.set('pt', pointText(pick.point));
  return p;
}

/** The part of the page's state an address sets; anything it does not know is the default. */
export function readAddress(own, {provinces, provinceOfDigits}) {
  const digits = own.get('sub') || own.get('district') || '', code = digits && provinceOfDigits(digits), province = own.get('province'), lao = own.get('lao') || '', of = lao && provinceOfDigits(lao.slice(-6)), only = own.get('only') || '';
  const cell = String(own.get('cell') || '').toLowerCase(), point = parsePoint(own.get('pt'));
  return {
    at: own.get('sub') && code ? `${code}/S/${digits}` : own.get('district') && code ? `${code}/D/${digits}` : of ? `${of}/M/${lao}` : provinces.includes(province) ? province : 'TH',
    pick: isCellId(cell) ? {cell, point} : point ? {cell: '', point} : null, // the page finds the cell of a bare point
    // one kind on the map asks for the map that paints it; an older word for a kind is let go
    measure: MEASURES.includes(own.get('metric')) ? own.get('metric') : measureOf(only) || 'type',
    only: measureOf(only) ? only : '',
    none: own.get('none') === '1',
    tableOpen: own.get('view') === 'table',
    t: own.get('t') || '',
    way: own.get('way') === 'out' ? 'out' : 'in',
    bank: {a: 'a', b: 'b', both: ''}[own.get('bank')] ?? null,
  };
}
export {provinceOf};

/** [lng, lat] → "13.66812,100.60475" (5 decimals, about 1 m). */
export const pointText = ([lng, lat], digits = 5) => `${lat.toFixed(digits)},${lng.toFixed(digits)}`;

/* ---------- a pasted place ---------- */
const NUM = '([+-]?\\d{1,3}(?:\\.\\d+)?)';
const pairFrom = (a, b) => {
  const x = Number(a), y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  // Latitude first, as maps print it; a longitude in Thailand is about 97–106, so a swapped pair is read the right way.
  const [lat, lng] = Math.abs(x) > 90 || (x >= 97 && x <= 106 && y >= 5 && y <= 21) ? [y, x] : [x, y];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lng, lat] : null;
};
/** "13.66812,100.60475" → [lng, lat], or null. */
export function parsePoint(text) {
  const m = new RegExp(`^\\s*${NUM}\\s*,\\s*${NUM}\\s*$`).exec(String(text ?? ''));
  return m ? pairFrom(m[1], m[2]) : null;
}
/**
 * What a reader pastes in the search box → {point: [lng, lat]} | {cell} | null when it is a name to search. Reads a pair
 * of decimal degrees (comma or space, Thai digits, ° and N/E allowed), the address of a Google Maps page that carries
 * the point, and the id of a cell of this page.
 */
export function parsePlace(text) {
  const s = String(text ?? '').trim().replace(/[๐-๙]/g, d => String(d.charCodeAt(0) - 0x0E50));
  if (!s) return null;
  if (isCellId(s.toLowerCase())) return {cell: s.toLowerCase()};
  if (/^https?:\/\//i.test(s)) {
    let url = s;
    try { url = decodeURIComponent(s); } catch { /* keep it as pasted */ }
    const m = new RegExp(`!3d${NUM}!4d${NUM}`).exec(url) || new RegExp(`[?&](?:q|query|ll|destination)=${NUM},\\s*${NUM}`).exec(url) || new RegExp(`@${NUM},${NUM}`).exec(url);
    const point = m && pairFrom(m[1], m[2]);
    return point ? {point} : null;
  }
  const plain = s.replace(/[()[\]°]/g, ' ').replace(/\b([NEne])\b|([NEne])(?=\s*[+-]?\d)/g, ' ').replace(/\s+/g, ' ').trim();
  const m = new RegExp(`^${NUM}\\s*[, ]\\s*${NUM}$`).exec(plain);
  const point = m && pairFrom(m[1], m[2]);
  return point ? {point} : null;
}
