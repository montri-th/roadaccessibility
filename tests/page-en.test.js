/** The page in English: everything built from data is complete, starts as a sentence does, and carries no Thai but names that say so. */
import './english.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {plain, THAI} from './helpers.js';
import {totals as roadsOf, BLANK, CELL, LANE, lib, stub} from './release-stub.js';
import {streetsOf} from './streets-stub.js';

const {createAreas} = await import('../js/areas.js'), {areaPanel, areaSentence, areaTable, cityTable, insidePeople, limitsText, nearTable, noDataHtml, peopleFinding, peopleTable, spotLists} = await import('../js/panel.js'), {circleCard, placeSentence, roadCard} = await import('../js/site-card.js');
const {readPlace, cellsAround, centreOf} = await import('../js/place.js'), {legendHtml} = await import('../js/legend.js'), {day, towards} = await import('../js/format.js'), {SETS, trendHtml} = await import('../js/trend-view.js');
const {CLASS_KINDS, FRONTAGE_KINDS, PATTERNS} = await import('../js/kinds.js'), {scene} = await import('./people-stub.js'), {between, linesNear, readSite} = await import('../js/catchment.js'), {namedSides, peopleCard, reachCard} = await import('../js/drive-in.js');
const {axisWords, cityChips, placeStreets, roundWords, throughWords} = await import('../js/streets.js');

const feature = (id, name, nameEn, code) => ({type: 'Feature', properties: {id, name, nameEn, code, bbox: [100, 13, 101, 14], label: [100.5, 13.5]}, geometry: null});
const areas = createAreas({features: [feature('BKK', 'กรุงเทพมหานคร', 'Bangkok', '10'), feature('CMI', 'เชียงใหม่', 'Chiang Mai', '50'), feature('KBI', 'กระบี่', 'Krabi', '81')]});
areas.addFrame('KBI', {districts: {features: [feature('8101', 'เมืองกระบี่', 'Mueang Krabi'), feature('8102', 'เขาพนม', '')]}, areas: {features: [feature('810101', 'ปากน้ำ', 'Pak Nam')]}});
const ROSE = [90, 40, 10, 5, 5, 5, 10, 30, 60, 95, 45, 10, 5, 5, 5, 10, 25, 70], city = (id, kind, name, en, mix, more = {}) => ({id, kind, name, full: `เทศบาลเมือง${name}`, en, at: [100.5, 13.5], box: [100, 13, 101, 14], streets: streetsOf(mix), blocks: 900, loop: 500, square: 80, rose: ROSE, ...more});
const CITIES = [city('CMI/M/03500102', 'city', 'เชียงใหม่', 'Chiang Mai', {grid: 63, blocks: 18, mixed: 11, gated: 8}), city('KBI/M/04810102', 'town', 'กระบี่', 'Krabi', {grid: 20, blocks: 15, mixed: 25, deadends: 10, gated: 30}), city('KBI/M/04810202', 'town', 'ลันตา', '', {few: 80, gated: 20}, {square: null, loop: 0}), city('BKK', 'capital', '', '', {grid: 8, blocks: 7, mixed: 13, deadends: 16, gated: 54, few: 2}), city('BKK/D/1001', 'khet', '', '', {grid: 90, blocks: 10})];
areas.addCities(CITIES);
const peopleShare = (m, all, got, share) => ({n: m, m, all3: [all / 2, all, all * 2], in3: [got / 2, got, got * 2], share, near: 60, out: 30});
/** The people of an area: a place cut off to the south, on a divided road, with a river named in Thai only. */
const CROWD = {TH: peopleShare(90000, 4100, 1300, [18, 33, 50]), BKK: peopleShare(14000, 105000, 23300, [16, 24, 34]), KBI: peopleShare(900, 3000, 900, [12, 28, 45]), 'KBI/D/8101': peopleShare(400, 6000, 2400, [20, 41, 55]), 'KBI/D/8102': peopleShare(200, 1800, 500, [10, 26, 40]), 'KBI/S/810101': {n: 3, m: 0}};
const STREETS = {TH: streetsOf({grid: 160, blocks: 150, mixed: 120, deadends: 20, gated: 90, few: 460}), BKK: CITIES[3].streets, KBI: streetsOf({grid: 15, blocks: 10, mixed: 20, gated: 5, few: 60}), 'KBI/D/8101': streetsOf({grid: 55, blocks: 10, mixed: 20, gated: 15}), 'KBI/D/8102': streetsOf({deadends: 30, gated: 60, mixed: 10}), 'KBI/S/810101': streetsOf({grid: 30, blocks: 25, gated: 45})};
const ROADS = {TH: roadsOf({road: 1000, reach: [34, 44, 54, 1050]}), BKK: roadsOf(), KBI: roadsOf(), 'KBI/D/8101': roadsOf(), 'KBI/D/8102': roadsOf({road: 30}), 'KBI/S/810101': roadsOf({road: 0, ft: [], f: [], reach: null})};
const asOf = '2026-12-24T21:21:14Z', spot = {cell: '8964a4b1147ffff', at: 'KBI/D/8102', all3: 9000, in3: 3000, road: ['ถนนอุตรกิจ', '']}, spots = {at: 'KBI', apart: 2, limit: 12, top: [spot, {...spot, road: ['', '']}], hollow: [spot]};
const examples = [{code: 'grid', cell: '8964a4b1147ffff', at: 'KBI/D/8102', note: '34 small blocks in one area'}];
const ctx = (at, more = {}) => ({at, areas, entry: a => ROADS[a] || null, totals: a => (CROWD[a] || STREETS[a] ? {...CROWD[a], streets: STREETS[a] || null} : null), cities: CITIES, cityGroup: 'first', allCities: false, examples: null, spots: null, measure: 'type', only: '', list: '', none: false, folds: {}, release: {release: '0.1.0', asOf}, accessHead: {release: '0.2.0', asOf: {people: '2026-11'}}, day: day(asOf), monthOf: () => 'November 2026', ...more});
const panel = (at, more) => areaPanel(ctx(at, more));
/** Without the names marked as Thai (they have no English in the family's files). */
const own = html => html.replace(/<span lang="th" translate="no">[^<]*<\/span>/g, 'X');
const north = towards(centreOf(lib, CELL), 40, 10), place = (cell, change, point) => readPlace({cell, point}, stub(change)), siteCard = (x, more) => (x.state === 'outside' ? roadCard(x) : roadCard(x) + circleCard(x, more));
const STREET = {kind: 1, parts: [70, 20, 5, 3, 2], blocks: 34, loop: 420, square: 93, ways: 39, km: 21, own: true};
const views = {
  'no data': noDataHtml(), country: panel('TH'), 'country, a pattern': panel('TH', {only: 'gated', cityGroup: 'town'}), 'country, no cities': panel('TH', {cities: CITIES.slice(1, 3)}), province: panel('KBI', {only: 'grid', list: 'R3', examples, spots, folds: {frontage: true, people: true}}), frontage: panel('KBI', {only: 'F6'}), district: panel('KBI/D/8102'), 'no road': panel('KBI/S/810101'), 'no totals': panel('KBI/D/9999'), loading: panel('KBI/D/9999', {loading: true}),
  ...Object.fromEntries(CITIES.map(c => [`city ${c.id}`, panel(c.id)])),
  'main road': siteCard(place(CELL, {}, north), {compare: [{name: 'Krabi', value: 30, n: 100}]}), lane: siteCard(place(LANE)), nearest: siteCard(place(BLANK)), expressway: siteCard(place(CELL, {ten: {type: 1, mask: 1, top: 0}})), service: siteCard(place(CELL, {ten: {type: 7, mask: 64, top: 6}})),
  'two kinds': siteCard(place(CELL, {ten: {mask: 2 | 16 | 32}})), 'one side': siteCard(place(CELL, {sides: null}, north)), 'not connected': siteCard(place(CELL, {nine: {state: 3 << 1, reach1: 0, reach3: 0, reach5: 0}})), few: siteCard(place(CELL, {nine: {state: 2 << 1, reach1: 255, reach3: 255, reach5: 22}})), outside: siteCard({state: 'outside'}),
  'far from any road': siteCard({...place(BLANK), near: null, streets: null, read: {front: null, streets: null}, far: {any: {km: 0, capped: false}, main: {km: 28, capped: false}}}),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(kind => [`streets ${kind}`, placeStreets({...STREET, kind})])), 'streets, divided roads only': placeStreets({...STREET, parts: [0, 0, 0, 0, 0], ways: 0}),
  ...Object.fromEntries([6, 7, 8, 9, 10].flatMap(level => ['type', 'road', 'density'].map(measure => { const l = legendHtml({level, measure, only: 'grid', alone: 'Krabi', chips: true}); return [`key ${level} ${measure}`, l.title + l.body]; }))),
  ...Object.fromEntries(SETS.map(s => [`context ${s.id}`, trendHtml({at: 'KBI', id: s.id, doc: null, asOf: day(asOf)})])),
};
const north6 = c => c.side < 0 || [5, 0, 1].includes(c.side), names = [['', ''], ['ถนนมิตรภาพ', 'Mittraphap Road'], ['ถนนศรีจันทร์', ''], ['แม่น้ำชี', '']];
const found = Object.fromEntries(['school', 'office', 'pharmacy', 'bank'].map(id => [id, {all: 9, got: id === 'bank' ? 0 : 4, weight: 900, weightGot: 400, sides: Array.from({length: 6}, () => ({all: 2, got: 1}))}]));
const magnets = {found, has: () => true, nameOf: id => ({school: 'Schools', office: 'Offices', pharmacy: 'Pharmacies'}[id] || 'Shops'), unitOf: () => 'places', dayOf: () => '31 Oct 2026'};
const placeIn = ({asked = {}, people = 400, streets = STREET, ...more} = {}) => {
  const s = scene({names, live: () => people, into: (c, side) => (side === 'a' ? c.side < 0 || c.side === 0 : north6(c)), bearing: 0, near: people * 300, unit: c => (c.side === 3 ? 'KBI/D/8102' : c.side === 2 ? 'KBI/D/8101' : 'KBI/S/810101'), roads: [{name: 1, from: 1, share: 45}, {name: 2, from: 3, share: 30}, {name: 1, from: 6, share: 20}], lines: [{kind: 1, name: 3, path: [[-4000, -500], [4000, -500]]}, {kind: 3, name: 0, path: [[-4000, -2600], [4000, -2600]]}], ...more});
  const site = readSite(s, {cell: s.cell, ...asked}), all = {site, sides: namedSides(site, {areas}), cuts: between(site, linesNear(s.routes, s.people, site)), peers: {n: 120, middle: 20, rank: 90}, front: {depthMain: 900, single: true}, sidesInfo: {a: {turn: 2400}, b: {turn: null}}, seen: 'a', areas, open: 3, ring: 3, magnets, shop: 'pharmacy', provinceName: 'Krabi', streets};
  return {site, html: reachCard(all) + peopleCard(all)};
};
Object.assign(views, {
  'people: both sides': placeIn().html, 'people: one side': placeIn({asked: {side: 'a'}}).html, 'people: leaving': placeIn({asked: {out: true}}).html, 'people: few': placeIn({people: 1}).html, 'people: no shop': placeIn({asked: {side: 'b'}, roads: [{name: 2, from: 0, share: 92}]}).html,
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(kind => [`people: pattern ${kind}`, placeIn({streets: {...STREET, kind}}).html])),
  ...Object.fromEntries(Object.keys(CROWD).map(at => [`people: ${at}`, peopleFinding(ctx(at), areas.html(at)) + insidePeople(ctx(at))])), 'people: lists': spotLists({areas, spots}, 'Krabi'),
  ...Object.fromEntries([['people', null], ['share', null], ['people', {out: false, cut: true}], ['people', {out: true, cut: false}]].flatMap(([measure, circle], i) => [7, 9].map(level => { const l = legendHtml({level, measure, circle}); return [`key ${measure} ${i} ${level}`, l.title + l.body]; }))),
});
const tables = [peopleTable({...ctx('KBI'), least: 1000}), areaTable(ctx('KBI', {only: 'grid'})), areaTable(ctx('KBI', {only: 'F3'})), areaTable(ctx('TH')), cityTable({cities: CITIES, areas}), nearTable({cells: cellsAround(CELL, stub()).map(c => ({...c, kind: 5})), name: 'Pak Nam'})];

test('no Thai is left in any view but names marked as Thai', () => {
  for (const [name, html] of Object.entries(views)) assert.doesNotMatch(own(html), THAI, name);
  for (const t of tables) assert.doesNotMatch(own(JSON.stringify(t).replaceAll('\\"', '"')), THAI);
  assert.match(panel('KBI/D/8102'), /<span lang="th" translate="no">เขาพนม \(District\)<\/span>/);
  for (const at of ['KBI/D/8102', 'KBI/M/04810202', 'TH']) assert.doesNotMatch(own(areaSentence(ctx(at))), THAI, at);
  for (const c of cityChips(CITIES, {areas})) if (!c.thai) assert.doesNotMatch(c.name + c.title + c.note, THAI, c.id);
  for (const kind of [0, 1, 2, 3, 4, 5, 6]) assert.doesNotMatch(roundWords(kind), THAI);
});

test('the pattern of the streets reads as English: the share, what it makes of passing by, the way a city points', () => {
  assert.match(plain(views.country), /^63% of the streets in the city of Chiang Mai lie in a street grid; in Bangkok, 8%/);
  assert.match(plain(views.country), /Of 3 cities, in 2 most streets lead through, in 0 most are dead-end lanes or lie behind one entrance, and in 1 neither side reaches 60%/);
  assert.match(plain(panel('KBI/D/8101')), /55% of the streets of Mueang Krabi District lie in a street grid/);
  assert.match(plain(panel('KBI/S/810101')), /No pattern makes up half of|45% of the streets/);
  assert.match(plain(throughWords(streetsOf({deadends: 40, gated: 40, grid: 20}, [10, 5, 5, 40, 40]))), /^80% of the streets are dead ends or lie behind one entrance, so people who pass by gather on the few that lead through/);
  assert.match(plain(axisWords(ROSE)), /^\d+% of the streets run along two lines, north–south and east–west$/);
  assert.match(plain(views['streets 1']), /^The streets around form a grid About 39 streets lead on out of it/);
});

test('the sides and the people read as English: the side cut off with what lies between, the road by its name, the figure as an estimate', () => {
  const text = plain(placeIn().html);
  assert.match(text, /^From which sides the roads let people in estimate/);
  assert.match(text, /has a long way round; a river \( ?แม่น้ำชี ?\) lies between/);
  assert.match(text, /By which road they come in estimate Mittraphap Road, the road in front from the north-east 45% · from the west 20% 65%/);
  assert.match(text, /\d+% of the people within 3 km can drive in within 3 km: about [\d,]+ of [\d,]+ estimate/);
  assert.match(text, /It is not a number of visitors/);
  assert.doesNotMatch(text, /customer/i);
});

test('paragraphs, headings, answers and terms start as a sentence does', () => {
  for (const [name, html] of Object.entries(views)) for (const [, tag, inner] of html.matchAll(/<(p|h[1-6]|dt|li|summary)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const text = plain(inner);
    assert.doesNotMatch(text, /^[a-z]/, `${name}: ${text.slice(0, 70)}`);
  }
});

test('the answers about the road in English', () => {
  const text = plain(views['two kinds']);
  assert.match(text, /^What kinds of road pass here\? as in the source In a cell about 143 m wide around this point: Divided main road Through local street Dead-end or single-entrance street /);
  assert.match(text, /If the place opens onto this main road: vehicles enter from one side only/);
  assert.match(text, /More than one, except in the dead end/);
  assert.match(plain(views.nearest), /The nearest road is about 660 m away .* The next two answers are those of that road, not of the chosen point/);
  assert.match(plain(views.nearest), /How many ways out\? of the nearest road estimate One/);
  assert.equal(placeSentence(place(BLANK)), 'No road in the source around this point · the nearest road is about 660 m away · one way out · about 24% of the 3 km circle within reach (estimate)');
  assert.equal(day(asOf), '25 December 2026, 04:21 Thai time');
  assert.equal(plain(areaSentence(ctx('KBI/D/8101'))), '55% of the streets of Mueang Krabi District lie in a street grid');
  assert.match(limitsText({smallLoopM: 1000, largeLoopM: 2000, groupMinM: 500, groupMaxM: 50000, majorityPct: 60, gridMinBlocks: 4, fewJunctions: 3, fewMetres: 3500}), /under 3\.5 km of street around, or fewer than 3 junctions, .* with 60% of the length or more .* up to 1 km .* at least 4 small blocks/);
});

test('no kind and no view is called good or bad', () => {
  const judged = /\b(good|bad|best|worst|better|worse|poor|excellent|ideal|risk|score[sd]?|rank(ed|ing)?)\b/i;
  for (const k of [...PATTERNS, ...FRONTAGE_KINDS, ...CLASS_KINDS]) for (const text of [k.name(), k.short(), k.read(), k.means?.() || '']) assert.doesNotMatch(text, judged);
  for (const [name, html] of Object.entries(views)) assert.doesNotMatch(plain(html), judged, name);
});
