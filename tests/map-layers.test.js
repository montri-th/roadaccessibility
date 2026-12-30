/** The page's changes to the base map and the outline of the opened area: what is drawn over and under the cells. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installCells, quietOpenLine, settleBase} from '../js/map-layers.js';

/** A map that only remembers what it was told. */
function recorder(present) {
  const calls = [], layers = new Map(present.map(id => [id, {filter: ['==', ['get', 'class'], 'city']}]));
  const map = {calls, getLayer: id => layers.get(id), getFilter: id => layers.get(id).filter, addImage() {}, addSource() {}, addLayer: layer => { layers.set(layer.id, layer); calls.push(['add', layer.id]); }};
  for (const name of ['setPaintProperty', 'setLayoutProperty', 'setLayerZoomRange', 'setFilter']) map[name] = (...args) => calls.push([name, ...args]);
  return map;
}

test('the base map keeps its streets and their names; buildings stay out and towns wait until the chips stop naming provinces and districts', () => {
  const map = recorder(['building', 'place-town', 'place-quarter', 'road-name-major', 'road-name-minor', 'water-name']);
  settleBase(map);
  assert.deepEqual(map.calls.find(c => c[1] === 'building'), ['setLayoutProperty', 'building', 'visibility', 'none']);
  assert.deepEqual(map.calls.filter(c => c[0] === 'setLayerZoomRange').map(c => c.slice(1)), [['place-town', 10.6, 12], ['road-name-major', 12.2, 24]]);
  assert.equal(map.calls.filter(c => c[2] === 'text-color').length, 5);
  settleBase(recorder([])); // a base map without these layers is left alone
});

test('while a place is chosen the outline of the opened area is thinner than the ring round the place', () => {
  const map = recorder(['ra-open-line', 'ra-open-casing']), widest = v => Math.max(...v.filter(x => typeof x === 'number').slice(1).filter((_, i) => i % 2 === 0));
  quietOpenLine(map, true);
  quietOpenLine(map, false);
  const [, quiet, , full] = map.calls.map(c => widest(c[3]));
  assert.ok(quiet < 4 && quiet < full, `${quiet} < ${full}`);
  quietOpenLine(recorder([]), true);
});

test('from level 8 on no edge is drawn between cells: the streets of the base map are the lines', () => {
  globalThis.document = {createElement: () => ({getContext: () => ({scale() {}, fill() {}, getImageData: () => ({})})}), documentElement: {}};
  globalThis.Path2D ??= class {};
  globalThis.getComputedStyle ??= () => ({getPropertyValue: () => ''});
  try {
    const map = recorder([]);
    installCells(map, {url: () => '', bounds: [97, 5, 106, 21], look: {measure: 'type', only: ''}});
    const added = map.calls.filter(c => c[0] === 'add').map(c => c[1]);
    assert.deepEqual([...new Set(added.filter(id => id.endsWith('-edge')).map(id => id.split('-')[2]))], ['6', '7']);
    assert.deepEqual(['streets', 'roads', 'people'].filter(what => !added.includes(`ra-${what}-9-fill`)), [], 'each subject has its own cells of 380 m');
    assert.ok(added.includes('ra-streets-9-service') && !added.includes('ra-people-9-service'), 'service ways only are dotted where the streets are the subject');
  } finally { delete globalThis.document; }
});
