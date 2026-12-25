/**
 * CityMETER · Road Accessibility — the page as a table: the areas inside the open one, or the cells round a picked place.
 * It says what the map says, in rows a screen reader and a keyboard can go through; every row's name is a button that opens
 * it. Areas stand in code order, or by the share of the one kind on view; there is no rank column and no score.
 */
import {L, esc, insideWord, kindOf} from './areas.js';
import {compass, distance, num, pct, share} from './format.js';
import {FABRIC_KINDS, fabricKind, frontageKind, kindByCode, swatch} from './kinds.js';
import {cellsOf, kindShare} from './panel.js';
import {canEnter} from './place.js';
import {frontageName, otherKinds} from './site-card.js';

const dash = '–', number = v => ({text: v === null || v === undefined || v === '' ? dash : v, number: true}), word = text => ({text, number: true, word: true});
const kindCell = (kind, more = '') => ({html: kind ? `<span class="cell-kind">${swatch(kind.series)}<span>${esc(kind.short())}${more ? ` ${esc(more)}` : ''}</span></span>` : dash});
const head = (text, isNumber = false) => ({text, number: isNumber});

/** The areas inside `at` (the areas beside it when nothing lies inside): {title, hint, heads, rows: [{id, action, name, cells, selected}]}. */
export function areaTable({at, areas, entry, only = ''}) {
  const scope = kindOf(at) === 'subdistrict' ? areas.inside(`${at.split('/')[0]}/D/${at.slice(-6, -2)}`) : areas.inside(at), kind = only ? kindByCode(only) : null, code = kind && kind.list !== 'class' ? only : '', word = insideWord(kindOf(at) === 'subdistrict' ? `${at.split('/')[0]}/D/${at.slice(-6, -2)}` : at);
  const rows = scope.map(id => ({id, a: entry(id)}));
  if (code) rows.sort((x, y) => (kindShare(y.a, code) ?? -1) - (kindShare(x.a, code) ?? -1) || (x.id < y.id ? -1 : 1));
  return {
    title: `${areas.html(at, {word: kindOf(at) !== 'country' && kindOf(at) !== 'province'})} · ${num(rows.length)} ${esc(word)}`,
    hint: code ? L(`เรียงตามสัดส่วนของ “${kind.kind.th}”`, `In the order of the share of “${kind.kind.en}”`) : L('เรียงตามรหัสพื้นที่ กดชื่อเพื่อเปิดพื้นที่', 'In the order of the area codes; press a name to open it'),
    heads: [head(L('พื้นที่', 'Area')), ...(code ? [head(kind.kind.short(), true)] : []), head(L('แบบของย่านถนนที่พบมากที่สุด', 'Most common streets')), head(L('มีถนนสายหลักผ่าน', 'A main road passes'), true), head(L('ซอยตันหรือทางเข้าเดียว', 'Dead end or one entrance'), true),
      head(L('วง 3 กม. ค่ากลาง (ประมาณการ)', '3 km circle, middle value (estimate)'), true), head(L('ช่องที่มีถนน', 'Cells with a road'), true), head(L('ไม่มีถนนในแหล่ง', 'No road in the source'), true)],
    rows: rows.map(({id, a}) => {
      const most = a?.cells9.road ? FABRIC_KINDS.reduce((best, k) => (a.fabric[k.code] > a.fabric[best.code] ? k : best)) : null, main = a ? kindShare(a, 'F2') === null ? null : kindShare(a, 'F2') + kindShare(a, 'F3') : null;
      return {id, action: 'open', name: areas.html(id), selected: id === at, cells: [...(code ? [number(pct(kindShare(a, code)))] : []), kindCell(most, most ? pct(kindShare(a, most.code)) : ''), number(pct(main)), number(pct(a ? kindShare(a, 'F6') : null)), number(a?.reach3.n ? pct(a.reach3.p50) : null), number(a ? num(a.cells9.road) : null), number(a ? pct(share(a.cells9.no_road_in_source, cellsOf(a))) : null)]};
    }),
  };
}

/**
 * The cells round a place (js/place.js cellsAround): where they lie, the roads that pass, their ways out and their circle.
 * A cell with no road that can be entered has no way out and no circle of its own, so it shows dashes; choosing it answers
 * from the nearest road.
 */
export function nearTable({cells, name}) {
  return {
    title: `${L('ช่องรอบทำเล', 'Cells around the place')} · ${name}`,
    hint: L('ช่องกว้างราว 143 ม. เรียงจากใกล้ไปไกล วนตามเข็มนาฬิกาจากทิศเหนือ กดเพื่อเลือกเป็นทำเล ช่องที่ไม่มีถนนให้เข้าแสดงขีด', 'Cells about 143 m wide, nearest first, clockwise from north; press one to choose it. A cell with no road to enter shows dashes'),
    heads: [head(L('ตำแหน่ง', 'Position')), head(L('ถนนที่ผ่าน', 'Roads that pass')), head(L('ลึกจากถนนสายหลัก (ประมาณการ)', 'From a main road (estimate)'), true), head(L('ออกได้กี่ทาง', 'Ways out')), head(L('วง 3 กม. (ประมาณการ)', '3 km circle (estimate)'), true), head(L('แบบของย่านถนน', 'Kind of streets'))],
    rows: cells.map(c => {
      const f = c.front, s = c.streets, kind = f ? frontageKind(f.frontage) : null, open = canEnter(f), others = f ? otherKinds(f) : [];
      return {id: c.cell, action: 'pick', selected: c.ring === 0, name: c.ring === 0 ? L('ทำเลที่เลือก', 'The chosen place') : L(`${compass(c.bearing)} ${distance(c.metres)}`, `${distance(c.metres)} ${compass(c.bearing)}`),
        cells: [c.outside ? {text: L('นอกประเทศไทย', 'Outside Thailand')} : kind ? {html: `<span class="cell-kind">${swatch(kind.series)}<span>${esc(frontageName(f))}${others.length ? `<small>${L('และ', 'and')} ${others.map(k => esc(k.short())).join(' · ')}</small>` : ''}</span></span>`} : {text: L('ไม่มีถนนในแหล่ง', 'No road in the source')},
          open && f.depthMain === 0 ? word(L('สายหลักผ่าน', 'main road here')) : number(open ? distance(f.depthMain) : null), {text: !open || f.exitDepth === null ? dash : f.single ? L('ทางเดียว', 'One') : L('มากกว่าหนึ่งทาง', 'More than one')},
          number(!open || s?.reach3 == null ? null : pct(s.reach3)), s ? s.serviceOnly ? {text: L('ทางบริการหรือลูกรัง', 'Service or track')} : kindCell(fabricKind(s.fabric)) : {text: dash}]};
    }),
  };
}
