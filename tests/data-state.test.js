/** No release is a state of its own: the page opens, says so in both languages, and never reads a blank as zero. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {ACCESS_CONTRACT, createStore, isMissing} from '../js/data.js';
import {noDataHtml} from '../js/panel.js';
import {pack, plain} from './helpers.js';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {CONTRACT} from '../js/catchment.js';
import {streetsFile} from './streets-stub.js';

const answer = (status, body = '', type = 'application/json') => async () => new Response(body, {status, headers: {'content-type': type}});

test('a missing index, or a host that answers with its home page, is “no release”, not an error', async () => {
  assert.equal(await createStore({fetcher: answer(404)}).index(), null);
  assert.equal(await createStore({fetcher: answer(200, '<!doctype html>', 'text/html; charset=utf-8')}).index(), null);
});

test('a server fault or a file that is not the contract is an error with its phase', async () => {
  await assert.rejects(createStore({fetcher: answer(503)}).index(), e => e.phase === 'data' && e.status === 503 && !isMissing(e));
  await assert.rejects(createStore({fetcher: answer(200, '{"schema":"other"}')}).index(), e => e.phase === 'data-schema');
});

test('the panel without a release says that there is no data and that blank is neither “no roads” nor zero', () => {
  const text = plain(noDataHtml());
  assert.match(text, /^ยังไม่มีข้อมูล/);
  assert.match(text, /ไม่ได้แปลว่าไม่มีถนน และไม่ใช่ศูนย์/);
});

/** A release of the streets and the people in memory: one province of one cell, its file in three parts, handed over in the pieces a test asks for. */
function accessRelease({pieces = 3, spoil = 0} = {}) {
  const u8 = 'uint8', u16 = 'uint16', u32 = 'uint32', head = {schema: CONTRACT, release: '0.2.0', province: 'KBI'}, job = {in3: 50, near3: 60, out3: 50, all5: 90, in5: 80, all1: 20, in1: 10, n3: 1}, seven = '876435b14ffffff', nine = '896435b1403ffff';
  const layout = {parents: {cell: 'uint64', start: u32}, ground: {pos: u8, tenths: u16, unit: u16, place: u8}, places: {all3: u32, in3: u32, front: u16, cls: u8}};
  const parts = [streetsFile([[seven, [{cell: nine, kind: 1, small: 80, large: 20, blocks: 12, loop: 400, square: 90, ways: 9, km: 6}]]], {province: 'KBI'}), pack({...head, part: 1, units: ['', 'KBI/S/810101'], names: [['', '']]}, layout, {parents: [{cell: [0xffffffff, 0x0876]}], ground: [{tenths: 600, unit: 1, place: 2}], places: [{all3: 60, in3: 50}]}),
    pack({...head, part: 2, maskBytes: 1, places: 1}, {jobs: {...Object.fromEntries(Object.keys(job).map(k => [k, k === 'n3' ? u16 : u32])), dirs: u16, sx: 'int8', sy: 'int8'}, sides: {place: u32, bearing: u8, road: u16, own: u8}, bits: {into: u8, out: u8}, lines: {kind: u8, name: u16, x0: u32, y0: u32, start: u32}, steps: {dx: 'int16', dy: 'int16'}}, {jobs: [job], bits: [{into: 1}]})].map(b => gzipSync(Buffer.from(b)));
  const sha = b => createHash('sha256').update(b).digest('hex'), whole = Buffer.concat(parts), sent = Buffer.from(whole), asked = [];
  if (spoil) sent[sent.length - spoil] ^= 255;
  const index = {schema: ACCESS_CONTRACT, release: '0.2.0', provinces: {KBI: {}}, files: {'KBI.bin': {bytes: whole.length, sha256: sha(whole), parts: parts.map(b => ({bytes: b.length, sha256: sha(b)}))}}};
  const fetcher = async path => {
    asked.push(path);
    if (path.endsWith('index.json')) return new Response(JSON.stringify(index), {headers: {'content-type': 'application/json'}});
    const step = Math.ceil(sent.length / pieces);
    return new Response(new ReadableStream({start(c) { for (let i = 0; i < sent.length; i += step) c.enqueue(new Uint8Array(sent.subarray(i, i + step))); c.close(); }}), {headers: {'content-type': 'application/octet-stream'}});
  };
  return {fetcher, asked};
}

test('a province arrives in three parts of one file, the streets first: asked for once, by its hash, whatever the pieces', async () => {
  for (const pieces of [1, 3, 50]) {
    const {fetcher, asked} = accessRelease({pieces}), store = createStore({fetcher});
    assert.equal((await store.accessIndex()).release, '0.2.0');
    const streets = await store.streets('KBI'), people = await store.people('KBI'), {routes} = await store.routes('KBI');
    assert.deepEqual([streets.kindAt(0), streets.read(0).loop, streets.read(0).km], [1, 400, 6]);
    assert.deepEqual([people.places.in3[0], people.unitOf(0), routes.jobs.near3[0]], [50, 'KBI/S/810101', 60]);
    assert.equal(asked.filter(p => p.includes('KBI.bin?v=')).length, 1);
    assert.deepEqual([store.accessCodes(), store.openedStreets().length, store.openedPeople().length], [['KBI'], 1, 1]);
  }
});

test('a last part that is not the listed one is refused, and the page keeps the streets and the people it has', async () => {
  const failed = [], {fetcher} = accessRelease({spoil: 9}), store = createStore({fetcher, onFail: key => failed.push(key)});
  await store.accessIndex();
  assert.equal((await store.streets('KBI')).kindAt(0), 1);
  assert.equal((await store.people('KBI')).places.in3[0], 50);
  await assert.rejects(store.routes('KBI'), e => e.phase === 'data');
  assert.ok(failed.length && failed.every(key => key === 'people/KBI'), 'said once for each time it was asked for');
});

test('without that release the page still has its roads: none there is a state, not an error', async () => {
  const store = createStore({fetcher: answer(404)});
  assert.equal(await store.accessIndex(), null);
  assert.deepEqual(store.accessCodes(), []);
});
