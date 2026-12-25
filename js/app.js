/**
 * CityMETER · Road Accessibility — application orchestration (the family's page: a full map and a reading panel).
 *
 * One question: how easily is this place reached by road, and from which side. Levels, one address (citymeter-shell
 * js/shell/url.js, the production grammar; js/address.js):
 *   country      the 77 provinces                         (no `at`)
 *   province     its districts                            at=KKN
 *   district     its subdistricts                         at=KKN/D/4001
 *   subdistrict  one ตำบล/แขวง                            at=KKN/S/400114
 *   a place      a cell about 140 m wide in a subdistrict e=cell:<id>, with the exact point in pt=
 *
 * Files arrive when a view needs them (js/data.js). A release that is not there is a state of its own: the page opens,
 * the areas and their context work, and the panel says that there is no road data yet.
 */
import './lang.js';
import {registerAreaNames} from './lang.js';
import {createAreas, districtOf, EN, esc, insideWord, kindOf, L, levelWord, parentOf, provinceOf} from './areas.js';
import {codecOptions, MEASURES, readAddress, writeAddress} from './address.js';
import {createStore} from './data.js';
import {splitOf} from './cells.js';
import {boxesTouch, createTiler, levelFor, SERVICE_ONLY} from './cell-tiles.js';
import {day, num} from './format.js';
import {loadH3} from './h3-loader.js';
import {classKind, fabricKind, frontageKind} from './kinds.js';
import {cellWidth, legendHtml} from './legend.js';
import {areaHead, contextSection, noDataHtml} from './panel.js';
import {docFor, setById, trendHtml} from './trend-view.js';
import {EMPTY, collection, installAreaLabels, installCells, installOutlines, levelLoaded, paintCells, PROTOCOL, renewCells, setData, setFrame, showLevel} from './map-layers.js';
import {MIN_ZOOM, THAILAND, thailandShift} from './bounds.js';
import {loadMapLibrary} from './shell/vendors.js';
import {buildMapStyle} from './shell/map-style.js';
import {budgetPixelRatio, guardElevationFreeze, guardRetainedTiles, mapBudget, watchContext} from './shell/maplibre-guard.js';
import {buildBreadcrumb, renderBreadcrumb} from './shell/breadcrumb.js';
import {createCodec, createNavigator} from './shell/url.js';
import {pageTitle} from './shell/title.js';

const $ = id => document.getElementById(id);
const THEME_KEY = 'citymeter-roadaccessibility-theme';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobilePortrait = () => matchMedia('(max-width: 760px) and (orientation: portrait)').matches;

const state = {
  at: 'TH', pick: null, measure: 'type', only: '', none: false, tableOpen: false, t: '', page: 0, folds: {},
  release: undefined, country: null, overview: null, areas: null, frames: new Map(), index: null, h3: null, tiler: null, level: 6, under: 0, far: true, trend: {id: 'population', chip: '', docs: new Map()},
  map: null, loaded: false, mapTheme: '', budget: mapBudget(), labels: null, legendOpen: !mobilePortrait(),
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
  places: ['รายชื่ออำเภอและตำบลทั่วประเทศ', 'ค้นหาได้เฉพาะจังหวัดและพื้นที่ที่เปิดแล้ว', 'The nationwide list of names', 'Search finds provinces and the areas already opened'],
};
function partial(key) {
  const id = key.length === 3 ? 'cells' : key.split('/')[0], w = PARTIAL[id]; // a province file is asked for by its three-letter code
  if (w) dispatchEvent(new CustomEvent('citymeter:partial', {detail: {id, label: w[0], effect: w[1], labelEn: w[2], effectEn: w[3]}}));
}
const store = createStore({keep: mobilePortrait() ? 5 : 12, onFail: (key, error) => { console.warn(key, error); partial(key); }});

/* ---------- address (js/address.js) ---------- */
const nav = createNavigator(createCodec(codecOptions(code => state.areas?.provinceOfDigits(code) || '')), {onPop: own => { restore(own); open(state.at, {fromHistory: true}); }});
const save = () => nav.commit(writeAddress(state));
function restore(own) { Object.assign(state, readAddress(own, state.areas), {page: 0}); }

/* ---------- moving around ---------- */
/** Open an area: the page answers with what it has and again when the province's files are in. */
async function open(at, {fromHistory = false, fit = true} = {}) {
  const moved = at !== state.at;
  state.at = at;
  if (moved) state.page = 0;
  update({fit, fromHistory, top: moved});
  if (moved && at !== 'TH') openMobilePanel();
  if (moved && !fromHistory) keepFocus();
  const code = provinceOf(at);
  if (at === 'TH' || state.frames.has(code)) return;
  await ensureProvince(code);
  if (provinceOf(state.at) === code) update({fit: fit && kindOf(state.at) !== 'province', fromHistory: true});
}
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
  const {at, areas} = state, panel = $('panel'), y = panel.scrollTop;
  panel.dataset.mode = at === 'TH' ? 'overview' : 'area';
  write($('panel-view'), panelHtml());
  panel.scrollTop = top ? 0 : y;
  $('sheet-back').hidden = at === 'TH';
  renderCrumbs();
  renderControls();
  renderLegend();
  renderMap();
  fillTrend();
  document.title = pageTitle(at === 'TH' ? 'Road Accessibility' : areas.name(at));
  if (!fromHistory) save();
  if (fit) fitView();
}
function panelHtml() {
  const {at, areas} = state;
  return `${areaHead(at, areas)}${noDataHtml()}${contextSection('')}`;
}
function renderCrumbs() {
  const {at, areas} = state, code = provinceOf(at), kind = kindOf(at), sel = {province: at === 'TH' ? '' : code}, district = districtOf(at);
  if (district) sel.area = {id: district.slice(-4), name: areas.name(district), province: code};
  if (kind === 'subdistrict') sel.sub = {id: at.slice(-6), name: areas.name(at), province: code, district: district.slice(-4), districtName: areas.name(district)};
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
  const alone = state.level === 9 && openCode() && state.map?.getZoom() < 10 ? state.areas.name(openCode()) : '', {title, body} = legendHtml({...state, alone});
  write($('legend-toggle'), title);
  $('legend-toggle').setAttribute('aria-expanded', String(state.legendOpen));
  write($('legend-body'), body);
}

/* ---------- context ---------- */
/** The chosen context set of the open area, read once and drawn by the shared trend module. */
async function fillTrend() {
  const set = setById(state.trend.id), at = state.at, file = set.file(at), docs = state.trend.docs;
  const draw = kind => { const body = $('trend-body'); if (body) write(body, trendHtml({at, id: set.id, doc: docFor(set, docs.get(file), at), state: kind, chip: state.trend.chip, nameOf: a => state.areas.name(a, {word: kindOf(a) !== 'province'}), asOf: state.release ? day(state.release.asOf) : ''})); };
  if (!docs.has(file)) {
    draw('loading');
    try { docs.set(file, await (await fetch(file, {signal: AbortSignal.timeout(90000)})).json()); } catch (e) { console.warn('Context', e); docs.set(file, null); }
  }
  if (at === state.at && set.id === state.trend.id) draw('ready');
}

/* ---------- the cells on the map ---------- */
const openCode = () => (state.at === 'TH' ? '' : provinceOf(state.at));
/** The tiles of a level: `cells` or `none`, and the open province for the level that reads it from farther out. */
const cellUrl = (level, empty) => `${PROTOCOL}://${empty ? 'none' : 'cells'}/${level}/${(level === 9 && openCode()) || 'all'}/{z}/{x}/{y}`;
/** The 1 km index, asked for by the middle zoom, the “no road” pattern and a picked place. */
const readIndex = async () => (state.index ||= await store.occupancy());
function installTiler(h3) {
  state.h3 = h3;
  state.tiler = createTiler({h3, keep: mobilePortrait() ? 15000 : 45000, source: {
    overview: () => store.overview(), index: readIndex, inside: point => Boolean(state.areas.provinceAt(point)),
    async cells(box, only) {
      const held = store.boxes().filter(([, b]) => boxesTouch(b, box)).map(([code]) => code), near = state.areas.provincesIn(box), codes = only ? held.filter(c => c === only) : near ? held.filter(c => near.includes(c)) : held;
      return (await Promise.allSettled(codes.map(code => store.cells(code)))).filter(r => r.status === 'fulfilled').map(r => r.value);
    },
  }});
  maplibregl.addProtocol(PROTOCOL, async ({url}, controller) => {
    const [what, level, only, z, x, y] = url.slice(PROTOCOL.length + 3).split('/');
    // far out the open province alone is drawn, so its neighbours' files stay where they are
    return {data: await state.tiler.make(Number(level), {z: Number(z), x: Number(x), y: Number(y)}, {empty: what === 'none', only: Number(z) < 10 && only !== 'all' ? only : '', signal: controller.signal})};
  });
}
function syncLevel(force = false) {
  if (!state.tiler || !state.loaded) return;
  const {map} = state, next = levelFor(map.getZoom(), {open: Boolean(openCode()), density: state.measure === 'density', near: mobilePortrait() ? 9.7 : 9});
  const far = map.getZoom() < 10;
  if (next === state.level && far === state.far && !force) return;
  state.far = far;
  if (next !== state.level) state.under = state.level;
  state.level = next;
  showLevel(map, next, {none: state.none, also: state.under});
  renderLegend();
}
/** What the cell under a point is, at the level on view, from the files already in memory: {kind, empty, service} or null. */
function cellUnder([lng, lat], level = state.level) {
  if (!state.h3) return null;
  const id = splitOf(state.h3.latLngToCell(lat, lng, level));
  if (level <= 7) { const t = state.overview?.[level], r = t ? t.find(id) : -1; return !t ? null : r < 0 ? {empty: true} : {kind: fabricKind(t.fabric[r]), density: t.density[r] / 10}; }
  if (level === 8) { const index = state.index, r = index ? index.find(id) : -1, top = r < 0 ? null : index.read(r).top; return r < 0 ? null : top === null ? {empty: true} : {kind: classKind(top)}; }
  for (const file of store.opened()) {
    const r = level === 9 ? file.find9(id) : file.find10(id);
    if (r < 0) continue;
    if (level === 10) return {kind: frontageKind(file.read10(r).frontage)};
    const s = file.read9(r);
    return s.serviceOnly ? {service: true} : {kind: fabricKind(s.fabric), density: s.density};
  }
  return {empty: true};
}
function choose(changes) {
  Object.assign(state, changes, {page: 0});
  if (state.loaded && state.tiler) { paintCells(state.map, state); syncLevel(true); }
  update();
}

/* ---------- map ---------- */
const boxOf = at => (at === 'TH' ? THAILAND.flat() : state.areas.info(at)?.bbox) || null;
function renderMap() {
  if (!state.map || !state.loaded) return;
  const {map, at, areas} = state, code = provinceOf(at), frame = at === 'TH' ? null : state.frames.get(code) || null;
  if (state.shownFrame !== frame) { setFrame(map, frame); state.shownFrame = frame; }
  if (state.tiler && state.tiledFor !== openCode()) { renewCells(map, [9], cellUrl); state.tiledFor = openCode(); syncLevel(true); }
  setData(map, 'open', at === 'TH' ? EMPTY : collection([areas.feature(at) || areas.feature(code)].filter(Boolean)));
  renderLabels();
}
/** Chips for the areas one level down, the larger ones first. */
function renderLabels() {
  if (!state.labels) return;
  const {at, areas} = state, list = kindOf(at) === 'subdistrict' ? [] : areas.inside(at);
  state.labels.update(list.map(id => ({id, info: areas.info(id)})).filter(a => a.info?.label).sort((a, b) => (b.info.areaSqm || 0) - (a.info.areaSqm || 0))
    .map(({id, info}) => ({id, name: areas.name(id), title: areas.name(id, {word: true}), thai: areas.isThaiOnly(id), center: info.label})));
}
function fitView() {
  if (!state.map) return;
  const {map, at} = state, box = boxOf(at) || boxOf(provinceOf(at)) || boxOf('TH'), grow = kindOf(at) === 'subdistrict' ? 0.2 : 0.04, dx = (box[2] - box[0]) * grow, dy = (box[3] - box[1]) * grow;
  const target = at === 'TH' ? THAILAND : [[box[0] - dx, box[1] - dy], [box[2] + dx, box[3] + dy]];
  const whole = map.cameraForBounds(THAILAND, {padding: cameraPadding()});
  if (Number.isFinite(whole?.zoom)) { const floor = Math.max(2, Math.min(MIN_ZOOM, whole.zoom - 0.6)); if (Math.abs(floor - map.getMinZoom()) > 0.01) map.setMinZoom(floor); }
  map.fitBounds(target, {padding: cameraPadding(target), maxZoom: 14, duration: reduced() ? 0 : 700});
}
/** Room for the area: clear of the toolbar, and of the legend either over it or beside it, whichever shows the area larger. */
function cameraPadding(target = THAILAND) {
  const el = $('map'), h = el.clientHeight, w = el.clientWidth, frame = el.getBoundingClientRect(), phone = mobilePortrait();
  const legend = $('map-legend').getBoundingClientRect(), sheet = phone && $('panel').classList.contains('is-open') ? $('panel').getBoundingClientRect().height : 0;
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
const CREDIT = L('ถนน: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL 1.0) · ขอบพื้นที่: CityMETER', 'Roads: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL 1.0) · outlines: CityMETER');
function initMap() {
  state.mapTheme = document.documentElement.dataset.theme;
  const map = new maplibregl.Map({container: 'map', bounds: THAILAND, fitBoundsOptions: {padding: 24}, maxPitch: 0, minZoom: MIN_ZOOM, maxZoom: 18, renderWorldCopies: false, dragRotate: false, pitchWithRotate: false,
    attributionControl: {compact: true, customAttribution: CREDIT}, locale: MAP_LOCALE, style: buildMapStyle(state.mapTheme), pixelRatio: budgetPixelRatio(state.budget), maxTileCacheZoomLevels: state.budget.cacheZoomLevels});
  state.map = map;
  guardRetainedTiles(map, maplibregl.version);
  guardElevationFreeze(map, maplibregl.version);
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-right');
  trackAttribution(map);
  state.labels = installAreaLabels(map, $('map'), {hostLabel: L('พื้นที่บนแผนที่', 'Areas on the map'), verb: L('กดเพื่อเปิด', 'press to open'), onSelect: open, maxLabels: () => (mobilePortrait() ? 8 : state.at === 'TH' ? 14 : 22),
    reservedBottom: () => { const boxes = [$('map').querySelector('.maplibregl-ctrl-attrib'), ...(mobilePortrait() ? [$('map-dock')] : [])].map(e => e?.getBoundingClientRect()).filter(b => b?.height);
      return Math.max(28, $('map').getBoundingClientRect().bottom - Math.min(...boxes.map(b => b.top)) + 4); }});
  map.on('style.load', () => {
    if (state.tiler) { installCells(map, {url: cellUrl, bounds: [97.2, 5.4, 105.9, 20.7], look: state}); state.tiledFor = openCode(); }
    installOutlines(map, {provinces: state.outlines});
    state.loaded = true;
    state.shownFrame = undefined;
    state.under = 0;
    syncLevel(true);
    renderMap();
  });
  map.on('zoom', () => syncLevel());
  map.on('sourcedata', () => { if (state.under && levelLoaded(map, state.level)) { state.under = 0; showLevel(map, state.level, {none: state.none}); } });
  map.on('load', () => { fitView(); dispatchEvent(new CustomEvent('citymeter:map-ready')); });
  map.on('moveend', keepThailandInView);
  map.on('click', e => { const at = areaUnder([e.lngLat.lng, e.lngLat.lat]); if (at) open(at); });
  map.on('mousemove', onMapMove);
  map.on('mouseout', () => { $('map-tip').hidden = true; });
  map.on('error', e => console.warn('Map resource', e.error?.message || e));
  watchContext(map, () => dispatchEvent(new CustomEvent('citymeter:map-trouble', {detail: {kind: 'context-lost'}})));
}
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
    const point = [e.lngLat.lng, e.lngLat.lat], at = areaUnder(point), cell = at ? cellUnder(point) : null, tip = $('map-tip');
    state.map.getCanvas().style.cursor = at ? 'pointer' : '';
    tip.hidden = !at;
    if (tip.hidden) return;
    tip.innerHTML = tipHtml(cell, at);
    placeTip(tip, e.point);
  });
}
/** The tip: what the cell says, then the area a press opens. */
function tipHtml(cell, at) {
  const words = !cell ? '' : cell.empty ? L('ไม่มีถนนในแหล่งข้อมูล', 'No road in the source') : cell.service ? L('มีเฉพาะทางบริการหรือทางลูกรัง', 'Service ways or tracks only')
    : state.measure === 'density' ? `${num(cell.density, 1)} ${L('กม./ตร.กม.', 'km/km²')}` : cell.kind?.name() || '';
  const go = at === state.at ? '' : `${L('กดเพื่อเปิด', 'Press to open ')}${state.areas.html(at, {word: true})}`;
  return `${words ? `<strong>${esc(words)}</strong><span>${L('ช่องกว้าง', 'cell ')}${cellWidth(state.level)}</span>` : ''}${go ? `<span>${go}</span>` : words ? '' : `<span>${state.areas.html(at, {word: true})}</span>`}`;
}
function placeTip(tip, point) {
  tip.style.left = `${Math.max(8, Math.min(point.x + 14, $('map').clientWidth - tip.offsetWidth - 8))}px`;
  tip.style.top = `${Math.max(point.y - tip.offsetHeight - 10, 60)}px`;
}

/* ---------- controls ---------- */
function openMobilePanel() { if (mobilePortrait()) { $('panel').classList.add('is-open'); $('mobile-panel').setAttribute('aria-expanded', 'true'); } }
function closeMobilePanel() { $('panel').classList.remove('is-open', 'is-tall'); $('mobile-panel').setAttribute('aria-expanded', 'false'); $('sheet-grip').setAttribute('aria-expanded', 'false'); }
function goUp() { if (state.at !== 'TH') open(parentOf(state.at)); }
function onAction(event) {
  const b = event.target.closest('[data-action]');
  if (!b) return;
  const {action, id} = b.dataset;
  const act = {
    open: () => open(id), only: () => choose({only: state.only === id ? '' : id}), none: () => choose({none: !state.none}), 'trend-set': () => { state.trend = {...state.trend, id, chip: ''}; fillTrend(); },
    'crumb-country': () => open('TH'), 'crumb-province': () => open(provinceOf(state.at)), 'crumb-area': () => open(districtOf(state.at)),
    'crumb-expand': () => b.closest('.crumbs')?.classList.add('is-expanded'),
  }[action];
  act?.();
}
function wireSearch() {
  const input = $('search'), list = $('search-results'), {areas} = state;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const run = () => {
    const q = input.value.trim();
    if (!q) { close(); return; }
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
  $('measure').addEventListener('change', e => choose({measure: e.target.value}));
  $('legend-toggle').onclick = () => { state.legendOpen = !state.legendOpen; renderLegend(); state.labels?.layout(); };
  $('theme').onchange = applyTheme;
  $('fit-map').onclick = fitView;
  $('country-map').onclick = () => open('TH');
  $('mobile-panel').onclick = () => ($('panel').classList.contains('is-open') ? closeMobilePanel() : openMobilePanel());
  $('close-mobile-panel').onclick = closeMobilePanel;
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
      const [country, overview] = await Promise.allSettled([store.country(), store.overview()]);
      Object.assign(state, {country: country.value || null, overview: overview.value || null});
      state.areas.addProvinces(country.value?.provinces);
    }
    registerAreaNames(state.areas.entries());
    $('measure').innerHTML = MEASURES.map(id => `<option value="${id}">${esc({type: L('แบบของถนน', 'Kinds of road'), density: L('ความยาวถนนต่อพื้นที่', 'Road length per area')}[id])}</option>`).join('');
    try { $('theme').value = localStorage.getItem(THEME_KEY) || 'auto'; } catch {}
    restore(nav.read());
    applyTheme();
    wire();
    // a link to an area opens on that area: its outlines and names first (the launch card stands), eight seconds at most
    if (state.at !== 'TH') await Promise.race([ensureProvince(provinceOf(state.at)), new Promise(done => setTimeout(done, 8000))]);
    if (state.at !== 'TH' && !state.areas.known(state.at)) state.at = state.areas.known(provinceOf(state.at)) ? provinceOf(state.at) : 'TH';
    update();
    if (state.at !== 'TH' || !release) openMobilePanel();
    dispatchEvent(new CustomEvent('citymeter:ready'));
    startMap();
  } catch (e) {
    console.error(e);
    dispatchEvent(new CustomEvent('citymeter:load-error', {detail: {message: L('เปิดไฟล์ข้อมูลไม่ได้ ลองโหลดหน้านี้ใหม่', 'The data files could not be opened. Reload this page.'), phase: e.phase || 'data', status: e.status, resource: e.resource}}));
  }
}
async function startMap() {
  try {
    const [, h3] = await Promise.all([loadMapLibrary(), state.release ? loadH3().catch(e => { console.warn('H3', e); partial('h3'); return null; }) : null]);
    if (h3) installTiler(h3);
    initMap();
  } catch (e) {
    console.error(e);
    $('map-failure').hidden = false;
    $('map-failure').innerHTML = `<p>${esc(L('แผนที่โหลดไม่สำเร็จ แผงข้อมูลและตารางยังใช้ได้', 'The map did not load; the panel and the table still work'))}</p>`;
  }
}
// Developer hook for live checks in a browser console (not an API; may change without notice).
window.__citymeter = {state, store, get map() { return state.map; }, open, fitView};
start();
