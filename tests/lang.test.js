/** English is complete: every Thai text of index.html has its English, and no English value carries Thai. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readText, THAI} from './helpers.js';
import {registerDictionary, translate} from '../js/shell/i18n.js';
import WORDS from '../js/lang-en.js';

registerDictionary(WORDS);
const html = readText('index.html').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '');

test('every Thai text and label of index.html has an English', () => {
  const texts = html.replace(/<[^>]+>/g, '\n').split('\n').map(s => s.replace(/&amp;/g, '&').trim()).filter(s => THAI.test(s));
  const labels = [...html.matchAll(/\s(?:aria-label|title|placeholder|alt|content)="([^"]*)"/g)].map(m => m[1]).filter(s => THAI.test(s));
  assert.ok(texts.length > 30 && labels.length > 5, 'the page still has Thai to check');
  const missing = [...new Set([...texts, ...labels])].filter(s => translate(s) === null);
  assert.deepEqual(missing, []);
});

test('the English words carry no Thai, and each key is a text the page still shows', () => {
  for (const [th, en] of Object.entries(WORDS.exact)) {
    assert.doesNotMatch(en, THAI, th);
    assert.ok(html.replace(/&amp;/g, '&').includes(th), `no longer on the page: ${th}`);
  }
});
