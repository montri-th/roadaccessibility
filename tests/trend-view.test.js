/** Context trends: two sets of the family, read by relative address, each named as context and for the area it covers. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {plain, readText} from './helpers.js';
import {docFor, SETS, setById, trendHtml} from '../js/trend-view.js';

const months = Array.from({length: 36}, (_, i) => `${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
const series = base => months.map((m, i) => [m, base + i, 'measured']);
const doc = (id, stock, areas, parents) => ({schema: 'citymeter-trend/1', measure: {id, th: 'ค่า', en: 'Value', unit: 'หน่วย', unitEn: 'units', kind: 'S1', additive: true, stock}, source: {name: 'x', retrievedAt: '2026-12-13T16:02:09+07:00'},
  time: {mode: 'MONTH', grain: 'month', start: months[0], end: months.at(-1), preliminaryFrom: null}, segments: [{id: 'a', from: months[0], to: months.at(-1), definition: 'นิยาม'}], areas, parents,
  display: {chart: 'line', transform: 'none', scale: 'landometer-series-10-v8'}, direction: {rule: 'monthly-12v12', flatPct: 2, minMeasured: 22, consistency: [80, 60]}});
const pack = {schema: 'citymeter-trend-pack/1', area: 'KBI', docs: {population: doc('population', true, {TH: series(900), KBI: series(400), 'KBI/D/8101': series(100)}, {KBI: 'TH', 'KBI/D/8101': 'KBI'})}};
const vehicles = doc('vehicles-new', false, {TH: series(5000), KBI: series(50)}, {KBI: 'TH'});

test('the two sets are the family’s shared files, by relative address', () => {
  assert.deepEqual(SETS.map(s => s.id), ['population', 'vehicles-new']);
  assert.equal(SETS[0].file('KBI/S/810101'), '../administrativearea/data/trend/population-pack/KBI.json');
  assert.equal(SETS[0].file('TH'), '../administrativearea/data/trend/population-pack/TH.json');
  assert.equal(SETS[1].file('KBI'), '../administrativearea/data/trend/vehicles-new.json');
  assert.match(readText('js/trend-view.js'), /from '\.\/shell\/trend\.js'/);
});

test('an area without figures of its own shows those of the area that has them, and says whose they are', () => {
  const [population, cars] = SETS;
  assert.equal(population.area('KBI/D/8101'), 'KBI/D/8101');
  assert.equal(population.area('KBI/S/810101'), 'KBI/D/8101');
  assert.equal(cars.area('KBI/D/8101'), 'KBI');
  const nameOf = at => ({KBI: 'กระบี่', 'KBI/D/8101': 'อำเภอเมืองกระบี่'})[at] || at;
  const sub = plain(trendHtml({at: 'KBI/S/810101', id: 'population', doc: docFor(population, pack, 'KBI/S/810101'), nameOf}));
  assert.match(sub, /ตัวเลขนี้เป็นของอำเภอเมืองกระบี่ทั้งพื้นที่/);
  assert.doesNotMatch(plain(trendHtml({at: 'KBI', id: 'population', doc: docFor(population, pack, 'KBI'), nameOf})), /ตัวเลขนี้เป็นของ/);
});

test('the section says first that the road data has no history of its own, and names dataset, source, date and boundary', () => {
  const html = trendHtml({at: 'KBI', id: 'vehicles-new', doc: docFor(setById('vehicles-new'), vehicles, 'KBI'), nameOf: a => a, asOf: '24 ธ.ค. 2569'}), text = plain(html);
  assert.match(text, /^ข้อมูลถนนของหน้านี้มีรอบเดียว คือ 24 ธ\.ค\. 2569 จึงยังไม่มีแนวโน้มของตัวเอง/);
  assert.match(text, /ไม่ใช่จำนวนรถบนถนน/);
  assert.match(text, /รถจดทะเบียนใหม่ · กรมการขนส่งทางบก .* · ม\.ค\. 2566 – ธ\.ค\. 2568 · อ่าน 13 ธ\.ค\. 2569 · ประเทศและจังหวัดที่จดทะเบียน/);
  assert.match(html, /class="trend-svg"/);
});

test('a period in the address is marked on the chart; one that is not a period draws nothing', () => {
  const html = t => trendHtml({at: 'KBI', id: 'vehicles-new', doc: docFor(setById('vehicles-new'), vehicles, 'KBI'), t});
  assert.match(html('2025-03'), /<line class="trend-t"/);
  for (const t of ['', '1999-01', 'x']) assert.doesNotMatch(html(t), /class="trend-t"/, t);
});

test('a file that is not the contract, or does not hold the area, gives a sentence and no chart', () => {
  assert.equal(docFor(SETS[0], {schema: 'other'}, 'KBI'), null);
  assert.equal(docFor(SETS[0], pack, 'CMI'), null);
  assert.equal(docFor(SETS[1], null, 'KBI'), null);
  const html = trendHtml({at: 'CMI', id: 'population', doc: null});
  assert.match(plain(html), /เปิดข้อมูลบริบทของพื้นที่นี้ไม่ได้ในตอนนี้/);
  assert.doesNotMatch(html, /<svg/);
});
