/** How the streets join: the six patterns and the five things a street can be, the totals of an area, the drawing of a city, and the words made from them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {h3, plain} from './helpers.js';
import {parseRac, splitOf} from '../js/cells.js';
import {streetsFile, streetsOf, streetsOverviewFile} from './streets-stub.js';
import {createAreas} from '../js/areas.js';
import {axisOf, axisWords, citiesOf, citiesSection, cityChips, cityCounts, cityFacts, cityRose, examplesOf, FIRST_CITIES, leading, mixBar, MOST, openStreets, openStreetsOverview, patternShare, placeStreets, roundWords, streetKm, throughOf, throughWords} from '../js/streets.js';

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

test('the country view holds the pattern with the most street length in each wide cell', () => {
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
  assert.deepEqual(throughOf(streetsOf({grid: 50, blocks: 12, mixed: 20, deadends: 8, gated: 10})), {through: 62, closed: 18, few: 0});
  assert.match(plain(throughWords(streetsOf({grid: 50, blocks: 12, mixed: 20, gated: 18}))), /^ถนน 62% อยู่ในย่านตารางหรือบล็อกใหญ่ที่ขับทะลุถึงกันได้ คนผ่านทางจึงกระจายไปหลายเส้น/);
  assert.match(plain(throughWords(streetsOf({deadends: 30, gated: 40, mixed: 30}))), /^ถนน 70% อยู่ในย่านซอยตันหรือทางเข้าเดียว คนผ่านทางจึงรวมกันบนถนนที่ทะลุได้ไม่กี่เส้น/);
  assert.match(plain(throughWords(streetsOf({grid: 40, gated: 40, mixed: 20}))), /^ถนน 40% ขับทะลุถึงกันได้ อีก 40% /);
  assert.equal(throughWords(null), '');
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
  assert.match(roundWords(0), /มีเฉพาะทางบริการหรือทางลูกรัง/);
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
