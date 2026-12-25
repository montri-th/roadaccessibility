/**
 * CityMETER · Road Accessibility — the map's own layers and labels.
 *
 *   cells      one vector source per level (6 to 10), its tiles made in the page (js/cell-tiles.js): the fill of a kind or
 *              of the density, a hairline between cells, and the shape of the kind once a cell is wide enough to hold it;
 *              service ways only are dotted, no road in the source is hatched (LDS EVID-05), and neither is ever a colour
 *   outlines   the 77 provinces, the districts and the subdistricts of the open province, and the open area: lines only,
 *              since the ground belongs to the cells; the open area has a light casing so it reads over any fill
 *   focus      what the reader points at or has picked: the cell, the circles of 1, 3 and 5 km, one of the six directions.
 *              Lines and a point, never a tint: a tint would change the data colour under it
 *   labels     HTML chips for the areas one level down (MapLibre does not shape Thai marks)
 */
import {DATA_FILL_BEFORE, MASSING_BEFORE} from './shell/map-style.js';
import {SERVICE_ONLY} from './cell-tiles.js';
import {CUE_PATHS, cueOf} from './kinds.js';
import {kindsOf} from './legend.js';
import {DENSITY} from './scales.js';

export const EMPTY = Object.freeze({type: 'FeatureCollection', features: []});
export const collection = features => ({type: 'FeatureCollection', features});
export const SOURCES = Object.freeze({provinces: 'ra-provinces', districts: 'ra-districts', subdistricts: 'ra-subdistricts', open: 'ra-open', focus: 'ra-focus'});

export function cssVar(name, fallback = '') {
  const value = typeof getComputedStyle === 'function' && typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : '';
  return value || fallback;
}
const width = (a, b, c) => ['interpolate', ['linear'], ['zoom'], 5, a, 9, b, 14, c];
const is = part => ['==', ['get', 'part'], part];
/** The outline of the opened area: [casing, line], and thinner while a place is chosen. */
const OPEN_LINE = {full: [width(3.6, 5.2, 6.4), width(1.6, 2.4, 3)], quiet: [width(2, 2.6, 3.2), width(0.8, 1, 1.3)]};

/** Add the outline and focus layers to a loaded style (called again after every theme change). */
export function installOutlines(map, {provinces, frame = null}) {
  const line = cssVar('--border-emphasis', '#7D877F'), ink = cssVar('--text-primary', '#182327'), halo = cssVar('--surface-canvas', '#F6F7F3'), hover = cssVar('--map-hover-stroke', '#347DA8'), chosen = cssVar('--map-selected-stroke', '#176B82');
  const data = {provinces, districts: frame?.districts, subdistricts: frame?.areas};
  for (const [key, id] of Object.entries(SOURCES)) map.addSource(id, {type: 'geojson', data: data[key] || EMPTY, ...(key === 'provinces' || key === 'open' ? {} : {maxzoom: 16})});
  const add = (id, source, paint, more = {}) => map.addLayer({id, type: 'line', source, layout: {'line-join': 'round', 'line-cap': 'round', ...more.layout}, paint, ...(more.filter ? {filter: more.filter} : {}), ...(more.minzoom ? {minzoom: more.minzoom} : {}), ...(more.maxzoom ? {maxzoom: more.maxzoom} : {})});
  add('ra-subdistrict-line', SOURCES.subdistricts, {'line-color': line, 'line-width': width(0.3, 0.6, 1.2)}, {minzoom: 10.5});
  add('ra-district-line', SOURCES.districts, {'line-color': line, 'line-width': width(0.4, 1.1, 2)});
  // the provinces' outlines are drawn for the country; closer in they would run beside the finer line of the opened area
  add('ra-province-line', SOURCES.provinces, {'line-color': ink, 'line-width': width(0.5, 1.1, 1.8)}, {maxzoom: 10.5});
  add('ra-open-casing', SOURCES.open, {'line-color': halo, 'line-width': OPEN_LINE.full[0]});
  add('ra-open-line', SOURCES.open, {'line-color': ink, 'line-width': OPEN_LINE.full[1]});
  add('ra-ring-casing', SOURCES.focus, {'line-color': halo, 'line-width': 4}, {filter: is('ring')});
  add('ra-ring', SOURCES.focus, {'line-color': ink, 'line-width': 1.6, 'line-dasharray': [3, 2]}, {filter: is('ring'), layout: {'line-cap': 'butt'}});
  add('ra-wedge-casing', SOURCES.focus, {'line-color': halo, 'line-width': 6}, {filter: is('wedge')});
  add('ra-wedge', SOURCES.focus, {'line-color': chosen, 'line-width': 3}, {filter: is('wedge')});
  add('ra-hover', SOURCES.focus, {'line-color': hover, 'line-width': 2.4}, {filter: is('hover')});
  // a place with no road of its own: the cell of the nearest road, and the straight line to it
  add('ra-way-casing', SOURCES.focus, {'line-color': halo, 'line-width': 5}, {filter: ['in', ['get', 'part'], ['literal', ['near', 'way']]]});
  add('ra-way', SOURCES.focus, {'line-color': chosen, 'line-width': 2.2, 'line-dasharray': [1.6, 1.4]}, {filter: ['in', ['get', 'part'], ['literal', ['near', 'way']]], layout: {'line-cap': 'butt'}});
  add('ra-pick-casing', SOURCES.focus, {'line-color': halo, 'line-width': 10}, {filter: is('pick')});
  add('ra-pick', SOURCES.focus, {'line-color': ink, 'line-width': 4}, {filter: is('pick')});
  map.addLayer({id: 'ra-point', type: 'circle', source: SOURCES.focus, filter: is('point'), paint: {'circle-radius': 6, 'circle-color': chosen, 'circle-stroke-color': cssVar('--map-marker-halo', '#FFFFFF'), 'circle-stroke-width': 2.5}});
}
/** With a place chosen the outline of the opened area steps back: the place and its streets are the subject. */
export function quietOpenLine(map, quiet) {
  if (!map.getLayer('ra-open-line')) return;
  const [casing, line] = OPEN_LINE[quiet ? 'quiet' : 'full'];
  map.setPaintProperty('ra-open-casing', 'line-width', casing);
  map.setPaintProperty('ra-open-line', 'line-width', line);
}
/**
 * The base map under the cells. Its streets are the lines of this picture: buildings stay out, the names of the main roads
 * come in with the view of a place, and every name is written in full ink, because it stands on a colour. Towns wait for the
 * zoom at which the page's own chips no longer name provinces and districts, and Bangkok's name is left to the chips.
 */
export function settleBase(map) {
  const ink = cssVar('--text-primary', '#182327'), halo = cssVar('--surface-canvas', '#F6F7F3');
  if (map.getLayer('building')) map.setLayoutProperty('building', 'visibility', 'none');
  for (const [id, from, to] of [['place-town', 10.6, 12], ['road-name-major', 12.2, 24]]) if (map.getLayer(id)) map.setLayerZoomRange(id, from, to);
  if (map.getLayer('place-town')) map.setFilter('place-town', ['all', map.getFilter('place-town'), ['!=', ['get', 'name:en'], 'Bangkok']]);
  for (const id of ['water-name', 'road-name-major', 'road-name-minor', 'place-quarter', 'place-town']) {
    if (!map.getLayer(id)) continue;
    map.setPaintProperty(id, 'text-color', ink);
    map.setPaintProperty(id, 'text-halo-color', halo);
    map.setPaintProperty(id, 'text-halo-width', 1.8);
  }
}
/* ---------- the cells ---------- */
export const LEVELS = Object.freeze([6, 7, 8, 9, 10]);
export const PROTOCOL = 'racells';
const sourceOf = level => `ra-cells-${level}`, noneOf = level => `ra-none-${level}`;
/** Tiles are asked for at these zooms; closer in, the last one is stretched. */
const TILE_ZOOMS = {6: [3, 7], 7: [6, 10], 8: [8, 10], 9: [9, 13], 10: [13, 15]};
/** Where a cell is wide enough for a hairline round it, and for its shape. */
/** Edges for the wide cells only: from level 8 on the streets of the base map are the lines, and a mesh of hexagons would hide them. */
const EDGE_FROM = {6: 6.2, 7: 7.6}, SHAPE_FROM = {7: 9.3, 9: 12.1, 10: 13.6};

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
/** 135° hatch (EVID-05 no data) and the dots of “service ways only”, as repeating pictures. */
export function patternImage(kind, ground, mark, size = kind === 'hatch' ? 8 : 6) {
  const inks = [[...rgb(ground), 255], [...rgb(mark), 255]], data = new Uint8Array(size * size * 4);
  const marked = kind === 'hatch' ? (x, y) => (x + y) % size < 1.5 : (x, y) => x < 2 && y < 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data.set(inks[marked(x, y) ? 1 : 0], (y * size + x) * 4);
  return {width: size, height: size, data};
}
/** The shape of a kind in the ink of a fill, for twice the pixel ratio. */
function shapeImage(path, ink, size = 28) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
  canvas.width = canvas.height = size;
  c.scale(size / 12, size / 12);
  c.fillStyle = ink;
  c.fill(new Path2D(path), 'evenodd');
  return c.getImageData(0, 0, size, size);
}

const NOTHING = 'rgba(0,0,0,0)';
const by = (key, pairs, rest) => ['match', ['get', key], ...pairs.flat(), rest];
/** The fill of a level: each kind its series, or the chosen kind alone and the others neutral; or the 41 samples of the density. */
export function fillOf(level, {measure, only}) {
  if (measure === 'density') return by('d', DENSITY.lut.map((hex, i) => [i, hex]), NOTHING);
  const kinds = kindsOf(level), one = kinds.some(k => k.code === only), quiet = cssVar('--surface-soft', '#E5E9E6');
  return by('k', kinds.map((k, i) => [i + 1, one && k.code !== only ? quiet : cssVar(`--series-${k.series}-fill`, '#8AA4AA')]), NOTHING);
}
/** Shapes stand for kinds only, and on the chosen kind alone when one is chosen. */
export function shapeOf(level, {measure, only}) {
  const one = kindsOf(level).findIndex(k => k.code === only) + 1;
  return measure === 'density' ? 0 : one ? by('k', [[one, 1]], 0) : 1;
}

/** Add the sources and layers of every level (called again after every theme change); `url(level, empty)` gives their tiles. */
export function installCells(map, {url, bounds, look}) {
  const before = map.getLayer(DATA_FILL_BEFORE) ? DATA_FILL_BEFORE : undefined, labels = map.getLayer(MASSING_BEFORE) ? MASSING_BEFORE : undefined;
  const mark = cssVar('--data-zero-outline', '#7D877F'), ink = cssVar('--chart-on-fill', '#182327'), edge = cssVar('--surface-canvas', '#F6F7F3');
  map.addImage('ra-hatch', patternImage('hatch', cssVar('--data-no-data', '#D5DAD6'), mark));
  map.addImage('ra-dots', patternImage('dots', cssVar('--surface-soft', '#E5E9E6'), mark));
  for (const series of new Set(LEVELS.flatMap(l => kindsOf(l).map(k => k.series)))) map.addImage(`ra-shape-${series}`, shapeImage(CUE_PATHS[cueOf(series)], ink), {pixelRatio: 2});
  for (const level of LEVELS) {
    const [minzoom, maxzoom] = TILE_ZOOMS[level], layout = {visibility: 'none'}, cells = {source: sourceOf(level), 'source-layer': 'p', layout}, kind = ['get', 'k'];
    map.addSource(sourceOf(level), {type: 'vector', tiles: [url(level, false)], bounds, minzoom, maxzoom});
    map.addSource(noneOf(level), {type: 'vector', tiles: [url(level, true)], bounds, minzoom, maxzoom});
    map.addLayer({id: `ra-none-${level}`, type: 'fill', source: noneOf(level), 'source-layer': 'n', layout, paint: {'fill-pattern': 'ra-hatch'}}, before);
    map.addLayer({id: `ra-fill-${level}`, type: 'fill', ...cells, filter: ['!=', kind, SERVICE_ONLY], paint: {'fill-color': fillOf(level, look), 'fill-antialias': false}}, before);
    if (level === 9) map.addLayer({id: 'ra-service-9', type: 'fill', ...cells, filter: ['==', kind, SERVICE_ONLY], paint: {'fill-pattern': 'ra-dots'}}, before);
    if (EDGE_FROM[level]) map.addLayer({id: `ra-edge-${level}`, type: 'line', ...cells, minzoom: EDGE_FROM[level], paint: {'line-color': edge, 'line-width': ['interpolate', ['linear'], ['zoom'], EDGE_FROM[level], 0.3, EDGE_FROM[level] + 2, 1]}}, before);
    if (SHAPE_FROM[level]) map.addLayer({id: `ra-shape-${level}`, type: 'symbol', source: sourceOf(level), 'source-layer': 'c', minzoom: SHAPE_FROM[level], filter: ['!=', kind, SERVICE_ONLY], paint: {'icon-opacity': shapeOf(level, look)},
      layout: {...layout, 'icon-image': by('k', kindsOf(level).map((k, i) => [i + 1, `ra-shape-${k.series}`]), ''), 'icon-size': ['interpolate', ['linear'], ['zoom'], SHAPE_FROM[level], 0.62, SHAPE_FROM[level] + 1.6, 1], 'icon-allow-overlap': true, 'icon-ignore-placement': true}}, labels);
  }
}
/** The level on view. `also` keeps the fill of the level before under it, until the new one has its tiles. */
export function showLevel(map, level, {none = false, also = 0} = {}) {
  const show = (id, on) => { if (map.getLayer(id) && (map.getLayoutProperty(id, 'visibility') !== 'none') !== on) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); };
  for (const l of LEVELS) {
    for (const part of ['fill', 'edge', 'shape', 'service']) show(`ra-${part}-${l}`, l === level || (l === also && part === 'fill'));
    show(noneOf(l), none && l === level);
  }
}
export const levelLoaded = (map, level) => Boolean(map.getSource(sourceOf(level))) && map.isSourceLoaded(sourceOf(level));
/** New colours for a measure or a chosen kind: a repaint, no new tiles. */
export function paintCells(map, look) {
  for (const level of LEVELS) {
    if (map.getLayer(`ra-fill-${level}`)) map.setPaintProperty(`ra-fill-${level}`, 'fill-color', fillOf(level, look));
    if (map.getLayer(`ra-shape-${level}`)) map.setPaintProperty(`ra-shape-${level}`, 'icon-opacity', shapeOf(level, look));
  }
}
/** Ask for the tiles of some levels again (another open province, a file that came late). */
export function renewCells(map, levels, url) {
  for (const level of levels) { map.getSource(sourceOf(level))?.setTiles([url(level, false)]); map.getSource(noneOf(level))?.setTiles([url(level, true)]); }
}

export const setData = (map, key, data) => map.getSource(SOURCES[key])?.setData(data || EMPTY);
/** The districts and subdistricts of one province on the map (or none). */
export function setFrame(map, frame) { setData(map, 'districts', frame?.districts); setData(map, 'subdistricts', frame?.areas); }

/**
 * HTML chips over the map, laid out on every move: a chip that would cover another chip, the toolbar, the legend or the
 * map's own controls is not shown (the family's installAreaLabels).
 */
export function installAreaLabels(map, container, {onSelect, reservedBottom = () => 0, hostLabel = '', verb = '', maxLabels = () => 24} = {}) {
  const host = document.createElement('div');
  host.id = 'area-labels';
  host.className = 'area-labels';
  host.setAttribute('role', 'group');
  host.setAttribute('aria-label', hostLabel);
  container.append(host);
  let labels = [], frame = 0;
  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

  function layout() {
    const wide = container.clientWidth, height = container.clientHeight - reservedBottom(), rect = container.getBoundingClientRect(), limit = maxLabels();
    const chrome = [...container.closest('.map-panel').querySelectorAll('.map-toolbar > button, .map-legend, .maplibregl-ctrl-top-right')].filter(e => e.offsetWidth && e.offsetHeight)
      .map(e => { const b = e.getBoundingClientRect(); return {left: b.left - rect.left - 4, right: b.right - rect.left + 4, top: b.top - rect.top - 4, bottom: b.bottom - rect.top + 4}; });
    const placed = [];
    for (const e of labels) {
      const p = map.project(e.center);
      e.button.hidden = !(placed.length < limit && p.x > 0 && p.x < wide && p.y > 4 && p.y < height);
      if (e.button.hidden) continue;
      e.size ||= {w: e.button.offsetWidth, h: e.button.offsetHeight};
      const {w, h} = e.size;
      const box = [[0, 0], [0, -24], [0, 24]].map(([dx, dy]) => ({x: p.x + dx, y: p.y + dy, left: p.x + dx - w / 2 - 6, right: p.x + dx + w / 2 + 6, top: p.y + dy - h / 2 - 5, bottom: p.y + dy + h / 2 + 5}))
        .find(b => b.left > 4 && b.right < wide - 4 && b.top > 4 && b.bottom < height && !placed.some(o => overlaps(b, o)) && !chrome.some(o => overlaps(b, o)));
      e.button.hidden = !box;
      if (box) { e.button.style.left = `${box.x}px`; e.button.style.top = `${box.y}px`; placed.push(box); }
    }
  }
  const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(layout); };
  /** items: [{id, name, title, selected, thai, center: [lng, lat]}] in priority order. */
  function update(items) {
    host.replaceChildren();
    labels = items.filter(a => Array.isArray(a.center)).map(a => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `area-label neighborhood-label${a.selected ? ' is-selected' : ''}`;
      button.innerHTML = '<span class="label-name"></span>';
      button.firstChild.textContent = a.name;
      if (a.thai) { button.lang = 'th'; button.setAttribute('translate', 'no'); }
      button.setAttribute('aria-label', `${a.title} ${verb}`.trim());
      button.title = a.title;
      button.onclick = () => onSelect?.(a.id);
      host.append(button);
      return {button, center: a.center};
    });
    schedule();
  }
  map.on('move', schedule);
  map.on('resize', schedule);
  return {update, layout: schedule};
}
