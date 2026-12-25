/**
 * CityMETER · Road Accessibility — the key of the map: what the level on view shows, and the two-axis table of the eight
 * kinds of streets, which the panel uses too. Every kind is a button that keeps its own colour on the map and turns the
 * others neutral; its shape and its name say what the colour says.
 */
import {EN, L, esc} from './areas.js';
import {CLASS_KINDS, COLUMNS, CUE_PATHS, cueOf, FABRIC_KINDS, FRONTAGE_KINDS, ROWS, swatch, TILES} from './kinds.js';
import {DENSITY, DENSITY_TICKS, STEPS} from './scales.js';
import {CELL_METRES} from './cell-tiles.js';

/** A cell's width in words: ราว 380 ม. · ราว 2.6 กม. */
export const cellWidth = level => { const m = CELL_METRES[level]; return m < 1000 ? L(`ราว ${m} ม.`, `about ${m} m`) : L(`ราว ${m / 1000} กม.`, `about ${m / 1000} km`); };
/** The list of kinds a level paints. */
export const kindsOf = level => (level === 8 ? CLASS_KINDS : level === 10 ? FRONTAGE_KINDS : FABRIC_KINDS);
export const cue = series => `<svg class="cue" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="${CUE_PATHS[cueOf(series)]}" fill-rule="evenodd"/></svg>`;

/**
 * The table of the eight kinds: rows are the biggest road around, columns how far the side streets connect. `value(kind)`
 * and `reference(kind)` print a figure and its comparison in each tile (the panel); the key of the map prints none.
 */
export function kindsTable({only = '', value = null, reference = null} = {}) {
  const chosen = FABRIC_KINDS.some(k => k.code === only);
  const tile = t => {
    const k = FABRIC_KINDS[t.id - 1], v = value?.(k), ref = reference?.(k);
    return `<button type="button" class="tp-tile s${k.series}${value && !v ? ' is-empty' : ''}" style="grid-area:${t.row + 2}/${t.column + 1}/span ${t.rows}/span ${t.columns}" data-action="only" data-id="${k.code}" aria-pressed="${only === k.code}" title="${esc(k.read())}"><span class="tile-name">${cue(k.series)}<span>${esc(k.short())}</span></span>${v ? `<span class="tile-value">${esc(v)}</span>` : ''}${ref ? `<span class="tile-ref">${esc(ref)}</span>` : ''}</button>`;
  };
  return `<div class="tp${chosen ? ' has-only' : ''}${value ? ' is-panel' : ''}" role="group" aria-label="${L('แบบของย่านถนน 8 แบบ: แถวคือถนนใหญ่สุด คอลัมน์คือซอยเชื่อมถึงกันแค่ไหน', 'Eight kinds of streets: rows are the biggest road, columns how far the side streets connect')}">
<span class="tp-corner" aria-hidden="true">${L('ถนนใหญ่สุด', 'Biggest road')}</span><span class="tp-axis" aria-hidden="true">${L('ซอยรอบ ๆ เชื่อมถึงกันแค่ไหน', 'How far the side streets connect')}</span>
${COLUMNS.map((c, i) => `<span class="tp-head" style="grid-area:2/${i + 2}" aria-hidden="true">${esc(c.name())}</span>`).join('')}${ROWS.map((r, i) => `<span class="tp-row" style="grid-area:${i + 3}/1" aria-hidden="true">${esc(r.name())}</span>`).join('')}
${TILES.map(tile).join('')}</div>`;
}
/** Kinds in a plain list (frontage, the biggest road). */
const kindList = (kinds, only) => `<ul class="kind-list${kinds.some(k => k.code === only) ? ' has-only' : ''}">${kinds.map(k => `<li><button type="button" class="kind-button" data-action="only" data-id="${k.code}" aria-pressed="${only === k.code}" title="${esc(k.read())}">${swatch(k.series)}<span>${esc(k.short())}</span></button></li>`).join('')}</ul>`;

const unit = () => (EN ? DENSITY.unitEn : DENSITY.unitTh);
const ramp = () => `<div class="legend-ramp" role="img" aria-label="${L(`สีอ่อนไปเข้ม จาก ${DENSITY.domain[0]} ถึง ${DENSITY.domain[1]} ${unit()} ขึ้นไป`, `From pale to dark: ${DENSITY.domain[0]} to ${DENSITY.domain[1]} ${unit()} and more`)}"><span class="ramp-bar">${DENSITY.lut.map(c => `<i style="background:${c}"></i>`).join('')}</span>${DENSITY_TICKS.map(t => `<span class="ramp-tick" style="left:${((t.index + 0.5) / STEPS * 100).toFixed(2)}%">${t.index === 0 ? '≤ ' : ''}${t.label}</span>`).join('')}</div>
<p class="hint">${L('ความยาวถนนทั่วไปต่อพื้นที่ ถนนทางคู่นับทั้งสองฝั่ง', 'Length of ordinary roads per area; both carriageways of a divided road count')}</p>`;

/** What the title says for a level and a measure: [title, note]; `alone` names the one province drawn, when it is only one. */
export function legendTitle({level, measure, alone = ''}) {
  const [title, note] = titleOf({level, measure});
  return [title, alone ? `${note} · ${L(`เฉพาะ${alone}`, `${alone} only`)}` : note];
}
function titleOf({level, measure}) {
  if (measure === 'density') return [L('ความยาวถนนต่อพื้นที่', 'Road length per area'), `${unit()} · ${L('ช่องกว้าง', 'cells ')}${cellWidth(level)}`];
  if (level === 8) return [L('ถนนใหญ่สุดที่ผ่าน', 'Biggest road that passes'), L(`ช่องกว้าง${cellWidth(8)} · ซูมเข้าเพื่อดูแบบของย่านถนน`, `cells ${cellWidth(8)} · zoom in for the kinds of streets`)];
  if (level === 10) return [L('ติดถนนแบบไหน', 'What road it stands on'), L(`ช่องกว้าง${cellWidth(10)}`, `cells ${cellWidth(10)}`)];
  if (level === 9) return [L('แบบของย่านถนน', 'Kinds of streets'), L(`ช่องกว้าง${cellWidth(9)}`, `cells ${cellWidth(9)}`)];
  return [L('แบบของย่านถนนที่พบมากที่สุด', 'Most common kind of streets'), L(`ในช่องกว้าง${cellWidth(level)}`, `in cells ${cellWidth(level)}`)];
}

/** The key for the level and the measure on view: {title, body} in HTML. */
export function legendHtml({level, measure = 'type', only = '', none = false, alone = ''}) {
  const [title, note] = legendTitle({level, measure, alone}), kinds = kindsOf(level), density = measure === 'density', here = kinds.some(k => k.code === only);
  const elsewhere = only && !here && !density ? `<p class="hint">${L('แบบที่เลือกไว้ไม่มีในระดับการซูมนี้ ลองซูมเข้าหรือออก', 'The chosen kind is not drawn at this zoom. Zoom in or out.')}</p>` : '';
  const foot = `<div class="legend-foot"><button type="button" class="key-toggle" data-action="none" aria-pressed="${none}"><i class="nodata-key" aria-hidden="true"></i><span>${L('ไม่มีถนนในแหล่งข้อมูล', 'No road in the source')}</span></button>${level === 9 ? `<span class="key-line"><i class="service-key" aria-hidden="true"></i>${L('มีเฉพาะทางบริการหรือทางลูกรัง', 'Service ways or tracks only')}</span>` : ''}${only && !density ? `<button type="button" class="link-button" data-action="only" data-id="">${L('แสดงทุกแบบ', 'Show every kind')}</button>` : ''}</div>`;
  return {
    title: `<span class="legend-title">${esc(title)}<small>${esc(note)}</small></span>${density ? '' : `<span class="legend-peek" aria-hidden="true">${kinds.map(k => swatch(k.series)).join('')}</span>`}<span class="fold-mark" aria-hidden="true"></span>`,
    body: `${density ? ramp() : level === 8 || level === 10 ? kindList(kinds, only) : kindsTable({only})}${elsewhere}${foot}`,
  };
}
