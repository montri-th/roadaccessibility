/** Kinds and colours: the names and rules of the plan, one series and one shape per kind, one ink that reads on every fill. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readJSON, readText} from './helpers.js';
import {CLASS_KINDS, classKind, CUE_PATHS, cueOf, FABRIC, FABRIC_KINDS, FRONTAGE_KINDS, kindByCode, ROAD_CLASSES, TILES} from '../js/kinds.js';
import {contrastRatio, DENSITY, densityFill, densityIndex, DENSITY_TICKS, STEPS} from '../js/scales.js';

const css = readText('assets/theme.css'), [light, dark] = css.split(':root[data-theme="dark"]');
const token = (block, name) => new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(block)[1];

test('the two-axis table is the contract’s, and its eight kinds tile it with no gap and no overlap', () => {
  const rows = [...readText('docs/data-contract.md').matchAll(/^\| T(\d) \| FT(\d) \| FT(\d) \| FT(\d) \| FT(\d) \|$/gm)].map(m => m.slice(2).map(Number));
  assert.deepEqual(rows, FABRIC.map(r => [...r]));
  const seen = new Set();
  for (const t of TILES) for (let y = 0; y < t.rows; y++) for (let x = 0; x < t.columns; x++) { const key = `${t.row + y},${t.column + x}`; assert.ok(!seen.has(key), key); seen.add(key); }
  assert.equal(seen.size, 12);
});

test('names, English names and readings are the plan’s: 8 kinds of streets and 7 kinds of frontage', () => {
  const plan = readJSON('docs/access-plan/plan.json').dataContracts;
  for (const [list, id, reading, kinds] of [[plan.fabricTypes, 'fabric_type', 'reading_th', FABRIC_KINDS], [plan.frontageTypes, 'frontage_type', 'what_it_means_for_a_site_th', FRONTAGE_KINDS]]) {
    // two names changed with release 0.1.0, and the plan keeps the first ones: ramps, bridges and tunnels count in F1 too,
    // and FT5 also holds villages laid out as a grid
    const renamed = k => ['F1', 'FT5'].includes(k);
    assert.deepEqual(kinds.filter(k => !renamed(k.code)).map(k => [k.code, k.th, k.en]), list.filter(k => !renamed(k[id])).map(k => [k[id], k.name_th, k.name_en]));
    // a kind of streets says that a main road passes; the plan’s “ติดถนนสายหลัก” would put the place on it
    for (const k of kinds) assert.equal(k.read(), list.find(x => x[id] === k.code)[reading].replace(/^ติดถนนสายหลัก/, 'มีถนนสายหลักผ่าน'), k.code);
  }
  assert.deepEqual([FRONTAGE_KINDS[0].th, FRONTAGE_KINDS[0].en], ['ทางควบคุมการเข้าออก ทางเชื่อม สะพาน หรืออุโมงค์', 'Access-controlled road, ramp, bridge or tunnel']);
  assert.deepEqual([FABRIC_KINDS[4].th, FABRIC_KINDS[4].en], ['ถนนแบบตาราง', 'Street grid']);
  assert.deepEqual(ROAD_CLASSES.map(c => c.code), ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'S', 'U']);
});

test('no kind is called better or worse, in either language', () => {
  for (const k of [...FABRIC_KINDS, ...FRONTAGE_KINDS, ...CLASS_KINDS]) for (const text of [k.th, k.en, k.read(), k.short()]) assert.doesNotMatch(text, /(?<!เ)ดี(?!ย)|แย่|เหมาะ|เสี่ยง|\b(good|bad|best|worst|better|worse|poor|excellent|ideal)\b/i, text);
});

test('each kind keeps one series and one shape; within a list no two share either', () => {
  for (const kinds of [FABRIC_KINDS, FRONTAGE_KINDS, CLASS_KINDS]) {
    assert.equal(new Set(kinds.map(k => k.series)).size, kinds.length);
    assert.equal(new Set(kinds.map(k => cueOf(k.series))).size, kinds.length);
    for (const k of kinds) assert.ok(CUE_PATHS[cueOf(k.series)], k.code);
  }
  assert.equal(kindByCode('F6').kind.id, 6);
  assert.equal(classKind(2).code, 'C2');
  assert.equal(classKind(255), null);
});

test('text and shapes on a fill read at 4.5:1 or more on both themes, with the ink LDS gives for a fill', () => {
  for (const block of [light, dark]) {
    const ink = token(block, 'chart-on-fill');
    for (const series of new Set([...FABRIC_KINDS, ...FRONTAGE_KINDS, ...CLASS_KINDS].map(k => k.series))) assert.ok(contrastRatio(ink, token(block, `series-${series}-fill`)) >= 4.5, `series ${series}`);
  }
});

test('density.area: 41 samples, both ends declared, the same colour on both themes', () => {
  assert.equal(STEPS, 41);
  assert.equal(new Set(DENSITY.lut).size, 41);
  assert.deepEqual([DENSITY.lut[0], DENSITY.lut[20], DENSITY.lut[40]], [...DENSITY.anchors]);
  assert.deepEqual([0, 0.1, 0.25, 32, 80].map(densityIndex), [0, 0, 0, 40, 40]);
  let last = -1;
  for (let v = 0.25; v < 40; v *= 1.05) { const i = densityIndex(v); assert.ok(i >= last && Number.isInteger(i)); last = i; }
  assert.equal(densityIndex(null), null);
  assert.equal(densityFill(NaN), null, 'no value takes no colour');
  assert.deepEqual(DENSITY_TICKS.map(t => t.index), [0, 11, 23, 34, 40]);
  assert.doesNotMatch(readText('js/scales.js') + readText('js/kinds.js'), /prefers-color-scheme|dataset\.theme|invert/, 'no dark formula');
});
