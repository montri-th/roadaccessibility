/** An area in people: read by its middle place with what it is the middle of, never as a total, and silent where too few live. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {plain} from './helpers.js';
import {createAreas} from '../js/areas.js';
import {areaPanel, insidePeople, peopleFinding, peopleTable, spotLists} from '../js/panel.js';

const box = [100, 13, 101, 14], feature = (id, name, code) => ({type: 'Feature', properties: {id, name, code, bbox: box, label: [100.5, 13.5], areaSqm: 1e8}, geometry: {type: 'Polygon', coordinates: [[[100, 13], [101, 13], [101, 14], [100, 14], [100, 13]]]}});
const areas = createAreas({features: [feature('BKK', 'กรุงเทพมหานคร', '10'), feature('KBI', 'กระบี่', '81')]});
areas.addFrame('KBI', {districts: {features: ['8101', '8102', '8103'].map((id, i) => feature(id, ['เมืองกระบี่', 'เขาพนม', 'เกาะลันตา'][i]))}, areas: {features: [feature('810101', 'ปากน้ำ')]}});
const of = (m, all, got, share, near = 60, out = 30) => ({n: m + 5, m, all3: [all / 2, all, all * 2], in3: [got / 2, got, got * 2], share, near, out});
const DATA = {TH: of(90000, 4100, 1300, [18, 33, 50]), BKK: of(14000, 105000, 23300, [16, 24, 34]), KBI: of(900, 3000, 900, [12, 28, 45]), 'KBI/D/8101': of(400, 6000, 2400, [20, 41, 55]), 'KBI/D/8102': of(200, 1800, 500, [10, 26, 40]), 'KBI/D/8103': {n: 12, m: 0, all3: [null, null, null], in3: [null, null, null], share: [null, null, null], near: null, out: null}};
const ctx = at => ({at, areas, totals: a => DATA[a] || null});

test('an area is read by its middle place, says what that is the middle of, and has what stands above it beside it', () => {
  const krabi = plain(peopleFinding(ctx('KBI/D/8101'), 'อำเภอเมืองกระบี่')), nation = plain(peopleFinding(ctx('TH'), 'ประเทศไทย'));
  assert.match(krabi, /ทำเลกลาง ๆ ในอำเภอเมืองกระบี่ คนในวงรัศมี 3 กม\. ขับมาถึงได้ราว 41%/);
  assert.match(krabi, /2,400 จาก 6,000 คน · เทียบกับ กระบี่ 28% · ทั้งประเทศ 33%/);
  assert.match(krabi, /ค่ากลางของทำเล 400 ช่องที่มีคนรอบข้างตั้งแต่ 1,000 คน ครึ่งหนึ่งได้ระหว่าง 20% ถึง 55%/);
  assert.match(krabi, /ประมาณการ/);
  assert.doesNotMatch(nation, /เทียบกับ/, 'nothing stands above the country');
});

test('the people are support: a fold after the streets, closed until the map shows them', () => {
  const page = measure => areaPanel({...ctx('KBI'), entry: () => null, totals: a => (DATA[a] ? {...DATA[a], streets: {k: [70, 10, 10, 5, 5, 0], p: [60, 20, 10, 5, 5], d: 3}} : null), cities: [], measure, only: '', list: '', none: false, folds: {}, release: {release: '0.1.0', asOf: '2026-12-24T21:21:14Z'}, day: '25 ธ.ค. 2569', accessHead: {release: '0.2.0', asOf: {people: '2026-11'}}});
  const html = page('type');
  assert.ok(html.indexOf('id="pattern"') >= 0 && html.indexOf('id="pattern"') < html.indexOf('data-fold="people"'));
  assert.doesNotMatch(html, /data-fold="people" open/);
  assert.match(page('people'), /data-fold="people" open/);
});

test('an area where no place has a thousand people around says so and gives no share', () => {
  const text = plain(peopleFinding(ctx('KBI/D/8103'), 'อำเภอเกาะลันตา'));
  assert.match(text, /ไม่มีทำเลในอำเภอเกาะลันตาที่มีคนอยู่รอบ ๆ ถึง 1,000 คน/);
  assert.doesNotMatch(text, /%|\b0\b/);
});

test('the lists of places: a road and an area as the name, people as the value, every row opens its place', () => {
  const spot = (cell, all3, in3, road = ['ถนนอุตรกิจ', 'Uttarakit Road']) => ({cell, all3, in3, at: 'KBI/S/810101', road}), html = spotLists({areas, spots: {at: 'KBI', apart: 2, limit: 12, top: [spot('8964a4b1147ffff', 20000, 12000), spot('8964a4b114bffff', 15000, 6000, ['', ''])], hollow: [spot('8964a4b1157ffff', 18000, 1200)]}}, 'กระบี่'), text = plain(html);
  assert.equal((html.match(/data-action="nine" data-id="89/g) || []).length, 3);
  assert.match(text, /ถนนอุตรกิจ · ปากน้ำ จาก 20,000 คน ?ในวง · 60% 12,000/);
  assert.match(text, /ซอยไม่มีชื่อในแหล่ง · ปากน้ำ/);
  assert.match(text, /วงรัศมีดูมีคนเยอะ แต่มาถึงได้น้อย .* 16,800/);
  assert.equal(spotLists({areas, spots: null}, 'กระบี่'), '');
  assert.match(plain(spotLists({areas, spots: {state: 'loading'}}, 'กระบี่')), /กำลังอ่าน/);
});

test('the areas inside stand by their middle place, and one without enough people is left out, not shown as zero', () => {
  const html = insidePeople(ctx('KBI')), names = [...html.matchAll(/data-action="open" data-id="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(names, ['KBI/D/8101', 'KBI/D/8102']);
  const t = peopleTable({...ctx('KBI'), least: 1000}), last = t.rows.at(-1);
  assert.deepEqual(t.rows.map(r => r.id), ['KBI/D/8101', 'KBI/D/8102', 'KBI/D/8103']);
  assert.deepEqual(last.cells.slice(0, 5).map(c => c.text), ['–', '–', '–', '–', '–'], 'a dash where there is no value');
  assert.match(t.hint, /ค่ากลาง.*ประมาณการ/);
});
