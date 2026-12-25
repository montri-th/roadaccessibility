/** The panel and the table of an area: counts and shares with their base, the country beside them, nothing read as zero, every bar a button. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {plain} from './helpers.js';
import {totals, CELL, stub} from './release-stub.js';
import {createAreas} from '../js/areas.js';
import {areaPanel, areaSentence, kindShare, leadingKind, limitsText, provenance, REACH} from '../js/panel.js';
import {cellsAround} from '../js/place.js';
import {areaTable, nearTable} from '../js/tables.js';
import {pct, share} from '../js/format.js';

const box = [100, 13, 101, 14], feature = (id, name, code) => ({type: 'Feature', properties: {id, name, code, bbox: box, label: [100.5, 13.5], areaSqm: 1e8}, geometry: {type: 'Polygon', coordinates: [[[100, 13], [101, 13], [101, 14], [100, 14], [100, 13]]]}});
const areas = createAreas({features: [feature('BKK', 'กรุงเทพมหานคร', '10'), feature('KBI', 'กระบี่', '81')]});
areas.addFrame('KBI', {districts: {features: ['8101', '8102', '8103'].map((id, i) => feature(id, ['เมืองกระบี่', 'เขาพนม', 'เกาะลันตา'][i]))}, areas: {features: [feature('810101', 'ปากน้ำ')]}});
const DATA = {
  TH: totals({road: 1000, ft: [90, 20, 170, 120, 40, 150, 20, 390], f: [3, 187, 337, 619, 2288, 883, 2031], reach: [34, 44, 54, 1050]}),
  BKK: totals({road: 100, ft: [1, 27, 35, 16, 1, 9, 9, 2], reach: [18, 25, 33, 110]}),
  KBI: totals(), 'KBI/D/8101': totals({reach: [10, 22, 40, 90]}), 'KBI/D/8102': totals({road: 12, ft: [0, 0, 12, 0, 0, 0, 0, 0]}), 'KBI/S/810101': totals({road: 0, only: 4, none: 9, ft: [], f: [], reach: null}),
};
const release = {release: '0.1.0', asOf: '2026-12-24T21:21:14Z'};
const panel = (at, more = {}) => areaPanel({at, areas, entry: a => DATA[a] || null, only: '', list: '', none: false, folds: {}, release, day: '25 ธันวาคม 2569 เวลา 04:21 น.', ...more});

test('the country opens with the middle place of Bangkok beside the country and a perfect grid, from the release', () => {
  const html = panel('TH'), text = plain(html);
  assert.match(text, /^ครึ่งหนึ่งของทำเลในกรุงเทพมหานคร รถเข้ามาถึงได้จากไม่เกิน 25% ของวงรัศมี 3 กม\. ทั้งประเทศ 44% · ถนนที่ตัดเป็นตารางสมบูรณ์ได้ราว 64% ประมาณการ/);
  assert.match(text, /จากทำเล 110 ช่องในกรุงเทพมหานคร และ 1,050 ช่องทั้งประเทศ/);
  assert.match(html, /data-action="open" data-id="BKK"/);
  const without = plain(areaPanel({at: 'TH', areas, entry: a => (a === 'TH' ? DATA.TH : null), only: '', list: '', folds: {}, release, day: ''}));
  assert.match(without, /^ครึ่งหนึ่งของทำเลในประเทศไทย รถเข้ามาถึงได้จากไม่เกิน 44%/);
});

test('an area leads with its own middle value, then with the kind that differs most from the country, both with their base', () => {
  const text = plain(panel('KBI'));
  assert.match(text, /ครึ่งหนึ่งของทำเลในกระบี่ รถเข้ามาถึงได้จากไม่เกิน 30% ของวงรัศมี 3 กม\. ทั้งประเทศ 44%/);
  assert.equal(leadingKind(DATA.KBI, DATA.TH, 'KBI').code, 'FT3');
  assert.match(text, /“ถนนใหญ่ ซอยทะลุ” 40% ทั้งประเทศ 17%/);
  assert.match(text, /% ของช่องที่มีถนน 100 ช่อง ช่องกว้างราว 380 ม\. · ขีดตั้งคือทั้งประเทศ 1,000 ช่อง/);
  assert.match(text, /ครึ่งหนึ่งของช่องอยู่ระหว่าง 20% ถึง 44% นับจาก 100 ช่องที่มีถนนหรือทางบริการ/);
});

test('an area whose kinds are close to the country is said to be close, never to stand out by a point or two', () => {
  const near = areaPanel({at: 'KBI', areas, entry: x => (x === 'KBI' ? totals({road: 100, ft: [9, 2, 17, 12, 4, 17, 2, 37]}) : DATA[x] || null), only: '', list: '', none: false, folds: {}, release, day: ''});
  assert.match(plain(near), /ใกล้เคียงทั้งประเทศ ไม่มีแบบไหนมากกว่าถึง 3 จุดร้อยละ/);
  assert.doesNotMatch(plain(near), /แบบที่ต่างจากทั้งประเทศมากที่สุด/);
});

test('an area without totals says so; an area without an ordinary road says so; neither shows a share of zero', () => {
  assert.match(plain(panel('KBI/D/8103')), /ไม่มียอดรวมของพื้นที่นี้ในข้อมูลรุ่นนี้/);
  assert.match(plain(panel('KBI/D/8103', {loading: true})), /กำลังโหลดตัวเลขของพื้นที่/);
  const bare = plain(panel('KBI/S/810101'));
  assert.match(bare, /ไม่มีถนนทั่วไปในแหล่งข้อมูล ทั้งพื้นที่มี 13 ช่อง/);
  assert.doesNotMatch(bare, /ครึ่งหนึ่งของทำเล|ค่ากลาง|แบบของย่านถนน /);
  assert.deepEqual([share(3, 0), pct(null), kindShare(null, 'FT1')], [null, '', null]);
});

test('every bar is a button: kinds stay on the map and list the areas that hold them, areas open', () => {
  const html = panel('KBI', {only: 'FT3', list: REACH}), rows = [...html.matchAll(/<(\w+)[^>]*class="(?:bar-row|reach-row)[^"]*"([^>]*)>/g)];
  assert.ok(rows.length > 12);
  for (const [, tag, rest] of rows) { assert.equal(tag, 'button'); assert.match(rest, /data-action="(only|open|list)" data-id="[^"]+"/); }
  assert.equal((html.match(/data-list="FT3"/g) || []).length, 1);
  assert.match(html, /data-list="R3"[\s\S]*data-action="open" data-id="KBI\/D\/8101"/);
});

test('where the lower quarter is zero the page says what the zero is', () => {
  const zero = areaPanel({at: 'KBI', areas, entry: a => (a === 'KBI' ? totals({reach: [0, 12, 30, 100]}) : DATA[a] || null), only: '', list: '', none: false, folds: {}, release, day: ''});
  assert.match(plain(zero), /อยู่ระหว่าง 0% ถึง 30% .*ไม่มีเส้นทางให้ขับมาถึงนับเป็น 0%/);
  assert.doesNotMatch(plain(panel('KBI')), /นับเป็น 0%/);
});

test('the list inside leaves out areas with very few cells and says so', () => {
  const html = panel('KBI', {only: 'FT3'});
  assert.match(plain(html), /ไม่รวมอำเภอที่มีถนนไม่ถึง 50 ช่อง/);
  assert.doesNotMatch(html, /data-action="open" data-id="KBI\/D\/8102"/);
  assert.match(panel('KBI', {only: 'FT3'}), /data-action="open" data-id="KBI\/D\/8101"/);
});

test('every view ends with dataset, source, date and boundary', () => {
  for (const at of ['TH', 'KBI', 'KBI/D/8101']) assert.match(plain(panel(at)), /ชุดข้อมูล Road Accessibility รุ่น 0\.1\.0 · แหล่ง: © OpenStreetMap contributors \(ODbL 1\.0\) · ข้อมูล ณ 25 ธันวาคม 2569 เวลา 04:21 น\. · ขอบเขต: \S.* ตามขอบของ CityMETER · ค่าที่ติดป้ายประมาณการมาจากแบบจำลอง/, at);
  assert.match(plain(provenance({release: {release: 'T', asOf: ''}, day: '', boundary: 'ก'})), /แหล่งไม่ได้ระบุวันที่/);
});

test('no sentence calls an area or a kind good, bad, better or worse', () => {
  for (const at of Object.keys(DATA)) assert.doesNotMatch(plain(panel(at, {only: 'F6', folds: {frontage: true, length: true, blank: true}})), /(?<!เ)ดี(?!ย)|แย่|เหมาะ|เสี่ยง|อันดับ|คะแนน/);
  assert.match(areaSentence({at: 'KBI', areas, entry: a => DATA[a]}), /^ครึ่งหนึ่งของทำเลในกระบี่ .*30%/);
});

test('the limits of the columns come from the parameters of the release, or are not shown', () => {
  const text = limitsText({p0MaxJunctions: 3, p1MinDeadEndShare: 0.45, p3MaxDeadEndShare: 0.25, p3MinFourWayShare: 0.2, p3MinJunctions: 10});
  assert.match(text, /ไม่ถึง 3 แห่ง .*ตั้งแต่ 45% .*ต่ำกว่า 25% สี่แยกตั้งแต่ 20% .*ตั้งแต่ 10 แห่ง/);
  assert.match(limitsText({p0MaxJunctions: 4, p1MinDeadEndShare: 0.505, p3MaxDeadEndShare: 0.3, p3MinFourWayShare: 0.1, p3MinJunctions: 12}), /ไม่ถึง 4 แห่ง .*50\.5%|ไม่ถึง 4 แห่ง .*51%/);
  assert.deepEqual([limitsText(null), limitsText({p0MaxJunctions: 3})], ['', '']);
});

test('the table of areas: one row an area in code order, or by the share of the one kind on view; a missing area is a dash', () => {
  const t = areaTable({at: 'KBI', areas, entry: a => DATA[a] || null});
  assert.deepEqual(t.rows.map(r => r.id), ['KBI/D/8101', 'KBI/D/8102', 'KBI/D/8103']);
  assert.ok(t.rows.every(r => r.action === 'open' && r.cells.length === t.heads.length - 1));
  assert.ok(t.rows[2].cells.every(c => (c.text ?? c.html) === '–'), 'no totals: dashes, not zeros');
  const by = areaTable({at: 'KBI', areas, entry: a => DATA[a] || null, only: 'FT3'});
  assert.deepEqual(by.rows.map(r => r.id), ['KBI/D/8102', 'KBI/D/8101', 'KBI/D/8103']);
  assert.match(by.hint, /เรียงตามสัดส่วนของ “ถนนใหญ่ ซอยทะลุ”/);
  assert.deepEqual(areaTable({at: 'KBI/S/810101', areas, entry: a => DATA[a] || null}).rows.map(r => [r.id, r.selected]), [['KBI/S/810101', true]]);
});

test('the table round a place: every road that passes, and dashes where there is no road to enter', () => {
  const t = nearTable({cells: cellsAround(CELL, stub()), name: 'ปากน้ำ'}), text = row => row.cells.map(c => plain(c.html ?? c.text));
  assert.equal(t.rows.length, 19);
  assert.deepEqual([t.rows[0].selected, t.rows[0].action], [true, 'pick']);
  assert.deepEqual(text(t.rows[0]).slice(0, 4), ['ถนนสายหลักแบบทางคู่ และ ซอยทะลุ', 'สายหลักผ่าน', 'มากกว่าหนึ่งทาง', '24%']);
  const blank = t.rows.find(r => plain(r.cells[0].html ?? r.cells[0].text) === 'ไม่มีถนนในแหล่ง');
  assert.deepEqual(text(blank).slice(1, 4), ['–', '–', '–']);
  const service = nearTable({cells: cellsAround(CELL, stub({ten: {type: 7, mask: 64, top: 6}})), name: ''}).rows[0];
  assert.deepEqual(text(service).slice(1, 4), ['–', '–', '–'], 'a service way has no circle of its own');
});
