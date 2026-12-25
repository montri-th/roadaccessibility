/** One release identity: one cache tag on every entry and module, one product version, noindex and the group. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {join} from 'node:path';
import {readText, readJSON, ROOT} from './helpers.js';

const html = readText('index.html');

test('one cache tag ?v=YYYYMMDD-rN on every entry of index.html and on every module of the import map', () => {
  const tags = new Set([...html.matchAll(/\?v=(\d{8}-r\d+)/g)].map(m => m[1]));
  assert.equal(tags.size, 1, [...tags].join(', '));
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  const modules = [...readdirSync(join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => `./js/${f}`),
    ...readdirSync(join(ROOT, 'js/shell')).filter(f => f.endsWith('.js') && f !== 'launch.js').map(f => `./js/shell/${f}`)].sort();
  assert.deepEqual(Object.keys(map).sort(), modules, 'run node scripts/stamp-version.mjs after adding a module');
});

test('one product version: package.json = design-intent.json = the handoff; the brief carries the cache tag of index.html', () => {
  const v = readJSON('package.json').version, brief = readJSON('handoff/product-brief.json');
  assert.equal(readJSON('design-intent.json').productVersion, v);
  assert.equal(brief.productVersion, v);
  assert.equal(brief.releaseTag, html.match(/\?v=(\d{8}-r\d+)/)[1]);
});

test('identity: one name, one product id, one theme key; the page asks not to be indexed and names its group', () => {
  assert.equal(readJSON('package.json').name, 'citymeter-roadaccessibility');
  assert.equal(readJSON('handoff/product-brief.json').productId, 'citymeter-roadaccessibility');
  assert.match(html, /<title>Road Accessibility · CityMETER<\/title>/);
  assert.match(html, /<h1 id="dataset-title"[^>]*>Road Accessibility<\/h1>/);
  assert.match(html, /data-theme-key="citymeter-roadaccessibility-theme"/);
  assert.match(readText('js/app.js'), /THEME_KEY = 'citymeter-roadaccessibility-theme'/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /<meta name="citymeter:languages" content="th en">/);
  assert.match(html, /CITYMETER · LIVING/);
});

test('production has no dataset of this kind: the page writes no d and names no production dataset link', () => {
  const app = readText('js/app.js');
  assert.match(readText('js/address.js'), /dataset: ''/);
  assert.match(app, /buildBreadcrumb\(sel, \{dataset: ''/);
  for (const text of [html, app]) assert.doesNotMatch(text, /[?&]d=/);
});
