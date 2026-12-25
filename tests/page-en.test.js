/** The page in English: everything built from data is complete, starts as a sentence does, and carries no Thai but names that say so. */
import './english.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {plain, THAI} from './helpers.js';
import {totals, BLANK, CELL, LANE, lib, stub} from './release-stub.js';

const {createAreas} = await import('../js/areas.js'), {areaPanel, areaSentence, limitsText, noDataHtml} = await import('../js/panel.js'), {siteCard, placeSentence} = await import('../js/site-card.js');
const {readPlace, cellsAround, centreOf} = await import('../js/place.js'), {areaTable, nearTable} = await import('../js/tables.js'), {legendHtml} = await import('../js/legend.js'), {day, towards} = await import('../js/format.js'), {SETS, trendHtml} = await import('../js/trend-view.js');
const {CLASS_KINDS, FABRIC_KINDS, FRONTAGE_KINDS} = await import('../js/kinds.js');

const feature = (id, name, nameEn, code) => ({type: 'Feature', properties: {id, name, nameEn, code, bbox: [100, 13, 101, 14]}, geometry: null});
const areas = createAreas({features: [feature('BKK', 'กรุงเทพมหานคร', 'Bangkok', '10'), feature('KBI', 'กระบี่', 'Krabi', '81')]});
areas.addFrame('KBI', {districts: {features: [feature('8101', 'เมืองกระบี่', 'Mueang Krabi'), feature('8102', 'เขาพนม', '')]}, areas: {features: [feature('810101', 'ปากน้ำ', 'Pak Nam')]}});
const DATA = {TH: totals({road: 1000, ft: [90, 20, 170, 120, 40, 150, 20, 390], reach: [34, 44, 54, 1050]}), BKK: totals({reach: [18, 25, 33, 110]}), KBI: totals(), 'KBI/D/8101': totals(), 'KBI/D/8102': totals({road: 30}), 'KBI/S/810101': totals({road: 0, ft: [], f: [], reach: null})};
const entry = at => DATA[at] || null, asOf = '2026-12-24T21:21:14Z';
const panel = (at, more) => areaPanel({at, areas, entry, only: '', list: '', none: false, folds: {}, release: {release: '0.1.0', asOf}, day: day(asOf), ...more});
/** Without the names marked as Thai (they have no English in the family's files). */
const own = html => html.replace(/<span lang="th" translate="no">[^<]*<\/span>/g, 'X');
const north = towards(centreOf(lib, CELL), 40, 10), place = (cell, change, point) => readPlace({cell, point}, stub(change));
const views = {
  'no data': noDataHtml(), country: panel('TH'), province: panel('KBI', {only: 'FT3', list: 'R3', folds: {frontage: true}}), frontage: panel('KBI', {only: 'F6'}), district: panel('KBI/D/8102'), 'no road': panel('KBI/S/810101'), 'no totals': panel('KBI/D/9999'), loading: panel('KBI/D/9999', {loading: true}),
  'main road': siteCard(place(CELL, {}, north), {compare: [{name: 'Krabi', value: 30, n: 100}]}), lane: siteCard(place(LANE)), nearest: siteCard(place(BLANK)), expressway: siteCard(place(CELL, {ten: {type: 1, mask: 1, top: 0}})), service: siteCard(place(CELL, {ten: {type: 7, mask: 64, top: 6}})),
  'two kinds': siteCard(place(CELL, {ten: {mask: 2 | 16 | 32}})), 'one side': siteCard(place(CELL, {sides: null}, north)), 'not connected': siteCard(place(CELL, {nine: {state: 3 << 1, reach1: 0, reach3: 0, reach5: 0}})), few: siteCard(place(CELL, {nine: {state: 2 << 1, reach1: 255, reach3: 255, reach5: 22}})), outside: siteCard({state: 'outside'}),
  'far from any road': siteCard({...place(BLANK), near: null, streets: null, read: {front: null, streets: null}, far: {any: {km: 0, capped: false}, main: {km: 28, capped: false}}}),
  ...Object.fromEntries([6, 7, 8, 9, 10].flatMap(level => ['type', 'density'].map(measure => { const l = legendHtml({level, measure, only: 'FT3', alone: 'Krabi'}); return [`key ${level} ${measure}`, l.title + l.body]; }))),
  ...Object.fromEntries(SETS.map(s => [`context ${s.id}`, trendHtml({at: 'KBI', id: s.id, doc: null, asOf: day(asOf)})])),
};
const tables = [areaTable({at: 'KBI', areas, entry, only: 'FT3'}), areaTable({at: 'TH', areas, entry}), nearTable({cells: cellsAround(CELL, stub()), name: 'Pak Nam'})];

test('no Thai is left in any view but names marked as Thai', () => {
  for (const [name, html] of Object.entries(views)) assert.doesNotMatch(own(html), THAI, name);
  for (const t of tables) assert.doesNotMatch(own(JSON.stringify(t).replaceAll('\\"', '"')), THAI);
  assert.match(panel('KBI/D/8102'), /<span lang="th" translate="no">เขาพนม \(District\)<\/span>/);
  assert.doesNotMatch(own(areaSentence({at: 'KBI/D/8102', areas, entry})), THAI);
});

test('paragraphs, headings, answers and terms start as a sentence does', () => {
  for (const [name, html] of Object.entries(views)) for (const [, tag, inner] of html.matchAll(/<(p|h[1-6]|dt|li|summary)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const text = plain(inner);
    assert.doesNotMatch(text, /^[a-z]/, `${name}: ${text.slice(0, 70)}`);
  }
});

test('the three answers in English', () => {
  const text = plain(views['two kinds']);
  assert.match(text, /^What kinds of road pass here\? as in the source In a cell about 143 m wide around this point: Divided main road Through local street Dead-end or single-entrance street /);
  assert.match(text, /If the place opens onto this main road: vehicles enter from one side only/);
  assert.match(text, /More than one, except in the dead end/);
  assert.match(plain(views.nearest), /The nearest road is about 660 m away .* The next two answers are those of that road, not of the chosen point/);
  assert.match(plain(views.nearest), /How many ways out\? of the nearest road estimate One/);
  assert.equal(placeSentence(place(BLANK)), 'No road in the source around this point · the nearest road is about 660 m away · one way out · about 24% of the 3 km circle within reach (estimate)');
  assert.equal(day(asOf), '25 December 2026, 04:21 Thai time');
  assert.match(areaSentence({at: 'KBI', areas, entry}), /^At half of the places in Krabi, vehicles can drive in from at most 30% of the 3 km circle \(estimate\)$/);
  assert.match(limitsText({p0MaxJunctions: 3, p1MinDeadEndShare: 0.45, p3MaxDeadEndShare: 0.25, p3MinFourWayShare: 0.2, p3MinJunctions: 10}), /fewer than 3 junctions .* at least 45% .* below 25%, crossroads at least 20% .* at least 10 junctions/);
});

test('no kind and no view is called good or bad', () => {
  const judged = /\b(good|bad|best|worst|better|worse|poor|excellent|ideal|risk|score[sd]?|rank(ed|ing)?)\b/i;
  for (const k of [...FABRIC_KINDS, ...FRONTAGE_KINDS, ...CLASS_KINDS]) for (const text of [k.name(), k.short(), k.read()]) assert.doesNotMatch(text, judged);
  for (const [name, html] of Object.entries(views)) assert.doesNotMatch(plain(html), judged, name);
});
