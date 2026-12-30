/** Kinds and colours: the names and rules of the plan, one series and one shape per kind, one ink that reads on every fill. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readJSON, readText} from './helpers.js';
import {CLASS_KINDS, classKind, CUE_PATHS, cueOf, FRONTAGE_KINDS, kindByCode, PARTS, patternOf, PATTERNS, ROAD_CLASSES, scheme} from '../js/kinds.js';
import {contrastRatio, DENSITY, densityFill, densityIndex, DENSITY_TICKS, STEPS} from '../js/scales.js';

const css = readText('assets/theme.css'), [light, dark] = css.split(':root[data-theme="dark"]');
const token = (block, name) => new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(block)[1];

test('the six patterns are the contract’s, in its order, and each has a drawing, a reading and what follows from it', () => {
  const rows = [...readText('docs/data-contract.md').matchAll(/^\| (\d) \| `(\w+)` \| ([^|]+) \| ([^|]+) \| [^|]+ \|$/gm)].map(m => [Number(m[1]), m[2], m[3], m[4]]);
  assert.deepEqual(rows, PATTERNS.map(k => [k.id, k.code, k.th, k.en]));
  for (const k of PATTERNS) { assert.match(scheme(k), /<path class="lines" d="M/); assert.ok(k.read().length > 20 && k.means().length > 20 && k.read() !== k.means(), k.code); }
  assert.deepEqual([patternOf(1).code, patternOf(6).code, patternOf(0), patternOf(9)], ['grid', 'few', null, null]);
  assert.deepEqual(PARTS.map(p => p[0]), ['small', 'large', 'wide', 'stub', 'group'], 'the five things a street can be');
  assert.deepEqual([kindByCode('grid')?.kind.id, kindByCode('FT5')], [1, null], 'a kind of the first release is no longer a choice');
});

test('names, English names and readings of the seven kinds of frontage are the plan’s', () => {
  const plan = readJSON('docs/access-plan/plan.json').dataContracts;
  assert.deepEqual(FRONTAGE_KINDS.map(k => [k.code, k.th, k.en]), plan.frontageTypes.map(k => [k.frontage_type, k.name_th, k.name_en]));
  for (const k of FRONTAGE_KINDS) assert.equal(k.read(), plan.frontageTypes.find(x => x.frontage_type === k.code).what_it_means_for_a_site_th, k.code);
  assert.deepEqual([FRONTAGE_KINDS[0].th, FRONTAGE_KINDS[0].en], ['ทางควบคุมการเข้าออก ทางเชื่อม สะพาน หรืออุโมงค์', 'Access-controlled road, ramp, bridge or tunnel']);
  assert.deepEqual(ROAD_CLASSES.map(c => c.code), ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'S', 'U']);
});

test('no kind is called better or worse, in either language', () => {
  for (const k of [...PATTERNS, ...FRONTAGE_KINDS, ...CLASS_KINDS]) for (const text of [k.th, k.en, k.read(), k.short(), k.means?.() || '']) assert.doesNotMatch(text, /(?<!เ)ดี(?!ย)|แย่|เหมาะ|เสี่ยง|\b(good|bad|best|worst|better|worse|poor|excellent|ideal)\b/i, text);
});

test('each kind keeps one series and one shape; within a list no two share either', () => {
  for (const kinds of [PATTERNS, FRONTAGE_KINDS, CLASS_KINDS]) {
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
    for (const series of new Set([...PATTERNS, ...FRONTAGE_KINDS, ...CLASS_KINDS].map(k => k.series))) assert.ok(contrastRatio(ink, token(block, `series-${series}-fill`)) >= 4.5, `series ${series}`);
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
