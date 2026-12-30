/** How the streets join: the six patterns and the five things a street can be, the totals of an area, the drawing of a city, and the words made from them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {h3, plain} from './helpers.js';
import {parseRac, splitOf} from '../js/cells.js';
import {streetsFile, streetsOf, streetsOverviewFile} from './streets-stub.js';
import {createAreas} from '../js/areas.js';
import {axisOf, axisWords, citiesOf, citiesSection, cityChips, cityCounts, cityFacts, cityPlace, cityRose, examplesOf, FIRST_CITIES, leading, mainOf, mainWords, mixBar, MOST, OPEN, openStreets, openStreetsOverview, patternShare, placeStreets, REGIONS, regionsOf, regionsSection, roundWords, streetKm, throughOf, townShare, throughWords} from '../js/streets.js';

const lib = h3(), seven = lib.latLngToCell(13.7447, 100.5247, 7), nines = lib.cellToChildren(seven, 9), five = lib.cellToParent(seven, 5);
const cells = [{cell: nines[0], kind: 1, small: 92, large: 6, wide: 1, stub: 1, group: 0, blocks: 34, loop: 420, square: 93, ways: 39, km: 21.4}, {cell: nines[1], kind: 1, small: 70, large: 20, wide: 5, stub: 5, blocks: 9, loop: 600, square: 80, ways: 12, km: 9}, {cell: nines[2], kind: 5, stub: 10, group: 90, ways: 1, km: 14}, {cell: nines[3], kind: 4, stub: 80, group: 10, wide: 10, ways: 2, km: 6}, {cell: nines[4], kind: 6 | 8, ways: 0, km: 0.3}];
const file = openStreets(parseRac(streetsFile([[seven, cells]])));

test('a cell of the file gives the pattern round it, what its streets are, and units a reader knows', () => {
  const row = file.find(splitOf(nines[0]));
  assert.deepEqual(file.read(row), {own: true, kind: 1, parts: [92, 6, 1, 1, 0], blocks: 34, loop: 420, square: 93, ways: 39, km: 21.4});
  assert.deepEqual([file.kindAt(row), file.kindAt(file.find(splitOf(nines[4]))), file.find(splitOf(nines[40]))], [1, 0, -1], 'service ways only: no pattern of its own on the map');
  assert.throws(() => openStreets(parseRac(streetsFile([[seven, cells]], {schema: 'other'}))), e => e.phase === 'data-schema');
  assert.throws(() => openStreets(parseRac(streetsFile([[seven, cells]], {part: 1}))), e => e.phase === 'data-schema');
});

test('the country view holds a pattern and its share for each wide cell', () => {
  const far = openStreetsOverview(parseRac(streetsOverviewFile({6: [[five, [{cell: lib.cellToParent(seven, 6), kind: 6, share: 48}]]], 7: [[five, [{cell: seven, kind: 1, share: 71}]]]})));
  assert.deepEqual([far[6].kind[0], far[7].kind[far[7].find(splitOf(seven))], far[7].share[0]], [6, 1, 71]);
});

test('an area adds up in kilometres of street; without streets there is no share, not a share of zero', () => {
  const s = streetsOf({grid: 66, blocks: 20, gated: 14});
  assert.deepEqual([streetKm(s), patternShare(s, 'grid'), leading(s).code], [100, 66, 'grid']);
  assert.deepEqual([streetKm(null), patternShare(streetsOf({}), 'grid'), leading(streetsOf({}))], [0, null, null]);
  assert.equal(patternShare(s, 'no such pattern'), null);
});

test('what the mix makes of people passing by is said only from the author’s share on, and always as a conclusion from the streets', () => {
  assert.equal(MOST, 60);
  const mix = (kinds, parts, divided) => plain(throughWords(streetsOf(kinds, parts, divided)));
  assert.deepEqual(throughOf(streetsOf({grid: 50, blocks: 12, mixed: 20, gated: 18}, [40, 10, 10, 15, 15], 10)), {through: 70, closed: 30, few: 0, town: 62}, 'a divided road leads through');
  assert.match(mix({grid: 60, mixed: 20, gated: 20}, [50, 10, 10, 20, 10]), /^ถนน 70% ทะลุถึงกันได้ คนผ่านทางจึงกระจายไปหลายเส้น/);
  assert.match(mix({deadends: 30, gated: 40, mixed: 30}, [20, 5, 5, 30, 40]), /^ถนน 70% เป็นซอยตันหรืออยู่หลังทางเข้าเดียว คนผ่านทางจึงรวมกันบนถนนที่ทะลุได้ไม่กี่เส้น/);
  assert.match(mix({grid: 40, gated: 40, mixed: 20}, [30, 10, 10, 20, 30]), /^ถนน 50% ทะลุถึงกันได้ อีก 50% เป็นซอยตันหรืออยู่หลังทางเข้าเดียว/);
  assert.match(mix({grid: 20, blocks: 15, mixed: 10, few: 55}, [20, 10, 50, 10, 10]), /^ถนน 80% ทะลุถึงกันได้ แต่ 55% อยู่ในย่านที่มีถนนไม่กี่เส้น/, 'where the country lies open, several ways are there only in the settlements');
  assert.match(mix({grid: 10, few: 90}, [10, 0, 80, 5, 5]), /^ถนน 90% อยู่ในย่านที่มีถนนไม่กี่เส้น/);
  assert.equal(mix({}), '');
  assert.equal(throughWords(null), '');
});

test('an area is said to have the pattern of its towns and villages where few-road country is more than a tenth of it; a city is read whole', () => {
  const said = (kinds, more) => { const m = mainOf(streetsOf(kinds), more); return m && [m.k.code, Math.round(m.v), m.next.k.code, m.towns]; };
  assert.deepEqual(said({grid: 30, blocks: 10, few: 60}), ['grid', 75, 'blocks', true]);
  assert.deepEqual(said({grid: 30, blocks: 10, few: 60}, {whole: true}), ['few', 60, 'grid', false]);
  assert.deepEqual(said({grid: 55, blocks: 35, few: OPEN}), ['grid', 55, 'blocks', false], 'a tenth is not more than a tenth');
  assert.deepEqual(said({grid: 1, few: 99}), ['few', 99, 'grid', false], 'next to no town');
  assert.equal(said({}), null);
  assert.equal(plain(mainWords(mainOf(streetsOf({grid: 30, blocks: 10, few: 60})), 'ร้อยเอ็ด')), 'ในเมืองและชุมชนของร้อยเอ็ด ถนน 75% อยู่ในย่านที่ถนนเป็นตาราง');
  assert.equal(plain(mainWords(mainOf(streetsOf({grid: 18, blocks: 12, mixed: 10, few: 60})), 'พังงา')), 'เมืองและชุมชนของพังงาไม่มีแบบไหนเกินครึ่ง มากที่สุดคือตาราง 45% และบล็อกใหญ่ 30%');
  assert.deepEqual([townShare(streetsOf({grid: 30, few: 70}), 'grid'), townShare(streetsOf({few: 70}), 'grid'), townShare(streetsOf({grid: 30}), 'few')], [100, null, null]);
});

test('region beside region: every province once, areas with few roads left out, the title from the leading patterns; nothing where a region is missing', () => {
  const codes = REGIONS.flatMap(r => r.codes); assert.equal(new Set(codes).size, 77); assert.equal(codes.length, 77);
  const kinds = {northeast: {grid: 70, blocks: 30, few: 900}, north: {grid: 60, blocks: 40}, centre: {grid: 30, blocks: 70}, capital: {gated: 60, mixed: 40}, east: {blocks: 55, mixed: 45}, west: {blocks: 65, grid: 35}, south: {blocks: 50, grid: 30, mixed: 20}}, at = code => streetsOf(kinds[REGIONS.find(r => r.codes.includes(code)).id]);
  assert.deepEqual(regionsOf(at).map(r => [r.id, r.lead.code, Math.round(r.share)]), [['northeast', 'grid', 70], ['north', 'grid', 60], ['centre', 'blocks', 70], ['west', 'blocks', 65], ['east', 'blocks', 55], ['south', 'blocks', 50], ['capital', 'gated', 60]]);
  const html = regionsSection({streetsAt: at, only: 'gated'}), text = plain(html);
  assert.match(text, /^ภาคอีสานเป็นตาราง ภาคกลางเป็นบล็อกใหญ่ กรุงเทพฯ และปริมณฑลใช้ทางเข้าเดียว/);
  assert.match(text, /ภาคอีสาน ตาราง 70%.*กรุงเทพฯ และปริมณฑล ทางเข้าเดียว 60%/);
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 1); assert.equal((html.match(/data-action="only"/g) || []).length, 7);
  assert.equal(regionsSection({streetsAt: code => (code === 'CMI' ? streetsOf({grid: 1}) : null)}), '');
});

const square = Array.from({length: 18}, (_, i) => ([0, 9].includes(i) ? 100 : [17, 1, 8, 10].includes(i) ? 30 : 4)), even = Array(18).fill(50);
test('the way the streets of a city point: two lines at a right angle, turned or straight, or none that stands out', () => {
  assert.equal(axisOf(square).turn, 0);
  assert.match(plain(axisWords(square)), /^\d+% ของถนนทอดสองแนวหลัก คือเหนือ–ใต้ และตะวันออก–ตะวันตก$/);
  const turned = [...square.slice(-2), ...square.slice(0, -2)];
  assert.equal(axisOf(turned).turn, 20);
  assert.match(plain(axisWords(turned)), /เอียงจากแนวเหนือ–ใต้ราว 20° ไปทางตะวันออก/);
  assert.match(plain(axisWords([...square.slice(-7), ...square.slice(0, -7)])), /เอียงจากแนวเหนือ–ใต้ราว 20° ไปทางตะวันตก/);
  assert.ok(Math.abs(axisOf(even).share - 100 / 3) < 1e-9);
  assert.match(axisWords(even), /ไม่มีแนวไหนเด่น/);
  assert.equal(axisWords(Array(18).fill(0)), '');
});

test('the drawing: the area of a petal follows the length, and it is the same upside down', () => {
  const radius = list => [...cityRose(list).matchAll(/A([\d.]+) /g)].map(m => Number(m[1])), petals = radius(square);
  assert.equal(petals.length, 36);
  assert.deepEqual(petals.slice(0, 18), petals.slice(18));
  assert.ok(Math.abs(petals[0] / petals[1] - Math.sqrt(100 / 30)) < 0.01);
  assert.equal(radius([100, ...Array(17).fill(0)]).length, 2, 'a bearing without a street has no petal');
  assert.doesNotMatch(cityRose(square), /<text/);
  assert.match(cityRose(square, {large: true}), /<text[^>]*>เหนือ<\/text>/);
});

const box = [100, 13, 101, 14], areas = createAreas({features: [{type: 'Feature', properties: {id: 'BKK', name: 'กรุงเทพมหานคร', code: '10', bbox: box, label: [100.5, 13.7]}, geometry: null}]});
const city = (id, kind, name, mix, more = {}) => ({id, kind, name, full: `เทศบาล${name}`, en: '', at: [100, 15], box, streets: streetsOf(mix), blocks: 10, loop: 500, square: 80, rose: square, ...more});
const CITIES = [city('CMI/M/03500102', 'city', 'เชียงใหม่', {grid: 63, gated: 37}), city('AAA/M/04100101', 'town', 'ยาวมาก', {gated: 900, grid: 100}), city('AAA/M/03100102', 'city', 'กลาง', {blocks: 60, grid: 40}, {loop: 900, square: null}), city('BKK', 'capital', '', {gated: 540, grid: 80, mixed: 380}), city('BKK/D/1001', 'khet', '', {grid: 90, mixed: 10}), city('AAA/M/04100109', 'town', 'ไม่มีถนน', {})];
areas.addCities(CITIES);

test('the names on the map of the country are cities: the known ones first, then city before town; a chosen pattern keeps the cities it leads in, by its share', () => {
  const ids = only => cityChips(CITIES, {areas, only}).map(c => c.id);
  assert.deepEqual(ids(''), ['CMI/M/03500102', 'BKK', 'AAA/M/03100102', 'AAA/M/04100101'], 'no district of Bangkok, no city without a street');
  assert.deepEqual(ids('gated'), ['AAA/M/04100101', 'BKK']);
  const [first] = cityChips(CITIES, {areas});
  assert.deepEqual([first.name, first.note, first.title], ['เชียงใหม่', '', 'เทศบาลเชียงใหม่: ตาราง 63%']);
  assert.equal(cityChips(CITIES, {areas, only: 'gated'})[0].note, '90%');
});

test('cities are counted by the same two sums the words use, without Bangkok and its districts', () => {
  assert.deepEqual(cityCounts(CITIES), {all: 3, through: 2, closed: 1, rest: 0});
});

test('city beside city: a list of twelve with the way to all of them, in the order of the pattern on view', () => {
  assert.ok(new Set(FIRST_CITIES).size === 12);
  assert.deepEqual(citiesOf('town', CITIES).map(c => c.id), ['AAA/M/04100101']);
  assert.deepEqual(citiesOf('city', CITIES).map(c => c.id), ['CMI/M/03500102', 'AAA/M/03100102']);
  assert.deepEqual(citiesOf('city', CITIES, 'blocks').map(c => c.id), ['AAA/M/03100102', 'CMI/M/03500102']);
  const many = Array.from({length: 15}, (_, i) => city(`AAA/M/0410${1000 + i}`, 'town', `เมือง ${i}`, {grid: 50 + i, mixed: 50 - i})), html = citiesSection({cities: many, areas, group: 'town'});
  assert.equal((html.match(/class="city-card"/g) || []).length, 12);
  assert.match(plain(html), /ดูครบ 15 แห่ง/);
  assert.equal((citiesSection({cities: many, areas, group: 'town', all: true}).match(/class="city-card"/g) || []).length, 15);
  assert.equal(citiesSection({cities: [], areas}), '');
});

test('two towns of one name are told apart by their province; a city that carries the name of its province needs none', () => {
  const at = (id, name, en, code) => ({type: 'Feature', properties: {id, name, nameEn: en, code, bbox: box, label: [100.5, 13.7]}, geometry: null});
  const here = createAreas({features: [at('KPT', 'กำแพงเพชร', 'Kamphaeng Phet', '62'), at('SKA', 'สงขลา', 'Songkhla', '90'), at('BKK', 'กรุงเทพมหานคร', 'Bangkok', '10')]});
  const twins = [city('KPT/M/04620102', 'town', 'กำแพงเพชร', {grid: 48, few: 52}), city('SKA/M/04900901', 'town', 'กำแพงเพชร', {few: 59, grid: 41}), city('BKK/D/1001', 'khet', '', {grid: 91, blocks: 9})];
  here.addCities(twins);
  assert.deepEqual(twins.map(c => plain(cityPlace(c, here))), ['เทศบาลเมือง', 'เทศบาลเมือง · สงขลา', 'เขตใน กทม.']);
  assert.match(plain(citiesSection({cities: twins, areas: here, group: 'town'})), /กำแพงเพชร ?เทศบาลเมือง(?! ·).*กำแพงเพชร ?เทศบาลเมือง · ?สงขลา/);
});

test('a city beside the middle of its kind; a value it does not have is a dash', () => {
  const text = plain(cityFacts(CITIES[2], CITIES));
  assert.match(text, /วนรอบบล็อกหนึ่ง เทศบาลนคร ค่ากลาง 500 ม\. ราว 900 ม\./);
  assert.match(text, /แยกที่ตัดเป็นมุมฉาก เทศบาลนคร ค่ากลาง 80% –/);
});

test('a place opens with the pattern round it and the ways that lead on, and says what “around” is', () => {
  const text = plain(placeStreets(file.read(0 + file.find(splitOf(nines[0])))));
  assert.match(text, /^ถนนรอบทำเลนี้เป็นตาราง มีถนนทะลุออกนอกย่านราว 39 เส้น/);
  assert.match(text, /วนกลับได้ใน 1 กม\. 92% .*บล็อกเล็กในย่าน 34 .*วนรอบบล็อกหนึ่ง .*ราว 420 ม\. .*มุมฉาก 93%/);
  assert.match(text, /ช่องกว้างราว 380 ม\. ที่ทำเลอยู่ กับอีก 6 ช่องที่ล้อมรอบ/);
  assert.doesNotMatch(text, /อยู่หลังทางเข้าเดียว/, 'a part that is not there is not listed');
  assert.match(plain(placeStreets({...file.read(0), kind: 1, parts: [0, 0, 0, 0, 0]})), /มีแต่ถนนที่มีเกาะกลาง/);
  assert.equal(placeStreets(null), '');
});

const STREET_ROW = Object.freeze({own: 1, blocks: 6, loop: 480, square: 70, ways: 9, km: 9});
test('the card says how much of the streets the name leaves out, from a fifth on, and has another title where there are few small blocks', () => {
  const card = o => plain(placeStreets({...STREET_ROW, ...o})), left = o => (card(o).match(/แต่ถนนอีก (.*?) ดูว่าถนนตรงทำเลเป็นแบบไหน/) || [])[1];
  assert.equal(left({kind: 1, parts: [58, 12, 7, 11, 12]}), '23% เป็นซอยตันหรืออยู่หลังทางเข้าเดียว');
  assert.equal(left({kind: 2, parts: [25, 51, 4, 14, 6]}), '20% เป็นซอยตันหรืออยู่หลังทางเข้าเดียว');
  assert.equal(left({kind: 4, parts: [19, 0, 8, 37, 36]}), '27% ทะลุออกไปได้');
  assert.equal(left({kind: 5, parts: [16, 7, 6, 17, 54]}), '29% ทะลุออกไปได้');
  for (const o of [{kind: 1, parts: [81, 0, 0, 19, 0]}, {kind: 5, parts: [10, 9, 0, 0, 81]}, {kind: 3, parts: [40, 5, 5, 50, 0]}, {kind: 6, parts: [0, 0, 70, 30, 0]}, {kind: 5, parts: [0, 0, 0, 0, 0]}]) assert.equal(left(o), undefined, JSON.stringify(o));
  assert.match(card({kind: 2, blocks: 3, parts: [46, 11, 22, 14, 7]}), /^ถนนรอบทำเลนี้ทะลุถึงกัน แต่มีบล็อกเล็กไม่กี่บล็อก/);
  assert.match(card({kind: 2, blocks: 3, parts: [36, 21, 22, 14, 7]}), /^รอบทำเลนี้เป็นบล็อกใหญ่ ถนนทะลุถึงกัน/);
});

test('examples: for each pattern the cell that shows it best among those the area holds', () => {
  const all = examplesOf(lib, file, () => true), some = examplesOf(lib, file, (i, r) => r !== file.find(splitOf(nines[0])));
  assert.deepEqual(all.map(e => [e.code, e.cell]), [['grid', nines[0]], ['deadends', nines[3]], ['gated', nines[2]]]);
  assert.match(all[0].note, /34 บล็อกเล็ก/);
  assert.equal(some[0].cell, nines[1]);
  assert.deepEqual(examplesOf(lib, file, () => false), []);
});

test('a bar of the mix has a piece for each part that is there, as long as its share', () => {
  assert.deepEqual([...mixBar([50, 0, 25, 25], [8, 6, 5, 3]).matchAll(/class="s(\d)" style="flex-grow:([\d.]+)"/g)].map(m => [m[1], m[2]]), [['8', '50.0'], ['5', '25.0'], ['3', '25.0']]);
});
