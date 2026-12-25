/** Shared readers for the node tests. The tests run without the release: data/ is read only by tests/data.test.js. */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const readBytes = path => readFileSync(join(ROOT, path));
export const readText = path => readFileSync(join(ROOT, path), 'utf8');
export const readJSON = path => JSON.parse(readText(path));
export const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');
/** The words of a piece of HTML, without its tags. */
export const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export const THAI = /[ก-ฺเ-๎]/;

/** The H3 library of the page (a classic script), for the tests. */
let library = null;
export function h3() {
  if (!library) { const module = {exports: {}}; new Function('module', 'exports', 'document', readText('vendor/h3-js-4.5.0.umd.js'))(module, module.exports, undefined); library = module.exports; }
  return library;
}
/** A small RAC1 file in memory (docs/data-contract.md), so a test can write exactly the rows it is about. */
const TYPES = {uint8: Uint8Array, int8: Int8Array, uint16: Uint16Array, int16: Int16Array, uint32: Uint32Array, uint64: Uint32Array};
export function pack(meta, layout, rows) {
  const tables = {}, blocks = [];
  let at = 0;
  for (const [name, columns] of Object.entries(layout)) {
    const list = rows[name] || [];
    tables[name] = {n: list.length, columns: {}};
    for (const [column, type] of Object.entries(columns)) {
      const data = type === 'uint64' ? TYPES[type].from(list.flatMap(r => r[column])) : TYPES[type].from(list.map(r => r[column] ?? 0)), bytes = new Uint8Array(data.buffer);
      tables[name].columns[column] = {type, offset: at};
      blocks.push([at, bytes]);
      at += Math.ceil(bytes.length / 8) * 8;
    }
  }
  let head = new TextEncoder().encode(JSON.stringify({...meta, tables}));
  const pad = (8 - ((8 + head.length) % 8)) % 8, out = new Uint8Array(8 + head.length + pad + at);
  out.fill(32, 8, 8 + head.length + pad);
  out.set(new TextEncoder().encode('RAC1'), 0); new DataView(out.buffer).setUint32(4, head.length + pad, true); out.set(head, 8);
  for (const [offset, bytes] of blocks) out.set(bytes, 8 + head.length + pad + offset);
  return out.buffer;
}
const u8 = 'uint8', u16 = 'uint16', u32 = 'uint32';
export const LAYOUT = {
  cells: {parents: {cell: 'uint64', start9: u32, start10: u32},
    l9: {pos: u8, tp: u8, state: u8, junctions: u16, four_way: u16, dead_ends: u16, exits: u8, density: u16, reach1: u8, reach3: u8, reach5: u8, s0: u8, s1: u8, s2: u8, s3: u8, s4: u8, s5: u8, oneway1: u8, oneway3: u8, detour3: u8},
    l10: {pos: u16, type: u8, mask: u8, top: u8, depth_main: u16, exit_depth: u16, enclave: u8, junction: u8, interchange: u8},
    side9: {row: u32, bearing: u8, reach1a: u8, reach1b: u8, reach3a: u8, reach3b: u8, turn_ab: u16, turn_ba: u16}, axis10: {row: u32, bearing: u8, offset: 'int16'}},
  index: {parents: {cell: 'uint64', start: u32}, cells8: {pos: u16, state: u8, top: u8, dist_any: u8, dist_main: u8, province: u8}},
  links: {parents: {cell: 'uint64', start: u32}, links10: {pos: u16, section: u16}},
  overview: Object.fromEntries(['cells6', 'cells7'].map(k => [k, {cell: 'uint64', top: u8, fabric: u8, share: u8, density: u16}])),
};
