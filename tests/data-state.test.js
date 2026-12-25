/** No release is a state of its own: the page opens, says so in both languages, and never reads a blank as zero. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore, isMissing} from '../js/data.js';
import {noDataHtml} from '../js/panel.js';
import {plain} from './helpers.js';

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
