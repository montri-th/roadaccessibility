/**
 * CityMETER · Road Accessibility — the key of the map: what the level on view shows. The six patterns of the streets stand
 * each with its drawing, the other lists in plain rows; the people who can drive in, their share of the circle and the people
 * round a picked place read off a ramp of 41 samples. Every kind is a button that keeps its own colour on the map and turns the
 * others neutral; its shape and its name say what the colour says.
 */
import {EN, L, esc} from './areas.js';
import {CLASS_KINDS, FRONTAGE_KINDS, PATTERNS, scheme, swatch} from './kinds.js';
import {ACCESS, ACCESS_TICKS, CELL_TICKS, DENSITY, DENSITY_TICKS, PEOPLE, PEOPLE_TICKS, STEPS} from './scales.js';
import {CELL_METRES} from './cell-tiles.js';

/** A cell's width in words: ราว 380 ม. · ราว 2.6 กม. */
export const cellWidth = level => { const m = CELL_METRES[level]; return m < 1000 ? L(`ราว ${m} ม.`, `about ${m} m`) : L(`ราว ${m / 1000} กม.`, `about ${m / 1000} km`); };
/** The list of kinds a subject paints at a level (js/map-layers.js SUBJECTS); empty where it paints a scale. */
export const kindsOf = (what, level) => (what === 'streets' ? PATTERNS : what !== 'roads' || level === 9 ? [] : level === 10 ? FRONTAGE_KINDS : CLASS_KINDS);

/** The six patterns: its drawing, its colour and shape, its name. */
export const patternsKey = ({only = ''} = {}) => `<ul class="pattern-key${PATTERNS.some(k => k.code === only) ? ' has-only' : ''}">${PATTERNS.map(k => `<li><button type="button" class="kind-button" data-action="only" data-id="${k.code}" aria-pressed="${only === k.code}" title="${esc(k.read())}">${scheme(k)}<span class="key-name">${swatch(k.series)}<span>${esc(k.name())}</span></span></button></li>`).join('')}</ul>`;
/** Kinds in a plain list (frontage, the biggest road). */
const kindList = (kinds, only) => `<ul class="kind-list${kinds.some(k => k.code === only) ? ' has-only' : ''}">${kinds.map(k => `<li><button type="button" class="kind-button" data-action="only" data-id="${k.code}" aria-pressed="${only === k.code}" title="${esc(k.read())}">${swatch(k.series)}<span>${esc(k.short())}</span></button></li>`).join('')}</ul>`;

const unit = () => (EN ? DENSITY.unitEn : DENSITY.unitTh);
const ramp = (scale, ticks, said, {least = false} = {}) => `<div class="legend-ramp" role="img" aria-label="${esc(said)}"><span class="ramp-bar">${scale.lut.map(c => `<i style="background:${c}"></i>`).join('')}</span>${ticks.map(t => `<span class="ramp-tick" style="left:${((t.index + 0.5) / STEPS * 100).toFixed(2)}%">${least && t.index === 0 ? '≤ ' : ''}${t.label}</span>`).join('')}</div>`;
const densityRamp = () => `${ramp(DENSITY, DENSITY_TICKS, L(`สีอ่อนไปเข้ม จาก ${DENSITY.domain[0]} ถึง ${DENSITY.domain[1]} ${unit()} ขึ้นไป`, `From pale to dark: ${DENSITY.domain[0]} to ${DENSITY.domain[1]} ${unit()} and more`), {least: true})}
<p class="hint">${L('ความยาวถนนทั่วไปต่อพื้นที่ ถนนทางคู่นับทั้งสองฝั่ง', 'Length of ordinary roads per area; both carriageways of a divided road count')}</p>`;
const peopleRamp = () => `${ramp(PEOPLE, PEOPLE_TICKS, L('สีอ่อนไปเข้ม จาก 250 ถึง 256,000 คนขึ้นไป', 'From pale to dark: 250 to 256,000 people and more'), {least: true})}
<p class="hint">${L('คนตามทะเบียนราษฎรที่ขับไม่เกิน 3 กม. มาถึงได้ เป็นประมาณการ สีเข้มสุดคือ 256,000 คนขึ้นไป', 'Registered people who can drive in within 3 km, an estimate; the darkest colour is 256,000 and more')}</p>`;
const shareRamp = () => `${ramp(ACCESS, ACCESS_TICKS, L('สีอ่อนไปเข้ม จาก 0 ถึง 100%', 'From pale to dark: 0 to 100%'))}
<p class="hint">${L('% ของคนในวงรัศมี 3 กม. ที่ขับไม่เกิน 3 กม. มาถึงได้ เป็นประมาณการ สีเทาคือมีคนในวงไม่ถึง 1,000 คน', '% of the people within 3 km who can drive in within 3 km, an estimate; grey: fewer than 1,000 people live around')}</p>`;
/** The key of a picked place: who lives where in its circle, what the drive reaches, what lies between. */
const placeKey = ({out, cut}) => `${ramp(PEOPLE, CELL_TICKS, L('สีอ่อนไปเข้ม จาก 4 ถึง 4,096 คนในหนึ่งช่อง', 'From pale to dark: 4 to 4,096 people in one cell'), {least: true})}
<ul class="line-keys"><li><i class="reach-key" aria-hidden="true"></i>${out ? L('ในเส้นนี้ ขับไปถึงได้ไม่เกิน 3 กม.', 'Inside this line: reached within 3 km') : L('ในเส้นนี้ ขับมาถึงได้ไม่เกิน 3 กม.', 'Inside this line: a drive of up to 3 km')}</li><li><i class="far-key" aria-hidden="true"></i>${L('มีคนอยู่ แต่ต้องขับไกลกว่านั้น', 'People live here, but the drive is longer')}</li>${cut ? `<li><i class="cut-key" aria-hidden="true"></i>${L('สิ่งที่คั่นอยู่', 'What lies between')}</li>` : ''}</ul>`;

/** What the title says for a level and a measure: [title, note]; `alone` names the one province drawn, when it is only one. */
export function legendTitle({level, measure, alone = ''}) {
  const [title, note] = titleOf({level, measure});
  return [title, alone ? `${note} · ${L(`เฉพาะ${alone}`, `${alone} only`)}` : note];
}
function titleOf({level, measure}) {
  if (measure === 'place') return [L('คนที่อยู่รอบทำเลนี้', 'People around this place'), L(`คนต่อช่องกว้าง${cellWidth(9)} ในวงรัศมี 3 กม.`, `per cell ${cellWidth(9)} wide, within 3 km`)];
  if (measure === 'people') return [L('คนที่ขับรถมาถึงได้', 'People who can drive in'), level === 9 ? L(`คน ต่อทำเล · ช่องกว้าง${cellWidth(9)}`, `people, by place · cells ${cellWidth(9)}`) : L(`คน · ทำเลกลาง ๆ ในช่องกว้าง${cellWidth(level)}`, `people · the middle place of cells ${cellWidth(level)}`)];
  if (measure === 'share') return [L('คนรอบข้างมาถึงได้กี่ %', 'How much of the 3 km circle can come'), level === 9 ? L(`% ต่อทำเล · ช่องกว้าง${cellWidth(9)}`, `%, by place · cells ${cellWidth(9)}`) : L(`% · ทำเลกลาง ๆ ในช่องกว้าง${cellWidth(level)}`, `% · the middle place of cells ${cellWidth(level)}`)];
  if (measure === 'density') return [L('ความยาวถนนต่อพื้นที่', 'Road length per area'), `${unit()} · ${L('ช่องกว้าง', 'cells ')}${cellWidth(level)}`];
  if (measure === 'road') return level === 10 ? [L('ถนนที่ผ่านแต่ละช่อง', 'The road through each cell'), L(`ช่องกว้าง${cellWidth(10)}`, `cells ${cellWidth(10)}`)] : [L('ถนนใหญ่สุดที่ผ่าน', 'Biggest road that passes'), L(`ช่องกว้าง${cellWidth(level)} · ซูมเข้าเพื่อดูถนนหน้าทำเล`, `cells ${cellWidth(level)} · zoom in for the road in front of a place`)];
  return [L('รูปแบบถนน', 'Pattern of the streets'), level === 9 ? L(`ช่องกว้าง${cellWidth(9)} กับช่องรอบ ๆ`, `cells ${cellWidth(9)} with those around`) : L(`แบบที่พบมากที่สุดในช่องกว้าง${cellWidth(level)} ไม่นับย่านถนนไม่กี่เส้น`, `the most common in cells ${cellWidth(level)}, areas with few roads left out`)];
}

/** The key for the level and the measure on view: {title, body} in HTML. `circle` is the picked place on view, when its map is drawn; `chips`: the names on the map are cities. */
export function legendHtml({level, measure = 'type', only = '', none = false, alone = '', circle = null, chips = false}) {
  const on = circle ? 'place' : measure, [title, note] = legendTitle({level, measure: on, alone: circle ? '' : alone}), ramped = !['type', 'road'].includes(on), kinds = ramped ? [] : kindsOf(on === 'type' ? 'streets' : 'roads', level), here = kinds.some(k => k.code === only);
  const elsewhere = only && !here && !ramped ? `<p class="hint">${L('แบบที่เลือกไว้ไม่มีในระดับการซูมนี้ ลองซูมเข้าหรือออก', 'The chosen kind is not drawn at this zoom. Zoom in or out.')}</p>` : '';
  const foot = on === 'place' ? '' : `<div class="legend-foot"><button type="button" class="key-toggle" data-action="none" aria-pressed="${none}"><i class="nodata-key" aria-hidden="true"></i><span>${L('ไม่มีถนนในแหล่งข้อมูล', 'No road in the source')}</span></button>${level === 9 && !['people', 'share'].includes(on) ? `<span class="key-line"><i class="service-key" aria-hidden="true"></i>${L('มีเฉพาะทางบริการหรือทางลูกรัง', 'Service ways or tracks only')}</span>` : ''}${only && !ramped ? `<button type="button" class="link-button" data-action="only" data-id="">${L('แสดงทุกแบบ', 'Show every kind')}</button>` : ''}</div>`;
  const body = on === 'place' ? placeKey(circle) : on === 'people' ? peopleRamp() : on === 'share' ? shareRamp() : on === 'density' ? densityRamp() : on === 'road' ? kindList(kinds, only) : patternsKey({only});
  return {
    title: `<span class="legend-title">${esc(title)}<small>${esc(note)}</small></span>${ramped ? '' : `<span class="legend-peek" aria-hidden="true">${kinds.map(k => swatch(k.series)).join('')}</span>`}<span class="fold-mark" aria-hidden="true"></span>`,
    body: `${body}${chips ? `<p class="hint">${L('ป้ายบนแผนที่คือเมือง พร้อมแบบที่มีมากที่สุดในเขตเทศบาล', 'The names on the map are cities, each with the pattern most of its streets lie in')}</p>` : ''}${elsewhere}${foot}`,
  };
}
