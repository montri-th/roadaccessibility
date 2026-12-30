/** One place: the roads that pass its cell, the streets of the wider cell, its side of a divided road, the nearest road when it has none, and what is said when a value is missing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {plain} from './helpers.js';
import {BLANK, CELL, LANE, lib, stub} from './release-stub.js';
import {canEnter, cellAt, cellsAround, centreOf, nearestRoad, provincesOf, readPlace} from '../js/place.js';
import {circleCard, frontageName, placeSentence, roadCard, rose} from '../js/site-card.js';
import {splitOf} from '../js/cells.js';
import {between, day, dayShort, towards} from '../js/format.js';

/** The two parts of the page about the roads of a place: its card, and the circles in their fold. */
const siteCard = (place, more) => (place.state === 'outside' ? roadCard(place) : roadCard(place) + circleCard(place, more));
const read = (cell, change, point) => readPlace({cell, point}, stub(change));
const words = (cell, change, more, point) => plain(siteCard(read(cell, change, point), more));
/** The three answers alone, without the sections below them. */
const answers = (cell, change) => { const place = read(cell, change); return plain(roadCard(place) + circleCard(place).split('</ol>')[0]); };

test('the first answer names every kind of road that passes the cell, and never puts the place on the main road', () => {
  const p = read(CELL);
  assert.deepEqual([p.state, p.province, p.link, p.near], ['road', 'BKK', 'ROADOBS:TEST:1', null]);
  assert.equal(frontageName(p.front), 'ถนนสายหลักแบบทางคู่');
  const text = words(CELL);
  assert.match(text, /^มีถนนแบบไหนผ่าน ตามแหล่ง ในช่องกว้างราว 143 ม\. รอบจุดนี้มีทั้ง ถนนสายหลักแบบทางคู่ และซอยหรือถนนย่อยที่ทะลุได้ ถ้าทำเลติดถนนสายหลักนี้ /);
  assert.match(text, /แต่จุดที่เลือกอาจอยู่ในซอยข้าง ๆ/);
  assert.match(text, /มากกว่าหนึ่งทาง ถนนในช่องนี้ไปต่อได้ .*5 จุด/);
  assert.match(text, /วงรัศมี 1, 3, 5 กม\. ไปถึงได้กี่ส่วน ประมาณการ ราว 24% ของวง 3 กม\. .*ค่าของช่องกว้างราว 380 ม\. ที่ทำเลอยู่/);
  assert.match(text, /ทางแยกในย่าน สี่แยกขึ้นไป 4 แห่ง 39 แห่ง/);
  for (const cell of [CELL, LANE, BLANK]) assert.doesNotMatch(words(cell), /อยู่บนถนน|(?<!ถ้าทำเล)ติดถนนสายหลัก/);
});

test('one kind of road is said plainly; three are listed with the main one first', () => {
  assert.match(words(LANE), /รอบจุดนี้มี ซอยตันหรือกลุ่มถนนทางเข้าเดียว /);
  assert.match(words(CELL, {ten: {mask: 2 | 16 | 32}}), /รอบจุดนี้มีทั้ง ถนนสายหลักแบบทางคู่ ซอยหรือถนนย่อยที่ทะลุได้ และซอยตันหรือกลุ่มถนนทางเข้าเดียว/);
  assert.equal(frontageName(read(CELL, {ten: {type: 2 | 16}}).front), 'ถนนสายหลักเดินรถทางเดียว', 'no traffic the other way: not called divided');
});

test('a lane with one way out: its depth, how far in, and the length behind the one entrance, all marked as estimates', () => {
  const text = words(LANE);
  assert.match(text, /ถนนในช่องนี้ลึกจากถนนสายหลัก ราว 420 ม\. ตามแนวถนน ประมาณการ/);
  assert.match(text, /จุดที่เลือกอาจลึกกว่านี้/);
  assert.match(text, /ออกได้กี่ทาง ประมาณการ ทางเดียว ลึกเข้ามา ราว 180 ม\. .*ยาวรวม ราว 2\.4 กม\./);
  assert.match(text, /ไกลกว่า 30 กม\./, 'a cap says it is a cap');
});

test('a cell with a through road and a dead end: more than one way out, except in the dead end', () => {
  assert.match(answers(CELL, {ten: {mask: 2 | 32}}), /มากกว่าหนึ่งทาง ยกเว้นในซอยตัน .*ถ้าทำเลอยู่ในซอยนั้นจะออกได้ทางเดียว/);
  assert.doesNotMatch(answers(CELL), /ยกเว้น/);
});

test('the grid of 64% stands beside every circle, and the least and the most reached sides are named', () => {
  const html = siteCard(read(CELL)), text = plain(html);
  assert.equal((html.match(/class="ref" style="left:64%"/g) || []).length, 3);
  assert.match(text, /ถนนที่ตัดเป็นตารางสมบูรณ์ ได้ราว 64%/);
  assert.match(text, /ด้านที่ไปถึงได้น้อยที่สุด ทิศใต้ 0% .*ด้านที่ไปถึงได้มากที่สุด ทิศตะวันตกเฉียงเหนือ 49%/, 'a measured zero is a zero');
});

test('a direction with too few roads is an empty outline and a dash, never a petal of zero', () => {
  const html = rose([32, null, 8, 0, 9, 49]);
  assert.equal((html.match(/class="petal-none"/g) || []).length, 1);
  assert.match(html, /aria-label="ทิศตะวันออกเฉียงเหนือ ถนนน้อยเกินกว่าจะอ่าน"/);
  assert.equal((html.match(/role="button" tabindex="0" data-action="sector"/g) || []).length, 6);
  const radius = v => Number(new RegExp(`A([\\d.]+) `).exec(rose([v, null, null, null, null, null]).split('class="petal"')[1])[1]);
  assert.ok(Math.abs(radius(64) / radius(16) - 2) < 0.01, 'the area, not the length, follows the share');
});

test('states of the circles are sentences: not connected, too few roads, no starting point; no 0% and no bar', () => {
  for (const [state, words3] of [[3, /แหล่งข้อมูลไม่มีเส้นทางให้ขับมาถึงที่นี่/], [2, /มีน้อยเกินกว่าจะอ่านเป็นสัดส่วน/], [4, /ไม่มีจุดให้เริ่มนับ/], [1, /ยังไม่ได้คำนวณ/]]) {
    const change = {nine: {state: state << 1, reach1: 255, reach3: state === 3 ? 0 : 255, reach5: 255}}, html = siteCard(read(CELL, change));
    assert.match(plain(html), words3);
    assert.doesNotMatch(html, /class="petal"/);
    assert.doesNotMatch(answers(CELL, change), /\b0%/);
  }
  assert.match(words(CELL, {nine: {state: 2 << 1, reach1: 255, reach3: 255, reach5: 22}}), /วง 5 กม\. 22%/, 'the wider circle keeps its own value');
});

test('two sides: named by the way they receive traffic, only where the divided road passes, never as a count', () => {
  const north = towards(centreOf(lib, CELL), 40, 10), south = towards(centreOf(lib, CELL), 40, 190);
  assert.equal(read(CELL, {}, north).side, 'a', 'road to the east (100°), a point to its north: the left side');
  assert.equal(read(CELL, {}, south).side, 'b');
  assert.equal(read(CELL).side, null, 'without an exact point no side is claimed');
  const text = words(CELL, {}, {}, north);
  assert.match(text, /ฝั่ง A · จุดที่เลือกอยู่ฝั่งนี้ รับรถที่มุ่งไปทางทิศตะวันออก .*23% .*ราว 4\.7 กม\./);
  assert.match(text, /ฝั่ง B รับรถที่มุ่งไปทางทิศตะวันตก .*เกิน 5 กม\. หรือไม่พบทาง/);
  assert.match(text, /ไม่ใช่จำนวนรถ/);
  assert.doesNotMatch(words(LANE), /ฝั่ง A/);
});

test('two sides: the small and the wide cell may write one road from opposite ends; the side follows the traffic', () => {
  const centre = centreOf(lib, CELL), east = towards(centre, 40, 90), same = read(CELL, {axis: {bearing: 178}, sides: {bearing: 172}}, east), turned = read(CELL, {axis: {bearing: 178}, sides: {bearing: 2}}, east);
  assert.equal(same.side, 'a', 'facing south, a point to the east is on the left');
  assert.equal(turned.side, 'b', 'the wide cell calls the same side B: it faces north');
  assert.equal(same.sides[same.side].towards, 172);
  assert.equal(turned.sides[turned.side].towards, 182, 'both say: vehicles heading south');
});

test('two sides with the other carriageway in the next cell: the directions alone, no share and no “over 5 km”', () => {
  const north = towards(centreOf(lib, CELL), 40, 10), text = words(CELL, {sides: null}, {}, north).split('สองฝั่งของถนนสายหลัก')[1].split('ย่านถนนรอบทำเล')[0];
  assert.match(text, /ฝั่ง A · จุดที่เลือกอยู่ฝั่งนี้ รับรถที่มุ่งไปทางทิศตะวันออก ฝั่ง B รับรถที่มุ่งไปทางทิศตะวันตก ถนนอีกฝั่งอยู่ในช่องข้างเคียง/);
  assert.doesNotMatch(text, /%|เกิน 5 กม\./);
  assert.equal(read(CELL, {sides: null, ten: {type: 2 | 16}}, north).sides, null, 'a one-way road has no other side to name');
});

test('no road that can be entered: the nearest one answers, to 10 m, and every value says whose it is', () => {
  const p = read(BLANK);
  assert.equal(p.state, 'none');
  assert.equal(p.near.cell, LANE);
  assert.equal(p.near.metres, Math.round(between(centreOf(lib, BLANK), centreOf(lib, LANE)).metres / 10) * 10);
  assert.deepEqual([p.from, p.read.streets.reach3], [centreOf(lib, LANE), 24], 'the circles stand round that road');
  const text = answers(BLANK);
  assert.match(text, /รอบจุดนี้ ไม่มีถนนในแหล่งข้อมูล แหล่งข้อมูลอาจยังไม่ได้วาดถนนที่มีอยู่จริง ถนนที่ใกล้ที่สุดห่างราว 660 ม\. ซอยตันหรือกลุ่มถนนทางเข้าเดียว อยู่ทางทิศ/);
  assert.match(text, /เป็นค่าของถนนนั้น ไม่ใช่ของจุดที่เลือก/);
  assert.match(text, /ออกได้กี่ทาง ของถนนที่ใกล้ที่สุด ประมาณการ ทางเดียว/);
  assert.match(text, /ไปถึงได้กี่ส่วน ของถนนที่ใกล้ที่สุด ประมาณการ ราว 24% ของวง 3 กม\. .*ขับรถมาถึงถนนนั้นได้/);
  assert.doesNotMatch(words(CELL), /ของถนนที่ใกล้ที่สุด/);
});

test('only an expressway or only a service way in the cell is not a road to enter: the nearest road answers too', () => {
  const closed = read(CELL, {ten: {type: 1, mask: 1, top: 0, depth_main: 65535, exit_depth: 65535}}), service = read(CELL, {ten: {type: 7, mask: 64, top: 6}});
  assert.deepEqual([closed.state, service.state, closed.near.cell, service.near.cell], ['closed', 'service', LANE, LANE]);
  assert.match(plain(siteCard(closed)), /รอบจุดนี้มี ทางควบคุมการเข้าออก ทางเชื่อม สะพาน หรืออุโมงค์ .*เปิดหน้าร้านติดถนนช่วงนี้ไม่ได้ ถนนที่ใกล้ที่สุดห่างราว 1[34]0 ม\./);
  assert.match(plain(siteCard(service)), /รอบจุดนี้มี ทางบริการ ทางส่วนบุคคล หรือทางลูกรัง .*ถนนที่ใกล้ที่สุดห่างราว 1[34]0 ม\./);
  assert.equal(read(BLANK, {lane: {type: 7, mask: 64, top: 6}}).near.cell, CELL, 'a service way is not the nearest road');
  assert.deepEqual([1, 2, 6, 7].map(frontage => canEnter({frontage})), [false, true, true, false]);
  assert.equal(canEnter(null), false);
});

test('the search goes on to ring ⌈1.16 k⌉ + 1 after a hit, since a corner lies farther than the side of the next ring', () => {
  const start = CELL, from = centreOf(lib, start), far = c => between(from, centreOf(lib, c)).metres, byDistance = k => lib.gridRing(start, k).sort((a, b) => far(a) - far(b));
  const corner = byDistance(7).at(-1), side = byDistance(8)[0], files = list => [{find10: id => list.findIndex(c => String(splitOf(c)) === String(id)), read10: () => ({frontage: 5}), find9: () => -1}];
  assert.ok(far(side) < far(corner));
  assert.equal(nearestRoad(start, from, {h3: lib, files: files([corner, side])}).cell, side);
  assert.equal(nearestRoad(start, from, {h3: lib, files: files([byDistance(14)[0]])}).cell, byDistance(14)[0]);
  assert.equal(nearestRoad(start, from, {h3: lib, files: files([byDistance(15)[0]])}), null, 'fourteen rings, no farther');
});

test('no road within the search: whole kilometres of the index, no way out, no circle, never a zero', () => {
  const p = {...read(BLANK), near: null, streets: null, read: {front: null, streets: null}}, text = plain(siteCard({...p, far: {any: {km: 3, capped: false}, main: {km: 254, capped: true}}}));
  assert.match(text, /ถนนที่ใกล้ที่สุดอยู่ห่าง ราว 3 กม\. ถนนสายหลักที่ใกล้ที่สุดอยู่ห่าง 254 กม\. ขึ้นไป วัดเป็นเส้นตรง .*ประมาณการ/);
  assert.match(text, /ยังบอกไม่ได้ .*ไม่มีค่า/);
  assert.doesNotMatch(text, /\b0(%| ม\.| กม\.)/);
});

test('outside the country there is no answer and no file to ask for; the search for a road can ask the next province', () => {
  const sea = cellAt(lib, [95, 10]);
  assert.equal(readPlace({cell: sea}, stub()).state, 'outside');
  assert.deepEqual(provincesOf(sea, stub()), []);
  assert.deepEqual(provincesOf(CELL, stub()), ['BKK']);
  assert.match(plain(siteCard({state: 'outside'})), /นอกประเทศไทย/);
  const far = lib.gridRing(lib.cellToParent(CELL, 8), 3)[0], index = {find: id => (String(id) === String(splitOf(far)) ? 1 : 0), read: row => ({province: row ? 'NBI' : 'BKK'})};
  assert.deepEqual([provincesOf(CELL, {h3: lib, index}), provincesOf(CELL, {h3: lib, index}, 3)], [['BKK'], ['BKK', 'NBI']]);
});

test('the cells around: the place first, then each ring clockwise from north', () => {
  const list = cellsAround(CELL, stub());
  assert.equal(list.length, 19);
  assert.deepEqual([list[0].cell, list[0].ring, list[1].ring, list[7].ring], [CELL, 0, 1, 2]);
  assert.ok(list.slice(1, 7).every((c, i, a) => !i || c.bearing > a[i - 1].bearing));
  assert.equal(list.find(c => c.cell === LANE).front.single, true);
});

test('one sentence says the three answers; with the streets known they open it, and the circle is left to the card', () => {
  assert.equal(placeSentence(read(LANE), 'ถนนรอบทำเลนี้เป็นตาราง'), 'ถนนรอบทำเลนี้เป็นตาราง · รอบจุดนี้มีซอยตันหรือกลุ่มถนนทางเข้าเดียว · ออกได้ทางเดียว (ประมาณการ)');
  assert.equal(placeSentence(read(LANE)), 'รอบจุดนี้มีซอยตันหรือกลุ่มถนนทางเข้าเดียว · ออกได้ทางเดียว · ไปถึงได้ราว 24% ของวง 3 กม. (ประมาณการ)');
  assert.equal(placeSentence(read(CELL, {nine: {state: 3 << 1, reach3: 0}})), 'รอบจุดนี้มีถนนสายหลักแบบทางคู่ และอีก 1 แบบ · ออกได้มากกว่าหนึ่งทาง (ประมาณการ)', 'no share where there is none');
  assert.equal(placeSentence(read(BLANK)), 'รอบจุดนี้ไม่มีถนนในแหล่งข้อมูล · ถนนที่ใกล้ที่สุดห่างราว 660 ม. · ออกได้ทางเดียว · ไปถึงได้ราว 24% ของวง 3 กม. (ประมาณการ)');
});

test('the moment of the source is printed in Thai time, a plain date as it stands', () => {
  assert.equal(day('2026-12-24T21:21:14Z'), '25 ธันวาคม 2569 เวลา 04:21 น.');
  assert.equal(day('2026-12-24'), '24 ธ.ค. 2569');
  assert.deepEqual([day(''), day(null)], ['', '']);
  assert.deepEqual([dayShort('2026-12-24T21:21:14Z'), dayShort('2026-12-24'), dayShort('')], ['25 ธ.ค. 2569', '24 ธ.ค. 2569', '']);
});
