/**
 * CityMETER · Road Accessibility — the panel of an area.
 */
import {L, esc, kindOf, levelWord, parentOf} from './areas.js';

/** The head of every area view: its level, its name and what lies above it. */
export function areaHead(at, areas) {
  const above = [];
  for (let up = parentOf(at); up && up !== 'TH'; up = parentOf(up)) above.push(areas.html(up, {word: true}));
  return `<header class="place-head"><p class="eyebrow">${esc(levelWord(at))}</p><h2>${areas.html(at, {word: kindOf(at) !== 'country'})}</h2>${above.length ? `<p class="hint">${above.join(' · ')}</p>` : ''}</header>`;
}

/** No release yet: said plainly, so an unpainted map is never read as “no roads”. */
export const noDataHtml = () => `<section class="finding" data-state="no-data"><h3>${L('ยังไม่มีข้อมูล', 'No data yet')}</h3>
<p>${L('หน้านี้เปิดใช้ได้แล้ว แต่ไฟล์ข้อมูลถนนรุ่นแรกยังไม่ขึ้น แผนที่จึงยังไม่ระบายสี ช่องว่างตรงนี้ไม่ได้แปลว่าไม่มีถนน และไม่ใช่ศูนย์', 'The page is up, but the first release of the road data is not. The map is therefore not coloured. Blank does not mean “no roads” here, and it is not zero.')}</p>
<p>${L('ระหว่างนี้ค้นหาพื้นที่และดูบริบทของพื้นที่ด้านล่างได้', 'Meanwhile you can search for an area and read its context below.')}</p></section>`;

/** The section of context: the statement that this dataset has no history of its own, then one set of the family. */
export const contextSection = html => `<section class="section" id="context"><div class="section-heading"><h3>${L('พื้นที่นี้เปลี่ยนไปอย่างไร', 'How the area has changed')}</h3><span class="hint">${L('บริบทของพื้นที่', 'context of the area')}</span></div><div id="trend-body" class="section">${html}</div></section>`;
