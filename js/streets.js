/**
 * CityMETER · Road Accessibility — the streets: how they join round every place, what that makes of a whole city, and the words
 * and drawings the page says it with (pure; no map, no page).
 *
 * The contract is docs/data-contract.md (`roadaccessibility-streets/1`), written by pipeline/18_streets.py and 19_cities.py.
 * Round a cell of about 380 m, with the six beside it, every street is one of five things (js/kinds.js PARTS): a car can go
 * round and come back within 1 km, or within 2 km; it leads through but the way round is longer; it is a dead-end lane; or it
 * lies with others behind one entrance. The first three lead through, the last two end; the side with 60% of the length or
 * more names the pattern, unless there is hardly any street at all (js/kinds.js). A main road through the middle changes nothing, and neither does it matter whether blocks meet at crossroads or at T-junctions, as most Thai streets do.
 *
 * The totals of an area are lengths of street, so they add up: `k` by the pattern round the cell a street lies in, `p` by what
 * the street itself is, `d` the divided roads, in hundreds of metres. A city also has its blocks, the way its streets point
 * (18 bearings of ten degrees, the first north–south), the middle round and the share of square corners.
 */
import {EN, L, esc, provinceOf} from './areas.js';
import {hexOf, underParents} from './cells.js';
import {compass, distance, num, pct} from './format.js';
import {PARTS, patternOf, PATTERNS, scheme, swatch} from './kinds.js';

export const CONTRACT = 'roadaccessibility-streets/1';
/** Added to the kind of a cell with no ordinary road of its own (service ways or tracks only). */
const NO_STREET = 8;
const fault = message => Object.assign(new Error(message), {phase: 'data-schema'});
const sum = list => list.reduce((s, v) => s + v, 0);
const strong = text => `<strong class="data-number">${text}</strong>`;
const about = text => L(`ราว ${text}`, `about ${text}`);

/* ---------- the files ---------- */
/** The first part of data/access/<CODE>.bin → the streets round every cell of a province. */
export function openStreets({meta, tables}) {
  const {parents, cells} = tables;
  if (meta.schema !== CONTRACT || meta.part !== 0 || !parents || !cells) throw fault('Not the streets of a province');
  const reader = underParents(parents, cells.pos, cells.n, 9, 7);
  return {
    ...reader, code: meta.province, release: meta.release, n: cells.n, cells,
    /** The pattern of a row, 1–6, or 0 where the cell has only service ways or tracks. */
    kindAt: row => (cells.kind[row] & NO_STREET ? 0 : cells.kind[row]),
    read(row) {
      const own = !(cells.kind[row] & NO_STREET), kind = cells.kind[row] & 7;
      return {own, kind, parts: PARTS.map(([id]) => cells[id][row]), blocks: cells.blocks[row], loop: cells.loop[row] * 20, square: cells.square[row], ways: cells.ways[row], km: cells.length[row] / 10};
    },
  };
}
/** The first part of data/access/TH.bin → {6, 7}: the pattern that holds the most street length in each wide cell. */
export function openStreetsOverview({meta, tables}) {
  if (meta.schema !== CONTRACT) throw fault('Not the country view of the streets');
  const level = res => {
    const table = tables[`cells${res}`], parents = tables[`parents${res}`];
    if (!table || !parents) throw fault('Not the country view of the streets');
    return {...underParents(parents, table.pos, table.n, res, 5), n: table.n, kind: table.kind, share: table.share};
  };
  return {6: level(6), 7: level(7)};
}

/* ---------- the totals of an area ---------- */
/** All the street length of an area in kilometres. */
export const streetKm = s => (s ? sum(s.k) / 10 : 0);
/** The share of an area's street length that lies in a pattern, 0–100; null without streets. */
export const patternShare = (s, code) => { const all = s ? sum(s.k) : 0, i = PATTERNS.findIndex(k => k.code === code); return all > 0 && i >= 0 ? (100 * s.k[i]) / all : null; };
/** The pattern that holds the most of it. */
export const leading = s => (s && sum(s.k) > 0 ? PATTERNS[s.k.indexOf(Math.max(...s.k))] : null);
/** The middle value of a pattern's share across a list of areas. */
export function middleShare(list, code) { const v = list.map(c => patternShare(c.streets, code)).filter(x => x !== null).sort((a, b) => a - b); return v.length ? v[(v.length - 1) >> 1] : null; }

/** Where a pattern is, in a sentence: “63% ของถนนใน … อยู่ในย่านที่ถนนเป็นตาราง”. */
const IN = Object.freeze({
  grid: ['ย่านที่ถนนเป็นตาราง', 'in a street grid'], blocks: ['ย่านบล็อกใหญ่', 'among large blocks'], mixed: ['ย่านที่ทะลุบ้างตันบ้าง', 'among streets that partly lead through'],
  deadends: ['ย่านซอยตัน', 'among dead-end lanes'], gated: ['ย่านที่ถนนใช้ทางเข้าเดียว', 'where a group of streets has one way in'], few: ['ย่านที่มีถนนไม่กี่เส้น', 'where there are few roads'],
});
export const inPattern = code => L(...IN[code]);

/* ---------- drawings ---------- */
/** The mix of an area or a place as one bar of 100: values with the series that colours them. The words stand beside it. */
export const mixBar = (values, series) => { const all = sum(values); return `<span class="mix-bar" aria-hidden="true">${values.map((v, i) => (v > 0 ? `<i class="s${series[i]}" style="flex-grow:${((100 * v) / all).toFixed(1)}"></i>` : '')).join('')}</span>`; };
const PATTERN_SERIES = PATTERNS.map(k => k.series);
/**
 * Where the streets of a city point: 36 petals of ten degrees, north up; the area of a petal, not its length, follows the length
 * of street that runs that way. Each street counts in both its directions, so the drawing is the same upside down.
 */
export function cityRose(bearings, {large = false} = {}) {
  const most = Math.max(...bearings, 1), at = (r, deg) => [50 + r * Math.sin((deg * Math.PI) / 180), 50 - r * Math.cos((deg * Math.PI) / 180)].map(v => v.toFixed(1)).join(' ');
  const petals = Array.from({length: 36}, (_, i) => { const r = 46 * Math.sqrt(bearings[i % 18] / most); return r < 0.5 ? '' : `M50 50L${at(r, i * 10 - 4.6)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${at(r, i * 10 + 4.6)}Z`; }).join('');
  const drawing = `<circle cx="50" cy="50" r="47.5"/><path d="${petals}"/>`; // the large one is drawn for 150 px, so that its one word has the size the page gives it
  return `<svg class="city-rose${large ? ' is-large' : ''}" viewBox="${large ? '0 -14 150 164' : '0 0 100 100'}" aria-hidden="true" focusable="false">${large ? `<g transform="scale(1.5)">${drawing}</g><text x="75" y="-2">${L('เหนือ', 'N')}</text>` : drawing}</svg>`;
}
/** Two bearings a quarter turn apart that hold the most street: {turn (0–80 degrees east of north), share}. */
export function axisOf(bearings) {
  const all = sum(bearings), pair = i => [i - 1, i, i + 1].reduce((s, k) => s + bearings[(k + 18) % 18] + bearings[(k + 27) % 18], 0);
  if (!all) return null;
  let best = 0;
  for (let i = 1; i < 9; i++) if (pair(i) > pair(best)) best = i;
  return {turn: best * 10, share: (100 * pair(best)) / all};
}
/** Streets spread evenly over all bearings put a third of their length within ten degrees of any two that stand square. */
const PLAIN = 50;
export function axisWords(bearings) {
  const a = axisOf(bearings);
  if (!a) return '';
  if (a.share < PLAIN) return L('ถนนทอดไปหลายทิศ ไม่มีแนวไหนเด่น', 'The streets run in many directions; no pair of bearings stands out');
  const line = deg => L(`${compass(deg)}–${compass(deg + 180)}`, `${compass(deg)}–${compass(deg + 180)}`), tilt = a.turn > 45 ? a.turn - 90 : a.turn;
  if (Math.abs(tilt) === 0) return L(`${strong(pct(a.share))} ของถนนทอดสองแนวหลัก คือ${line(0)} และ${line(90)}`, `${strong(pct(a.share))} of the streets run along two lines, ${line(0)} and ${line(90)}`);
  if (Math.abs(tilt) >= 35) return L(`${strong(pct(a.share))} ของถนนทอดเฉียงสองแนว คือ${line(45)} และ${line(135)}`, `${strong(pct(a.share))} of the streets run along two slanting lines, ${line(45)} and ${line(135)}`);
  return L(`${strong(pct(a.share))} ของถนนทอดสองแนวตั้งฉากกัน เอียงจากแนวเหนือ–ใต้ราว ${num(Math.abs(tilt))}° ไปทาง${tilt > 0 ? 'ตะวันออก' : 'ตะวันตก'}`, `${strong(pct(a.share))} of the streets run along two square lines, turned about ${num(Math.abs(tilt))}° ${tilt > 0 ? 'east' : 'west'} of north`);
}

/* ---------- the six patterns ---------- */
/** The patterns as rows to press: the scheme, the name, the share here, and a mark at the share it is read beside. */
export function patternRows({s, beside = null, only = ''}) {
  return `<ul class="bar-list pattern-list">${PATTERNS.map(k => { const v = patternShare(s, k.code), ref = beside ? beside(k.code) : null;
    return `<li><button type="button" class="bar-row s${k.series}" data-action="only" data-id="${k.code}" aria-pressed="${only === k.code}" title="${esc(k.read())}">${scheme(k)}<span class="bar-name">${esc(k.name())}</span><b class="bar-value data-number">${v ? pct(v) : L('ไม่มี', 'none')}</b><span class="bar-track" aria-hidden="true">${v ? `<i style="width:${v.toFixed(1)}%"></i>` : ''}${ref === null ? '' : `<span class="ref" style="left:${ref.toFixed(1)}%"></span>`}</span></button></li>`; }).join('')}</ul>`;
}
/** What a pattern looks like and what it means for getting there. */
export const patternWords = k => `<div class="pattern-words">${scheme(k, 'is-large')}<div><p><strong>${esc(k.name())}</strong> ${esc(k.read())}</p><p>${esc(k.means())}</p></div></div>`;

/** From this share on, one side of the two sums of throughOf speaks for the whole area: the author's judgement. */
export const MOST = 60;

/* ---------- cities ---------- */
const CITY = Object.freeze({
  city: ['เทศบาลนคร', 'City municipality', 'city municipalities'], town: ['เทศบาลเมือง', 'Town municipality', 'town municipalities'], special: ['เขตปกครองพิเศษ', 'Special city', 'special cities'],
  khet: ['เขตใน กทม.', 'Bangkok district', 'districts of Bangkok'], capital: ['เมืองหลวง', 'Capital', 'capitals'],
});
export const cityWord = kind => L(CITY[kind][0], CITY[kind][1]);
/** The name of a city; while the names of Bangkok's districts are on their way a mark stands in for them, never a code. */
export const cityTitle = (city, areas) => (areas.known(city.id) ? areas.html(city.id) : '…');
/** The kind of a city and its province, unless its own name says the province: two towns are called Kamphaeng Phet. */
export function cityPlace(city, areas) {
  const province = provinceOf(city.id), told = ['khet', 'capital'].includes(city.kind) || areas.name(city.id) === areas.name(province);
  return `${esc(cityWord(city.kind))}${told ? '' : ` · ${areas.html(province)}`}`;
}
/** The cities a city is read beside, by its kind; Bangkok and Pattaya stand beside the city municipalities. */
export function peersOfCity(city, cities) { const kind = CITY[city.kind] && ['city', 'town', 'khet'].includes(city.kind) ? city.kind : 'city', list = cities.filter(c => c.kind === kind && sum(c.streets.k) > 0); return {kind, list, word: L(CITY[kind][0], CITY[kind][2])}; }

/** The cities the page opens with: known names whose streets differ; the reader finds every other one in the lists. */
export const FIRST_CITIES = Object.freeze(['CMI/M/03500102', 'UDN/M/03410102', 'AYA/M/03140102', 'BKK', 'RET/M/04450102', 'NST/M/03800102', 'KKN/M/03400102', 'PKT/M/03830102', 'NBI/M/03120102', 'SKA/M/03901101', 'CBI/M/3200408', 'NAN/M/04550102']);
export const CITY_GROUPS = Object.freeze([['first', 'เมืองเด่น', 'Known cities'], ['city', 'เทศบาลนครและพัทยา', 'Cities'], ['town', 'เทศบาลเมือง', 'Towns'], ['khet', 'เขตใน กทม.', 'Bangkok']]);

/** One city as a card to press: where its streets point, its name, its mix and the pattern it is read for. */
export function cityCard(city, {areas, code = ''}) {
  const k = code ? PATTERNS.find(p => p.code === code) : leading(city.streets), v = k ? patternShare(city.streets, k.code) : null;
  return `<li><button type="button" class="city-card" data-action="open" data-id="${esc(city.id)}">${cityRose(city.rose)}<span class="city-name">${cityTitle(city, areas)}<small>${cityPlace(city, areas)}</small></span>${mixBar(city.streets.k, PATTERN_SERIES)}<span class="city-lead">${k ? `<b class="data-number">${v ? pct(v) : '0%'}</b> ${esc(k.short())}` : ''}</span></button></li>`;
}
/** The cities of a group in the order the page shows them: by the share of the chosen pattern, else of the grid; the first ones as listed. */
export function citiesOf(group, cities, code = '') {
  const known = new Map(cities.map(c => [c.id, c])), by = c => patternShare(c.streets, code || 'grid') ?? -1;
  const list = group === 'first' ? FIRST_CITIES.map(id => known.get(id)).filter(Boolean) : cities.filter(c => c.kind === group || (group === 'city' && c.kind === 'special'));
  return group === 'first' && !code ? list : list.filter(c => sum(c.streets.k) > 0).sort((a, b) => by(b) - by(a) || (a.id < b.id ? -1 : 1));
}
/** The names on the map of the country are its cities, each with the pattern most of its streets lie in; with a pattern chosen, the cities it leads in, by its share. */
export function cityChips(cities, {areas, only = '', most = 60}) {
  const code = PATTERNS.some(k => k.code === only) ? only : '', first = c => { const i = FIRST_CITIES.indexOf(c.id), n = FIRST_CITIES.length; return i >= 0 ? i : c.kind === 'town' ? n + 1 : n; };
  return cities.filter(c => c.kind !== 'khet').map(c => ({c, k: leading(c.streets), center: areas.info(c.id)?.label || c.at})).filter(x => x.k && x.center && (!code || x.k.code === code))
    .sort((a, b) => (code ? patternShare(b.c.streets, code) - patternShare(a.c.streets, code) : first(a.c) - first(b.c)) || streetKm(b.c.streets) - streetKm(a.c.streets) || (a.c.id < b.c.id ? -1 : 1)).slice(0, most)
    .map(({c, k, center}) => { const v = pct(patternShare(c.streets, k.code)); return {id: c.id, name: areas.name(c.id), series: k.series, note: code ? v : '', title: `${areas.name(c.id, {word: true})}: ${k.name()} ${v}`, thai: areas.isThaiOnly(c.id), center}; });
}
/** How many cities lead through, are mostly closed, or neither, by the two sums of throughOf. */
export function cityCounts(cities) {
  const list = cities.filter(c => ['city', 'town', 'special'].includes(c.kind)).map(c => throughOf(c.streets)).filter(Boolean), through = list.filter(t => t.through >= MOST).length, closed = list.filter(t => t.closed >= MOST).length;
  return {all: list.length, through, closed, rest: list.length - through - closed};
}
const SHOWN = 12;
/** City beside city: the finding of the whole page, in drawings. */
export function citiesSection({cities, areas, group = 'first', only = '', all = false}) {
  if (!cities?.length) return '';
  const code = PATTERNS.some(k => k.code === only) ? only : '', list = citiesOf(group, cities, code), k = code ? PATTERNS.find(p => p.code === code) : null, count = {city: citiesOf('city', cities).length, town: citiesOf('town', cities).length, khet: citiesOf('khet', cities).length};
  return `<section class="section" id="cities"><div class="section-heading"><h3 tabindex="-1">${L('เทียบเมืองต่อเมือง', 'City beside city')}</h3></div>
<p>${L('ภาพกลมคือทิศที่ถนนในเมืองทอดไป แฉกยาวคือมีถนนไปทางนั้นมาก แถบสีคือถนนของเมืองแบ่งตามรูปแบบ', 'The round drawing shows which way the streets run: a long petal, much street that way. The bar divides the streets of the city by pattern')}</p>
<div class="segmented is-wrap" role="group" aria-label="${L('กลุ่มเมือง', 'Group of cities')}">${CITY_GROUPS.map(([id, th, en]) => `<button type="button" data-action="cities" data-id="${id}" aria-pressed="${id === group}">${L(th, en)}${count[id] ? ` <small class="data-number">${num(count[id])}</small>` : ''}</button>`).join('')}</div>
${k ? `<p class="hint">${L(`เรียงตามสัดส่วนของ “${k.th}”`, `In the order of the share of “${k.en}”`)} · <button type="button" class="link-button" data-action="only" data-id="${code}">${L('ยกเลิก', 'clear')}</button></p>` : group === 'first' ? '' : `<p class="hint">${L('เรียงตามสัดส่วนของตาราง เลือกรูปแบบด้านล่างเพื่อเรียงตามแบบอื่น', 'In the order of the share of street grids; choose a pattern below for another order')}</p>`}
<ul class="city-cards">${list.slice(0, all ? undefined : SHOWN).map(c => cityCard(c, {areas, code})).join('')}</ul>
<p class="actions">${list.length > SHOWN && !all ? `<button type="button" class="btn quiet" data-action="cities-all">${L(`ดูครบ ${num(list.length)} แห่ง`, `Show all ${num(list.length)}`)}</button>` : ''}<button type="button" class="btn quiet" data-action="city-table">${L('ดูตัวเลขของทุกเมือง', 'The figures of every city')}</button></p></section>`;
}

/** The part of a city's panel that only a city has: the drawing, its two lines and four figures beside those of its peers. */
export function cityFacts(city, cities) {
  const {list, word} = peersOfCity(city, cities), mid = f => { const v = list.map(f).filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[(v.length - 1) >> 1] : null; };
  const fact = (name, value, note) => `<div class="fact"><dt>${name}${note ? `<small>${note}</small>` : ''}</dt><dd class="data-number">${value}</dd></div>`, among = v => (v === null || v === '' ? '' : L(`${esc(word)} ค่ากลาง ${v}`, `${esc(word)}, middle ${v}`));
  const facts = [
    fact(L('วนรอบบล็อกหนึ่ง', 'Round one block'), city.loop ? about(distance(city.loop)) : '–', among(mid(c => c.loop || NaN) ? distance(mid(c => c.loop || NaN)) : '')),
    fact(L('แยกที่ตัดเป็นมุมฉาก', 'Junctions that meet square'), city.square === null ? '–' : pct(city.square), among(mid(c => c.square ?? NaN) === null ? '' : pct(mid(c => c.square ?? NaN)))),
    fact(L('บล็อกเล็กทั้งหมด', 'Small blocks'), num(city.blocks), ''),
    fact(L('ถนนรวม', 'Streets'), `${num(streetKm(city.streets))} ${L('กม.', 'km')}`, L('ถนนที่มีเกาะกลางนับครั้งเดียว', 'a divided road counts once')),
  ];
  return `<section class="section" id="city-rose"><div class="section-heading"><h3>${L('ถนนที่นี่ทอดไปทางไหน', 'Which way the streets run')}</h3></div><div class="rose-pair">${cityRose(city.rose, {large: true})}<div><p>${axisWords(city.rose)}</p><p class="hint">${L('แฉกยาวคือมีถนนไปทางนั้นมาก สี่แฉกชัดคือวางผังเป็นแนวฉาก กระจายรอบคือถนนโค้งตามน้ำหรือโตขึ้นเอง', 'A long petal means much street that way. Four clear petals: laid out square. Spread all round: the streets bend with the water or grew by themselves')}</p></div></div>
<dl class="facts">${facts.join('')}</dl></section>`;
}

/* ---------- regions ---------- */
/** The six regions of the National Geographic Committee, with Bangkok and its five neighbours taken out of the centre: [id, Thai, English, provinces]. */
export const REGIONS = Object.freeze([
  ['north', 'ภาคเหนือ', 'North', 'CMI CRI LPG LPN MSN NAN PRE PYO UTT'],
  ['northeast', 'ภาคอีสาน', 'Northeast', 'ACR BKN BRM CPM KKN KSN LEI MDH MKM NBP NKI NMA NPM RET SNK SRN SSK UBN UDN YST'],
  ['centre', 'ภาคกลาง', 'Centre', 'ATG AYA CNT KPT LRI NSN NYK PCT PLK PNB SBR SKM SPB SRI STI UTI'],
  ['capital', 'กรุงเทพฯ และปริมณฑล', 'Bangkok area', 'BKK NBI NPT PTE SKN SPK'],
  ['east', 'ภาคตะวันออก', 'East', 'CBI CCO CTI PRI RYG SKW TRT'],
  ['west', 'ภาคตะวันตก', 'West', 'KRI PBI PKN RBR TAK'],
  ['south', 'ภาคใต้', 'South', 'CPN KBI NST NWT PKT PLG PNA PTN RNG SKA SNI STN TRG YLA'],
].map(([id, th, en, codes]) => Object.freeze({id, th, en, codes: Object.freeze(codes.split(' '))})));
/** What the towns and villages of every region are: the street length of its provinces by the first five patterns, areas with few roads left out; the regions of one pattern together, the highest share first. */
export function regionsOf(streetsAt) {
  const list = REGIONS.map(r => { const k = [0, 0, 0, 0, 0]; for (const code of r.codes) { const s = streetsAt(code); if (s) k.forEach((_, i) => { k[i] += s.k[i]; }); } const all = sum(k), lead = k.indexOf(Math.max(...k)); return {...r, k, all, lead: PATTERNS[lead], share: all ? (100 * k[lead]) / all : 0}; });
  return list.every(r => r.all > 0) ? list.sort((a, b) => a.lead.id - b.lead.id || b.share - a.share) : [];
}
const JOINS = Object.freeze({grid: ['เป็นตาราง', 'grids'], blocks: ['เป็นบล็อกใหญ่', 'large blocks'], mixed: ['ทะลุบ้าง ตันบ้าง', 'mixed'], deadends: ['เป็นซอยตัน', 'dead-end lanes'], gated: ['ใช้ทางเข้าเดียว', 'one way in']});
/** Region beside region: what the colours of the country map say. */
export function regionsSection({streetsAt, only = ''}) {
  const list = regionsOf(streetsAt);
  if (!list.length) return '';
  const first = list.filter((r, i) => i === 0 || r.lead !== list[i - 1].lead), title = first.map(r => L(r.th + JOINS[r.lead.code][0], `${r.en}: ${JOINS[r.lead.code][1]}`)).join(L(' ', ' · '));
  return `<section class="section" id="regions"><div class="section-heading"><h3>${first.length > 1 ? title : L('ถนนของแต่ละภาค', 'The streets of every region')}</h3></div>
<p>${L('สีบนแผนที่คือแบบที่พบมากที่สุดของเมืองและชุมชนในแต่ละช่อง แถบข้างล่างรวมเป็นรายภาค', 'The colours of the map are the most common pattern of the towns and villages in each cell; the bars add them up by region')}</p>
<ul class="pair is-regions">${list.map(r => `<li><button type="button" class="pair-row" data-action="only" data-id="${r.lead.code}" aria-pressed="${only === r.lead.code}"><span class="pair-name">${L(r.th, r.en)}</span>${mixBar(r.k, PATTERN_SERIES)}<span class="pair-lead">${swatch(r.lead.series)}<span>${esc(r.lead.short())} <b class="data-number">${pct(r.share)}</b></span></span></button></li>`).join('')}</ul>
<p class="hint">${L('% ของความยาวถนนในย่านที่มีถนนพอ ไม่นับย่านที่มีถนนไม่กี่เส้น · แบ่ง 6 ภาคตามคณะกรรมการภูมิศาสตร์แห่งชาติ แยกกรุงเทพฯ กับ 5 จังหวัดรอบ ๆ จากภาคกลาง · กดหนึ่งแถวเพื่อดูแบบนั้นบนแผนที่', '% of the street length in areas with enough streets, areas with few roads left out · the six regions of the National Geographic Committee, with Bangkok and five provinces around it taken out of the Centre · press a row to see its pattern on the map')}</p></section>`;
}

/* ---------- an area ---------- */
/** An area's streets by what each one is: those that lead through, divided roads with them, and those that end; the two make 100%. `few` is the share that lies where there are few roads. */
export function throughOf(s) { const all = s && sum(s.k) ? sum(s.p) + (s.d || 0) : 0, closed = all ? (100 * (s.p[3] + s.p[4])) / all : 0; return all ? {through: 100 - closed, closed, few: patternShare(s, 'few'), town: patternShare(s, 'grid') + patternShare(s, 'blocks')} : null; }
/** What the mix makes of people passing by: an inference from how the streets join, said as one. */
export function throughWords(s) {
  const t = throughOf(s);
  if (!t) return '';
  if (t.few >= MOST) return L(`ถนน ${strong(pct(t.few))} อยู่ในย่านที่มีถนนไม่กี่เส้น คนผ่านทางอยู่บนถนนไม่กี่สายที่เชื่อมชุมชน`, `${strong(pct(t.few))} of the streets lie where there are few roads: people who pass by keep to the few that join the settlements`);
  if (t.closed >= MOST) return L(`ถนน ${strong(pct(t.closed))} เป็นซอยตันหรืออยู่หลังทางเข้าเดียว คนผ่านทางจึงรวมกันบนถนนที่ทะลุได้ไม่กี่เส้น ทำเลบนถนนเหล่านั้นกับทำเลในซอยต่างกันมาก`, `${strong(pct(t.closed))} of the streets are dead ends or lie behind one entrance, so people who pass by gather on the few that lead through: a place on one of those and a place in a lane differ widely`);
  if (t.through >= MOST && t.few > t.town) return L(`ถนน ${strong(pct(t.through))} ทะลุถึงกันได้ แต่ ${strong(pct(t.few))} อยู่ในย่านที่มีถนนไม่กี่เส้น คนผ่านทางจึงมีหลายเส้นให้เลือกเฉพาะในชุมชน`, `${strong(pct(t.through))} of the streets lead through, but ${strong(pct(t.few))} lie where there are few roads, so people have several ways to pass only inside the settlements`);
  if (t.through >= MOST) return L(`ถนน ${strong(pct(t.through))} ทะลุถึงกันได้ คนผ่านทางจึงกระจายไปหลายเส้น ทำเลที่ไม่ติดถนนใหญ่ก็ยังอยู่บนทางผ่านได้`, `${strong(pct(t.through))} of the streets lead through, so people who pass by spread over many of them, and a place off the main road can still lie on their way`);
  return L(`ถนน ${strong(pct(t.through))} ทะลุถึงกันได้ อีก ${strong(pct(t.closed))} เป็นซอยตันหรืออยู่หลังทางเข้าเดียว คนผ่านทางจึงต่างกันมากตามว่าทำเลอยู่ส่วนไหน`, `${strong(pct(t.through))} of the streets lead through and ${strong(pct(t.closed))} are dead ends or lie behind one entrance, so who passes by depends much on which part a place stands in`);
}
/** Where more than this share of an area's streets lies where there are few roads, as in any province, the page speaks of its towns and villages and leaves those out: the author's judgement. */
export const OPEN = 10;
/** The share of a pattern among an area's streets where there are enough of them. */
export const townShare = (s, code) => { const held = s ? sum(s.k) - s.k[5] : 0, i = PATTERNS.findIndex(k => k.code === code); return held > 0 && i >= 0 && i < 5 ? (100 * s.k[i]) / held : null; };
/** The pattern an area is said to have: {k, v: its share, next: the second, towns: whether areas with few roads are left out}. A city is always read whole, and so is an area with next to no town (under 2 km, or a twentieth of its streets). */
export function mainOf(s, {whole = false} = {}) {
  if (!leading(s)) return null;
  const all = sum(s.k), held = all - s.k[5], towns = !whole && patternShare(s, 'few') > OPEN && held >= Math.max(20, all / 20), of = towns ? townShare : patternShare;
  const list = PATTERNS.slice(0, towns ? 5 : 6).map(k => ({k, v: of(s, k.code)})).sort((a, b) => b.v - a.v || a.k.id - b.k.id);
  return {...list[0], next: list[1], towns, of};
}
/** The same as a sentence. */
export function mainWords(main, name) {
  const {k, v, next, towns} = main, where = inPattern(k.code);
  if (v > 50) return towns ? L(`ในเมืองและชุมชนของ${name} ถนน ${pct(v)} อยู่ใน${where}`, `In the towns and villages of ${name}, ${pct(v)} of the streets lie ${where}`) : L(`${pct(v)} ของถนนใน${name} อยู่ใน${where}`, `${pct(v)} of the streets of ${name} lie ${where}`);
  const most = [L(`มากที่สุดคือ${esc(k.name())} ${pct(v)} และ${esc(next.k.name())} ${pct(next.v)}`, `the most are ${esc(k.name().toLowerCase())}, ${pct(v)}, and ${esc(next.k.name().toLowerCase())}, ${pct(next.v)}`)];
  return towns ? L(`เมืองและชุมชนของ${name}ไม่มีแบบไหนเกินครึ่ง ${most}`, `No pattern makes up half of the towns and villages of ${name}: ${most}`) : L(`${name}ไม่มีแบบไหนเกินครึ่ง ${most}`, `No pattern makes up half of ${name}: ${most}`);
}
/** The finding of an area: the pattern of its towns, what the mix makes of passing by, and the same share elsewhere. */
export function streetsFinding({s, name, beside = [], whole = false}) {
  const main = mainOf(s, {whole});
  if (!main) return `<section class="finding" id="pattern"><h3>${L(`ไม่มีถนนในแหล่งข้อมูลของ${name}`, `The source has no street in ${name}`)}</h3></section>`;
  const {k} = main, compare = beside.map(b => { const x = (b.streets ? main.of(b.streets, k.code) : null) ?? b.value; return x === null || x === undefined ? '' : `${b.name} ${strong(pct(x))}`; }).filter(Boolean);
  return `<section class="finding" id="pattern"><h3 tabindex="-1">${mainWords(main, name)}</h3>
${mixBar(s.k, PATTERN_SERIES)}<p>${throughWords(s)} <span class="tag is-model">${L('ข้อสรุปจากโครงสร้างถนน', 'inferred from the streets')}</span></p>${patternWords(k)}${compare.length ? `<p class="hint">${L(`“${k.th}” ที่อื่น`, `“${k.en}” elsewhere`)}: ${compare.join(' · ')}</p>` : ''}</section>`;
}
/** Its patterns, one by one: a press keeps one on the map and lists where it is. */
export function patternsSection({s, beside = null, besideName = '', only = '', title = '', more = ''}) {
  if (!leading(s)) return '';
  const chosen = PATTERNS.find(k => k.code === only);
  return `<section class="section" id="kinds"><div class="section-heading"><h3>${title || L('รูปแบบถนนทั้งหกแบบ', 'The six patterns')}</h3></div>${patternRows({s, beside, only})}
<p class="hint">${L(`% ของความยาวถนนทั้งหมด ${num(streetKm(s))} กม.`, `% of all ${num(streetKm(s))} km of street`)}${beside ? L(` · ขีดตั้งคือ${besideName}`, ` · the upright mark is ${besideName}`) : ''} · ${L('กดหนึ่งแบบเพื่อดูบนแผนที่', 'press one to see it on the map')}</p>${chosen ? patternWords(chosen) : ''}${more}</section>`;
}
/** Places of an area where a pattern is plain to see: [{code, cell, at}]. */
export function examplesHtml(list, areas) {
  if (!list?.length) return '';
  return `<section class="section" id="examples"><div class="section-heading"><h3>${L('ไปดูของจริงในพื้นที่นี้', 'See it on the ground')}</h3></div><ul class="example-list">${list.map(e => { const k = PATTERNS.find(p => p.code === e.code); return `<li><button type="button" class="spot-row" data-action="nine" data-id="${esc(e.cell)}">${scheme(k)}<span class="spot-name">${areas.html(e.at, {word: true})}<small>${esc(k.name())} · ${e.note}</small></span></button></li>`; }).join('')}</ul></section>`;
}
/** Where each pattern shows best among the rows a caller allows: the largest share of what makes it, then the most street. */
export function examplesOf(h3, streets, allowed, {least = 4} = {}) {
  const best = new Map(), {cells} = streets, score = {1: r => cells.blocks[r] * cells.small[r], 2: r => cells.large[r] * Math.min(cells.length[r], 120), 4: r => cells.stub[r] * Math.min(cells.length[r], 150), 5: r => cells.group[r] * Math.min(cells.length[r], 150)};
  for (let i = 0; i < streets.parents; i++) { const [from, to] = streets.rows(i); for (let r = from; r < to; r++) { const kind = streets.kindAt(r), f = score[kind]; if (!f || cells.length[r] < 10 * least) continue; const v = f(r), b = best.get(kind); if ((!b || v > b.v) && allowed(i, r)) best.set(kind, {v, r}); } }
  return [...best].sort((a, b) => a[0] - b[0]).map(([kind, {r}]) => { const cell = hexOf(streets.id(r)), [lat, lng] = h3.cellToLatLng(cell), x = streets.read(r); return {code: patternOf(kind).code, cell, point: [lng, lat], note: noteOf(kind, x)}; });
}
const noteOf = (kind, x) => (kind === 1 ? L(`${num(x.blocks)} บล็อกเล็กในย่านเดียว`, `${num(x.blocks)} small blocks in one area`) : kind === 2 ? L(`วนรอบบล็อกราว ${distance(x.loop)}`, `about ${distance(x.loop)} round a block`) : kind === 4 ? L(`ซอยตัน ${pct(x.parts[3])} ของถนน`, `${pct(x.parts[3])} dead-end lanes`) : L(`${pct(x.parts[4])} ของถนนอยู่หลังทางเข้าเดียว`, `${pct(x.parts[4])} behind one entrance`));

/* ---------- a place ---------- */
const ROUND = Object.freeze({
  grid: ['ถนนรอบทำเลนี้เป็นตาราง', 'The streets around form a grid'], blocks: ['รอบทำเลนี้เป็นบล็อกใหญ่ ถนนทะลุถึงกัน', 'Large blocks around, with streets that lead through'], mixed: ['ถนนรอบทำเลนี้ทะลุบ้าง ตันบ้าง', 'Some streets around lead through, some end'],
  deadends: ['รอบทำเลนี้ส่วนใหญ่เป็นซอยตัน', 'Mostly dead-end lanes around'], gated: ['รอบทำเลนี้ส่วนใหญ่เป็นถนนที่ใช้ทางเข้าเดียว', 'Mostly streets behind one entrance around'], few: ['รอบทำเลนี้มีถนนไม่กี่เส้น', 'Few roads around'],
});
/** The pattern of a place in a few words, for the tip, the table and the closed sheet of a phone. */
export const roundWords = kind => { const k = patternOf(kind); return k ? L(...ROUND[k.code]) : L('มีเฉพาะทางบริการหรือทางลูกรัง', 'Service ways or tracks only'); };

/** From this share on, the streets of the other side are worth a line beside the name: the author's judgement. */
export const OTHER = 20;
/** The share of the streets round a place that its name leaves out: those that end where most lead through, or lead through where most end. Null where it is small, or where the name says it all. */
export function otherShare({kind, parts}) { const ends = parts[3] + parts[4], v = kind === 1 || kind === 2 ? ends : kind === 4 || kind === 5 ? 100 - ends : 0; return sum(parts) && v >= OTHER ? v : null; }
const otherWords = (x, v) => (x.kind < 3 ? L(`แต่ถนนอีก ${strong(pct(v))} เป็นซอยตันหรืออยู่หลังทางเข้าเดียว ดูว่าถนนตรงทำเลเป็นแบบไหน`, `Yet ${strong(pct(v))} of the streets are dead ends or lie behind one entrance: look which kind the place stands on`)
  : L(`แต่ถนนอีก ${strong(pct(v))} ทะลุออกไปได้ ดูว่าถนนตรงทำเลเป็นแบบไหน`, `Yet ${strong(pct(v))} of the streets lead through: look which kind the place stands on`));
/** The first answer about a place: the pattern round it, what the streets are made of, and the ways that lead on. */
export function placeStreets(x) {
  const k = x && patternOf(x.kind);
  if (!k) return '';
  const total = sum(x.parts), ways = x.ways ? L(`มีถนนทะลุออกนอกย่านราว ${strong(num(x.ways))} เส้น`, `About ${strong(num(x.ways))} streets lead on out of it`) : L('ไม่มีถนนเส้นไหนทะลุออกนอกย่าน', 'No street leads on out of it');
  const fact = (name, value, note = '') => `<div class="fact"><dt>${name}${note ? `<small>${note}</small>` : ''}</dt><dd class="data-number">${value}</dd></div>`;
  const facts = [x.blocks ? fact(L('บล็อกเล็กในย่าน', 'Small blocks around'), num(x.blocks)) : '', x.loop ? fact(L('วนรอบบล็อกหนึ่ง', 'Round one block'), about(distance(x.loop)), L('ค่ากลางของถนนที่วนกลับได้ใน 2 กม.', 'middle of the streets that come back within 2 km')) : '',
    x.blocks >= 4 ? fact(L('แยกที่ตัดเป็นมุมฉาก', 'Junctions that meet square'), pct(x.square)) : '', fact(L('ถนนรวมในย่าน', 'Streets around'), `${num(x.km, 1)} ${L('กม.', 'km')}`, L('ไม่นับถนนที่มีเกาะกลาง', 'divided roads left out'))].join('');
  const other = otherShare(x), title = x.kind === 2 && x.parts[0] >= x.parts[1] + x.parts[2] ? L('ถนนรอบทำเลนี้ทะลุถึงกัน แต่มีบล็อกเล็กไม่กี่บล็อก', 'The streets around lead through, but form few blocks') : roundWords(x.kind);
  return `<section class="finding" id="pattern"><h3 tabindex="-1">${title}</h3><p>${ways} · ${esc(k.means())}</p>${other === null ? '' : `<p>${otherWords(x, other)}</p>`}
${total ? `${mixBar(x.parts, PARTS.map(p => p[1]))}<ul class="part-key">${PARTS.map(([, series, words], i) => (x.parts[i] ? `<li>${swatch(series)}<span>${words()}</span><b class="data-number">${pct(x.parts[i])}</b></li>` : '')).join('')}</ul>` : `<p class="hint">${L('ในย่านนี้มีแต่ถนนที่มีเกาะกลาง', 'Only divided roads run here')}</p>`}
<dl class="facts">${facts}</dl><p class="hint">${L('ย่าน คือช่องกว้างราว 380 ม. ที่ทำเลอยู่ กับอีก 6 ช่องที่ล้อมรอบ นับจากเส้นถนนในแหล่งข้อมูล ถนนส่วนบุคคลและซอยที่แหล่งยังไม่วาดอาจขาดไป', 'Around: the cell about 380 m wide that holds the place, and the six beside it. Counted from the lines of the source, which can miss private roads and small lanes')}</p></section>`;
}
export {EN};
