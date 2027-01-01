/**
 * CityMETER · Road Accessibility — application orchestration (the family's page: a full map and a reading panel).
 *
 * One question: how do the streets join, in every city and round every place, and what does that make of getting there. The
 * people who can drive in support the answer. Levels, one address (citymeter-shell js/shell/url.js, the production grammar;
 * js/address.js):
 *   country      the cities side by side, the 77 provinces  (no `at`)
 *   province     its cities, its districts                  at=KKN
 *   city         a municipality                             at=KKN/M/03400102
 *   district     its subdistricts                           at=KKN/D/4001
 *   subdistrict  one ตำบล/แขวง                              at=KKN/S/400114
 *   a place      a cell about 143 m wide in a subdistrict   e=cell:<id>, with the exact point in pt=
 *
 * Files arrive when a view needs them (js/data.js). A release that is not there is a state of its own: the page opens,
 * the areas and their context work, and the panel says that there is no road data yet.
 */
import './lang.js';
import {registerAreaNames} from './lang.js';
import {createAreas, districtOf, EN, esc, holds, kindOf, L, levelWord, parentOf, provinceOf} from './areas.js';
import {codecOptions, measureOf, MEASURES, parsePlace, parsePoint, pointText, readAddress, writeAddress} from './address.js';
import {createStore, loadH3} from './data.js';
import {hexOf, splitOf} from './cells.js';
import {boxesTouch, createTiler, levelFor} from './cell-tiles.js';
import {day, dayShort, num, pct, tidy, towards} from './format.js';
import {classKind, frontageKind, patternOf, PATTERNS} from './kinds.js';
import {cellWidth, legendHtml} from './legend.js';
import {areaHead, areaPanel, areaSentence, areaTable, cityTable, contextSection, limitsText, nearTable, noDataHtml, peopleTable, provenance} from './panel.js';
import {canEnter, cellAt, cellsAround, centreOf, provincesOf, readPlace} from './place.js';
import {circleCard, placeSentence, RADII, roadCard} from './site-card.js';
import {between, INNER_M, LEAST_PEOPLE, linesNear, metresBetween, peersOf, placesAround, POINTS, POINTS_INDEX, readSite, shareOf, sideNames, topPlaces} from './catchment.js';
import {namedSides, peopleCard, persons, reachCard} from './drive-in.js';
import {cityChips, examplesOf, placeStreets, roundWords} from './streets.js';
import {docFor, setById, trendHtml} from './trend-view.js';
import {EMPTY, collection, installAreaLabels, installCells, installCircle, installOutlines, isPeople, levelLoaded, paintCells, PROTOCOL, quietOpenLine, renewCells, setCircle, setData, setFrame, settleBase, showLevel, subjectOf, MIN_ZOOM, THAILAND, thailandShift} from './map-layers.js';
import {PEOPLE, peopleIndex} from './scales.js';
import {loadMapLibrary} from './shell/vendors.js';
import {buildMapStyle} from './shell/map-style.js';
import {budgetPixelRatio, guardElevationFreeze, guardRetainedTiles, mapBudget, watchContext, mapTrouble} from './shell/maplibre-guard.js';
import {buildBreadcrumb, renderBreadcrumb} from './shell/breadcrumb.js';
import {createCodec, createNavigator} from './shell/url.js';
import {pageTitle} from './shell/title.js';
import {installFinder} from './shell/finder.js';
import * as FIND from './find.js';
import {pageFreshness} from './shell/fresh-line.js';
import {decodePoints} from './shell/market.js';
import {periodLabel} from './shell/trend.js';

const freshness = pageFreshness();        // which source waits for its next round (data/freshness.json)

const $ = id => document.getElementById(id);
const THEME_KEY = 'citymeter-roadaccessibility-theme';
const PAGE_SIZE = 50;
/** From this zoom on a press on the map chooses a place; farther out it opens the next area down. */
const PLACE_ZOOM = 10.5, STREET_ZOOM = 13.45;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobilePortrait = () => matchMedia('(max-width: 760px) and (orientation: portrait)').matches;

const state = {
  at: 'TH', pick: null, measure: 'type', only: '', none: false, tableOpen: false, tableOf: '', t: '', page: 0, folds: {}, list: '',
  place: null, reading: '', ring: 0, sector: null, hover: '',
  // the release of the roads: its totals, the country view, the 1 km index
  release: undefined, country: null, units: null, overview: null, index: null,
  // the release of the streets and the people: its totals and cities, the country views; what the open area shows of them
  accessHead: null, accessAreas: null, accessUnits: null, cities: [], cityGroup: 'first', allCities: false, streetsOverview: null, peopleOverview: null, examples: null, spots: null,
  // the picked place: the streets round it, and the people who can drive in
  streets: null, site: null, files: null, settled: false, way: 'in', bank: null, shop: '', points: new Map(), pointsIndex: null,
  areas: null, frames: new Map(), h3: null, tiler: null, level: 6, under: 0, far: true, trend: {id: 'population', chip: '', docs: new Map()},
  map: null, loaded: false, fitted: false, mapTheme: '', budget: mapBudget(), labels: null, legendOpen: !matchMedia('(max-width: 760px) and (orientation: portrait), (max-height: 520px)').matches, // folded where the map is small
};
const PARTIAL = {
  outlines: ['ขอบเขตจังหวัด', 'แผนที่ไม่แสดงขอบจังหวัด แผงข้อมูลยังใช้ได้', 'Province outlines', 'The map shows no province outlines; the panel still works'],
  frame: ['ขอบเขตอำเภอและตำบล', 'แผนที่ไม่แสดงขอบอำเภอและตำบลของจังหวัดนี้', 'District and subdistrict outlines', 'The map shows no district or subdistrict outlines in this province'],
  areas: ['ยอดรวมรายพื้นที่', 'แผงไม่แสดงตัวเลขของประเทศและจังหวัด แผนที่ยังใช้ได้', 'The totals by area', 'The panel shows no figures for the country and the provinces; the map still works'],
  units: ['ยอดรวมรายอำเภอและตำบล', 'แผงไม่แสดงตัวเลขของอำเภอและตำบล', 'The totals by district and subdistrict', 'The panel shows no figures for districts and subdistricts'],
  overview: ['แผนที่ภาพรวมทั้งประเทศ', 'แผนที่ยังไม่ระบายสีเมื่อมองจากไกล ซูมเข้าเพื่อดูรายละเอียด', 'The country view', 'The map has no colour from far out; zoom in for the detail'],
  occupancy: ['ดัชนีช่องราว 1 กม.', 'แผนที่ระดับกลางไม่ระบายสี และเลือกทำเลไม่ได้', 'The index of cells about 1 km wide', 'The middle zoom has no colour and a place cannot be chosen'],
  links: ['รายการช่วงทางที่หน่วยงานนับรถ', 'หน้านี้ไม่ลิงก์ไปเดโม Road', 'The list of road sections with counts', 'The page does not link to the Road demo'],
  cells: ['ไฟล์ของบางจังหวัด', 'แผนที่ใกล้ ๆ และคำตอบของทำเลในจังหวัดนั้นยังไม่แสดง', 'The file of a province', 'The close map and the answers for places in that province are not shown'],
  h3: ['ตัววาดช่องบนแผนที่', 'แผนที่ไม่ระบายสีและเลือกทำเลไม่ได้ แผงและตารางยังใช้ได้', 'The part that draws the cells', 'The map has no colour and no place can be chosen; the panel and the table still work'],
  access: ['รูปแบบถนนและยอดรวมรายเมือง', 'หน้านี้แสดงเฉพาะถนนที่ผ่านแต่ละช่อง ยังไม่แสดงรูปแบบถนนของเมืองและทำเล', 'The pattern of the streets and the totals of the cities', 'The page shows the roads of each cell alone, without the pattern of the streets'],
  cities: ['ขอบเขตเทศบาล', 'แผนที่ไม่แสดงขอบเทศบาลที่เปิด ตัวเลขยังใช้ได้', 'The outline of a municipality', 'The map does not show the outline of the open municipality; its figures still work'],
  people: ['คนที่ขับมาถึงทำเลได้', 'หน้านี้ตอบได้เฉพาะเรื่องถนน ยังไม่แสดงว่าคนมาจากฝั่งไหน', 'The people who can drive in', 'The page answers from the roads alone, without the sides people come from'],
  points: ['สถานที่รอบทำเล', 'ชื่อฝั่งเป็นชื่อตำบล และไม่แสดงสถานที่ในพื้นที่ที่มาถึงได้', 'The places around', 'Sides are named by subdistrict, and the places within reach are not shown'],
  places: ['รายชื่ออำเภอและตำบลทั่วประเทศ', 'ค้นหาได้เฉพาะจังหวัดและพื้นที่ที่เปิดแล้ว', 'The nationwide list of names', 'Search finds provinces and the areas already opened'],
};
function partial(key) {
  const id = key.length === 3 ? 'cells' : key.split(/[/-]/)[0], w = PARTIAL[id]; // a province file is asked for by its three-letter code
  if (w) dispatchEvent(new CustomEvent('citymeter:partial', {detail: {id, label: w[0], effect: w[1], labelEn: w[2], effectEn: w[3]}}));
}
const store = createStore({keep: mobilePortrait() ? 5 : 12, onFail: (key, error) => { console.warn(key, error); partial(key); }});

/* ---------- address (js/address.js) ---------- */
const nav = createNavigator(createCodec(codecOptions(code => state.areas?.provinceOfDigits(code) || '')), {onPop: own => { restore(own); if (state.pick) choosePlace(state.pick, {fromHistory: true}); else open(state.at, {fromHistory: true}); }});
const save = () => nav.commit(writeAddress(state));
function restore(own) {
  Object.assign(state, readAddress(own, state.areas), {page: 0, place: null, streets: null, site: null, files: null, spots: null, examples: null});
  if (!state.accessHead && !['road', 'density'].includes(state.measure)) state.measure = 'road'; // without that release the roads alone are there
  if (state.loaded && state.tiler) { paintCells(state.map, state); syncLevel(true); }
}

/* ---------- moving around ---------- */
/** Open an area: the page answers with what it has and again when the province's files are in. */
async function open(at, {fromHistory = false, fit = true} = {}) {
  const moved = at !== state.at || Boolean(state.pick);
  Object.assign(state, {at, pick: null, place: null, streets: null, site: null, files: null, bank: null, reading: '', ring: 0, sector: null}, moved ? {page: 0, list: '', tableOf: '', spots: null, examples: null} : {});
  if (state.loaded) syncLevel(true);
  if (moved && at !== 'TH') openMobilePanel(); // before the map is fitted: a phone's sheet covers part of it
  update({fit, fromHistory, top: moved});
  if (moved && !fromHistory) keepFocus();
  const code = provinceOf(at);
  readInside();
  if (at === 'TH' || (state.frames.has(code) && state.units && kindOf(at) !== 'city')) return;
  await Promise.all([ensureProvince(code), ensureUnits(), ensureCity(at)]);
  if (provinceOf(state.at) === code && !state.pick) update({fit: fit && !['province', 'city'].includes(kindOf(state.at)), fromHistory: true});
}
/** The totals of districts and subdistricts: read when the first province opens. */
async function ensureUnits() {
  const jobs = [];
  if (state.release && !state.units) jobs.push(store.units().then(units => { state.units = units; }));
  if (state.accessHead && !state.accessUnits) jobs.push(store.accessUnits().then(units => { state.accessUnits = units; }));
  await Promise.allSettled(jobs); // what does not come is said by onFail
}
/** The outline of an open municipality. */
async function ensureCity(at) {
  if (kindOf(at) !== 'city' || state.areas.feature(at)) return;
  try { state.areas.addOutline(at, await store.cityOutline(provinceOf(at), state.areas.info(at)?.bbox)); } catch { /* said by onFail */ }
}
/** How far apart the places of a list stand, by the size of the area: kilometres. */
const APART = {country: 5, province: 2, district: 1, subdistrict: 0.5};
/** What the file of a province shows of the open area: where each pattern is plain to see, then the places most people can come to. */
async function readInside() {
  const {at, accessHead, accessAreas} = state, code = provinceOf(at), kind = kindOf(at), apart = APART[kind], low = totals(at)?.share?.[0] ?? null, here = () => state.at === at && !state.pick;
  if (!accessHead || state.pick || state.spots?.at === at || state.examples?.at === at) return;
  if (at === 'TH') { state.spots = {at, apart, limit: low, top: (accessAreas?.national?.top || []).slice(0, 5)}; update({fromHistory: true}); return; }
  Object.assign(state, {examples: {at, list: null}, spots: kind === 'city' ? null : {at, state: 'loading'}});
  try {
    const [h3, streets] = await Promise.all([readyH3(), store.streets(code), ensureUnits(), ensureProvince(code), ensureCity(at)]), {areas} = state;
    if (!here()) return;
    const where = i => { const [lat, lng] = h3.cellToLatLng(hexOf(streets.id(i))); return areas.locate([lng, lat], code); }, outline = areas.feature(at)?.geometry;
    const inside = {province: r => where(r) !== code, district: r => districtOf(where(r)) === at, subdistrict: r => where(r) === at, city: r => { const [lat, lng] = h3.cellToLatLng(hexOf(streets.id(r))); return holds(outline, [lng, lat]); }}[kind];
    state.examples = {at, list: kind === 'city' && !outline ? null : examplesOf(h3, streets, (i, r) => inside(r)).map(e => ({...e, at: areas.locate(e.point, code)}))};
    update({fromHistory: true});
    if (kind === 'city') return;
    const people = await store.people(code), digits = at.split('/')[2] || '', places = people.places;
    if (!here()) return;
    const within = kind === 'province' ? unit => unit.startsWith(code) : kind === 'district' ? unit => unit.startsWith(code) && unit.slice(-6, -2) === digits : unit => unit === at;
    state.spots = {at, apart, limit: low, top: topPlaces(h3, people, {within, most: 5, metres: apart * 1000}),
      hollow: low === null ? [] : topPlaces(h3, people, {within, most: 3, metres: apart * 1000, value: i => places.all3[i] - places.in3[i], keep: i => places.all3[i] >= LEAST_PEOPLE && shareOf(places.in3[i], places.all3[i]) <= low})};
  } catch (error) { console.warn('Places of the area', error); if (state.at === at) state.spots = null; }
  if (here()) update({fromHistory: true});
}

/** The latest request for a place wins; an older one that comes back late changes nothing. */
let asked = 0;
/**
 * Choose a place: a point on the map ({point}), or one of the smallest cells ({cell}, with the exact point when known).
 * The page says at once that it is reading, then answers when the province's file is in.
 */
async function choosePlace({cell = '', point = null}, {fromHistory = false, move = true} = {}) {
  if (!state.release) return;
  const turn = ++asked, late = () => turn !== asked;
  try {
    const h3 = await readyH3();
    if (late()) return;
    // the point says where it is when an address names a cell elsewhere; the cell stands while the point is on its edge
    const id = cell && (!point || metresBetween(centreOf(h3, cell)[1], centreOf(h3, cell)[0], point[1], point[0]) < 250) ? cell : cellAt(h3, point), spot = point || centreOf(h3, id);
    const same = (!state.pick?.cell || state.pick.cell === id) && fromHistory;
    Object.assign(state, {pick: {cell: id, point}, place: null, streets: null, site: null, files: null, reading: 'loading', ring: 0, sector: null, page: 0, spots: null, examples: null, at: state.areas.provinceAt(spot) || state.at}, same || fromHistory ? {} : {bank: null});
    openMobilePanel();
    update({fromHistory: true, top: true});
    if (move) showPlace(spot);
    const index = await readIndex(), codes = provincesOf(id, {h3, index});
    if (codes.length) {
      const files = await Promise.allSettled(codes.map(code => store.cells(code)));
      if (files[0].status === 'rejected') throw files[0].reason;
      await Promise.all([ensureProvince(codes[0]), ensureUnits()]);
      if (late()) return;
      state.at = state.areas.locate(spot, codes[0]);
    }
    if (late()) return;
    const read = links => readPlace(state.pick, {h3, index, files: store.opened(), links});
    let place = read();
    if (!['road', 'outside'].includes(place.state)) { // the nearest road can lie in the next province
      const next = provincesOf(id, {h3, index}, 3).filter(code => !codes.includes(code));
      if (next.length) { await Promise.allSettled(next.map(code => store.cells(code))); if (late()) return; place = read(); }
    }
    if (place.front?.counted) { const links = await store.links().catch(() => null); if (late()) return; place = read(links); }
    const streets = await streetsAt(place).catch(error => { console.warn('Streets', error); return null; });
    if (late()) return;
    Object.assign(state, {place, streets, reading: '', settled: false});
    update({fromHistory: true}); // the pattern of the streets answers first; the people come from the rest of the same file
    const files = await peopleFiles(place).catch(error => { console.warn('People', error); return null; });
    if (late()) return;
    Object.assign(state, {files, settled: true});
    readSiteHere();
    around(turn);
  } catch (error) {
    console.warn('Place', error);
    if (late()) return;
    state.reading = 'failed';
  }
  update({fromHistory});
  if (!fromHistory) keepFocus();
}
/** The streets round a place, or round the nearest road when the place has none: js/streets.js `read`, or null. */
async function streetsAt(place) {
  if (!state.accessHead || !place || place.state === 'outside') return null;
  const {h3, index} = state, have = store.accessCodes();
  for (const cell of [place.cell, place.near?.cell].filter(Boolean)) {
    const nine = h3.cellToParent(cell, 9);
    for (const code of [...new Set([place.province, ...provincesOf(cell, {h3, index})])].filter(c => have.includes(c))) {
      const file = await store.streets(code), row = file.find(splitOf(nine));
      if (row >= 0) return {...file.read(row), nine};
    }
  }
  return null;
}
/** The province file that holds a place in people: {nine: its cell of level 9, people, routes}, or null where no road starts there. */
async function peopleFiles(place) {
  if (!state.accessHead || !place || place.state === 'outside') return null;
  const {h3, index} = state, from = place.near ? place.near.cell : place.cell, nine = h3.cellToParent(from, 9), have = store.accessCodes();
  for (const code of [...new Set([place.province, ...provincesOf(from, {h3, index})])].filter(c => have.includes(c))) {
    const {people, routes} = await store.routes(code), row = people.find(splitOf(nine));
    if (row >= 0 && people.placeAt(row) >= 0) return {code, nine, people, routes};
  }
  return null;
}
/** The picked place in people, for the way it is looked at and the side of the road it stands on. */
function readSiteHere() {
  const {files, place, h3, way, bank} = state;
  state.site = null;
  if (!files || !place) return;
  try {
    const site = readSite({h3, people: files.people, routes: files.routes}, {cell: files.nine, side: bank ?? place.side ?? '', out: way === 'out'}), near = linesNear(files.routes, files.people, site);
    Object.assign(site, {near, cuts: between(site, near), peers: peersOf(files.people, site.place), code: files.code});
    state.site = site;
  } catch (error) { console.warn('People', error); }
}
/** What names the sides and stands in the area within reach: the neighbours' names, then the family's pack of points. */
async function around(turn) {
  const {site, h3} = state, late = () => turn !== asked;
  if (!site) return;
  const codes = [...new Set(site.sides.flatMap(s => s.units.filter(u => u.at).map(u => provinceOf(u.at))))].filter(c => !state.frames.has(c));
  if (codes.length) { await Promise.all(codes.map(ensureProvince)); if (late()) return; update({fromHistory: true}); }
  const {code} = site;
  if (!state.points.has(code)) {
    state.points.set(code, 'loading');
    const read = async path => { const r = await fetch(path, {signal: AbortSignal.timeout(90000)}); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.json(); };
    try { const [pack, index] = await Promise.all([read(`${POINTS}${code}.json`), state.pointsIndex || read(POINTS_INDEX)]); state.pointsIndex = index; state.points.set(code, decodePoints(pack)); } catch (error) { console.warn('Points', error); state.points.delete(code); partial('points'); }
    if (late() || !state.h3) return;
    update({fromHistory: true});
  }
}
/** The points round the picked place, counted once for each reading. */
function magnetsOf(site) {
  const points = state.points.get(site.code), index = state.pointsIndex;
  if (!points) return null;
  if (points === 'loading') return {state: 'loading'};
  const set = id => index.datasets?.[id] || {};
  site.found ||= placesAround(state.h3, points, site);
  return {found: site.found, has: id => Boolean(points.sets[id]), nameOf: id => L(set(id).th || id, set(id).en || id), unitOf: (id, n) => L(set(id).unitTh || 'แห่ง', n === 1 && EN ? 'record' : set(id).unitEn || 'places'), dayOf: id => dayShort(set(id).asOf) || String(set(id).asOf || ''), edgeOf: id => { const c = set(id).covers; return c?.box && !onSheet(c.box, site) ? L(c.th, c.en.charAt(0).toUpperCase() + c.en.slice(1)) : ''; }};
}
/** Whether the 3 km circle of a site lies on a sheet [west, south, east, north]: a register drawn on one sheet of a map knows only its chains beyond it. */
const onSheet = ([w, s, e, n], {lat, lng}) => { const y = 3000 / 110574, x = 3000 / (111320 * Math.cos((lat * Math.PI) / 180)); return lng - x >= w && lng + x <= e && lat - y >= s && lat + y <= n; };
/** A place of a list is a cell of level 9: the page opens on the road nearest its middle that a plot can open onto. */
async function chooseNine(nine) {
  const h3 = await readyH3(), [lat, lng] = h3.cellToLatLng(nine), code = state.areas.provinceAt([lng, lat]) || provinceOf(state.at);
  let cell = '';
  try {
    const file = await store.cells(code), near = h3.cellToChildren(nine, 10).map(c => ({c, m: centreOf(h3, c)})).sort((a, b) => Math.hypot(a.m[0] - lng, a.m[1] - lat) - Math.hypot(b.m[0] - lng, b.m[1] - lat));
    cell = near.find(({c}) => { const row = file.find10(splitOf(c)); return row >= 0 && canEnter(file.read10(row)); })?.c || '';
  } catch { /* the point answers instead */ }
  choosePlace(cell ? {cell} : {point: [lng, lat]});
}
const readyH3 = async () => (state.h3 ||= await loadH3());
/** What a phone's open sheet covers, 0 elsewhere: its resting height (styles.css), also while its content is still loading. */
const sheetHeight = () => (mobilePortrait() && $('panel').classList.contains('is-open') ? innerHeight * 0.56 : 0);
/** The middle of the part of the map that is in sight. */
function sightCentre() { const map = $('map').getBoundingClientRect(); return [map.width / 2, (map.height - sheetHeight()) / 2]; }
/** Bring a place into sight: near enough to see the street it is on; closer views stay as they are. */
function showPlace(point) {
  if (!state.map) return;
  state.fitted = false;
  if (state.accessHead) { fitCircle(point, 3); return; } // the circle a drive of 3 km is read in
  const {map} = state, box = $('map').getBoundingClientRect(), [x, y] = sightCentre(), zoom = map.getZoom();
  map.easeTo({center: point, zoom: zoom < 12.4 ? STREET_ZOOM : zoom, offset: [x - box.width / 2, y - box.height / 2], duration: reduced() ? 0 : 700});
}
function chooseCentre() { if (state.map) { const c = state.map.unproject(sightCentre()); choosePlace({point: [c.lng, c.lat]}); } }
/** An area opened from a list, a chip or a crumb takes the control away with it: the reader goes on from the panel. */
function keepFocus() { const e = document.activeElement; if (!e || e === document.body || !e.checkVisibility()) $('panel-view').focus({preventScroll: true}); }
/** The files of an open province, each optional for the rest of the page. */
async function ensureProvince(code) {
  if (code === 'TH' || state.frames.has(code)) return;
  try {
    const frame = await store.frame(code);
    state.frames.set(code, frame);
    state.areas.addFrame(code, frame);
    if (EN) await ensurePlaces();
    registerAreaNames(state.areas.entries().filter(([at]) => provinceOf(at) === code));
  } catch { /* said by onFail */ }
}
/** The names of Bangkok's districts, for the lists that hold them; `then` writes the list again. */
async function nameKhet(then) { if (!state.frames.has('BKK')) { await ensureProvince('BKK'); then(); } }
/** Every district and subdistrict of the country by name: read when the reader searches, or reads in English. */
async function ensurePlaces() {
  if (state.areas.whole) return;
  try { state.areas.addIndex(await store.places()); } catch { /* said by onFail */ }
}

/* ---------- render ---------- */
/** The control that had the focus, found again after its part of the page is written anew. */
function focusKey(root) {
  const e = document.activeElement;
  if (!root.contains(e)) return '';
  if (e.dataset?.action) return `[data-action="${CSS.escape(e.dataset.action)}"]${e.dataset.id ? `[data-id="${CSS.escape(e.dataset.id)}"]` : ''}`;
  if (e.matches?.('summary')) return e.parentElement.dataset.fold ? `details[data-fold="${e.parentElement.dataset.fold}"] > summary` : '';
  return e.id ? `#${CSS.escape(e.id)}` : '';
}
function write(root, html) {
  const key = focusKey(root);
  root.innerHTML = html;
  if (key) root.querySelector(key)?.focus({preventScroll: true});
}
function update({fit = false, fromHistory = false, top = false} = {}) {
  const {at, areas, pick} = state, panel = $('panel'), y = panel.scrollTop;
  panel.dataset.mode = pick ? 'place' : at === 'TH' ? 'overview' : 'area';
  write($('panel-view'), tidy(panelHtml()));
  panel.scrollTop = top ? 0 : y;
  $('sheet-back').hidden = at === 'TH' && !pick;
  renderCrumbs();
  renderControls();
  renderLegend();
  renderMap();
  renderTable();
  fillTrend();
  const named = areas.isThaiOnly(at) ? parentOf(at) || at : at; // an English tab title names the district when the subdistrict has no English name
  document.title = pageTitle(pick ? (at === 'TH' ? L('ทำเลที่เลือก', 'The chosen place') : L(`ทำเลใน${areas.name(at, {word: true})}`, `Place in ${areas.name(named)}`)) : at === 'TH' ? 'Road Accessibility' : areas.name(at));
  const said = !state.release || state.reading ? '' : state.place ? esc(placeSentence(state.place, state.streets ? roundWords(state.streets.kind) : '')) : areaSentence(context());
  $('announcement').innerHTML = said;
  // a phone with its sheet closed: what the page is about on the first view, the answer of the view after that
  write($('map-aha'), `<h2>${at === 'TH' && !pick ? L('แต่ละเมืองมีโครงสร้างถนนไม่เหมือนกัน ดูว่าเมืองไหนเป็นแบบไหน', 'Every city has a road network of its own. See which has which') : said || L('กำลังอ่าน…', 'Reading…')}</h2><button type="button" class="btn" data-action="open-panel">${at === 'TH' && !pick ? L('เทียบเมือง', 'Compare cities') : L('ดูต่อ', 'More')}</button>`);
  if (!fromHistory) save();
  if (fit) fitView();
}
/** The totals of an area in this release, or null. */
function entry(at) {
  const {country, units} = state;
  if (at === 'TH') return country?.national || null;
  if (kindOf(at) === 'province') return country?.provinces.find(p => p.code === at) || null;
  return (kindOf(at) === 'district' ? units?.districts[at] : units?.subdistricts[at]) || null;
}
/** The totals of an area in streets and in people, or null; a municipality has its streets alone. */
function totals(at) {
  const {accessAreas, accessUnits, cities} = state, kind = kindOf(at);
  if (at === 'TH') return accessAreas?.national || null;
  if (kind === 'province') return accessAreas?.provinces.find(p => p.code === at) || null;
  if (kind === 'city') return cities.find(c => c.id === at) || null;
  return (kind === 'district' ? accessUnits?.districts[at] : accessUnits?.subdistricts[at]) || null;
}
const monthOf = period => periodLabel(period, EN ? 'en' : 'th');
const context = () => ({...state, entry, totals, monthOf, spots: state.spots?.at === state.at ? state.spots : null, examples: state.examples?.at === state.at ? state.examples.list : null, day: day(state.release?.asOf)});
function panelHtml() {
  const {at, areas, release, pick} = state;
  if (!release) return `${at === 'TH' ? '' : areaHead(at, areas)}${noDataHtml()}${contextSection('')}`;
  return pick ? placeHtml() : areaPanel({...context(), loading: ['district', 'subdistrict'].includes(kindOf(at)) && !state.units});
}
/** The view of a picked place: where it is, the pattern of the streets, the road here, the sides; then the people, the circles and the source. */
function placeHtml() {
  const {at, areas, pick, place, reading, ring, sector, release, streets, site, accessHead, folds} = state, spot = pick.point || (state.h3 ? centreOf(state.h3, pick.cell) : null), above = [];
  for (let up = parentOf(at); up && up !== 'TH'; up = parentOf(up)) above.push(areas.html(up, {word: true}));
  const head = `<header class="place-head"><p class="eyebrow">${L('ทำเลที่เลือก', 'The chosen place')}</p><h2>${areas.html(at, {word: kindOf(at) !== 'province'})}</h2><p class="hint">${[...above, spot ? `<span class="data-number">${pointText(spot)}</span>` : ''].filter(Boolean).join(' · ')}</p></header>`;
  if (reading === 'loading') return `${head}<p class="hint">${L('กำลังอ่านถนนรอบทำเล…', 'Reading the roads around the place…')}</p>`;
  if (!place) return `${head}<section class="finding"><h3>${L('ยังอ่านทำเลนี้ไม่ได้', 'This place cannot be read now')}</h3><p>${L('ไฟล์ของจังหวัดนี้ไม่มา ลองอีกครั้งหรือเลือกจุดอื่น ช่องว่างตรงนี้ไม่ได้แปลว่าไม่มีถนน', 'The file of this province did not arrive. Try again or choose another point. This gap does not mean that there is no road')}</p><p class="actions"><button type="button" class="btn" data-action="again">${L('ลองอีกครั้ง', 'Try again')}</button></p></section>`;
  if (place.state === 'outside') return `${head}${roadCard(place)}`;
  const levels = [at, districtOf(at)].filter((a, i, all) => a && all.indexOf(a) === i && kindOf(a) !== 'province').map(a => ({a, e: entry(a)})).filter(r => r.e?.reach3.n >= 20).slice(0, 1).map(r => ({name: areas.html(r.a, {word: true}), value: r.e.reach3.p50, n: r.e.reach3.n})), nation = entry('TH');
  const compare = [...levels, ...(nation?.reach3.n ? [{name: L('ทั้งประเทศ', 'the country'), value: nation.reach3.p50, n: nation.reach3.n}] : [])];
  const near = place.near ? `<p class="hint">${L(`จุดที่กดไม่มีถนนให้เข้า หน้านี้จึงอ่านจากถนนที่ใกล้ที่สุด ห่างราว ${num(place.near.metres)} ม.`, `The point has no road to enter, so the page reads from the nearest one, about ${num(place.near.metres)} m away`)}</p>` : '';
  const pattern = placeStreets(streets), fold = (id, title, body) => (body ? `<details class="fold" id="fold-${id}" data-fold="${id}"${folds[id] ? ' open' : ''}><summary>${title}</summary><div class="fold-body">${body}</div></details>` : '');
  let reach = '', people = '';
  if (site) {
    const names = state.points.get(site.code), sides = namedSides(site, {areas, names: names && names !== 'loading' ? sideNames(names, site) : null});
    site.named = sides;
    const ctx = {site, sides, cuts: site.cuts, peers: site.peers, front: place.read.front, sidesInfo: place.sides?.directionOnly ? null : place.sides, streets, seen: place.side, areas, open: sector, ring, magnets: magnetsOf(site), shop: state.shop, provinceName: areas.html(site.code)};
    reach = reachCard(ctx); people = peopleCard(ctx);
  } else if (accessHead) reach = `<p class="hint">${!state.settled ? L('กำลังอ่านว่าคนมาจากฝั่งไหนได้…', 'Reading from which sides people can come…') : L('ในช่องนี้ไม่มีถนนให้เริ่มนับ จึงยังบอกไม่ได้ว่าคนมาจากฝั่งไหน ช่องว่างตรงนี้ไม่ใช่ศูนย์', 'There is no road here to count from, so the sides people come from cannot be told. This gap is not zero')}</p>`;
  const detail = `${circleCard(place, {ring, sector: site ? null : sector, compare, sectorAreas: site ? '' : areasBehind()})}<p class="actions"><button type="button" class="btn quiet" data-action="table">${L('ดูตัวเลขของช่องรอบทำเล', 'See the cells around it as a table')}</button></p>`;
  const boundary = site ? L(`วงรัศมี 3 กม. รอบช่องกว้าง${cellWidth(9)} ใน${areas.html(at, {word: true})}`, `a circle of 3 km round a cell ${cellWidth(9)} wide in ${areas.html(at, {word: true})}`) : L(`ช่องกว้าง${cellWidth(10)} ใน${areas.html(at, {word: true})}`, `a cell ${cellWidth(10)} wide in ${areas.html(at, {word: true})}`);
  return `${head}${near}${pattern}<section class="section" id="road-section"><div class="section-heading"><h3 tabindex="-1">${L('ถนนตรงนี้ และทางออก', 'The road here, and the ways out')}</h3></div>${roadCard(place)}</section>${reach}<div class="folds">${fold('people', L('คิดเป็นคนราวเท่าไร และในพื้นที่นั้นมีอะไร', 'How many people that is, and what stands there'), people)}${fold('road', L('วงรัศมี 1, 3, 5 กม. ทางแยก และจุดกลับรถ', 'The circles of 1, 3 and 5 km, junctions and turns'), detail)}</div>${contextSection('')}${provenance({release, day: day(release.asOf), access: accessHead, people: Boolean(site), monthOf, boundary})}`;
}
/** The subdistricts behind the open ring or direction, so a press on the drawing leads to areas, each of which opens. */
function areasBehind() {
  const {ring, sector, place, areas, frames} = state;
  if (!ring && sector === null) return '';
  const radius = (ring || 3) * 1000, bearings = sector === null ? Array.from({length: 24}, (_, i) => i * 15) : [-22, -8, 8, 22].map(d => sector * 60 + d), found = new Map();
  for (const share of [0.3, 0.55, 0.75, 0.92]) for (const b of bearings) {
    const p = towards(place.from, radius * share, b), code = areas.provinceAt(p), at = code ? (frames.has(code) ? areas.locate(p, code) : code) : '';
    if (at) found.set(at, (found.get(at) || 0) + 1);
  }
  const list = [...found].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([at]) => `<button type="button" class="link-button" data-action="open" data-id="${esc(at)}">${areas.html(at, {word: kindOf(at) !== 'province'})}</button>`).join(' · ');
  return `<p class="hint">${sector === null ? L(`ในวง ${ring} กม.`, `Within ${ring} km`) : L('ในทิศนี้', 'In this direction')}: ${list}</p>`;
}
function renderCrumbs() {
  const {at, areas} = state, code = provinceOf(at), kind = kindOf(at), sel = {province: at === 'TH' ? '' : code}, district = districtOf(at);
  if (district) sel.area = {id: district.slice(-4), name: areas.name(district), province: code};
  if (kind === 'subdistrict') sel.sub = {id: at.slice(-6), name: areas.name(at), province: code, district: district.slice(-4), districtName: areas.name(district)};
  if (kind === 'city') sel.unit = {id: at.slice(at.lastIndexOf('/') + 1), name: areas.name(at, {word: !EN}), province: code, kind: 'M'};
  if (state.pick) sel.site = {id: state.pick.cell, name: L('ทำเลที่เลือก', 'The place'), province: at === 'TH' ? '' : code};
  const crumbs = buildBreadcrumb(sel, {dataset: '', provinceByCode: id => (areas.known(id) && id !== 'TH' ? {code: id, th: areas.name(id)} : null),
    areaWord: id => (EN ? '' : id === 'BKK' ? 'เขต' : 'อำเภอ'), subWord: id => (EN ? '' : id === 'BKK' ? 'แขวง' : 'ตำบล')});
  if (EN) crumbs[0].label = 'Thailand';
  $('crumbs').innerHTML = renderBreadcrumb(crumbs);
}
function renderControls() {
  const ready = Boolean(state.release);
  $('measure').value = state.measure;
  $('measure').disabled = $('open-table').disabled = $('pick-centre').disabled = !ready;
}
/** The key follows the level on view; on a phone it stays folded until it is asked for. */
function renderLegend() {
  const legend = $('map-legend');
  legend.hidden = !state.tiler;
  if (legend.hidden) return;
  const alone = state.level === 9 && openCode() && state.map?.getZoom() < 10 ? state.areas.name(openCode()) : '', circle = mapShows() === 'place' ? {out: state.site.out, cut: state.site.cuts.some(Boolean)} : null, {title, body} = legendHtml({...state, alone, circle, chips: cityNames()});
  write($('legend-toggle'), title);
  $('legend-toggle').setAttribute('aria-expanded', String(state.legendOpen));
  write($('legend-body'), body);
}

/* ---------- the table ---------- */
/** The pattern of the streets round one of the smallest cells, from the files in memory: 1–6, 0 for service ways only, undefined where nothing is known. */
function kindRound(cell) {
  if (!state.h3) return undefined;
  const id = splitOf(state.h3.cellToParent(cell, 9));
  for (const file of store.openedStreets()) { const r = file.find(id); if (r >= 0) return file.kindAt(r); }
  return undefined;
}
function renderTable() {
  const {tableOpen, tableOf, place, pick, areas, at, release, accessHead, cities, only} = state, near = Boolean(pick), byCity = !near && tableOf === 'cities' && cities.length > 0, crowded = !near && !byCity && accessHead && isPeople(state.measure);
  $('results').hidden = !tableOpen || !release || !(near ? place && place.state !== 'outside' : byCity || state.country);
  $('open-table').setAttribute('aria-expanded', String(!$('results').hidden));
  if ($('results').hidden) return;
  const t = near ? nearTable({cells: cellsAround(pick.cell, {h3: state.h3, index: state.index, files: store.opened()}).map(c => ({...c, kind: kindRound(c.cell)})), name: areas.html(at, {word: kindOf(at) !== 'province'})}) : byCity ? cityTable({cities, areas, only}) : crowded ? peopleTable({at, areas, totals, least: LEAST_PEOPLE}) : areaTable({at, areas, entry, totals, only});
  const pages = Math.max(1, Math.ceil(t.rows.length / PAGE_SIZE)), page = Math.min(state.page, pages - 1), th = h => `<th scope="col"${h.number ? ' class="is-number"' : ''}>${esc(h.text)}</th>`, td = c => `<td${c.number ? ` class="is-number${c.word ? '' : ' data-number'}"` : ''}>${c.html ?? esc(c.text)}</td>`;
  state.page = page;
  $('results-title').innerHTML = t.title;
  $('table-hint').innerHTML = `${esc(t.hint)} · ${L(`ข้อมูล ณ ${day(release.asOf)} รุ่น ${esc([release.release, accessHead?.release].filter(Boolean).join(' + '))}`, `data as of ${day(release.asOf)}, release ${esc([release.release, accessHead?.release].filter(Boolean).join(' + '))}`)} · © OpenStreetMap contributors${crowded ? ` · ${L(`คน: ทะเบียนราษฎร ${esc(monthOf(accessHead.asOf.people))} ผ่าน CityMETER · Resident`, `people: civil register, ${esc(monthOf(accessHead.asOf.people))}, through CityMETER · Resident`)}` : ''}`;
  $('results-head').innerHTML = t.heads.map(th).join('');
  write($('result-rows'), t.rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(r => `<tr${r.selected ? ' class="is-selected"' : ''}><th scope="row"><button type="button" class="row-name" data-action="${r.action}" data-id="${esc(r.id)}"${r.selected ? ' aria-current="true"' : ''}>${r.name}</button></th>${r.cells.map(td).join('')}</tr>`).join(''));
  $('page-label').textContent = `${num(page + 1)} / ${num(pages)}`;
  $('results').querySelector('.pagination').hidden = pages === 1;
  $('prev-page').disabled = page === 0;
  $('next-page').disabled = page >= pages - 1;
}
function setTable(on, of = '') {
  Object.assign(state, {tableOpen: on, tableOf: on ? of : '', page: 0});
  renderTable();
  if (on) { closeMobilePanel(); $('toggle-table').focus({preventScroll: true}); } else if (!mobilePortrait()) $('open-table').focus({preventScroll: true}); else openMobilePanel();
  save();
}

/* ---------- context ---------- */
/** The chosen context set of the open area, read once and drawn by the shared trend module. */
async function fillTrend() {
  const set = setById(state.trend.id), at = state.at, file = set.file(at), docs = state.trend.docs;
  const draw = kind => { const body = $('trend-body'); if (body) write(body, trendHtml({at, id: set.id, doc: docFor(set, docs.get(file), at), state: kind, chip: state.trend.chip, nameOf: a => state.areas.name(a, {word: kindOf(a) !== 'province'}), asOf: state.release ? day(state.release.asOf) : '', t: state.t})); };
  if (!docs.has(file)) {
    draw('loading');
    try { docs.set(file, await (await fetch(file, {signal: AbortSignal.timeout(90000)})).json()); } catch (e) { console.warn('Context', e); docs.set(file, null); }
  }
  if (at === state.at && set.id === state.trend.id) draw('ready');
}

/* ---------- the cells on the map ---------- */
const openCode = () => (state.at === 'TH' ? '' : provinceOf(state.at));
/** The tiles of a level: `cells` or `none`, and the open province for the level that reads it from farther out. */
const cellUrl = (level, what) => `${PROTOCOL}://${what}/${level}/${(level === 9 && openCode()) || 'all'}/{z}/{x}/{y}`;
/** What the map is about: the people in the circle of the picked place, or one of the subjects of js/map-layers.js. */
const mapShows = () => (state.pick && state.site && isPeople(state.measure) ? 'place' : subjectOf(state.measure));
/** The country view of the roads: read when the map shows the kinds of road or their length. */
const readOverview = async () => (state.overview ||= await store.overview());
/** The 1 km index, asked for by the middle zoom, the “no road” pattern and a picked place. */
const readIndex = async () => (state.index ||= await store.occupancy());
/** The provinces whose files a tile needs: those in its box, or the open one alone. */
function codesIn(box, only, have = null) {
  const held = store.boxes().filter(([code, b]) => (!have || have.includes(code)) && boxesTouch(b, box)).map(([code]) => code), near = state.areas.provincesIn(box);
  return only ? held.filter(c => c === only) : near ? held.filter(c => near.includes(c)) : held;
}
const settledOf = async jobs => (await Promise.allSettled(jobs)).filter(r => r.status === 'fulfilled').map(r => r.value);
function installTiler(h3) {
  state.tiler = createTiler({h3, keep: mobilePortrait() ? 15000 : 45000, source: {
    overview: readOverview, index: readIndex, inside: point => Boolean(state.areas.provinceAt(point)),
    streetsOverview: async () => (state.streetsOverview ||= await store.streetsOverview()), peopleOverview: async () => (state.peopleOverview ||= await store.peopleOverview()),
    streets: (box, only) => settledOf(codesIn(box, only, store.accessCodes()).map(code => store.streets(code))),
    people: (box, only) => settledOf(codesIn(box, only, store.accessCodes()).map(code => store.people(code))),
    cells: (box, only) => settledOf(codesIn(box, only).map(code => store.cells(code))),
  }});
  maplibregl.addProtocol(PROTOCOL, async ({url}, controller) => {
    const [what, level, only, z, x, y] = url.slice(PROTOCOL.length + 3).split('/');
    // far out the open province alone is drawn, so its neighbours' files stay where they are
    return {data: await state.tiler.make(Number(level), {z: Number(z), x: Number(x), y: Number(y)}, {what, only: Number(z) < 10 && only !== 'all' ? only : '', signal: controller.signal})};
  });
}
function syncLevel(force = false) {
  if (!state.tiler || !state.loaded) return;
  const {map} = state, what = mapShows(), next = levelFor(map.getZoom(), {open: Boolean(openCode()), roads: what === 'roads', near: mobilePortrait() ? 9.7 : 9});
  const far = map.getZoom() < 10;
  if (next === state.level && far === state.far && what === state.shows && !force) return;
  state.shows = what;
  state.far = far;
  if (next !== state.level) state.under = state.level;
  state.level = next;
  showLevel(map, next, {none: state.none, also: state.under, what});
  renderLegend();
}
/** What the cell under a point is, at the level on view, from the files already in memory: {kind, share, empty, service, …} or null. */
function cellUnder([lng, lat], level = state.level) {
  if (!state.h3) return null;
  const id = splitOf(state.h3.latLngToCell(lat, lng, level)), what = subjectOf(state.measure), wide = (table, read) => { const r = table ? table.find(id) : -1; return !table ? null : r < 0 ? {empty: true} : read(r); };
  if (what === 'people') {
    if (level <= 7) { const t = state.peopleOverview?.[level]; return wide(t, r => ({in3: t.in3[r], all3: t.all3[r], share: t.share[r] === 255 ? null : t.share[r], middle: true})); }
    if (level === 9) for (const file of store.openedPeople()) { const r = file.find(id), i = r < 0 ? -1 : file.placeAt(r); if (i >= 0) return {in3: file.places.in3[i], all3: file.places.all3[i], share: shareOf(file.places.in3[i], file.places.all3[i])}; }
    return {empty: true};
  }
  if (what === 'streets') {
    if (level <= 7) { const t = state.streetsOverview?.[level]; return wide(t, r => ({kind: patternOf(t.kind[r]), share: t.share[r]})); }
    for (const file of store.openedStreets()) { const r = file.find(id); if (r >= 0) { const kind = file.kindAt(r); return kind ? {kind: patternOf(kind), around: true} : {service: true}; } }
    return {empty: true};
  }
  if (level <= 7) { const t = state.overview?.[level]; return wide(t, r => ({kind: classKind(t.top[r]), density: t.density[r] / 10})); }
  if (level === 8) return wide(state.index, r => { const {top} = state.index.read(r); return top === null ? {empty: true} : {kind: classKind(top)}; });
  for (const file of store.opened()) {
    const r = level === 9 ? file.find9(id) : file.find10(id);
    if (r < 0) continue;
    if (level === 10) return {kind: frontageKind(file.read10(r).frontage)};
    const s = file.read9(r);
    return s.serviceOnly ? {service: true} : {density: s.density};
  }
  return {empty: true};
}
/** A choice about what the map shows: a repaint, then the page around it. */
function set(changes) {
  Object.assign(state, changes, {page: 0});
  if (state.loaded && state.tiler) { paintCells(state.map, state); syncLevel(true); }
  update();
}
/** The picked place in people as shapes: the cells of its circle, the outline of what is reached, the lines that lie between. */
function circleShapes(site) {
  if (site.shapes) return site.shapes;
  const {h3} = state, feature = (properties, type, coordinates) => ({type: 'Feature', properties, geometry: {type, coordinates}}), kx = 111194.93 * Math.cos((site.lat * Math.PI) / 180), back = ([x, y]) => [site.lng + x / kx, site.lat + y / 111194.93];
  const cells = site.cells.filter(c => c.people > 0).map(c => feature({k: peopleIndex(c.people, PEOPLE.cellDomain), far: c.reached || c.side < 0 ? 0 : 1}, 'Polygon', [h3.cellToBoundary(c.cell, true)]));
  const reach = h3.cellsToMultiPolygon(site.cells.filter(c => c.reached || c.side < 0).map(c => c.cell), true).flat().map(ring => feature({part: 'reach'}, 'LineString', ring)), keys = new Set(site.cuts.filter(Boolean).map(c => c.key)), cuts = [];
  for (const line of site.near.filter(l => keys.has(l.key))) {
    let run = [];
    const end = () => { if (run.length > 1) cuts.push(feature({part: 'cut'}, 'LineString', run.map(back))); run = []; };
    line.path.forEach((p, i) => { const close = Math.hypot(...p) <= INNER_M, beside = [line.path[i - 1], line.path[i + 1]].some(q => q && Math.hypot(...q) <= INNER_M); if (close || beside) run.push(p); else end(); });
    end();
  }
  return (site.shapes = {cells: collection(cells), lines: collection([...cuts, ...reach])});
}
/** What the reader points at or has picked, as lines: the cell, its circles, the open direction, the cell under the pointer. */
function renderFocus() {
  if (!state.map || !state.loaded) return;
  const site = mapShows() === 'place' ? state.site : null, shapes = site ? circleShapes(site) : null;
  setCircle(state.map, shapes?.cells);
  setData(state.map, 'reach', state.pick && state.site ? circleShapes(state.site).lines : EMPTY);
  const {h3, place, pick, sector, ring, hover, map} = state, shape = (part, coordinates, type = 'LineString') => ({type: 'Feature', properties: {part}, geometry: {type, coordinates}}), out = [];
  const outline = cell => h3.cellToBoundary(cell, true), circle = (c, km) => Array.from({length: 73}, (_, i) => towards(c, km * 1000, i * 5));
  if (hover && h3) out.push(shape('hover', outline(hover)));
  if (pick && h3) {
    // the circles stand round the road they are read from: the place's own, or the nearest one that can be entered
    // read in people, the circle stands round the middle of the wider cell they were counted from, and one circle is enough
    const people = state.site, spot = pick.point || centreOf(h3, pick.cell), centre = people ? [people.lng, people.lat] : place?.from || spot, shown = Boolean(people || place?.read?.streets), rings = people ? RADII.filter(km => km === 3 || km === ring) : RADII;
    if (shown) for (const km of rings) out.push(shape(ring === km ? 'wedge' : 'ring', circle(centre, km)));
    if (shown && sector !== null) out.push(shape('wedge', [centre, ...Array.from({length: 13}, (_, i) => towards(centre, 3000, sector * 60 - 30 + i * 5)), centre]));
    if (place?.near) out.push(shape('near', outline(place.near.cell)), shape('way', [spot, place.near.centre]));
    out.push(shape('pick', outline(pick.cell)), shape('point', spot, 'Point'));
    renderRingLabels(shown ? centre : null, rings);
  } else renderRingLabels(null);
  setData(map, 'focus', collection(out));
  quietOpenLine(map, Boolean(pick));
}
let ringLabels = [];
function renderRingLabels(centre, rings = RADII) {
  ringLabels.forEach(m => m.remove());
  ringLabels = !centre ? [] : rings.map(km => { const el = document.createElement('span'); el.className = 'ring-label'; el.textContent = L(`${km} กม.`, `${km} km`); return new maplibregl.Marker({element: el}).setLngLat(towards(centre, km * 1000, state.site ? 90 : 60)).addTo(state.map); });
}

/* ---------- map ---------- */
const boxOf = at => (at === 'TH' ? THAILAND.flat() : state.areas.info(at)?.bbox) || null;
function renderMap() {
  if (!state.map || !state.loaded) return;
  const {map, at, areas} = state, code = provinceOf(at), frame = at === 'TH' ? null : state.frames.get(code) || null;
  if (state.shownFrame !== frame) { setFrame(map, frame); state.shownFrame = frame; }
  if (state.tiler && state.tiledFor !== openCode()) { renewCells(map, [9], cellUrl); state.tiledFor = openCode(); syncLevel(true); }
  syncLevel(); // a picked place has a map of its own
  setData(map, 'open', at === 'TH' ? EMPTY : collection([areas.feature(at) || areas.feature(code)].filter(Boolean)));
  renderFocus();
  renderLabels();
}
/** Chips: the sides of a picked place with the share that can come from each; else the places of the lists, then the areas one level down, the larger ones first. */
/** On the country's map of the patterns the names are its cities. */
const cityNames = () => state.at === 'TH' && !state.pick && state.measure === 'type' && state.cities.length > 0;
function renderLabels() {
  if (!state.labels) return;
  const {at, areas, site, sector, spots, examples} = state, list = state.pick || ['subdistrict', 'city'].includes(kindOf(at)) ? [] : areas.inside(at);
  const plain = html => { const e = document.createElement('span'); e.innerHTML = html; return e.textContent; };
  const sides = state.pick && site?.named ? site.named.filter(s => s.all >= 300).sort((a, b) => b.all - a.all).map(s => ({id: `side:${s.k}`, name: plain(s.html).split('–')[0], note: pct(s.share * 100), title: L(`ฝั่ง${plain(s.html)} ${s.way} คนฝั่งนั้น ${pct(s.share * 100)} ${site.out ? 'อยู่ในระยะขับ 3 กม.' : 'ขับมาถึงได้'}`, `${plain(s.html)}, ${s.way}: ${pct(s.share * 100)} of the people there ${site.out ? 'lie within a 3 km drive' : 'can drive in'}`), thai: EN && s.html.includes('lang="th"'), selected: sector === s.k, center: towards([site.lng, site.lat], 2100, s.k * 60)})) : [];
  const places = !state.pick && spots?.at === at && isPeople(state.measure) ? (spots.top || []).map((s, i) => ({id: `spot:${s.cell}`, name: num(i + 1), note: persons(s.in3), title: L(`ทำเลที่ ${i + 1} คนขับมาถึงได้ราว ${persons(s.in3)}`, `Place ${i + 1}: about ${persons(s.in3)} can drive in`), center: s.lng === undefined ? state.h3 && centreOf(state.h3, s.cell) : [s.lng, s.lat]})).filter(s => s.center) : [];
  const seen = !state.pick && examples?.at === at && state.measure === 'type' ? (examples.list || []).map(e => { const k = PATTERNS.find(p => p.code === e.code); return {id: `spot:${e.cell}`, name: k.short(), series: k.series, title: areas.isThaiOnly(e.at) ? k.name() : `${k.name()}: ${areas.name(e.at, {word: true})}`, center: e.point}; }) : [];
  if (cityNames()) { state.labels.update(cityChips(state.cities, {areas, only: state.only})); return; } // the page is about cities, and so is its first map
  state.labels.update([...sides, ...places, ...seen, ...list.map(id => ({id, info: areas.info(id)})).filter(a => a.info?.label).sort((a, b) => (b.info.areaSqm || 0) - (a.info.areaSqm || 0))
    .map(({id, info}) => ({id, name: areas.name(id), title: areas.name(id, {word: true}), thai: areas.isThaiOnly(id), center: info.label}))]);
}
/** A chip pressed: a side of the picked place, a place of the lists, or an area. */
function pressLabel(id) {
  if (id.startsWith('side:')) openSide(Number(id.slice(5)));
  else if (id.startsWith('spot:')) chooseNine(id.slice(5));
  else open(id);
}
/** Show one side of the picked place on the map and in the panel, or close it again. */
function openSide(k, {close = true} = {}) {
  Object.assign(state, {sector: close && state.sector === k ? null : k, ring: 0});
  update();
  if (state.sector !== null) fitRing(3);
}
function fitView() {
  if (!state.map) return;
  state.fitted = !state.pick;
  if (state.pick) { fitRing(state.ring || 3); return; }
  const {map, at} = state, box = boxOf(at) || boxOf(provinceOf(at)) || boxOf('TH'), grow = kindOf(at) === 'subdistrict' ? 0.2 : 0.04, dx = (box[2] - box[0]) * grow, dy = (box[3] - box[1]) * grow;
  const target = at === 'TH' ? THAILAND : [[box[0] - dx, box[1] - dy], [box[2] + dx, box[3] + dy]];
  const whole = map.cameraForBounds(THAILAND, {padding: cameraPadding()});
  if (Number.isFinite(whole?.zoom)) { const floor = Math.max(2, Math.min(MIN_ZOOM, whole.zoom - 0.6)); if (Math.abs(floor - map.getMinZoom()) > 0.01) map.setMinZoom(floor); }
  map.fitBounds(target, {padding: cameraPadding(target), maxZoom: 14, duration: reduced() ? 0 : 700});
}
/** Fit one circle of the picked place. */
function fitRing(km) { const {site} = state, c = site ? [site.lng, site.lat] : state.place?.from || state.pick?.point || (state.pick && state.h3 && centreOf(state.h3, state.pick.cell)); if (c) fitCircle(c, km); }
function fitCircle(c, km) {
  if (!state.map) return;
  state.fitted = false;
  const [w, s, e, n] = [towards(c, km * 1000, 270)[0], towards(c, km * 1000, 180)[1], towards(c, km * 1000, 90)[0], towards(c, km * 1000, 0)[1]], target = [[w, s], [e, n]];
  state.map.fitBounds(target, {padding: cameraPadding(target), maxZoom: 15, duration: reduced() ? 0 : 700});
}
/** Room for the area: clear of the toolbar, and of the legend either over it or beside it, whichever shows the area larger. */
function cameraPadding(target = THAILAND) {
  const el = $('map'), h = el.clientHeight, w = el.clientWidth, frame = el.getBoundingClientRect(), phone = mobilePortrait();
  const legend = $(phone ? 'map-dock' : 'map-legend').getBoundingClientRect(), sheet = sheetHeight();
  const top = Math.min(64, h * 0.12), right = Math.min(phone ? 24 : 64, w * 0.1), left = Math.min(32, w * 0.06);
  const over = {top, right, left, bottom: Math.min(h * 0.74, Math.max(sheet + 12, legend.height ? frame.bottom - legend.top + 12 : 36))};
  if (phone || !legend.height) return over;
  const beside = {top, right, left: Math.min(w * 0.6, legend.right - frame.left + 16), bottom: 36}, zoom = padding => state.map.cameraForBounds(target, {padding})?.zoom ?? -Infinity;
  return zoom(beside) > zoom(over) ? beside : over;
}
const MAP_LOCALE = {
  'Map.Title': L('แผนที่การเข้าถึงทางถนน', 'Map of road access'), 'NavigationControl.ZoomIn': L('ซูมเข้า', 'Zoom in'), 'NavigationControl.ZoomOut': L('ซูมออก', 'Zoom out'),
  'NavigationControl.ResetBearing': L('หมุนกลับทิศเหนือ', 'Reset north'), 'AttributionControl.ToggleAttribution': L('เปิดหรือปิดเครดิตแผนที่', 'Toggle the map credits'),
};
/** The credit on the map: whose roads, of which day, inside whose outlines. */
const credit = date => `${L('ถนน', 'Roads')}: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL 1.0)${date ? L(` ณ ${date}`, `, ${date}`) : ''} · ${L('ขอบพื้นที่', 'outlines')}: CityMETER`;
function initMap() {
  state.mapTheme = document.documentElement.dataset.theme;
  const map = new maplibregl.Map({container: 'map', bounds: THAILAND, fitBoundsOptions: {padding: 24}, maxPitch: 0, minZoom: MIN_ZOOM, maxZoom: 18, renderWorldCopies: false, dragRotate: false, pitchWithRotate: false,
    attributionControl: {compact: true, customAttribution: credit(dayShort(state.release?.asOf))}, locale: MAP_LOCALE, style: buildMapStyle(state.mapTheme), pixelRatio: budgetPixelRatio(state.budget), maxTileCacheZoomLevels: state.budget.cacheZoomLevels});
  state.map = map;
  guardRetainedTiles(map, maplibregl.version);
  guardElevationFreeze(map, maplibregl.version);
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-right');
  trackAttribution(map);
  state.labels = installAreaLabels(map, $('map'), {hostLabel: L('พื้นที่บนแผนที่', 'Areas on the map'), verb: L('กดเพื่อเปิด', 'press to open'), onSelect: pressLabel, maxLabels: () => (mobilePortrait() ? 8 : state.at === 'TH' ? 14 : 22),
    reservedBottom: () => { const boxes = [$('map').querySelector('.maplibregl-ctrl-attrib'), ...(mobilePortrait() ? [$('map-dock')] : [])].map(e => e?.getBoundingClientRect()).filter(b => b?.height);
      return Math.max(28, $('map').getBoundingClientRect().bottom - Math.min(...boxes.map(b => b.top)) + 4); }});
  map.on('style.load', () => {
    settleBase(map);
    if (state.tiler) { installCells(map, {url: cellUrl, bounds: [97.2, 5.4, 105.9, 20.7], look: state}); installCircle(map); state.tiledFor = openCode(); }
    installOutlines(map, {provinces: state.outlines});
    state.loaded = true;
    state.shownFrame = undefined;
    state.under = 0;
    syncLevel(true);
    renderMap();
  });
  map.on('zoom', () => syncLevel());
  map.on('sourcedata', () => { if (state.under && levelLoaded(map, state.level, mapShows())) { state.under = 0; showLevel(map, state.level, {none: state.none, what: mapShows()}); } });
  map.on('load', () => { const c = state.place?.point || state.pick?.point; if (c) showPlace(c); else fitView(); dispatchEvent(new CustomEvent('citymeter:map-ready')); });
  map.on('movestart', e => { if (e.originalEvent) state.fitted = false; });
  map.on('moveend', keepThailandInView);
  map.on('click', e => {
    const point = [e.lngLat.lng, e.lngLat.lat];
    if (canPick()) { choosePlace({point}); return; }
    const at = areaUnder(point);
    if (at) open(at);
  });
  map.getCanvas().addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); chooseCentre(); } });
  map.on('mousemove', onMapMove);
  map.on('mouseout', () => { $('map-tip').hidden = true; setHover(''); });
  map.on('error', e => console.warn('Map resource', e.error?.message || e));
  watchContext(map, () => dispatchEvent(new CustomEvent('citymeter:map-trouble', {detail: {kind: 'context-lost'}})));
}
const canPick = () => Boolean(state.release && state.tiler) && state.map.getZoom() >= PLACE_ZOOM;
/** Scroll a part of the panel into sight and put the reader there. */
function goTo(id) {
  const part = document.getElementById(id);
  if (!part) return;
  for (let e = part.closest('details'); e; e = e.parentElement?.closest('details')) e.open = true;
  part.scrollIntoView({block: 'start', behavior: reduced() ? 'auto' : 'smooth'});
  part.querySelector('h3, summary')?.focus({preventScroll: true});
}
function setHover(cell) { if (cell !== state.hover) { state.hover = cell; renderFocus(); } }
/** The next area down under a point: a district of the open province, a subdistrict of the open district, else a province. */
function areaUnder(point) {
  const {at, areas} = state, code = areas.provinceAt(point);
  if (!code) return '';
  if (code !== provinceOf(at) || !state.frames.has(code)) return code;
  const deepest = areas.locate(point, code), district = districtOf(deepest);
  if (at === code) return district || code;
  return district === districtOf(at) ? deepest : district || code;
}
/** The map's credit stays readable (family rule): its live height lifts the phone's dock, and a legend it would touch. */
function trackAttribution(map) {
  const panel = document.querySelector('.map-panel'), el = map.getContainer().querySelector('.maplibregl-ctrl-attrib'), legend = $('map-legend');
  if (!el) return;
  let frame = 0;
  const set = () => {
    frame = 0;
    const box = el.getBoundingClientRect(), folded = el.classList.contains('maplibregl-compact') && !el.classList.contains('maplibregl-compact-show');
    panel.style.setProperty('--attrib-height', `${Math.ceil(box.height) + 10}px`);
    panel.classList.toggle('is-attrib-compact', folded);
    panel.classList.toggle('is-legend-lifted', !mobilePortrait() && !folded && box.width > 0 && Boolean(legend.offsetWidth) && legend.getBoundingClientRect().right > box.left - 4);
    state.labels?.layout();
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(set); };
  const observer = new ResizeObserver(schedule);
  for (const e of [el, legend]) observer.observe(e);
  new MutationObserver(schedule).observe(el, {attributes: true, attributeFilter: ['class']});
  addEventListener('resize', schedule);
  set();
}
let boundsCheck = 0;
function keepThailandInView(e) {
  if (!e?.originalEvent) return;
  clearTimeout(boundsCheck);
  boundsCheck = setTimeout(() => {
    const {map} = state;
    if (map.isMoving?.()) return;
    const b = map.getBounds(), [dx, dy] = thailandShift({west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth()});
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
    const c = map.getCenter();
    map.easeTo({center: [c.lng + dx, Math.max(-60, Math.min(60, c.lat + dy))], duration: reduced() ? 0 : 300});
  }, 0);
}
let moving = 0;
function onMapMove(e) {
  if (!state.loaded || moving) return;
  moving = requestAnimationFrame(() => {
    moving = 0;
    const point = [e.lngLat.lng, e.lngLat.lat], pickable = canPick(), at = pickable ? state.areas.provinceAt(point) : areaUnder(point), cell = at ? cellUnder(point) : null, tip = $('map-tip');
    state.map.getCanvas().style.cursor = at ? 'pointer' : '';
    setHover(at && state.h3 && cell && !cell.empty && state.level >= 7 && mapShows() !== 'place' ? state.h3.latLngToCell(point[1], point[0], state.level) : '');
    tip.hidden = !at;
    if (tip.hidden) return;
    tip.innerHTML = tipHtml(cell, at, pickable);
    placeTip(tip, e.point);
  });
}
/** The tip: what the cell says, then what a press does: choose the place, or open the area. */
function tipHtml(cell, at, pickable) {
  if (cell?.in3 !== undefined) {
    const share = cell.share === null ? '' : ` · ${pct(cell.share)}`;
    return `<strong>${L(`ขับมาถึงได้ราว ${persons(cell.in3)}`, `About ${persons(cell.in3)} can drive in`)}</strong><span>${L(`จาก ${persons(cell.all3)}ในวง 3 กม.${share}`, `of ${persons(cell.all3)} within 3 km${share}`)}</span><span>${cell.middle ? L('ทำเลกลาง ๆ ในช่องกว้าง', 'the middle place of a cell ') : L('ช่องกว้าง', 'cell ')}${cellWidth(state.level)}</span>${pickable ? `<span>${L('กดเพื่อเลือกเป็นทำเล', 'Press to choose this place')}</span>` : at === state.at ? '' : `<span>${L('กดเพื่อเปิด', 'Press to open ')}${state.areas.html(at, {word: true})}</span>`}`;
  }
  const words = !cell ? '' : cell.empty ? L('ไม่มีถนนในแหล่งข้อมูล', 'No road in the source') : cell.service ? L('มีเฉพาะทางบริการหรือทางลูกรัง', 'Service ways or tracks only')
    : state.measure === 'density' ? `${num(cell.density, 1)} ${L('กม./ตร.กม.', 'km/km²')}` : cell.kind?.name() || '';
  const of = cell?.around ? L(`ถนนรอบช่องกว้าง${cellWidth(state.level)}`, `the streets round a cell ${cellWidth(state.level)}`) : cell?.share !== undefined ? (cell.kind?.code === 'few' ? L(`ทั้งช่องกว้าง${cellWidth(state.level)}`, `all of a cell ${cellWidth(state.level)}`) : L(`${pct(cell.share)} ของถนนในช่องกว้าง${cellWidth(state.level)} ไม่นับย่านถนนไม่กี่เส้น`, `${pct(cell.share)} of the streets in a cell ${cellWidth(state.level)}, areas with few roads left out`)) : `${L('ช่องกว้าง', 'cell ')}${cellWidth(state.level)}`;
  const go = pickable ? L('กดเพื่อเลือกเป็นทำเล', 'Press to choose this place') : at === state.at ? '' : `${L('กดเพื่อเปิด', 'Press to open ')}${state.areas.html(at, {word: true})}`;
  return `${words ? `<strong>${esc(words)}</strong><span>${of}</span>` : ''}${go ? `<span>${go}</span>` : words ? '' : `<span>${state.areas.html(at, {word: true})}</span>`}`;
}
function placeTip(tip, point) {
  tip.style.left = `${Math.max(8, Math.min(point.x + 14, $('map').clientWidth - tip.offsetWidth - 8))}px`;
  tip.style.top = `${Math.max(point.y - tip.offsetHeight - 10, 60)}px`;
}

/* ---------- controls ---------- */
function openMobilePanel() { if (mobilePortrait()) { $('panel').classList.add('is-open'); $('mobile-panel').setAttribute('aria-expanded', 'true'); placeCross(); } }
function closeMobilePanel() { $('panel').classList.remove('is-open', 'is-tall'); $('mobile-panel').setAttribute('aria-expanded', 'false'); $('sheet-grip').setAttribute('aria-expanded', 'false'); placeCross(); }
/** The cross stands where “choose the centre” will press: the middle of the part of the map in sight. */
function placeCross() { $('map-cross').style.setProperty('--cross-y', `${sightCentre()[1]}px`); }
/** One level back: from a place to its area, from an area to the one above. */
function goUp() { if (state.pick) open(state.at, {fit: false}); else if (state.at !== 'TH') open(parentOf(state.at)); }
function onAction(event) {
  const b = event.target.closest('[data-action]');
  if (!b) return;
  const {action, id} = b.dataset, reread = changes => { Object.assign(state, changes); readSiteHere(); update(); };
  const act = {
    way: () => { if (id !== state.way) reread({way: id}); }, bank: () => reread({bank: state.site?.side === id ? '' : id}), nine: () => chooseNine(id),
    go: () => { const k = b.dataset.side; if (k !== undefined) openSide(Number(k), {close: false}); goTo(id); },
    open: () => open(id), only: () => set({only: state.only === id ? '' : id, ...(id && state.only !== id && measureOf(id) ? {measure: measureOf(id)} : {})}), none: () => set({none: !state.none}), list: () => set({list: state.list === id ? '' : id}),
    'open-panel': () => { openMobilePanel(); if (state.at === 'TH' && !state.pick) goTo('cities'); }, pick: () => choosePlace({cell: id}), point: () => { const [lng, lat] = id.split(',').map(Number); choosePlace({point: [lng, lat]}); }, spot: () => choosePlace({point: parsePoint(id)}), again: () => choosePlace(state.pick, {move: false}), table: () => setTable(true), 'city-table': () => { setTable(true, 'cities'); nameKhet(renderTable); }, cities: () => { Object.assign(state, {cityGroup: id, allCities: false}); update({fromHistory: true}); if (id === 'khet') nameKhet(() => update({fromHistory: true})); }, 'cities-all': () => { state.allCities = true; update({fromHistory: true}); },
    ring: () => { const km = Number(id); Object.assign(state, {ring: state.ring === km ? 0 : km, sector: null}); update(); if (state.ring) fitRing(state.ring); },
    sector: () => openSide(Number(id)),
    'trend-set': () => { state.trend = {...state.trend, id, chip: ''}; fillTrend(); },
    'crumb-country': () => open('TH'), 'crumb-province': () => open(provinceOf(state.at)), 'crumb-area': () => open(districtOf(state.at)), 'crumb-sub': () => open(state.at), 'crumb-unit': () => open(state.at),
    'crumb-expand': () => b.closest('.crumbs')?.classList.add('is-expanded'),
  }[action];
  act?.();
}
/** A pasted place in the search list: one press chooses it, or a line says why it cannot be chosen. */
function spotHtml(spot) {
  const no = text => `<li class="hint">${text}</li>`;
  if (!spot) return no(L('ไม่พบพิกัดในลิงก์นี้ คัดลอกตัวเลขพิกัดมาวางแทนได้', 'No coordinates in this link. Paste the numbers instead'));
  if (!state.release) return no(L('ยังไม่มีข้อมูลถนน จึงเลือกทำเลไม่ได้', 'There is no road data yet, so a place cannot be chosen'));
  const code = spot.point ? state.areas.provinceAt(spot.point) : '';
  if (spot.point && state.outlines && !code) return no(L('พิกัดนี้อยู่นอกประเทศไทย', 'These coordinates are outside Thailand'));
  return `<li role="option"><button type="button" data-action="${spot.point ? 'spot' : 'pick'}" data-id="${spot.point ? pointText(spot.point) : esc(spot.cell)}"><span>${L('เลือกทำเลนี้', 'Choose this place')} <span class="data-number">${spot.point ? pointText(spot.point) : esc(spot.cell)}</span></span><span class="hint">${code ? state.areas.html(code) : L('ช่องของแผนที่', 'a cell of the map')}</span></button></li>`;
}
function wireSearch() {
  const input = $('search'), list = $('search-results'), {areas} = state;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const run = () => {
    const q = input.value.trim(), spot = parsePlace(q);
    if (!q) { close(); return; }
    if (spot || /^https?:/i.test(q)) { list.innerHTML = spotHtml(spot); list.hidden = false; input.setAttribute('aria-expanded', 'true'); return; }
    const hits = areas.search(q);
    list.innerHTML = hits.map(at => { const above = [kindOf(at) === 'subdistrict' ? areas.html(districtOf(at), {word: true}) : '', kindOf(at) === 'province' ? '' : areas.html(provinceOf(at))].filter(Boolean).join(' · ');
      return `<li role="option"><button type="button" data-action="open" data-id="${esc(at)}"><span>${areas.html(at, {word: true})}</span><span class="hint">${above || esc(levelWord(at))}</span></button></li>`; }).join('')
      || `<li class="hint">${areas.whole ? L('ไม่พบพื้นที่ชื่อนี้', 'No area has this name') : L('กำลังโหลดชื่อตำบลทั่วประเทศ…', 'Loading the names of every subdistrict…')}</li>`;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };
  input.addEventListener('focus', () => ensurePlaces().then(() => { if (document.activeElement === input) run(); }), {once: true});
  input.addEventListener('input', run);
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
    if (e.key === 'Enter') { e.preventDefault(); list.querySelector('button')?.click(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector('button')?.focus(); }
  });
  list.addEventListener('click', e => { if (e.target.closest('button')) { close(); input.value = ''; } });
  list.addEventListener('keydown', e => {
    const items = [...list.querySelectorAll('button')], i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[Math.min(i + 1, items.length - 1)]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (i <= 0 ? input : items[i - 1]).focus(); }
    if (e.key === 'Escape') { e.stopPropagation(); close(); input.focus(); }
  });
  $('filters').addEventListener('submit', e => e.preventDefault());
}
function wire() {
  document.body.addEventListener('click', onAction);
  $('panel-view').addEventListener('click', e => { const chip = e.target.closest('[data-trend-chip]'); if (chip) { state.trend.chip = chip.dataset.trendChip; fillTrend(); } });
  $('panel-view').addEventListener('change', e => { if (e.target.matches('[data-change="shop"]')) { state.shop = e.target.value; update({fromHistory: true}); $('panel-view').querySelector('[data-change="shop"]')?.focus({preventScroll: true}); } });
  $('measure').addEventListener('change', e => set({measure: e.target.value, ...(measureOf(state.only) === e.target.value ? {} : {only: ''})}));
  $('pick-centre').onclick = chooseCentre;
  $('open-table').onclick = () => setTable(!state.tableOpen);
  $('toggle-table').onclick = () => setTable(false);
  $('prev-page').onclick = () => { state.page--; renderTable(); };
  $('next-page').onclick = () => { state.page++; renderTable(); };
  document.addEventListener('toggle', e => { const id = e.target.dataset?.fold; if (id) state.folds[id] = e.target.open; }, true);
  // the petals of the six directions are drawn buttons: Enter and Space press them
  $('panel-view').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', {bubbles: true})); } });
  $('legend-toggle').onclick = () => { state.legendOpen = !state.legendOpen; renderLegend(); state.labels?.layout(); };
  $('theme').onchange = applyTheme;
  $('fit-map').onclick = fitView;
  $('country-map').onclick = () => open('TH');
  addEventListener('resize', placeCross);
  // a phone's sheet covers or frees part of the map: an area the reader has not moved away from is fitted again
  const refit = () => { if (state.fitted) fitView(); };
  $('mobile-panel').onclick = () => { if ($('panel').classList.contains('is-open')) closeMobilePanel(); else openMobilePanel(); refit(); };
  $('close-mobile-panel').onclick = () => { closeMobilePanel(); refit(); };
  $('sheet-back').onclick = goUp;
  $('sheet-grip').onclick = () => $('sheet-grip').setAttribute('aria-expanded', String($('panel').classList.toggle('is-tall')));
  wireSearch();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if ($('theme').value === 'auto') applyTheme(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('usage-help').open && !e.target.closest('input, select, textarea')) goUp(); });
}
function applyTheme() {
  const value = $('theme').value, next = value === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : value;
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, value); } catch {}
  if (state.map && next !== state.mapTheme) { state.loaded = false; state.mapTheme = next; state.map.setStyle(buildMapStyle(next), {diff: false}); }
}

/* ---------- start ---------- */
async function start() {
  try {
    const [release, outlines] = await Promise.all([store.index(), store.outlines().catch(() => null)]);
    Object.assign(state, {release, outlines, areas: createAreas(outlines)});
    if (release) {
      const accessHead = await store.accessIndex().catch(() => null), [country, accessAreas, streetsOverview] = await Promise.allSettled([store.country(), ...(accessHead ? [store.accessAreas(), store.streetsOverview()] : [])]);
      Object.assign(state, {country: country.value || null, accessHead: accessAreas?.value && streetsOverview?.value ? accessHead : null, accessAreas: accessAreas?.value || null, streetsOverview: streetsOverview?.value || null, cities: accessAreas?.value?.cities || []});
      state.areas.addProvinces(country.value?.provinces);
      state.areas.addCities(state.cities);
      $('help-limits').textContent = limitsText(state.accessHead?.streets.limits);
      $('help-limits').hidden = !$('help-limits').textContent;
    }
    registerAreaNames(state.areas.entries());
    $('measure').innerHTML = MEASURES.filter(id => state.accessHead || id === 'road' || id === 'density').map(id => `<option value="${id}">${esc({type: L('รูปแบบถนน', 'Pattern of the streets'), road: L('ถนนที่ผ่านแต่ละช่อง', 'The road through each cell'), density: L('ความยาวถนนต่อพื้นที่', 'Road length per area'), share: L('คนรอบข้างมาถึงได้กี่ %', 'Share of the people around who can come'), people: L('คนที่ขับรถมาถึงได้', 'People who can drive in')}[id])}</option>`).join('');
    try { $('theme').value = localStorage.getItem(THEME_KEY) || 'auto'; } catch {}
    restore(nav.read());
    applyTheme();
    wire();
    // A name typed opens what it names (js/shell/finder.js; the names of this page: js/find.js).
    state.finder = installFinder({register: FIND, context: () => ({})});
    // a link to an area opens on that area: its outlines and names first (the launch card stands), eight seconds at most
    if (state.at !== 'TH') await Promise.race([Promise.all([ensureProvince(provinceOf(state.at)), ensureUnits(), ensureCity(state.at)]), new Promise(done => setTimeout(done, 8000))]);
    if (state.at !== 'TH' && !state.areas.known(state.at)) state.at = state.areas.known(provinceOf(state.at)) ? provinceOf(state.at) : 'TH';
    const first = state.pick;
    if (first) state.reading = 'loading';
    update();
    if (state.at !== 'TH' || first || !release) openMobilePanel();
    dispatchEvent(new CustomEvent('citymeter:ready'));
    startMap();
    if (first) choosePlace(first, {fromHistory: true}); else readInside();
  } catch (e) {
    console.error(e);
    dispatchEvent(new CustomEvent('citymeter:load-error', {detail: {message: L('เปิดไฟล์ข้อมูลไม่ได้ ลองโหลดหน้านี้ใหม่', 'The data files could not be opened. Reload this page.'), phase: e.phase || 'data', status: e.status, resource: e.resource}}));
  }
}
async function startMap() {
  try {
    const [, h3] = await Promise.all([loadMapLibrary(), state.release ? readyH3().catch(e => { console.warn('H3', e); partial('h3'); return null; }) : null]);
    if (h3) installTiler(h3);
    initMap();
  } catch (e) {
    console.error(e);
    $('map-failure').hidden = false;
    $('map-failure').innerHTML = `<p>${esc(L('แผนที่โหลดไม่สำเร็จ แผงข้อมูลและตารางยังใช้ได้', 'The map did not load; the panel and the table still work'))}</p><p class="hint">${esc(mapTrouble(e))}</p>`;
  }
}
// Developer hook for live checks in a browser console (not an API; may change without notice).
window.__citymeter = {state, store, get map() { return state.map; }, open, pick: point => choosePlace({point}), set, fitView};
start();
