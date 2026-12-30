/** The key and the paint of the map: a level shows its own kinds, one kind can stand alone, and no state is a colour. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {plain} from './helpers.js';
import {kindsOf, legendHtml, legendTitle, patternsKey} from '../js/legend.js';
import {fillOf, LEVELS, patternImage, shapeOf, SUBJECTS} from '../js/map-layers.js';
import {ACCESS, accessIndex, DENSITY, PEOPLE, peopleIndex} from '../js/scales.js';
import {PATTERNS} from '../js/kinds.js';

const buttons = html => [...html.matchAll(/data-action="only" data-id="([^"]*)" aria-pressed="(true|false)"/g)].map(m => [m[1], m[2]]);

test('each level names what it shows and how wide its cells are', () => {
  assert.deepEqual(SUBJECTS.streets.map(level => kindsOf('streets', level).length), [6, 6, 6]);
  assert.deepEqual([6, 7, 8, 9, 10].map(level => kindsOf('roads', level).length), [5, 5, 5, 0, 7]);
  assert.deepEqual(kindsOf('people', 9), [], 'a number of people is a scale, not a kind');
  assert.match(legendTitle({level: 6, measure: 'type'}).join(' '), /รูปแบบถนน แบบที่มีถนนยาวที่สุดในช่องกว้างราว 7 กม\./);
  assert.match(legendTitle({level: 9, measure: 'type'}).join(' '), /รูปแบบถนน ช่องกว้างราว 380 ม\. กับช่องรอบ ๆ/);
  assert.match(legendTitle({level: 10, measure: 'road'}).join(' '), /ถนนที่ผ่านแต่ละช่อง ช่องกว้างราว 143 ม\./);
  assert.match(legendTitle({level: 9, measure: 'type', alone: 'กระบี่'})[1], /เฉพาะกระบี่$/, 'neighbours that are not drawn are not “no road”');
  assert.match(legendTitle({level: 9, measure: 'density'}).join(' '), /ความยาวถนนต่อพื้นที่ กม\.\/ตร\.กม\./);
});

test('the key of the patterns is six buttons, each with its drawing, its shape and its name', () => {
  const html = patternsKey({only: 'mixed'});
  assert.deepEqual(buttons(html).map(b => b[0]), PATTERNS.map(k => k.code));
  assert.deepEqual(buttons(html).filter(b => b[1] === 'true'), [['mixed', 'true']]);
  assert.equal((html.match(/<svg class="scheme/g) || []).length, 6);
  assert.equal((html.match(/<span class="swatch s/g) || []).length, 6);
  assert.deepEqual(PATTERNS.map(k => k.name()).filter(name => !plain(html).includes(name)), []);
});

test('where the names on the map are cities, the key says so', () => {
  assert.match(plain(legendHtml({level: 6, chips: true}).body), /ป้ายบนแผนที่คือเมือง พร้อมแบบที่มีมากที่สุดในเขตเทศบาล/);
  assert.doesNotMatch(plain(legendHtml({level: 6}).body), /ป้ายบนแผนที่/);
});

test('the key keeps the “no road in the source” switch at every level, and a way back to every kind', () => {
  for (const level of LEVELS) assert.match(legendHtml({level, none: true}).body, /data-action="none" aria-pressed="true"/);
  assert.match(plain(legendHtml({level: 9, only: 'blocks'}).body), /แสดงทุกแบบ/);
  assert.match(plain(legendHtml({level: 9, only: 'F2'}).body), /ไม่มีในระดับการซูมนี้/);
  assert.match(plain(legendHtml({level: 9}).body), /มีเฉพาะทางบริการหรือทางลูกรัง/);
  const density = legendHtml({level: 9, measure: 'density'}).body;
  assert.equal((density.match(/<i style="background:#/g) || []).length, 41);
  assert.match(plain(density), /≤ 0\.25 .* 32\+/);
});

test('paint: a kind takes its series, the others turn neutral when one is chosen, the density takes the 41 samples', () => {
  const all = fillOf('streets', 9, {measure: 'type', only: ''}), one = fillOf('streets', 9, {measure: 'type', only: 'mixed'});
  assert.equal(new Set(all.slice(2, -1).filter((_, i) => i % 2)).size, 1, 'without a stylesheet every fill is the fallback');
  assert.notEqual(one[2 + 2 * 0 + 1], one[2 + 2 * 2 + 1], 'the chosen kind differs from the others');
  assert.equal(all.at(-1), 'rgba(0,0,0,0)', 'an unknown kind takes no colour');
  assert.deepEqual(fillOf('roads', 9, {measure: 'density'}).slice(2, -1).filter((_, i) => i % 2), [...DENSITY.lut]);
  assert.deepEqual([shapeOf('roads', 9, {measure: 'density', only: ''}), shapeOf('streets', 9, {measure: 'type', only: ''})], [0, 1]);
  assert.deepEqual(shapeOf('roads', 10, {measure: 'road', only: 'F6'}), ['match', ['get', 'k'], 6, 1, 0]);
});

test('the hatch of “no data” runs at 135°, two inks, no transparency', () => {
  const {data, width} = patternImage('hatch', '#D5DAD6', '#7D877F'), at = (x, y) => data.slice((y * width + x) * 4, (y * width + x) * 4 + 4).join(',');
  assert.equal(at(0, 0), at(1, 7));
  assert.equal(at(0, 0), '125,135,127,255');
  assert.equal(at(4, 0), '213,218,214,255');
});

test('people: three keys of 41 samples, each naming its unit, what it is out of, that it is an estimate and what grey means', () => {
  const key = more => legendHtml({level: 9, ...more}), swatches = html => (html.match(/<i style="background:#/g) || []).length;
  const people = key({measure: 'people'}), share = key({measure: 'share'}), place = key({measure: 'people', circle: {out: false, cut: true}});
  assert.deepEqual([people, share, place].map(k => swatches(k.body)), [41, 41, 41]);
  assert.match(plain(people.title), /คนที่ขับรถมาถึงได้ คน ต่อทำเล/);
  assert.match(plain(people.body), /ทะเบียนราษฎรที่ขับไม่เกิน 3 กม\. มาถึงได้ เป็นประมาณการ/);
  assert.match(plain(share.body), /% ของคนในวงรัศมี 3 กม\. .* สีเทาคือมีคนในวงไม่ถึง 1,000 คน/);
  assert.match(plain(place.title), /คนที่อยู่รอบทำเลนี้/);
  assert.match(plain(place.body), /ในเส้นนี้ ขับมาถึงได้ไม่เกิน 3 กม\. .*ไกลกว่านั้น/);
  assert.doesNotMatch(place.body, /data-action="none"/, 'one place has no switch for empty land');
  assert.match(plain(legendTitle({level: 7, measure: 'people'}).join(' ')), /ทำเลกลาง ๆ/, 'a wide cell says that it shows its middle place');
});

test('a number of people and a share take the sample their value has, the ends are declared', () => {
  assert.deepEqual([0, 250, 256000, 9e9].map(v => peopleIndex(v)), [0, 0, 40, 40]);
  assert.equal(peopleIndex(8000), 20);
  assert.equal(peopleIndex(128, PEOPLE.cellDomain), 20);
  assert.deepEqual([0, 50, 100, null].map(accessIndex), [0, 20, 40, null]);
  assert.deepEqual([PEOPLE.lut.length, ACCESS.lut.length, PEOPLE.scaleId, ACCESS.scaleId], [41, 41, 'count', 'li.accessibility']);
  const fills = measure => fillOf('people', 9, {measure}).filter(v => typeof v === 'string' && v.startsWith('#'));
  assert.ok(PEOPLE.lut.every(c => fills('people').includes(c)) && ACCESS.lut.every(c => fills('share').includes(c)));
});
