/** Areas, addresses and pasted places: the same address opens the same view, and a pasted point is read the right way. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createAreas, districtOf, kindOf, parentOf} from '../js/areas.js';
import {codecOptions, isCellId, parsePlace, parsePoint, readAddress, writeAddress} from '../js/address.js';
import {createCodec, serialize} from '../js/shell/url.js';

const square = (w, s, e, n) => ({type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]]});
const feature = (properties, box) => ({type: 'Feature', properties: {bbox: box, label: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], areaSqm: 1e8, ...properties}, geometry: square(...box)});
const areas = createAreas({features: [feature({id: 'BKK', code: '10', name: 'กรุงเทพมหานคร', nameEn: 'Bangkok'}, [100, 13, 101, 14]), feature({id: 'KBI', code: '81', name: 'กระบี่', nameEn: 'Krabi'}, [98, 7, 99, 8])]});
areas.addFrame('BKK', {districts: {features: [feature({id: '1039', name: 'วัฒนา'}, [100, 13, 100.5, 14])]}, areas: {features: [feature({id: '103901', name: 'คลองเตยเหนือ'}, [100, 13, 100.5, 13.5]), feature({id: '103902', name: 'คลองตันเหนือ'}, [100, 13.5, 100.5, 14])]}});
const codec = createCodec(codecOptions(areas.provinceOfDigits));
const CELL = '8a64a4b11487fff';

test('area codes are the family’s paths; a subdistrict nests in its district by its first four digits', () => {
  assert.deepEqual(['TH', 'BKK', 'BKK/D/1039', 'BKK/S/103902'].map(kindOf), ['country', 'province', 'district', 'subdistrict']);
  assert.equal(districtOf('BKK/S/103902'), 'BKK/D/1039');
  assert.deepEqual(['BKK/S/103902', 'BKK/D/1039', 'BKK', 'TH'].map(parentOf), ['BKK/D/1039', 'BKK', 'TH', '']);
  assert.equal(areas.provinceOfDigits('8101'), 'KBI');
  assert.deepEqual(areas.inside('BKK/D/1039'), ['BKK/S/103901', 'BKK/S/103902']);
});

test('the area that holds a point is found from the outlines, as deep as they are loaded', () => {
  assert.equal(areas.provinceAt([98.5, 7.5]), 'KBI');
  assert.equal(areas.provinceAt([90, 7.5]), '');
  assert.equal(areas.locate([100.2, 13.7], 'BKK'), 'BKK/S/103902');
  assert.equal(areas.locate([98.5, 7.5], 'KBI'), 'KBI', 'no outlines inside: the province itself');
});

test('names: Bangkok has เขต and แขวง, and search finds a name with or without its level', () => {
  assert.equal(areas.name('BKK/D/1039', {word: true}), 'เขตวัฒนา');
  assert.equal(areas.name('BKK/S/103902', {word: true}), 'แขวงคลองตันเหนือ');
  assert.deepEqual(areas.search('เขตวัฒนา'), ['BKK/D/1039']);
  assert.deepEqual(areas.search('krabi'), ['KBI']);
  assert.deepEqual(areas.search('103902'), ['BKK/S/103902']);
});

test('an address round trip keeps the area, the picked cell, its exact point and the map choices', () => {
  const state = {at: 'BKK/S/103902', pick: {cell: CELL, point: [100.60475, 13.66812]}, measure: 'density', only: 'F3', none: true, tableOpen: true, t: '2025-10', way: 'out', bank: 'a'};
  const query = serialize(codec.encode(writeAddress(state)));
  assert.equal(query, `at=BKK/S/103902&e=cell:${CELL}&m=density&t=2025-10&f.only=F3&f.none=1&view=table&way=out&bank=a&pt=13.66812,100.60475`);
  assert.deepEqual(readAddress(codec.decode(`?${query}`).own, areas), state);
  assert.equal(serialize(codec.encode(writeAddress({at: 'TH', measure: 'type', way: 'in', bank: null}))), '', 'the first view has a bare address');
  assert.equal(serialize(codec.encode(writeAddress({at: 'TH', measure: 'people', way: 'out', bank: ''}))), 'm=people', 'the way and the side of the road belong to a picked place');
  assert.ok(!query.includes('d='), 'production has no such dataset');
});

test('a place needs only its cell: the area and the exact point come from the address when they are there', () => {
  const read = search => readAddress(codec.decode(search).own, areas);
  assert.deepEqual(read(`?e=cell:${CELL}`).pick, {cell: CELL, point: null});
  assert.equal(read(`?e=cell:${CELL}`).at, 'TH');
  assert.deepEqual(read(`?at=BKK/S/103902&e=cell:${CELL.toUpperCase()}&pt=13.7,100.5`).pick, {cell: CELL, point: [100.5, 13.7]});
  assert.deepEqual(read('?at=BKK&pt=13.7,100.5').pick, {cell: '', point: [100.5, 13.7]}, 'a point alone is a choice: the page finds its cell');
  assert.equal(read('?pt=here').pick, null);
  assert.equal(serialize(codec.encode(writeAddress({at: 'TH', pick: {cell: '', point: [100.5, 13.7]}}))), 'pt=13.70000,100.50000', 'until the cell is known the address keeps the point');
});

test('an address the page does not know falls back to its default, never to an error', () => {
  const read = search => readAddress(codec.decode(search).own, areas);
  assert.equal(read('?at=XXX').at, 'TH');
  assert.equal(read('?at=KBI/D/8101').at, 'KBI/D/8101');
  assert.equal(read('?at=KBI/M/04810102').at, 'KBI/M/04810102', 'a municipality has the address of the family');
  assert.equal(read('?e=cell:zz').pick, null);
  assert.equal(read('?e=cell:8964a4b1147ffff').pick, null, 'only the smallest cells are places');
  assert.deepEqual([read('?m=other').measure, read('?f.only=FT9').only, read('?f.none=yes').none], ['type', '', false]);
  assert.deepEqual([read('?f.only=gated').measure, read('?f.only=F6').measure, read('?f.only=C2').measure, read('?m=density&f.only=F6').measure], ['type', 'road', 'road', 'density'], 'a chosen kind brings the map it belongs to');
  assert.deepEqual([read('?m=type&f.only=FT5').only, read('?m=type&f.only=FT5').measure], ['', 'type'], 'a kind of the first release opens the map without a choice');
  assert.deepEqual(['?bank=both', '?bank=b', '?bank=x', ''].map(q => read(q).bank), ['', 'b', null, null]);
  assert.deepEqual([read('?way=out').way, read('?way=up').way], ['out', 'in']);
});

test('pasted places: pairs in either order, degrees and N/E, Thai digits, map addresses, a cell id; a name is not a place', () => {
  const near = (text, [lng, lat]) => { const p = parsePlace(text)?.point; assert.ok(p && Math.abs(p[0] - lng) < 1e-6 && Math.abs(p[1] - lat) < 1e-6, `${text} → ${p}`); };
  const spot = [100.5018, 13.7563];
  for (const text of ['13.7563, 100.5018', '13.7563 100.5018', '100.5018, 13.7563', '(13.7563,100.5018)', '13.7563° N, 100.5018° E', 'N 13.7563 E 100.5018', '๑๓.๗๕๖๓, ๑๐๐.๕๐๑๘',
    'https://www.google.com/maps/@13.7563,100.5018,17z', 'https://www.google.com/maps/place/x/@13.7,100.5,17z/data=!3d13.7563!4d100.5018', 'https://maps.google.com/?q=13.7563,100.5018']) near(text, spot);
  assert.deepEqual(parsePlace(CELL.toUpperCase()), {cell: CELL});
  for (const text of ['กระบี่', '', '13.7563', '10 11 12', 'https://example.com/', 'https://maps.app.goo.gl/x', '200, 300']) assert.equal(parsePlace(text), null, text);
  assert.deepEqual(parsePoint('13.66812,100.60475'), [100.60475, 13.66812]);
  assert.ok(isCellId(CELL) && !isCellId('8964a4b1147ffff'));
});
