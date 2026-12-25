#!/usr/bin/env node
/**
 * A development server that puts this demo beside its sibling demos on one origin, as the portal does, so the relative
 * addresses of outlines, names and context sets work.
 *
 *   node scripts/dev/serve.mjs [--port 4173] [--data <folder read as data/>] --sibling administrativearea=<dir> --sibling pharmacy=<dir>
 *
 * The page is then http://127.0.0.1:<port>/roadaccessibility/. `--data` lays a folder over data/: made-up development data
 * (scripts/dev/make-data.py writes .cache/data) or a copy of a real release; without it, a data/ folder of the repository.
 * Text files are sent gzipped, like the hosts do, so a transfer size read in the browser is the real one.
 */
import {createServer} from 'node:http';
import {readFile, stat} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {dirname, extname, join, normalize, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const args = process.argv.slice(2), values = name => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), port = Number(values('--port')[0] || 4173), data = values('--data')[0];
const roots = {roadaccessibility: root, ...Object.fromEntries(values('--sibling').map(s => { const i = s.indexOf('='); return [s.slice(0, i), resolve(s.slice(i + 1))]; }))};
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/geo+json', '.webmanifest': 'application/manifest+json',
  '.md': 'text/markdown', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.gz': 'application/gzip'};
const packed = new Map();

createServer(async (request, response) => {
  const {pathname} = new URL(request.url, 'http://x'), [, name, ...rest] = decodeURIComponent(pathname).split('/'), base = roots[name];
  const end = (status, headers = {}, body = '') => { response.writeHead(status, headers); response.end(body); };
  if (!base) return end(404, {}, 'no such demo');
  if (!rest.length) return end(301, {location: `/${name}/`});
  const path = rest.join('/') || 'index.html', overlay = name === 'roadaccessibility' && data && path.startsWith('data/');
  const file = normalize(overlay ? join(resolve(data), path.slice(5)) : join(base, path)), home = overlay ? resolve(data) : base;
  if (file !== home && !file.startsWith(home + sep)) return end(403);
  try {
    const info = await stat(file);
    if (!info.isFile()) return end(404);
    const type = TYPES[extname(file)] || 'application/octet-stream', text = /^(text|application\/(json|geo|manifest))/.test(type), key = `${file}|${info.mtimeMs}`;
    let body = packed.get(key) || await readFile(file);
    if (text && !packed.has(key)) { body = gzipSync(body); packed.set(key, body); }
    end(200, {'content-type': text ? `${type}; charset=utf-8` : type, 'cache-control': 'no-cache', ...(text ? {'content-encoding': 'gzip'} : {}), 'content-length': body.length}, body);
  } catch { end(404, {'content-type': 'text/plain'}, 'not found'); }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/roadaccessibility/${data ? ` with ${data} as data/` : ''}`));
