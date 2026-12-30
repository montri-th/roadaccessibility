/**
 * CityMETER · Road Accessibility — the areas of the page (pure): codes, names, levels, search, and which area holds a point.
 *
 * An area is its public path, the address grammar of js/shell/area-path.js: TH · KKN · KKN/D/4001 · KKN/S/400114. The
 * first two digits of a district or subdistrict code are the province's two-digit code. Outlines and Thai names come from
 * the family's files: ../administrativearea/data/provinces.geojson (provinces) and ../pharmacy/data/frames/<CODE>.json
 * (the districts and subdistricts of one province); ../pharmacy/data/area-index.json carries every name in Thai and
 * English and is read only when the reader searches or reads in English. Bangkok has เขต and แขวง where the other
 * provinces have อำเภอ and ตำบล. A name with no English source stays Thai and is marked as Thai. A municipality (CMI/M/03500102)
 * stands beside the districts, not among them: its name and box come with the release (data/access/areas.json `cities`), its
 * outline when it is opened.
 */
import {LANG} from './shell/i18n.js';
import {pointInRing} from './shell/geometry.js';

export const EN = LANG === 'en';
/** The text of the page's language. */
export const L = (th, en) => (EN ? en : th);
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

export const kindOf = at => (at === 'TH' ? 'country' : at.includes('/D/') ? 'district' : at.includes('/S/') ? 'subdistrict' : at.includes('/M/') ? 'city' : 'province');
export const provinceOf = at => at.split('/')[0];
export const codeOf = at => at.slice(at.lastIndexOf('/') + 1);
export const districtOf = at => (kindOf(at) === 'district' ? at : kindOf(at) === 'subdistrict' ? `${provinceOf(at)}/D/${codeOf(at).slice(0, 4)}` : '');
/** The area above: a subdistrict's district, a district's province, a province's country. */
export const parentOf = at => ({subdistrict: districtOf(at), district: provinceOf(at), city: provinceOf(at), province: 'TH', country: ''})[kindOf(at)];
/** The kind of the areas inside an area ('' inside a subdistrict or a city). */
export const insideKind = at => ({country: 'province', province: 'district', district: 'subdistrict'})[kindOf(at)] || '';

const isBangkok = at => at.startsWith('BKK');
const WORDS = {province: ['จังหวัด', 'จังหวัด', 'Province', 'provinces'], district: ['อำเภอ', 'เขต', 'District', 'districts'], subdistrict: ['ตำบล', 'แขวง', 'Subdistrict', 'subdistricts']};
/** The word of one area's level, alone; a city's own word is js/streets.js `cityWord`. */
export const levelWord = at => { const w = WORDS[kindOf(at)]; return w ? L(w[isBangkok(at) ? 1 : 0], w[2]) : L('ประเทศ', 'Country'); };
/** The word of the areas inside `at` (many of them): จังหวัด · อำเภอ/เขต · ตำบล/แขวง. */
export const insideWord = at => { const w = WORDS[insideKind(at)]; return w ? L(w[isBangkok(at) ? 1 : 0], w[3]) : ''; };

const fold = s => String(s || '').toLowerCase().normalize('NFC').replace(/[\s.]+/g, '').replace(/^(จังหวัด|อำเภอ|เขต|ตำบล|แขวง|เทศบาลนคร|เทศบาลเมือง|เทศบาล)(?=.{2})/, '');

/** Whether a GeoJSON polygon or multipolygon holds [lng, lat] (holes left out). */
export function holds(geometry, point) {
  if (!geometry) return false;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  return polygons.some(([outer, ...holes]) => pointInRing(point, outer) && !holes.some(h => pointInRing(point, h)));
}
const inBox = (b, [x, y]) => !b || (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
/** Whether an outline touches a box [west, south, east, north]: a point of the outline in the box, or a point of the box in the outline. */
export function touches(geometry, box) {
  const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
  if (polygons.some(([outer]) => outer.some(p => inBox(box, p)))) return true;
  const steps = [0, 0.25, 0.5, 0.75, 1];
  return steps.some(u => steps.some(v => holds(geometry, [box[0] + u * (box[2] - box[0]), box[1] + v * (box[3] - box[1])])));
}

export function createAreas(provincesGeo) {
  const names = new Map([['TH', ['ประเทศไทย', 'Thailand']]]), info = new Map(), features = new Map();
  const provinces = [], byDigits = new Map(), districts = new Map(), subs = new Map(), full = new Map();
  let whole = false, index = null;

  for (const f of provincesGeo?.features || []) {
    const p = f.properties, id = String(p.id);
    provinces.push(id);
    byDigits.set(String(p.code), id);
    names.set(id, [p.name, p.nameEn || '']);
    info.set(id, {bbox: p.bbox, label: p.label, areaSqm: p.areaSqm});
    features.set(id, f);
    districts.set(id, []);
  }

  const provinceOfDigits = code => byDigits.get(String(code).slice(0, 2)) || '';
  /** Names of provinces from the release itself, for a page whose outline file did not arrive: [{code, name}]. */
  function addProvinces(list) {
    for (const {code, name} of list || []) if (!names.has(code)) { provinces.push(code); names.set(code, [name || code, '']); districts.set(code, []); index = null; }
  }
  function add(at, name, nameEn, {bbox, label, areaSqm} = {}) {
    const known = names.get(at);
    if (!known) { (kindOf(at) === 'district' ? districts.get(provinceOf(at)) : subs.get(districtOf(at)) || subs.set(districtOf(at), []).get(districtOf(at)))?.push(at); index = null; }
    names.set(at, [name || known?.[0] || '', nameEn || known?.[1] || '']);
    if (!info.has(at)) info.set(at, {bbox, label, areaSqm});
  }
  /** One province's frame file: {districts, areas} feature collections. */
  function addFrame(code, frame) {
    for (const [list, kind] of [[frame?.districts, 'D'], [frame?.areas, 'S']]) for (const f of list?.features || []) {
      const p = f.properties, at = `${code}/${kind}/${p.id}`;
      add(at, p.name, p.nameEn, p);
      features.set(at, f);
    }
  }
  /** The family's area index: columns of ids and names of every district and subdistrict. */
  function addIndex(json) {
    for (const [table, kind] of [[json?.districts, 'D'], [json?.areas, 'S']]) {
      if (!Array.isArray(table?.id)) throw new Error('Invalid area index');
      table.id.forEach((id, i) => {
        const code = provinceOfDigits(id);
        if (code) add(`${code}/${kind}/${id}`, table.name[i], table.nameEn?.[i], {bbox: table.bbox?.[i], label: table.label?.[i], areaSqm: table.areaSqm?.[i]});
      });
    }
    whole = true;
  }

  /** The municipalities of the release: [{id, name, full, en, at: [lng, lat], box}]. */
  function addCities(list) {
    for (const c of list || []) if (kindOf(c.id) === 'city' && !names.has(c.id)) { names.set(c.id, [c.name, c.en || '']); full.set(c.id, c.full); info.set(c.id, {bbox: c.box, label: c.at}); index = null; }
  }
  /** The outline of a municipality, when it is opened. */
  const addOutline = (at, feature) => { if (feature) features.set(at, {...feature, properties: {...feature.properties, bbox: info.get(at)?.bbox}}); };

  const pair = at => names.get(at) || ['', ''];
  /** The bare name in the page's language; `word` puts its level beside it (อำเภอเมืองกระบี่ · Mueang Krabi District). */
  function name(at, {word = false} = {}) {
    const [th, en] = pair(at), kind = kindOf(at);
    if (!th) return codeOf(at);
    if (!word || kind === 'country' || kind === 'province') return EN && en ? en : th;
    if (kind === 'city') return EN && en ? `${en} (municipality)` : full.get(at) || th;
    if (!EN) return `${levelWord(at)}${th}`;
    return en ? `${en} ${levelWord(at)}` : `${th} (${levelWord(at)})`;
  }
  const isThaiOnly = at => EN && !pair(at)[1];
  /** The name as HTML: on an English page a Thai name says so to screen readers and is left alone by translators. */
  const html = (at, options) => (isThaiOnly(at) ? `<span lang="th" translate="no">${esc(name(at, options))}</span>` : esc(name(at, options)));

  function search(query, limit = 8) {
    const q = fold(query);
    if (!q) return [];
    index ||= [...names.keys()].filter(at => at !== 'TH').map(at => { const [th, en] = pair(at); return {at, th: fold(th), en: fold(en), code: codeOf(at).toLowerCase()}; });
    const rank = {province: 0, city: 1, district: 2, subdistrict: 3}, hits = [];
    for (const e of index) {
      const i = Math.min(...[e.th.indexOf(q), e.en.indexOf(q)].map(x => (x < 0 ? Infinity : x)));
      const exact = e.th === q || e.en === q || e.code === q;
      if (exact || Number.isFinite(i)) hits.push([exact ? 0 : i === 0 ? 1 : 2, rank[kindOf(e.at)], e.th.length, e.at]);
    }
    return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || (a[3] < b[3] ? -1 : 1)).slice(0, limit).map(h => h[3]);
  }

  const holder = (list, point) => list.find(at => { const f = features.get(at); return f && inBox(f.properties.bbox, point) && holds(f.geometry, point); }) || '';
  return {
    provinces, name, html, isThaiOnly, search, addProvinces, addFrame, addIndex, addCities, addOutline, provinceOfDigits,
    get whole() { return whole; },
    known: at => names.has(at),
    /** [at, thai, english] of every area known, for the shared translation of the crumbs. */
    entries: () => [...names].map(([at, [th, en]]) => [at, th, en]),
    info: at => info.get(at) || null,
    feature: at => features.get(at) || null,
    /** The areas inside `at`, in code order: provinces of the country, districts of a province, subdistricts of a district. */
    inside: at => ({country: provinces, province: districts.get(at) || [], district: subs.get(at) || []})[kindOf(at)] || [],
    /** The provinces that touch a box; null when no outline is loaded. */
    provincesIn: box => (features.size ? provinces.filter(at => { const f = features.get(at), b = f?.properties.bbox; return f && (!b || (b[0] <= box[2] && b[2] >= box[0] && b[1] <= box[3] && b[3] >= box[1])) && touches(f.geometry, box); }) : null),
    /** The province that holds [lng, lat], '' outside every outline. */
    provinceAt: point => holder(provinces, point),
    /** The deepest area known to hold [lng, lat] in a province whose outlines are loaded, else the province itself. */
    locate(point, code) {
      const district = holder(districts.get(code) || [], point);
      return (district && holder(subs.get(district) || [], point)) || district || code;
    },
  };
}
