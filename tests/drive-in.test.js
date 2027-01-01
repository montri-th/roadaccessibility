/** The answer for one place in people: a figure with what it is out of, what helps and what stands in the way with its number, and nothing called a customer, a score or a cause. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {plain, THAI} from './helpers.js';
import {scene} from './people-stub.js';
import {createAreas} from '../js/areas.js';
import {between, linesNear, readSite} from '../js/catchment.js';
import {byRoad, LIMITS, namedSides, people, peopleCard, reachCard, signals} from '../js/drive-in.js';

const box = [100, 13, 104, 18], feature = (id, name, code) => ({type: 'Feature', properties: {id, name, code, bbox: box, label: [102.8, 16.4], areaSqm: 1e8}, geometry: {type: 'Polygon', coordinates: [[[100, 13], [104, 13], [104, 18], [100, 18], [100, 13]]]}});
const areas = createAreas({features: [feature('KKN', 'ขอนแก่น', '40')]});
areas.addFrame('KKN', {districts: {features: [feature('4001', 'เมืองขอนแก่น')]}, areas: {features: [feature('400101', 'ในเมือง'), feature('400102', 'บ้านเป็ด')]}});
const north = c => c.side < 0 || [5, 0, 1].includes(c.side), roads = [{name: 1, from: 1, share: 60}, {name: 1, from: 6, share: 20}, {name: 2, from: 3, share: 15}], names = [['', ''], ['ถนนมิตรภาพ', 'Mittraphap Road'], ['ถนนศรีจันทร์', ''], ['แม่น้ำชี', 'Chi River']];
const read = (options, asked = {}) => { const s = scene({names, roads, ...options}), site = readSite(s, {cell: s.cell, ...asked}), cuts = between(site, linesNear(s.routes, s.people, site)); return {site, cuts, sides: namedSides(site, {areas})}; };
const full = (ctx, more = {}) => ({peers: null, front: {depthMain: 0}, sidesInfo: null, seen: null, areas, open: null, ring: 0, magnets: null, shop: '', provinceName: 'ขอนแก่น', streets: null, ...ctx, ...more});
const card = (ctx, more = {}) => { const all = full(ctx, more); return `${reachCard(all)}${peopleCard(all)}`; };
const GRID = {kind: 1, parts: [70, 20, 5, 3, 2], blocks: 34, loop: 420, square: 93, ways: 39, km: 21}, LANES = {kind: 5, parts: [5, 5, 10, 15, 65], blocks: 0, loop: 0, square: 0, ways: 2, km: 14};
const river = {kind: 1, name: 3, path: [[-4000, -500], [4000, -500]]};

test('an estimate is printed with three figures at most, and a handful of people as none', () => {
  assert.deepEqual([0, 4, 12, 847, 8133, 50876, 104731, 1234567].map(people), ['0', '0', '10', '850', '8,130', '50,900', '105,000', '1,230,000']);
  assert.equal(people(NaN), '');
});

test('the sides come first and in shares; how many people that is follows, out of how many who live around, as an estimate', () => {
  const ctx = read({live: () => 400, into: north}), first = plain(reachCard(full(ctx))), html = peopleCard(full(ctx)), text = plain(html);
  assert.match(first, /^ถนนพาคนเข้ามาจากฝั่งไหนได้บ้าง ประมาณการ/);
  assert.match(text, new RegExp(`\\d+% ของคนในวงรัศมี 3 กม\\. ขับมาถึงได้ใน 3 กม\\. ราว ${people(ctx.site.got)} คน ?จาก ${people(ctx.site.all)} ประมาณการ`));
  assert.match(text, /ไม่ใช่จำนวนผู้มาเยือน/);
  assert.doesNotMatch(first + text, /ลูกค้า|คะแนน|เกรด|undefined|NaN|null/);
  assert.match(html, /3\u00a0กม\./, 'a distance and its unit stay on one line');
});

test('what the streets around are is said before anything about people: a grid is an opportunity, one way in an obstacle', () => {
  const ctx = read({live: () => 400, into: north}), of = streets => signals({...ctx, streets});
  assert.deepEqual([of(GRID).opportunity[0].id, of(LANES).obstacle[0].id], ['pattern', 'pattern']);
  assert.match(plain(of(GRID).opportunity[0].html), /เป็นตาราง มีถนนทะลุออกนอกย่านราว 39 เส้น/);
  assert.match(plain(of(LANES).obstacle[0].html), new RegExp(`${LANES.parts[3] + LANES.parts[4]}% ของถนนรอบทำเลเป็นซอยตันหรืออยู่หลังทางเข้าเดียว`));
  const large = parts => plain(of({...GRID, kind: 2, parts}).opportunity[0].html);
  assert.deepEqual([large([20, 45, 10, 25, 0]), large([10, 20, 45, 25, 0]), large([50, 10, 10, 30, 0])].map(t => t.replace('ถนนรอบทำเลทะลุถึงกัน มีคนผ่านทางได้ ', '')), ['แต่เลยแล้วมักต้องวนเกิน 1 กม.', 'แต่เลยแล้วมักต้องวนเกิน 2 กม.', 'แต่มีบล็อกเล็กไม่กี่บล็อก']);
  assert.equal(signals({...read({live: () => 1}), streets: GRID}).opportunity.length, 1, 'where hardly anyone lives the streets still speak');
});

test('open and shut are read beside what a perfect grid gives, not beside a full circle', () => {
  assert.ok(LIMITS.openSide <= 0.605, 'a perfect grid gives 60.5% on four of its six sides');
  assert.ok(LIMITS.shutSide < LIMITS.openSide);
  assert.match(plain(card(read({live: () => 400, into: north}))), /เปิด คือตั้งแต่ 60% ใกล้เคียงกับที่ถนนตารางสมบูรณ์ให้ ต้องอ้อม คือไม่เกิน 40%/);
});

test('where few live around, the figure stands without a share and without opportunities or obstacles', () => {
  const ctx = read({live: () => 1, into: north}), text = plain(card(ctx));
  assert.ok(ctx.site.all < 1000);
  assert.doesNotMatch(plain(peopleCard(full(ctx))), /%/);
  assert.doesNotMatch(text, /โอกาส|อุปสรรค/);
  assert.match(text, /ขับมาถึงได้ใน 3 กม\. ราว [\d,]+ คน ?จาก \d+/);
});

test('a side that is cut off is an obstacle with its number and what lies between; an open side is an opportunity', () => {
  const ctx = read({live: () => 400, into: north, lines: [river]}), lines = signals({...ctx, areas}), [cut] = lines.obstacle.filter(x => x.id.startsWith('cut-'));
  assert.match(plain(cut.html), /ต้องอ้อม มีแม่น้ำชีคั่น มาถึงได้ \d+% ของคนฝั่งนั้น/);
  assert.equal(cut.side, Number(cut.id.slice(4)));
  assert.match(plain(lines.opportunity.find(x => x.id === 'side').html), /^เปิด.* คนฝั่งนั้นตั้งแต่ 60% ขับมาถึงได้ใน 3 กม\./);
  assert.match(plain(card(ctx)), /ไม่ใช่ข้อพิสูจน์ว่าเป็นสาเหตุ/);
  assert.ok(lines.obstacle.length <= 4 && lines.opportunity.length <= 3 && lines.check.length <= 3);
});

test('a place beside others: easier, harder or neither, and never when one side of the road is read alone', () => {
  const ctx = read({live: () => 400, into: north}), own = Math.round((100 * ctx.site.got) / ctx.site.all), ids = (peers, more = {}) => { const s = signals({...ctx, ...more, peers}); return [s.opportunity, s.obstacle].map(l => l.some(x => x.id === 'peers')); };
  assert.deepEqual(ids({n: 100, middle: own - 20, rank: 90}), [true, false]);
  assert.deepEqual(ids({n: 100, middle: own + 20, rank: 5}), [false, true]);
  assert.deepEqual(ids({n: 100, middle: own - LIMITS.apart + 1, rank: 60}), [false, false]);
  assert.deepEqual(ids({n: 100, middle: own - 20, rank: 90}, {site: {...ctx.site, side: 'a'}}), [false, false]);
  assert.match(plain(card(ctx, {peers: {n: 100, middle: 30, rank: 90}})), /ทำเลอื่นในขอนแก่น ?ที่มีคนรอบข้างพอ ๆ กัน 100 ช่อง ได้ราว 30%/);
});

test('one road that all have to use is an obstacle, the road in front is not one of them, and three roads are an opportunity', () => {
  const three = [...names.slice(0, 3), ['ถนนมะลิวัลย์', 'Maliwan Road'], ['ถนนประชาสโมสร', '']], ids = roads => { const ctx = read({live: () => 400, roads, names: three}), s = signals(ctx); return [s.obstacle.some(x => x.id === 'one-road'), s.opportunity.some(x => x.id === 'roads')]; };
  assert.deepEqual(ids([{name: 1, from: 2, share: 95}]), [false, false], 'all live along the road in front');
  assert.deepEqual(ids([{name: 2, from: 1, share: 50}, {name: 2, from: 5, share: 45}]), [true, false], 'another road that all have to use first, from both directions');
  assert.deepEqual(ids([{name: 2, from: 1, share: 45}, {name: 3, from: 5, share: 30}, {name: 4, from: 6, share: 15}]), [false, true]);
  assert.deepEqual(ids([{name: 2, from: 1, share: 45}, {name: 3, from: 5, share: 30}, {name: 4, from: 6, share: 5}]), [false, false], 'a road that few use is not a third');
  assert.deepEqual(byRoad(read({}).site.roads).map(r => [r.name[0], r.share, r.from.length]), [['ถนนมิตรภาพ', 80, 2], ['ถนนศรีจันทร์', 15, 1]]);
  assert.match(plain(card(read({live: () => 400}))), /ถนนมิตรภาพ ถนนหน้าทำเลเอง จากทิศตะวันออกเฉียงเหนือ 60% · จากทิศตะวันตก 20% 80%/);
});

test('a divided road: both sides are given, the chosen one is pressed, and the other is said when it brings more', () => {
  const options = {live: () => 400, bearing: 0, into: (c, side) => (side === 'a' ? [0, 1].includes(c.side) || c.side < 0 : true)}, both = read(options), a = read(options, {side: 'a'});
  assert.equal((card(both).match(/data-action="bank"/g) || []).length, 2);
  assert.match(plain(card(both)), /ถนนมิตรภาพ ?มีเกาะกลาง อยู่ฝั่งไหนเข้าง่ายกว่า .* หน้านี้อ่านรวมสองฝั่ง/);
  assert.match(card(a), /data-action="bank" data-id="a" aria-pressed="true"/);
  assert.ok(signals(a).obstacle.some(x => x.id === 'bank'));
  assert.doesNotMatch(card(read({live: () => 400})), /data-action="bank"/);
});

test('leaving the place reads the other direction: no road of arrival, no similar places', () => {
  const ctx = read({live: () => 400, into: north, out: () => true}, {out: true}), text = plain(card(ctx, {peers: {n: 100, middle: 30, rank: 90}}));
  assert.match(text, /^ขับออกไปฝั่งไหนได้บ้าง/);
  assert.match(text, /อยู่ในระยะขับ 3 กม\. จากที่นี่/);
  assert.doesNotMatch(text, /เข้ามาทางถนนไหน|ทำเลอื่นใน/);
});

test('a side takes the name of a neighbourhood, else of a subdistrict no other side has, else its direction', () => {
  const s = scene({names, unit: c => ([2, 3].includes(c.side) ? 'KKN/S/400102' : 'KKN/S/400101')}), site = readSite(s, {cell: s.cell}), hoods = {sides: [null, {th: 'ศรีจันทร์', en: ''}, null, null, null, null]};
  assert.deepEqual(namedSides(site, {areas, names: hoods}).map(x => plain(x.html)), ['ทิศเหนือ', 'ศรีจันทร์', 'บ้านเป็ด', 'ทิศใต้', 'ทิศตะวันตกเฉียงใต้', 'ทิศตะวันตกเฉียงเหนือ']);
  assert.deepEqual(namedSides(site, {areas, names: hoods}).map(x => x.hasName), [false, true, true, false, false, false]);
});

test('places and shops round a place are records of a register out of those in the circle, and a missing shop is not said to be none', () => {
  const found = {school: {all: 30, got: 12, weight: 20000, weightGot: 9000, sides: Array.from({length: 6}, () => ({all: 5, got: 2}))}, pharmacy: {all: 0, got: 0, weight: 0, weightGot: 0, sides: []}};
  const magnets = {found, has: id => ['pharmacy'].includes(id), nameOf: id => ({school: 'โรงเรียน', pharmacy: 'ร้านยา'})[id], unitOf: () => 'แห่ง', dayOf: () => '31 ต.ค. 2569'}, text = plain(card(read({live: () => 400, into: north}), {magnets, shop: 'pharmacy', open: 0}));
  assert.match(text, /โรงเรียน นักเรียน 9,000 จาก 20,000 12 จาก 30 แห่ง/);
  assert.match(text, /ยังไม่พบร้านยาในทะเบียนในพื้นที่นี้ ไม่ได้แปลว่าไม่มี/);
  assert.match(text, /โรงเรียน 2\/5/, 'the open side lists what is there');
  // a register drawn on one sheet of a map says so beyond its edge, and gives no people per shop there
  const some = {...found, pharmacy: {all: 9, got: 4, weight: 0, weightGot: 0, sides: []}}, at = edgeOf => plain(card(read({live: () => 400, into: north}), {magnets: {...magnets, found: some, edgeOf}, shop: 'pharmacy', open: 0}));
  assert.match(at(() => ''), /เท่ากับคนราว/);
  assert.match(at(() => 'แผนที่ไปไม่ถึง'), /จาก 9 ในวง 3 กม\.ร?[^]*แผนที่ไปไม่ถึง/); assert.doesNotMatch(at(() => 'แผนที่ไปไม่ถึง'), /เท่ากับคนราว/);
  assert.ok(THAI.test(text));
});

test('a place entered from a side street beside a divided road reads the street, and says so', () => {
  const text = plain(card(read({live: () => 400, bearing: 0, own: false})));
  assert.match(text, /หน้านี้อ่านจาก.* ถ้าร้านติดถนนมิตรภาพ ?ให้กดฝั่งที่ร้านอยู่/);
  assert.doesNotMatch(text, /หน้านี้อ่านรวมสองฝั่ง/);
});

test('Thai that goes on after a number is set off by a space, whatever tag closes in between', () => {
  const found = {sides: [{th: 'สวนพลู–สาทร 3', en: ''}, null, null, null, null, null]}, ctx = read({live: () => 400, into: c => c.side !== 0, lines: [{...river, path: [[-4000, 500], [4000, 500]]}]}), html = card({...ctx, sides: namedSides(ctx.site, {areas, names: found})});
  assert.match(html, /ฝั่งสวนพลู–สาทร 3 ต้องอ้อม/);
  assert.doesNotMatch(html, /\d(?:<\/[^>]+>)*[ก-ฮเ-ไ]/);
});
