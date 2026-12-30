#!/usr/bin/env node
/**
 * LDS parity: compare every LDS value this product ships with the approved LDS 0.9.7 source file.
 * The LDS files are not in this repository: pass the ones you hold. Without the Location Profile its scale is not checked
 * and the report says so.
 *
 *   node scripts/check-lds-parity.mjs --lds <Landometer-Design-System-v0.9.7.md> \
 *     --profile <Location-Intelligence-Profile-for-LDS-v0.9.7.md> [--out evidence/lds-parity.json]
 *
 * Checks (each one is a line in the report):
 *  - the source file SHA-256 is the approved one and its embedded machine JSON parses
 *  - density.area and count, and li.accessibility of the Profile, light and dark records: 41-sample LUT, anchors,
 *    scaleVersion = js/scales.js, equal on both themes; noData and zeroOutline
 *  - assets/theme.css: foundation, map roles, dataState noData/zero, series 1–10 fill + ink, for light and dark
 *  - js/kinds.js: the ten cue shapes in the LDS order
 * Exits non-zero on any mismatch.
 */
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ACCESS, DENSITY, PEOPLE} from '../js/scales.js';
import {CUES} from '../js/kinds.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const ldsPath = opt('--lds', process.env.LDS_FILE || ''), profilePath = opt('--profile', process.env.LDS_PROFILE_FILE || ''), out = resolve(opt('--out', join(root, 'evidence/lds-parity.json')));
const APPROVED = 'd3085cbc0a50195f1cbf0c77b1d77c0d19b84364daf2948eb367348d65432d96', APPROVED_PROFILE = '5d4856041709735d3a04d4a510a88b551df86c211fdcab8a0707e8fe7c9efc3b';
if (!ldsPath) { console.error('usage: node scripts/check-lds-parity.mjs --lds <Landometer-Design-System-v0.9.7.md>'); process.exit(2); }

const checks = [];
const check = (id, expected, actual) => { const ok = JSON.stringify(expected) === JSON.stringify(actual); checks.push({id, ok, ...(ok ? {} : {expected, actual})}); };

const bytes = readFileSync(ldsPath), text = bytes.toString('utf8');
check('lds.file.sha256', APPROVED, createHash('sha256').update(bytes).digest('hex'));
const open = text.indexOf('```json\n', text.indexOf('<!-- LDS_MACHINE_BEGIN -->')) + 8, machine = JSON.parse(text.slice(open, text.indexOf('\n```', open)));
check('lds.machine.release', ['0.9.7', 'v0.9.7-owner.1', 'color-srgb-10'], [machine.release.dsVersion, machine.analyticalScales.releaseRef, machine.analyticalScales.colorSetId]);

const base = machine.analyticalScales.scales;
/** One scale of js/scales.js against its two records. */
function scale(own, records) {
  for (const theme of ['light', 'dark']) {
    const rec = records.find(s => s.scaleId === own.scaleId && s.theme === theme);
    for (const [field, value] of [['lut', [...own.lut]], ['anchors', [...own.anchors]], ['scaleVersion', own.scaleVersion], ['kind', own.kind]]) check(`${own.scaleId}.${theme}.${field === 'lut' ? 'lut41' : field}`, value, rec?.[field]);
  }
  // the Profile gives a scale no “no data” of its own: the state colours of the base apply to it
  const light = {...base.find(s => s.scaleId === DENSITY.scaleId && s.theme === 'light'), ...records.find(s => s.scaleId === own.scaleId && s.theme === 'light')};
  check(`${own.scaleId}.light.noData+zeroOutline`, [own.noData, own.zeroOutline], [light.noData, light.zeroOutline]);
}
for (const own of [DENSITY, PEOPLE]) scale(own, base);
if (profilePath) {
  const file = readFileSync(profilePath), words = file.toString('utf8');
  check('profile.file.sha256', APPROVED_PROFILE, createHash('sha256').update(file).digest('hex'));
  scale(ACCESS, profileScales(words));
} else console.log('Without --profile the scale li.accessibility is not checked.');
/** The scale records of the Profile, wherever its embedded machine JSON keeps them. */
function profileScales(words) {
  const found = [], walk = v => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.scaleId && Array.isArray(v.lut)) found.push(v); Object.values(v).forEach(walk); } };
  for (const m of words.matchAll(/```json\n([\s\S]*?)\n```/g)) { try { walk(JSON.parse(m[1])); } catch { /* an example, not the machine JSON */ } }
  return found;
}

const css = readFileSync(join(root, 'assets/theme.css'), 'utf8');
const [lightCss, darkCss] = css.split(':root[data-theme="dark"]');
const value = (block, name) => (block.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`)) || [])[1]?.toUpperCase() || null;
const token = key => key.replace(/\./g, '-').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
const both = (id, record, name) => { check(`${id}.light`, record.light.toUpperCase(), value(lightCss, name)); check(`${id}.dark`, record.dark.toUpperCase(), value(darkCss, name)); };
for (const [key, record] of Object.entries(machine.tokens.foundation)) both(`theme.foundation.${key}`, record, token(key));
for (const [key, record] of Object.entries(machine.tokens.map)) both(`theme.map.${key}`, record, `map-${token(key)}`);
for (const [key, name] of [['noData', 'data-no-data'], ['zero', 'data-zero-outline']]) both(`theme.dataState.${key}`, machine.tokens.dataState[key], name);
const series = machine.colorRegistry.values.series;
check('series.registry', 'landometer-series-10-v8', series.registryId);
series.values.forEach((s, i) => { for (const part of ['fill', 'ink']) both(`series.${i + 1}.${part}`, {light: s.light[part], dark: s.dark[part]}, `series-${i + 1}-${part}`); });
check('cues.order', series.values.map(s => s.cue), [...CUES]);

const report = {checkedAt: new Date().toISOString(), ldsFile: ldsPath.split('/').pop(), ldsSha256: APPROVED, ...(profilePath ? {profileFile: profilePath.split('/').pop(), profileSha256: APPROVED_PROFILE} : {}), passed: checks.filter(c => c.ok).length, failed: checks.filter(c => !c.ok).length, checks};
mkdirSync(dirname(out), {recursive: true});
writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
console.log(`LDS parity: ${report.passed} ok, ${report.failed} failed → ${out}`);
for (const c of checks.filter(c => !c.ok)) console.log(`  MISMATCH ${c.id}: expected ${JSON.stringify(c.expected)} got ${JSON.stringify(c.actual)}`);
process.exit(report.failed ? 1 : 0);
