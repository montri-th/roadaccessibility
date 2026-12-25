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
