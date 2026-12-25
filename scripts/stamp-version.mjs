#!/usr/bin/env node
/**
 * One cache tag for one release:  node scripts/stamp-version.mjs YYYYMMDD-rN
 *
 * Writes the tag on every ?v= of index.html, lists every module of js/ and js/shell/ (launch.js aside: it is a classic
 * script) in the import map, and sets releaseTag and delivery.cacheTag in handoff/product-brief.json.
 * tests/release.test.js checks the result. Without an argument the current tag stays and only the module list is renewed.
 */
import {readFileSync, writeFileSync, readdirSync, existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), page = join(root, 'index.html'), brief = join(root, 'handoff/product-brief.json');
let html = readFileSync(page, 'utf8');
const tag = process.argv[2] || (/\?v=(\d{8}-r\d+)/.exec(html) || [])[1];
if (!/^\d{8}-r\d+$/.test(tag || '')) { console.error('usage: node scripts/stamp-version.mjs YYYYMMDD-rN'); process.exit(2); }

const list = dir => readdirSync(join(root, dir)).filter(f => f.endsWith('.js') && f !== 'launch.js').sort().map(f => `./${dir}/${f}`);
const lines = [...list('js'), ...list('js/shell')].map(f => `      "${f}": "${f}?v=${tag}"`).join(',\n');
html = html.replace(/\?v=\d{8}-r\d+/g, `?v=${tag}`)
  .replace(/(<script type="importmap">)[\s\S]*?(<\/script>)/, `$1\n  {\n    "imports": {\n${lines}\n    }\n  }\n  $2`);
writeFileSync(page, html);
if (existsSync(brief)) {
  const json = JSON.parse(readFileSync(brief, 'utf8'));
  json.releaseTag = tag;
  if (json.delivery) json.delivery.cacheTag = `?v=${tag}`;
  writeFileSync(brief, `${JSON.stringify(json, null, 2)}\n`);
}
console.log(`${tag}: ${lines.split('\n').length} modules`);
