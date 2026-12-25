#!/usr/bin/env node
/**
 * Layout audit: views of the page are opened in a real browser and measured. A view fails when the panel, the legend, the
 * table or the page scrolls sideways, when an element leaves the panel or its card, when text runs past its box or is cut,
 * when text is smaller than 12 px, or when a control is smaller than 44 px high. Folds (<details>) are opened first.
 * Run it before a release at 320, 360 and 393 px and on a desktop, in Thai and English; it must report 0 issues.
 *
 *   node scripts/dev/serve.mjs --sibling administrativearea=<dir> --sibling pharmacy=<dir>    # the page and its siblings
 *   npm i --no-save playwright-core                                                           # once; uses an installed Chrome
 *   node scripts/audit-panel-overflow.mjs '{"width":393,"height":740,"mobile":true,"lang":"th"}'
 *
 * Options (JSON): width, height, mobile, lang (th|en), theme (light|dark), areas (area paths to open; default: the country
 * and every seventh province), picks ([lat, lng] pairs), out.
 * Environment: BASE (default http://127.0.0.1:4173/roadaccessibility/), CHROME (Chrome executable; default: the channel
 * "chrome"), MAPLIBRE_DIR (a local maplibre-gl/dist: serve MapLibre from it and stub the basemap, for machines without
 * network), PLAYWRIGHT (module to import; default playwright-core). Exit code: 0 clean · 1 issues · 2 the page did not start.
 */
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';

const {chromium} = await import(process.env.PLAYWRIGHT || 'playwright-core');
const cfg = {width: 393, height: 740, mobile: true, lang: 'th', theme: 'light', areas: null, picks: [], ...JSON.parse(process.argv[2] || '{}')};
const BASE = process.env.BASE || 'http://127.0.0.1:4173/roadaccessibility/', out = cfg.out || `evidence/layout-audit-${cfg.lang}-${cfg.width}-${cfg.theme}.json`;
const browser = await chromium.launch({...(process.env.CHROME ? {executablePath: process.env.CHROME} : {channel: 'chrome'}), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
const context = await browser.newContext({viewport: {width: cfg.width, height: cfg.height}, isMobile: cfg.mobile, hasTouch: cfg.mobile, colorScheme: cfg.theme, reducedMotion: 'reduce'});
const page = await context.newPage(), errors = [];
page.on('pageerror', e => errors.push(e.message.slice(0, 300)));
if (process.env.MAPLIBRE_DIR) {
  const cors = {'access-control-allow-origin': '*'}, js = readFileSync(join(process.env.MAPLIBRE_DIR, 'maplibre-gl.js')), css = readFileSync(join(process.env.MAPLIBRE_DIR, 'maplibre-gl.css'));
  await context.route('https://unpkg.com/**', r => r.fulfill(r.request().url().endsWith('.css') ? {body: css, contentType: 'text/css', headers: cors} : {body: js, contentType: 'application/javascript', headers: cors}));
  await context.route('https://tiles.openfreemap.org/planet', r => r.fulfill({json: {tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/empty/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14, vector_layers: []}, headers: cors}));
  await context.route('https://tiles.openfreemap.org/empty/**', r => r.fulfill({status: 204, body: '', headers: cors}));
  await context.route('https://tiles.openfreemap.org/fonts/**', r => r.fulfill({status: 404, body: ''}));
}
await page.goto(BASE + (cfg.lang === 'en' ? '?lang=en' : ''), {waitUntil: 'domcontentloaded'});
try { await page.waitForFunction(() => window.__citymeter?.state?.areas && document.getElementById('launch-status')?.hidden, null, {timeout: 60000}); }
catch { console.error('The page did not start:', errors.join(' | ')); await browser.close(); process.exit(2); }

await page.evaluate(() => {
  const name = el => `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''} «${(el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 48)}»`;
  // left out: what is there for screen readers only (the dataset heading of an open area), and a control drawn as a symbol alone
  const skip = el => el.closest('.sr-only, [hidden]') || el.closest('.dataset-heading, .measure-field span')?.offsetWidth <= 1 || !el.checkVisibility();
  window.__audit = () => {
    const found = [], roots = ['panel', 'map-legend', 'results'].map(id => document.getElementById(id)).filter(e => e && e.checkVisibility());
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) found.push({k: 'page-scrolls-sideways'});
    for (const root of roots) {
      const edge = root.getBoundingClientRect();
      if (root.scrollWidth > root.clientWidth + 1) found.push({k: 'scrolls-sideways', el: root.id, by: root.scrollWidth - root.clientWidth});
      for (const el of root.querySelectorAll('*')) {
        if (skip(el) || el.closest('.table-scroll')) continue;
        const r = el.getBoundingClientRect(), cs = getComputedStyle(el), svg = el.ownerSVGElement;
        if (!r.width && !r.height) continue;
        const by = Math.max(r.right - edge.right, edge.left - r.left);
        if (by > 1.5 && !svg) found.push({k: 'leaves-root', el: name(el), by: Math.round(by)});
        const words = [...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim());
        if (words && !el.matches('.ctl-decorated') && parseFloat(cs.fontSize) < 11.9) found.push({k: 'small-text', el: name(el), by: cs.fontSize});
        if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !svg && !['auto', 'scroll'].includes(cs.overflowX) && !el.closest('.trend-plot')) found.push({k: 'text-runs-past-box', el: name(el), by: el.scrollWidth - el.clientWidth});
        if (el.matches('button, select, input, summary, a.btn') && !el.matches('.link-button, .crumb') && r.height < 43.5) found.push({k: 'small-target', el: name(el), by: Math.round(r.height)});
      }
      for (const card of root.querySelectorAll('.finding, .answer, .side, .bar-row, .tp-tile, .kind-button, .fact, .inside-list, .reach-row, .rose-box')) {
        if (skip(card)) continue;
        const c = card.getBoundingClientRect(), out = [...card.querySelectorAll('*')].find(el => { const r = el.getBoundingClientRect(); return !skip(el) && !el.ownerSVGElement && r.width && Math.max(r.right - c.right, c.left - r.left, r.bottom - c.bottom) > 1.5 && !el.matches('.ref, .median'); });
        if (out) found.push({k: 'leaves-card', el: name(card), inside: name(out)});
      }
    }
    return found;
  };
});
const provinces = await page.evaluate(() => window.__citymeter.state.areas.provinces), views = (cfg.areas || ['TH', ...provinces.filter((_, i) => i % 7 === 0)]).map(at => ({at})).concat(cfg.picks.map(([lat, lng]) => ({pick: [lng, lat]})));
const issues = [];
for (const v of views) {
  await page.evaluate(async v => { const c = window.__citymeter; if (v.pick) await c.pick(v.pick); else await c.open(v.at); }, v);
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelectorAll('#panel-view details').forEach(d => { d.open = true; }));
  await page.waitForTimeout(120);
  for (const f of await page.evaluate(() => window.__audit())) issues.push({view: v.at || v.pick.join(','), ...f});
}
const missing = await page.evaluate(() => [...(window.__citymeterI18n?.missing || [])]);
if (cfg.lang === 'en') for (const text of missing) issues.push({view: 'language', k: 'thai-left', el: text});
await browser.close();
mkdirSync(dirname(out), {recursive: true});
writeFileSync(out, JSON.stringify({checkedAt: new Date().toISOString(), config: cfg, views: views.length, issues: issues.length, pageErrors: errors, found: issues.slice(0, 500)}, null, 1));
console.log(`layout audit ${cfg.lang} ${cfg.theme} ${cfg.width}×${cfg.height}: ${views.length} views, ${issues.length} issues, ${errors.length} page errors → ${out}`);
const seen = new Set();
for (const f of issues) { const key = `${f.k}|${f.el}`; if (seen.has(key) || seen.size > 24) continue; seen.add(key); console.log(`  ${f.view} ${f.k} ${f.el || ''} ${f.inside || ''} ${f.by ?? ''}`); }
process.exit(issues.length || errors.length ? 1 : 0);
