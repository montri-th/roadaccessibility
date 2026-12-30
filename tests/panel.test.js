/** The panel and the table of an area: how its streets join comes first, shares stand with their base and with the same share elsewhere, nothing is read as zero, every bar is a button. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {plain} from './helpers.js';
import {totals as roadsOf, CELL, stub} from './release-stub.js';
import {streetsOf} from './streets-stub.js';
import {createAreas} from '../js/areas.js';
import {areaPanel, areaSentence, areaTable, cityTable, kindShare, limitsText, nearTable, provenance, REACH} from '../js/panel.js';
import {cellsAround} from '../js/place.js';
import {pct, share} from '../js/format.js';

const box = [100, 13, 101, 14], feature = (id, name, code) => ({type: 'Feature', properties: {id, name, code, bbox: box, label: [100.5, 13.5], areaSqm: 1e8}, geometry: {type: 'Polygon', coordinates: [[[100, 13], [101, 13], [101, 14], [100, 14], [100, 13]]]}});
const areas = createAreas({features: [feature('BKK', 'กรุงเทพมหานคร', '10'), feature('CMI', 'เชียงใหม่', '50'), feature('KBI', 'กระบี่', '81')]});
areas.addFrame('KBI', {districts: {features: ['8101', '8102', '8103'].map((id, i) => feature(id, ['เมืองกระบี่', 'เขาพนม', 'เกาะลันตา'][i]))}, areas: {features: [feature('810101', 'ปากน้ำ')]}});
const ROSE = [90, 40, 10, 5, 5, 5, 10, 30, 60, 95, 45, 10, 5, 5, 5, 10, 25, 70], city = (id, kind, full, mix, more = {}) => ({id, kind, name: full.replace(/^เทศบาล(นคร|เมือง)/, ''), full, en: '', at: [100.5, 13.5], box, all: 90, cells: 88, streets: streetsOf(mix), blocks: 900, loop: 500, square: 80, rose: ROSE, ...more});
const CITIES = [city('CMI/M/03500102', 'city', 'เทศบาลนครเชียงใหม่', {grid: 63, blocks: 18, mixed: 11, gated: 8}), city('KBI/M/04810102', 'town', 'เทศบาลเมืองกระบี่', {grid: 20, blocks: 15, mixed: 25, deadends: 10, gated: 30}, {square: null, loop: 0}),
  city('KBI/M/04810202', 'town', 'เทศบาลเมืองลันตา', {deadends: 30, gated: 40, few: 30}), city('BKK', 'capital', '', {grid: 8, blocks: 7, mixed: 13, deadends: 16, gated: 54, few: 2}), city('BKK/D/1001', 'khet', '', {grid: 91, blocks: 9})];
areas.addCities(CITIES);
const ROADS = {TH: roadsOf({road: 1000, f: [3, 187, 337, 619, 2288, 883, 2031], reach: [34, 44, 54, 1050]}), BKK: roadsOf(), CMI: roadsOf(), KBI: roadsOf(), 'KBI/D/8101': roadsOf({reach: [10, 22, 40, 90]}), 'KBI/D/8102': roadsOf({road: 12}), 'KBI/S/810101': roadsOf({road: 0, only: 4, none: 9, ft: [], f: [], reach: null})};
const STREETS = {TH: streetsOf({grid: 160, blocks: 150, mixed: 120, deadends: 20, gated: 90, few: 460}), BKK: CITIES[3].streets, CMI: streetsOf({grid: 30, blocks: 20, mixed: 20, gated: 10, few: 20}), KBI: streetsOf({grid: 15, blocks: 10, mixed: 20, gated: 5, few: 50.1}), 'KBI/D/8101': streetsOf({grid: 55, blocks: 10, mixed: 20, gated: 15}), 'KBI/D/8102': streetsOf({few: 4}), 'KBI/S/810101': null};
const release = {release: '0.1.0', asOf: '2026-12-24T21:21:14Z'}, accessHead = {release: '0.2.0', asOf: {people: '2026-11'}};
const LIMITS = {smallLoopM: 1000, largeLoopM: 2000, groupMinM: 500, groupMaxM: 50000, majorityPct: 60, gridMinBlocks: 4, fewJunctions: 3, fewMetres: 3500};
const ctx = (at, more = {}) => ({at, areas, entry: a => ROADS[a] || null, totals: a => (STREETS[a] ? {streets: STREETS[a]} : null), cities: CITIES, cityGroup: 'first', allCities: false, examples: null, spots: null, measure: 'type', only: '', list: '', none: false, folds: {}, release, accessHead, day: '25 ธันวาคม 2569 เวลา 04:21 น.', monthOf: m => m, ...more});
const panel = (at, more) => areaPanel(ctx(at, more));

test('the country opens with two cities whose streets join differently, says how many cities are like each, then sets every city beside the others', () => {
  const html = panel('TH'), text = plain(html);
  assert.match(text, /^ถนน 63% ในเทศบาลนครเชียงใหม่ ?อยู่ในย่านที่ถนนเป็นตาราง กรุงเทพฯ มี 8% เชียงใหม่ ตาราง 63% กรุงเทพฯ ทางเข้าเดียว 54%/);
  assert.match(text, /จาก 3 เมือง ถนนส่วนใหญ่ทะลุถึงกันได้ 1 เมือง ส่วนใหญ่เป็นซอยตันหรืออยู่หลังทางเข้าเดียว 1 เมือง อีก 1 เมืองปนกัน ไม่มีฝั่งไหนถึง 60%/);
  assert.match(text, /ในกรุงเทพฯ ถนน 77% เป็นซอยตันหรืออยู่หลังทางเข้าเดียว คนผ่านทางจึงรวมกันบนถนนที่ทะลุได้/, 'by what each street is, not by the pattern round it');
  assert.match(text, /ข้อสรุปจากโครงสร้างถนน/);
  assert.ok(html.indexOf('id="pattern"') < html.indexOf('id="cities"') && html.indexOf('id="cities"') < html.indexOf('id="kinds"') && html.indexOf('id="kinds"') < html.indexOf('id="why"'));
  assert.equal((html.match(/class="city-card"/g) || []).length, 2, 'the known cities this copy has');
  assert.match(html, /data-action="open" data-id="CMI\/M\/03500102"/);
  assert.match(plain(panel('TH', {cities: CITIES.slice(1, 3)})), /^แต่ละเมืองมีโครงสร้างถนนไม่เหมือนกัน/, 'without the two cities no share is made up');
});

test('the page says what the streets are for, and that it does not forecast a number of visitors', () => {
  const text = plain(panel('TH'));
  assert.match(text, /หน้านี้แสดงโครงสร้างถนน ไม่ได้คาดการณ์จำนวนผู้มาเยือน/);
  assert.doesNotMatch(text, /แม่นยำ|ลูกค้า|รายได้|ยอดขาย/);
});

test('an area leads with the pattern of its streets, what that makes of passing by, and the same share elsewhere', () => {
  const text = plain(panel('KBI/D/8101'));
  assert.match(text, /55% ของถนนในอำเภอเมืองกระบี่ อยู่ในย่านที่ถนนเป็นตาราง/);
  assert.match(text, /ถนน 75% ทะลุถึงกันได้ คนผ่านทางจึงกระจายไปหลายเส้น .*ข้อสรุปจากโครงสร้างถนน/);
  assert.match(text, /“ตาราง” ที่อื่น: กระบี่ 15% · ทั้งประเทศ 16%/);
  assert.match(text, /% ของความยาวถนนทั้งหมด 100 กม\. · ขีดตั้งคือทั้งประเทศ/);
  assert.match(plain(panel('CMI')), /เมืองและชุมชนของเชียงใหม่ไม่มีแบบไหนเกินครึ่ง มากที่สุดคือตาราง 38% และบล็อกใหญ่ 25%/, 'under half nothing is called the pattern of the area');
  assert.match(plain(panel('KBI')), /เมืองและชุมชนของกระบี่ไม่มีแบบไหนเกินครึ่ง มากที่สุดคือทะลุบ้าง ตันบ้าง 40% และตาราง 30%.*“ทะลุบ้าง ตันบ้าง” ที่อื่น: ทั้งประเทศ 22%/, 'a province speaks of its towns, and is held against the towns of the country');
});

test('an area shows examples only of the patterns it says it has', () => {
  const examples = ['grid', 'deadends'].map(code => ({code, cell: '89658cc2d6bffff', at: 'KBI/D/8101', note: 'x'})), text = plain(panel('KBI/D/8101', {examples}));
  assert.match(text, /ซอยตัน ไม่มี/); assert.match(text, /ไปดูของจริงในพื้นที่นี้ .*ตาราง · x/); assert.doesNotMatch(text, /ซอยตัน · x/);
});

test('a city has its outline drawn as streets that point somewhere, beside the middle of its own kind; a missing value is a dash', () => {
  const text = plain(panel('CMI/M/03500102'));
  assert.match(text, /^เทศบาลนคร เชียงใหม่/);
  assert.match(text, /“ตาราง” ที่อื่น: เทศบาลนคร 1 แห่ง ค่ากลาง 63% · ทั้งประเทศ 16%/);
  assert.match(text, /\d+% ของถนนทอดสองแนวหลัก คือเหนือ–ใต้ และตะวันออก–ตะวันตก/);
  assert.match(text, /วนรอบบล็อกหนึ่ง เทศบาลนคร ค่ากลาง 500 ม\. ราว 500 ม\./);
  assert.match(plain(panel('KBI/M/04810102')), /วนรอบบล็อกหนึ่ง .*– แยกที่ตัดเป็นมุมฉาก .*–/);
  assert.match(plain(panel('KBI')), /เมืองในจังหวัดนี้ กระบี่ เทศบาลเมือง/);
});

test('an area without totals says so; an area without a street says so; neither shows a share of zero', () => {
  const none = more => areaPanel(ctx('KBI/D/8103', more));
  assert.match(plain(none()), /ไม่มียอดรวมของพื้นที่นี้ในข้อมูลรุ่นนี้/);
  assert.match(plain(none({loading: true})), /กำลังโหลดตัวเลขของพื้นที่/);
  assert.doesNotMatch(plain(panel('KBI/S/810101')), /ของถนนใน|ค่ากลาง/);
  assert.match(plain(areaPanel(ctx('KBI/D/8103', {totals: a => (a === 'KBI/D/8103' ? {streets: streetsOf({})} : null)}))), /ไม่มีถนนในแหล่งข้อมูลของอำเภอเกาะลันตา/);
  assert.deepEqual([share(3, 0), pct(null), kindShare(null, 'F1')], [null, '', null]);
});

test('every bar is a button: patterns stay on the map and list the areas that hold them, areas open', () => {
  const html = panel('KBI', {only: 'grid', list: REACH, folds: {reach: true}}), rows = [...html.matchAll(/<(\w+)[^>]*class="(?:bar-row|reach-row|city-card|spot-row)(?: [^"]*)?"([^>]*)>/g)];
  assert.ok(rows.length > 10);
  for (const [, tag, rest] of rows) { assert.equal(tag, 'button'); assert.match(rest, /data-action="(only|open|list|nine)" data-id="[^"]+"/); }
  assert.equal((html.match(/data-list="grid"/g) || []).length, 1);
  assert.match(html, /data-list="R3"[\s\S]*data-action="open" data-id="KBI\/D\/8101"/);
});

test('the list inside leaves out areas with hardly any street and says so', () => {
  const html = panel('KBI', {only: 'grid'});
  assert.match(plain(html), /ไม่รวมอำเภอที่มีถนนไม่ถึง 5 กม\./);
  assert.match(html, /data-action="open" data-id="KBI\/D\/8101"/);
  assert.doesNotMatch(panel('KBI', {only: 'few'}), /data-action="open" data-id="KBI\/D\/8102"/, 'four kilometres of street are too few for a share');
});

test('where the lower quarter of the circles is zero the page says what the zero is', () => {
  const zero = panel('KBI', {entry: a => (a === 'KBI' ? roadsOf({reach: [0, 12, 30, 100]}) : ROADS[a] || null)});
  assert.match(plain(zero), /อยู่ระหว่าง 0% ถึง 30% .*ไม่มีเส้นทางให้ขับมาถึงนับเป็น 0%/);
  assert.doesNotMatch(plain(panel('KBI')), /นับเป็น 0%/);
});

test('every view ends with dataset, source, date and boundary; the people name their own source and month', () => {
  for (const at of ['TH', 'KBI', 'KBI/D/8101', 'CMI/M/03500102']) assert.match(plain(panel(at)), /ชุดข้อมูล Road Accessibility รุ่น 0\.1\.0 \+ 0\.2\.0 · แหล่ง: © OpenStreetMap contributors \(ODbL 1\.0\) · ข้อมูล ณ 25 ธันวาคม 2569 เวลา 04:21 น\. · ขอบเขต: \S.* ตามขอบของ CityMETER · ค่าที่ติดป้ายประมาณการมาจากแบบจำลอง/, at);
  assert.match(plain(provenance({release, day: '', boundary: 'ก', access: accessHead, people: true, monthOf: () => 'พฤศจิกายน 2569'})), /คน: ทะเบียนราษฎรเดือนพฤศจิกายน 2569 ที่ CityMETER · Resident ประมาณลงบ้านแต่ละหลัง/);
  assert.match(plain(provenance({release: {release: 'T', asOf: ''}, day: '', boundary: 'ก'})), /แหล่งไม่ได้ระบุวันที่/);
});

test('no sentence calls an area or a pattern good, bad, better or worse', () => {
  for (const at of ['TH', 'BKK', 'KBI', 'KBI/D/8101', 'CMI/M/03500102']) assert.doesNotMatch(plain(panel(at, {only: 'F6', folds: {frontage: true, length: true, blank: true, reach: true}})), /(?<!เ)ดี(?!ย)|แย่|เหมาะ|เสี่ยง|อันดับ|คะแนน/, at);
  assert.equal(plain(areaSentence(ctx('KBI/D/8101'))), '55% ของถนนในอำเภอเมืองกระบี่ อยู่ในย่านที่ถนนเป็นตาราง');
});

test('the limits of the patterns come from the parameters of the release, or are not shown', () => {
  assert.match(limitsText(LIMITS), /ไม่ถึง 3\.5 กม\. หรือมีทางแยกไม่ถึง 3 แห่ง .*ตั้งแต่ 60% .*วนกลับได้ใน 1 กม\. .*อย่างน้อย 4 บล็อก .*ไม่ถึง 500 ม\. นับเป็นซอยตัน .*ถึง 50 กม\./);
  assert.match(limitsText({...LIMITS, majorityPct: 45, gridMinBlocks: 6}), /ตั้งแต่ 45% .*อย่างน้อย 6 บล็อก/);
  assert.deepEqual([limitsText(null), limitsText({smallLoopM: 1000})], ['', '']);
});

test('the table of areas: one row an area in code order, or by the share of the pattern on view; a missing area is a dash', () => {
  const t = areaTable(ctx('KBI')), text = row => row.cells.map(c => plain(c.html ?? c.text));
  assert.deepEqual(t.rows.map(r => r.id), ['KBI/D/8101', 'KBI/D/8102', 'KBI/D/8103']);
  assert.ok(t.rows.every(r => r.action === 'open' && r.cells.length === t.heads.length - 1));
  assert.deepEqual(text(t.rows[0]).slice(0, 7), ['ตาราง', '55%', '10%', '20%', '0%', '15%', '0%']);
  assert.ok(t.rows[2].cells.every(c => (c.text ?? c.html) === '–'), 'no totals: dashes, not zeros');
  const by = areaTable(ctx('KBI', {only: 'few'}));
  assert.deepEqual(by.rows.map(r => r.id), ['KBI/D/8102', 'KBI/D/8101', 'KBI/D/8103']);
  assert.match(by.hint, /เรียงตามสัดส่วนของ “ถนนไม่กี่เส้น”/);
  assert.deepEqual(areaTable(ctx('KBI/S/810101')).rows.map(r => [r.id, r.selected]), [['KBI/S/810101', true]]);
});

test('the table of cities: every city once, by the share of the pattern on view', () => {
  const t = cityTable({cities: CITIES, areas}), by = cityTable({cities: CITIES, areas, only: 'gated'});
  assert.deepEqual(t.rows.map(r => r.id), ['BKK/D/1001', 'CMI/M/03500102', 'KBI/M/04810102', 'BKK', 'KBI/M/04810202']);
  assert.deepEqual(by.rows.map(r => r.id).slice(0, 2), ['BKK', 'KBI/M/04810202']);
  assert.ok(t.rows.every(r => r.action === 'open' && r.cells.length === t.heads.length - 1));
});

test('the table round a place: every road that passes, and dashes where there is no road to enter', () => {
  const t = nearTable({cells: cellsAround(CELL, stub()).map((c, i) => (i ? c : {...c, kind: 1})), name: 'ปากน้ำ'}), text = row => row.cells.map(c => plain(c.html ?? c.text));
  assert.equal(t.rows.length, 19);
  assert.deepEqual([t.rows[0].selected, t.rows[0].action], [true, 'pick']);
  assert.deepEqual(text(t.rows[0]), ['ถนนสายหลักแบบทางคู่ และ ซอยทะลุ', 'สายหลักผ่าน', 'มากกว่าหนึ่งทาง', '24%', 'ถนนรอบทำเลนี้เป็นตาราง']);
  const blank = t.rows.find(r => plain(r.cells[0].html ?? r.cells[0].text) === 'ไม่มีถนนในแหล่ง');
  assert.deepEqual(text(blank).slice(1, 4), ['–', '–', '–']);
  const service = nearTable({cells: cellsAround(CELL, stub({ten: {type: 7, mask: 64, top: 6}})), name: ''}).rows[0];
  assert.deepEqual(text(service).slice(1, 4), ['–', '–', '–'], 'a service way has no circle of its own');
});
