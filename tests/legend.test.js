/** The key and the paint of the map: a level shows its own kinds, one kind can stand alone, and no state is a colour. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {plain} from './helpers.js';
import {kindsOf, kindsTable, legendHtml, legendTitle} from '../js/legend.js';
import {fillOf, LEVELS, patternImage, shapeOf} from '../js/map-layers.js';
import {DENSITY} from '../js/scales.js';
import {FABRIC_KINDS} from '../js/kinds.js';

const buttons = html => [...html.matchAll(/data-action="only" data-id="([^"]*)" aria-pressed="(true|false)"/g)].map(m => [m[1], m[2]]);

test('each level names what it shows and how wide its cells are', () => {
  assert.deepEqual([6, 7, 9].map(level => kindsOf(level).length), [8, 8, 8]);
  assert.deepEqual([8, 10].map(level => kindsOf(level).length), [5, 7]);
  assert.match(legendTitle({level: 6, measure: 'type'}).join(' '), /พบมากที่สุด ในช่องกว้างราว 7 กม\./);
  assert.match(legendTitle({level: 10, measure: 'type'}).join(' '), /ติดถนนแบบไหน ช่องกว้างราว 140 ม\./);
  assert.match(legendTitle({level: 9, measure: 'type', alone: 'กระบี่'})[1], /เฉพาะกระบี่$/, 'neighbours that are not drawn are not “no road”');
  assert.match(legendTitle({level: 9, measure: 'density'}).join(' '), /ความยาวถนนต่อพื้นที่ กม\.\/ตร\.กม\./);
});

test('the two-axis table is eight buttons with a name and a shape; a figure that is missing leaves the tile empty, not 0', () => {
  const html = kindsTable({only: 'FT3'});
  assert.deepEqual(buttons(html).map(b => b[0]).sort(), FABRIC_KINDS.map(k => k.code));
  assert.deepEqual(buttons(html).filter(b => b[1] === 'true'), [['FT3', 'true']]);
  assert.equal((html.match(/<svg class="cue"/g) || []).length, 8);
  const figures = kindsTable({value: k => (k.code === 'FT1' ? '12%' : '')});
  assert.equal((figures.match(/is-empty/g) || []).length, 7);
  assert.doesNotMatch(plain(figures), /\b0%/);
});

test('the key keeps the “no road in the source” switch at every level, and a way back to every kind', () => {
  for (const level of LEVELS) assert.match(legendHtml({level, none: true}).body, /data-action="none" aria-pressed="true"/);
  assert.match(plain(legendHtml({level: 9, only: 'FT2'}).body), /แสดงทุกแบบ/);
  assert.match(plain(legendHtml({level: 9, only: 'F2'}).body), /ไม่มีในระดับการซูมนี้/);
  assert.match(plain(legendHtml({level: 9}).body), /มีเฉพาะทางบริการหรือทางลูกรัง/);
  const density = legendHtml({level: 9, measure: 'density'}).body;
  assert.equal((density.match(/<i style="background:#/g) || []).length, 41);
  assert.match(plain(density), /≤ 0\.25 .* 32\+/);
});

test('paint: a kind takes its series, the others turn neutral when one is chosen, the density takes the 41 samples', () => {
  const all = fillOf(9, {measure: 'type', only: ''}), one = fillOf(9, {measure: 'type', only: 'FT3'});
  assert.equal(new Set(all.slice(2, -1).filter((_, i) => i % 2)).size, 1, 'without a stylesheet every fill is the fallback');
  assert.notEqual(one[2 + 2 * 0 + 1], one[2 + 2 * 2 + 1], 'the chosen kind differs from the others');
  assert.equal(all.at(-1), 'rgba(0,0,0,0)', 'an unknown kind takes no colour');
  assert.deepEqual(fillOf(9, {measure: 'density'}).slice(2, -1).filter((_, i) => i % 2), [...DENSITY.lut]);
  assert.deepEqual([shapeOf(9, {measure: 'density', only: ''}), shapeOf(9, {measure: 'type', only: ''})], [0, 1]);
  assert.deepEqual(shapeOf(10, {measure: 'type', only: 'F6'}), ['match', ['get', 'k'], 6, 1, 0]);
});

test('the hatch of “no data” runs at 135°, two inks, no transparency', () => {
  const {data, width} = patternImage('hatch', '#D5DAD6', '#7D877F'), at = (x, y) => data.slice((y * width + x) * 4, (y * width + x) * 4 + 4).join(',');
  assert.equal(at(0, 0), at(1, 7));
  assert.equal(at(0, 0), '125,135,127,255');
  assert.equal(at(4, 0), '213,218,214,255');
});
