/**
 * CityMETER · Road Accessibility — the map's own layers and labels.
 *
 *   outlines   the 77 provinces, the districts and the subdistricts of the open province, and the open area: lines only,
 *              since the ground belongs to the cells; the open area has a light casing so it reads over any fill
 *   focus      what the reader points at or has picked: the cell, the circles of 1, 3 and 5 km, one of the six directions.
 *              Lines and a point, never a tint: a tint would change the data colour under it
 *   labels     HTML chips for the areas one level down (MapLibre does not shape Thai marks)
 */
import {DATA_FILL_BEFORE} from './shell/map-style.js';

export const EMPTY = Object.freeze({type: 'FeatureCollection', features: []});
export const collection = features => ({type: 'FeatureCollection', features});
export const SOURCES = Object.freeze({provinces: 'ra-provinces', districts: 'ra-districts', subdistricts: 'ra-subdistricts', open: 'ra-open', focus: 'ra-focus'});

export function cssVar(name, fallback = '') {
  const value = typeof getComputedStyle === 'function' && typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : '';
  return value || fallback;
}
const width = (a, b, c) => ['interpolate', ['linear'], ['zoom'], 5, a, 9, b, 14, c];
const is = part => ['==', ['get', 'part'], part];

/** Add the outline and focus layers to a loaded style (called again after every theme change). */
export function installOutlines(map, {provinces, frame = null}) {
  const line = cssVar('--border-emphasis', '#7D877F'), ink = cssVar('--text-primary', '#182327'), halo = cssVar('--surface-canvas', '#F6F7F3'), hover = cssVar('--map-hover-stroke', '#347DA8'), chosen = cssVar('--map-selected-stroke', '#176B82');
  const data = {provinces, districts: frame?.districts, subdistricts: frame?.areas};
  for (const [key, id] of Object.entries(SOURCES)) map.addSource(id, {type: 'geojson', data: data[key] || EMPTY, ...(key === 'provinces' || key === 'open' ? {} : {maxzoom: 16})});
  const add = (id, source, paint, more = {}) => map.addLayer({id, type: 'line', source, layout: {'line-join': 'round', 'line-cap': 'round', ...more.layout}, paint, ...(more.filter ? {filter: more.filter} : {}), ...(more.minzoom ? {minzoom: more.minzoom} : {})});
  add('ra-subdistrict-line', SOURCES.subdistricts, {'line-color': line, 'line-width': width(0.3, 0.6, 1.2)}, {minzoom: 10.5});
  add('ra-district-line', SOURCES.districts, {'line-color': line, 'line-width': width(0.4, 1.1, 2)});
  add('ra-province-line', SOURCES.provinces, {'line-color': ink, 'line-width': width(0.5, 1.1, 1.8)});
  add('ra-open-casing', SOURCES.open, {'line-color': halo, 'line-width': width(3.6, 5.2, 6.4)});
  add('ra-open-line', SOURCES.open, {'line-color': ink, 'line-width': width(1.6, 2.4, 3)});
  add('ra-ring-casing', SOURCES.focus, {'line-color': halo, 'line-width': 4}, {filter: is('ring')});
  add('ra-ring', SOURCES.focus, {'line-color': ink, 'line-width': 1.6, 'line-dasharray': [3, 2]}, {filter: is('ring'), layout: {'line-cap': 'butt'}});
  add('ra-wedge-casing', SOURCES.focus, {'line-color': halo, 'line-width': 6}, {filter: is('wedge')});
  add('ra-wedge', SOURCES.focus, {'line-color': chosen, 'line-width': 3}, {filter: is('wedge')});
  add('ra-hover', SOURCES.focus, {'line-color': hover, 'line-width': 2.4}, {filter: is('hover')});
  add('ra-pick-casing', SOURCES.focus, {'line-color': halo, 'line-width': 7}, {filter: is('pick')});
  add('ra-pick', SOURCES.focus, {'line-color': chosen, 'line-width': 3.4}, {filter: is('pick')});
  map.addLayer({id: 'ra-point', type: 'circle', source: SOURCES.focus, filter: is('point'), paint: {'circle-radius': 5, 'circle-color': chosen, 'circle-stroke-color': cssVar('--map-marker-halo', '#FFFFFF'), 'circle-stroke-width': 2.5}});
}
/** The layer data fills go under (water lines, roads and labels stay above them). */
export const fillsBefore = map => (map.getLayer(DATA_FILL_BEFORE) ? DATA_FILL_BEFORE : undefined);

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
