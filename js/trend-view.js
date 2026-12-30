/**
 * CityMETER · Road Accessibility — how the area around has changed: context, never a history of the roads.
 *
 * This dataset is one reading of the road map on one day, so it has no trend of its own and the section says so first.
 * Under it stand two sets the family already publishes, read by relative address from CityMETER · Administrative Area and
 * drawn by the shared module js/shell/trend.js, one at a time and never on one axis:
 *   population    ../administrativearea/data/trend/population-pack/<CODE>.json  people in the civil register by month,
 *                 the country, a province or a district; a subdistrict shows its district, a municipality its province
 *   vehicles-new  ../administrativearea/data/trend/vehicles-new.json            new registrations of vehicle types 1–3 by
 *                 month, the country or a province; every smaller area shows its province
 * The heading names the area a figure belongs to whenever that is not the area on view.
 */
import {EN, L, esc, districtOf, kindOf, provinceOf} from './areas.js';
import {badgeHtml, chartHtml, chipsHtml, chipsOf, dateLabel, direction, spanLabel, summaryText, tableHtml, trendFromPack, TREND_SCHEMA} from './shell/trend.js';

const LANG_ID = EN ? 'en' : 'th';
export const SETS = Object.freeze([
  Object.freeze({
    id: 'population', file: at => `../administrativearea/data/trend/population-pack/${provinceOf(at)}.json`,
    area: at => ({subdistrict: districtOf(at), city: provinceOf(at)})[kindOf(at)] || at,
    label: () => L('คนในทะเบียน', 'Registered people'),
    source: () => L('ทะเบียนราษฎร ผ่าน CityMETER Administrative Area', 'the civil register, through CityMETER Administrative Area'),
    boundary: () => L('ประเทศ จังหวัด และอำเภอ ตามขอบของ CityMETER', 'country, provinces and districts as CityMETER draws them'),
    note: () => L('นับคนที่มีชื่อในทะเบียนบ้าน ไม่ใช่คนที่อยู่จริงหรือผู้ใช้ถนน', 'Counts people in house registers, not the people who live there or use the roads'),
  }),
  Object.freeze({
    id: 'vehicles-new', file: () => '../administrativearea/data/trend/vehicles-new.json',
    area: at => provinceOf(at),
    label: () => L('รถจดทะเบียนใหม่', 'New vehicles'),
    source: () => L('กรมการขนส่งทางบก ผ่าน thai-auto-data และ CityMETER Administrative Area', 'Department of Land Transport, through thai-auto-data and CityMETER Administrative Area'),
    boundary: () => L('ประเทศและจังหวัดที่จดทะเบียน', 'country and province of registration'),
    note: () => L('นับตามจังหวัดที่จดทะเบียน ไม่ใช่ที่ใช้รถ และไม่ใช่จำนวนรถบนถนน', 'Counted by the province of registration, not where a vehicle is used, and not traffic'),
  }),
]);
export const setById = id => SETS.find(s => s.id === id) || SETS[0];

/** The set's document out of the file read, or null when the file is not what the page expects or lacks the area. */
export function docFor(set, json, at) {
  const doc = trendFromPack(json, set.id);
  return doc?.schema === TREND_SCHEMA && doc.measure?.id === set.id && doc.areas?.[set.area(at)] ? doc : null;
}

const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
/** The section: the statement about this dataset's own history, the switch, then one set in the module's own order; `t` marks a period. */
export function trendHtml({at, id = SETS[0].id, doc, state = 'ready', chip = '', nameOf = a => a, asOf = '', t = ''}) {
  const set = setById(id), of = set.area(at), other = of !== at;
  const tabs = `<div class="metric-switch" role="group" aria-label="${L('เลือกข้อมูลบริบท', 'Choose a context set')}">${SETS.map(s => `<button type="button" data-action="trend-set" data-id="${s.id}" aria-pressed="${s.id === set.id}">${esc(s.label())}</button>`).join('')}</div>`;
  const own = `<p>${asOf
    ? L(`ข้อมูลถนนของหน้านี้มีรอบเดียว คือ ${esc(asOf)} จึงยังไม่มีแนวโน้มของตัวเอง กราฟนี้เป็นบริบทของพื้นที่`, `The road data of this page is a single reading, ${esc(asOf)}, so it has no trend of its own. This chart is context about the area.`)
    : L('ข้อมูลถนนของหน้านี้ยังไม่มีแนวโน้มของตัวเอง กราฟนี้เป็นบริบทของพื้นที่', 'The road data of this page has no trend of its own yet. This chart is context about the area.')}</p>`;
  const head = `${own}${tabs}`;
  if (state === 'loading') return `${head}<p class="hint">${L('กำลังโหลดกราฟ…', 'Loading the chart…')}</p>`;
  if (!doc) return `${head}<p class="hint">${L('เปิดข้อมูลบริบทของพื้นที่นี้ไม่ได้ในตอนนี้ ส่วนอื่นของหน้ายังใช้ได้', 'The context of this area cannot be opened now. The rest of the page still works.')}</p>`;
  const chips = chipsOf(doc, of), on = chips.includes(chip) ? chip : chips.includes('5y') ? '5y' : 'all', options = {chip: on, lang: LANG_ID, nameOf};
  const read = [set.label(), set.source(), `${spanLabel(doc.time.start, doc.time.end, LANG_ID)}${doc.source?.retrievedAt ? ` · ${L('อ่าน', 'read')} ${dateLabel(doc.source.retrievedAt, LANG_ID)}` : ''}`, set.boundary()].join(' · ');
  return `${head}<section class="trend" data-schema="${TREND_SCHEMA}" data-measure="${set.id}" data-scale="${esc(doc.display?.scale || 'landometer-series-10-v8')}">
${other ? `<p class="trend-question">${L(`ตัวเลขนี้เป็นของ${esc(nameOf(of))}ทั้งพื้นที่`, `These figures are for the whole of ${esc(nameOf(of))}`)}</p>` : ''}<p class="trend-summary">${esc(summaryText(doc, of, options))}</p>${chartHtml(doc, of, {...options, t})}${badgeHtml(direction(doc, of, options), {lang: LANG_ID})}
<p class="trend-notes">${esc(capital(set.note()))}</p>
<details class="trend-table-fold"><summary>${L('ดูเป็นตาราง', 'View as a table')}</summary>${tableHtml(doc, of, options)}</details>${chipsHtml(doc, of, options)}
<p class="trend-source">${esc(read)}</p></section>`;
}
