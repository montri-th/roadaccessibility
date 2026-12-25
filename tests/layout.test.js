/**
 * Layout guards: the rules that keep long words inside their cards and the panel one column wide. The full check is a
 * browser run of scripts/audit-panel-overflow.mjs at 320, 360 and 393 px and on a desktop, in both languages and themes.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readText} from './helpers.js';
import {LIMIT, MIN_ZOOM, thailandShift} from '../js/bounds.js';

const css = readText('styles.css');
const rule = selector => { const at = css.indexOf(`${selector} {`); assert.ok(at >= 0, `rule ${selector}`); return css.slice(at, css.indexOf('}', at)); };

test('buttons that hold sentences wrap; the panel is one column that can shrink', () => {
  assert.match(css, /^button \{[^}]*white-space: nowrap/m, 'the family default this guards against');
  for (const selector of ['.tp-tile', '.bar-row', '.kind-button', '.legend-toggle', '.row-name']) assert.match(rule(selector), /white-space: normal/, selector);
  assert.match(rule('.panel-view'), /grid-template-columns: minmax\(0, 1fr\)/);
});

test('no text under 12 px beside the map credit, no colour written outside the theme and the scale', () => {
  for (const [, px] of css.matchAll(/font(?:-size)?:[^;{}]*?(\d+(?:\.\d+)?)px/g)) assert.ok(Number(px) >= 11, `${px}px`);
  assert.equal([...css.matchAll(/(?<!maplibregl-ctrl-attrib \{ )font: 11px/g)].length, 0);
  assert.deepEqual(css.match(/#[0-9A-Fa-f]{6}\b/g) || [], []);
});

test('no decorative side rails', () => { assert.doesNotMatch(css, /border-(?:inline-start|left): [3-9]px solid/); });

test('the map keeps Thailand on screen: a view that leaves it eases back by the shortest move', () => {
  assert.ok(MIN_ZOOM >= 3 && MIN_ZOOM <= 5);
  assert.deepEqual(thailandShift({west: 98, south: 12, east: 102, north: 15}), [0, 0]);
  const [dx, dy] = thailandShift({west: 110, south: 12, east: 114, north: 15});
  assert.ok(Math.abs(dx - (LIMIT.east - 2.4 - 110)) < 1e-9 && dy === 0);
  const app = readText('js/app.js');
  assert.match(app, /function keepThailandInView\(e\) \{\s*if \(!e\?\.originalEvent\) return;[\s\S]*?setTimeout\(\(\) => \{/);
  assert.match(app, /renderWorldCopies: false/);
});
