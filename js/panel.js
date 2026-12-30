/**
 * CityMETER · Road Accessibility — the panel of an area (country, province, city, district, subdistrict), and the page as a table.
 *
 * It opens with how the streets join: which pattern most of the street length lies in, what that means for getting there, and
 * the same share elsewhere. The country opens with its cities side by side, because each has a road network of its own. How many
 * of the people around can come follows in a fold, as support for what the streets already say.
 *
 * Shares of the patterns are shares of street length, which adds up (data/access/areas.json, units.json); the kinds of frontage
 * are counts of cells (data/areas/*.json). In people an area is read by its middle place, among the places with at least 1,000
 * people around; circles overlap, so the figures of places are never added up. Every bar, card and row is a button: a pattern
 * stays on the map and lists the areas that hold most of it, an area opens its own panel. The page has no word for more or less
 * of a kind. The table says what the map says, in rows a screen reader and a keyboard can go through; it has no rank and no score.
 */
import {L, esc, insideKind, insideWord, kindOf, levelWord, parentOf, provinceOf} from './areas.js';
import {compass, distance, km, num, pct, share} from './format.js';
import {FRONTAGE_KINDS, frontageKind, kindByCode, PATTERNS, patternOf, ROAD_CLASSES, scheme, swatch} from './kinds.js';
import {estimate, frontageName, fromSource, gridNote, GRID_SHARE, otherKinds} from './site-card.js';
import {LEAST_PEOPLE, shareOf} from './catchment.js';
import {people, persons, spotName} from './drive-in.js';
import {canEnter} from './place.js';
import {citiesSection, cityCard, cityCounts, cityFacts, cityPlace, cityTitle, cityWord, examplesHtml, inPattern, leading, mainOf, mainWords, mixBar, MOST, OPEN, patternShare, patternsSection, peersOfCity, regionsSection, roundWords, streetKm, streetsFinding, throughOf} from './streets.js';

/** The code of the list of middle values of the 3 km circle, beside the codes of the kinds. */
export const REACH = 'R3';
export const cellsOf = a => a.cells9.road + a.cells9.service_or_track_only + a.cells9.no_road_in_source;
const total = record => Object.values(record).reduce((s, v) => s + v, 0);
/** The share of a kind of frontage among the small cells of an area, or the middle of its 3 km circles, 0–100; null without any. */
export const kindShare = (a, code) => (!a ? null : code === REACH ? a.reach3.p50 : share(a.frontage10[code], total(a.frontage10)));

/** The head of every area view: its level, its name and what lies above it. */
export function areaHead(at, areas, city = null) {
  const above = [];
  for (let up = parentOf(at); up && up !== 'TH'; up = parentOf(up)) above.push(areas.html(up, {word: true}));
  return `<header class="place-head"><p class="eyebrow">${esc(city ? cityWord(city.kind) : levelWord(at))}</p><h2>${areas.html(at, {word: !['country', 'city'].includes(kindOf(at))})}</h2>${above.length ? `<p class="hint">${above.join(' · ')}</p>` : ''}</header>`;
}

/** No release yet: said plainly, so an unpainted map is never read as “no roads”. */
export const noDataHtml = () => `<section class="finding" data-state="no-data"><h3>${L('ยังไม่มีข้อมูล', 'No data yet')}</h3>
<p>${L('หน้านี้เปิดใช้ได้แล้ว แต่ไฟล์ข้อมูลถนนรุ่นแรกยังไม่ขึ้น แผนที่จึงยังไม่ระบายสี ช่องว่างตรงนี้ไม่ได้แปลว่าไม่มีถนน และไม่ใช่ศูนย์', 'The page is up, but the first release of the road data is not. The map is therefore not coloured. Blank does not mean “no roads” here, and it is not zero.')}</p>
<p>${L('ระหว่างนี้ค้นหาพื้นที่และดูบริบทของพื้นที่ด้านล่างได้', 'Meanwhile you can search for an area and read its context below.')}</p></section>`;

/** The section of context: the statement that this dataset has no history of its own, then one set of the family. */
export const contextSection = html => `<section class="section" id="context"><div class="section-heading"><h3>${L('พื้นที่นี้เปลี่ยนไปอย่างไร', 'How the area has changed')}</h3><span class="hint">${L('บริบทของพื้นที่', 'context of the area')}</span></div><div id="trend-body" class="section">${html}</div></section>`;

/** Dataset · source · date · boundary, once at the end of every view. `access`: the head of the streets and the people, `people`: people are on view. */
export function provenance({release, day, boundary, model = true, access = null, people = false, monthOf = m => m}) {
  const date = release.asOf ? L(`ข้อมูล ณ ${day}`, `data as of ${day}`) : L('แหล่งไม่ได้ระบุวันที่', 'the source gives no date');
  return `<p class="provenance">${[L(`ชุดข้อมูล Road Accessibility รุ่น ${esc([release.release, access?.release].filter(Boolean).join(' + '))}`, `Dataset Road Accessibility, release ${esc([release.release, access?.release].filter(Boolean).join(' + '))}`), L('แหล่ง: © OpenStreetMap contributors (ODbL 1.0)', 'source: © OpenStreetMap contributors (ODbL 1.0)'), date,
    ...(access && people ? [L(`คน: ทะเบียนราษฎรเดือน${esc(monthOf(access.asOf.people))} ที่ CityMETER · Resident ประมาณลงบ้านแต่ละหลัง (ODbL 1.0)`, `people: the civil register of ${esc(monthOf(access.asOf.people))}, placed in homes by the model of CityMETER · Resident (ODbL 1.0)`)] : []),
    L(`ขอบเขต: ${boundary} ตามขอบของ CityMETER`, `boundary: ${boundary}, as CityMETER draws it`), ...(model ? [L('ค่าที่ติดป้ายประมาณการมาจากแบบจำลองโครงข่ายถนน', 'values marked as estimates come from a model of the road network')] : [])].join(' · ')}</p>`;
}

/** The limits of the patterns, from the release's own parameters; '' when it does not name them all. */
export function limitsText(limits) {
  const {smallLoopM: small, groupMinM: group, groupMaxM: widest, majorityPct: most, gridMinBlocks: blocks, fewJunctions: few, fewMetres: short} = limits || {};
  if (![small, group, widest, most, blocks, few, short].every(Number.isFinite)) return '';
  return L(`เกณฑ์ที่ใช้: ถนนในย่านรวมกันไม่ถึง ${distance(short)} หรือมีทางแยกไม่ถึง ${num(few)} แห่ง เรียกว่าถนนไม่กี่เส้น (ริมทะเลคิดเฉพาะส่วนที่เป็นแผ่นดิน) · นอกนั้นดูว่าถนนตั้งแต่ ${num(most)}% ของความยาวทะลุออกไปได้หรือเป็นทางตัน ไม่ถึงทั้งสองฝั่งเรียกว่าทะลุบ้าง ตันบ้าง · ฝั่งที่ทะลุเป็นตารางเมื่อถนนที่วนกลับได้ใน ${distance(small)} ยาวไม่น้อยกว่าส่วนที่เหลือ และมีบล็อกเล็กติดกันอย่างน้อย ${num(blocks)} บล็อก · หลังทางเข้าเดียวที่ถนนยาวไม่ถึง ${distance(group)} นับเป็นซอยตัน ตั้งแต่นั้นถึง ${distance(widest)} นับเป็นกลุ่มทางเข้าเดียว · ผู้จัดทำตั้งจากความหมายของคำ ไม่ได้ตั้งจากสัดส่วนของข้อมูล`,
    `The limits: under ${distance(short)} of street around, or fewer than ${num(few)} junctions, is called few roads (on a coast, for the part that is land) · otherwise the side with ${num(most)}% of the length or more names it, streets that lead through or streets that end; neither is called mixed · streets that lead through form a grid where those with a round of up to ${distance(small)} are at least as long as the rest and at least ${num(blocks)} small blocks lie side by side · less than ${distance(group)} of streets behind one entrance is a dead-end lane, from there to ${distance(widest)} a group with one way in · set by the author from what the words mean, not from shares of the data`);
}

/* ---------- the country ---------- */
/** The two cities the country's page opens with: the same pattern, two shares. */
const PAIR = Object.freeze(['CMI/M/03500102', 'BKK']);
function countryFinding({cities, areas, totals}) {
  const [a, b] = PAIR.map(id => cities.find(c => c.id === id)), nation = totals('TH')?.streets, count = kind => cities.filter(c => c.kind === kind).length, n = cityCounts(cities);
  const read = L(`อ่านจากถนน ${num(streetKm(nation))} กม. ทั่วประเทศ แล้วสรุปเป็นรายเมือง: เทศบาลนคร ${num(count('city'))} แห่ง เทศบาลเมือง ${num(count('town'))} แห่ง พัทยา และ ${num(count('khet'))} เขตของกรุงเทพฯ`, `Read from ${num(streetKm(nation))} km of street in the whole country, then summed up for ${num(count('city'))} city and ${num(count('town'))} town municipalities, Pattaya and the ${num(count('khet'))} districts of Bangkok`);
  const groups = n.all ? `<p>${L(`จาก ${num(n.all)} เมือง ถนนส่วนใหญ่ทะลุถึงกันได้ ${strong(num(n.through))} เมือง ส่วนใหญ่เป็นซอยตันหรืออยู่หลังทางเข้าเดียว ${strong(num(n.closed))} เมือง อีก ${strong(num(n.rest))} เมืองปนกัน ไม่มีฝั่งไหนถึง ${num(MOST)}%`, `Of ${num(n.all)} cities, in ${strong(num(n.through))} most streets lead through, in ${strong(num(n.closed))} most are dead-end lanes or lie behind one entrance, and in ${strong(num(n.rest))} neither side reaches ${num(MOST)}%`)}</p>` : '';
  if (!a || !b) return `<section class="finding" id="pattern"><h3 tabindex="-1">${L('แต่ละเมืองมีโครงสร้างถนนไม่เหมือนกัน', 'Every city has a road network of its own')}</h3>${groups}<p class="hint">${read}</p></section>`;
  const g = [a, b].map(c => patternShare(c.streets, 'grid')), ends = strong(pct(throughOf(b.streets).closed)), side = (c, name) => { const k = leading(c.streets); return `<li><button type="button" class="pair-row" data-action="open" data-id="${c.id}"><span class="pair-name">${name}</span>${mixBar(c.streets.k, PATTERNS.map(x => x.series))}<span class="pair-lead">${swatch(k.series)}<span>${esc(k.short())} <b class="data-number">${pct(patternShare(c.streets, k.code))}</b></span></span></button></li>`; };
  return `<section class="finding" id="pattern"><h3 tabindex="-1">${L(`ถนน ${pct(g[0])} ใน${areas.html(a.id, {word: true})}อยู่ใน${inPattern('grid')} กรุงเทพฯ มี ${pct(g[1])}`, `${pct(g[0])} of the streets in the city of ${areas.html(a.id)} lie ${inPattern('grid')}; in Bangkok, ${pct(g[1])}`)}</h3>
<ul class="pair">${side(a, areas.html(a.id))}${side(b, L('กรุงเทพฯ', 'Bangkok'))}</ul>
<p>${L(`ในเชียงใหม่ คนขับผ่านย่านได้หลายเส้น ในกรุงเทพฯ ถนน ${ends} เป็นซอยตันหรืออยู่หลังทางเข้าเดียว คนผ่านทางจึงรวมกันบนถนนที่ทะลุได้`, `In Chiang Mai people can drive through by many streets. In Bangkok ${ends} of the streets are dead ends or lie behind one entrance, so people who pass by gather on those that lead through`)} <span class="tag is-model">${L('ข้อสรุปจากโครงสร้างถนน', 'inferred from the streets')}</span></p>${groups}<p class="hint">${read}</p></section>`;
}
/** A place that shows each pattern plainly; tests/access-data.test.js reads each one in the release. */
export const PATTERN_PLACES = Object.freeze({
  grid: [[100.5005, 13.7520], 'เสาชิงช้า กรุงเทพฯ', 'Giant Swing, Bangkok'], blocks: [[100.5440, 13.7390], 'หลังสวน กรุงเทพฯ', 'Lang Suan, Bangkok'], mixed: [[100.5830, 13.7320], 'ทองหล่อ กรุงเทพฯ', 'Thong Lo, Bangkok'],
  deadends: [[100.7236, 13.8306], 'บางชัน กรุงเทพฯ', 'Bang Chan, Bangkok'], gated: [[100.6700, 13.9900], 'รังสิต คลองสาม ปทุมธานี', 'Rangsit Khlong Sam, Pathum Thani'], few: [[100.5650, 13.6900], 'บางกะเจ้า สมุทรปราการ', 'Bang Kachao, Samut Prakan'],
});
function patternsGuide({totals, only}) {
  const s = totals('TH')?.streets;
  return `<section class="section" id="kinds"><div class="section-heading"><h3 tabindex="-1">${L('ถนนหกแบบ และสิ่งที่ตามมา', 'Six patterns, and what follows from each')}</h3></div><ul class="pattern-guide">${PATTERNS.map(k => { const [point, th, en] = PATTERN_PLACES[k.code], v = patternShare(s, k.code);
    return `<li>${scheme(k, 'is-large')}<div><h4>${swatch(k.series)}${esc(k.name())}${v === null ? '' : `<small class="data-number">${L(`${pct(v)} ของถนนทั้งประเทศ`, `${pct(v)} of the country's streets`)}</small>`}</h4><p>${esc(k.read())}</p><p>${esc(k.means())}</p><p class="actions"><button type="button" class="link-button" data-action="only" data-id="${k.code}" aria-pressed="${only === k.code}">${only === k.code ? L('แสดงทุกแบบ', 'Show every pattern') : L('ดูเฉพาะแบบนี้บนแผนที่', 'Show it alone on the map')}</button><button type="button" class="link-button" data-action="point" data-id="${point.join(',')}">${L(`ดูของจริง: ${th}`, `See one: ${en}`)}</button></p></div></li>`; }).join('')}</ul>
<p class="hint">${L('ถนนใหญ่ที่ผ่านย่านไม่เปลี่ยนชื่อรูปแบบ ย่านตารางที่มีถนนสายหลักผ่านก็ยังเป็นตาราง', 'A main road through an area does not change its pattern: a grid stays a grid')}</p></section>`;
}
/** What the pattern is for: from the streets to who can come, without a count of visitors. */
const whySection = () => `<section class="section" id="why"><div class="section-heading"><h3>${L('โครงสร้างถนนบอกอะไรเรื่องคนที่จะมา', 'What the streets say about who will come')}</h3></div><dl class="why">
<div><dt>${L('ผ่านทาง หรือตั้งใจมา', 'Passing by, or meaning to come')}</dt><dd>${L('ย่านตารางและบล็อกใหญ่มีคนขับผ่านไปที่อื่นได้ ในซอยตันและหลังทางเข้าเดียวมีแต่คนที่อยู่หรือตั้งใจมา', 'Through a grid or large blocks people drive on to somewhere else; in dead-end lanes and behind one entrance there are only those who live there or mean to come')}</dd></div>
<div><dt>${L('มาจากฝั่งไหนได้', 'From which side')}</dt><dd>${L('แม่น้ำ ทางรถไฟ มอเตอร์เวย์ และเกาะกลางถนน ตัดบางฝั่งออกแม้อยู่ใกล้', 'Rivers, railways, motorways and medians cut off a side, however near it lies')}</dd></div>
<div><dt>${L('พึ่งถนนกี่เส้น', 'On how many roads it depends')}</dt><dd>${L('ยิ่งเข้าได้หลายเส้น ยิ่งไม่ต้องพึ่งเส้นใดเส้นหนึ่ง', 'The more roads lead in, the less it hangs on any one of them')}</dd></div></dl>
<p>${L('Landometer ศึกษาโครงสร้างถนนของแต่ละเมือง เพื่อใช้ประกอบการคาดการณ์ว่าใครจะมาถึงทำเล หน้านี้แสดงโครงสร้างถนน ไม่ได้คาดการณ์จำนวนผู้มาเยือน', 'Landometer studies the street network of each city as part of its work on who will reach a place. This page shows the streets; it does not forecast a number of visitors')}</p><p class="actions"><button type="button" class="btn quiet" data-action="table">${L('เทียบตัวเลขรายจังหวัด', 'Compare the provinces in a table')}</button></p></section>`;

/* ---------- the parts ---------- */
const cells = n => L(`${num(n)} ช่อง`, `${num(n)} cells`);
const strong = text => `<strong class="data-number">${text}</strong>`;
/** The areas inside that hold most of a pattern, a kind of frontage or the 3 km circle, by its share: each opens its panel. */
function insideList({at, areas, entry, totals, code, limit = 6}) {
  const reach = code === REACH, k = PATTERNS.find(p => p.code === code), kind = k || (reach ? null : kindByCode(code)?.kind), word = insideWord(at), least = insideKind(at) === 'subdistrict' ? 20 : 50;
  const value = id => (k ? (streetKm(totals(id)?.streets) >= 5 ? patternShare(totals(id).streets, code) : null) : (reach ? entry(id)?.reach3.n : entry(id)?.cells9.road) >= least ? kindShare(entry(id), code) : null);
  const all = areas.inside(at).map(id => ({id, v: value(id)})), rows = all.filter(r => r.v !== null && r.v > 0).sort((x, y) => y.v - x.v || (x.id < y.id ? -1 : 1));
  if (!rows.length) return '';
  const title = reach ? L(`ค่ากลางของแต่ละ${word}`, `Middle value of each of the ${word}`) : L(`${word}ที่มี “${kind.th}” เป็นสัดส่วนมากที่สุด`, `The ${word} with the largest share of “${kind.en}”`), small = all.some(r => r.v === null);
  return `<div class="inside-list" data-list="${code}"><h4 class="answer-sub">${esc(title)}</h4><ul class="bar-list">${rows.slice(0, limit).map(r => `<li><button type="button" class="bar-row no-mark${kind ? ` s${kind.series}` : ''}" data-action="open" data-id="${esc(r.id)}"><span class="bar-name">${areas.html(r.id)}</span><b class="bar-value data-number">${pct(r.v)}</b><span class="bar-track" aria-hidden="true"><i style="width:${r.v.toFixed(1)}%"></i></span></button></li>`).join('')}</ul>${small ? `<p class="hint">${k ? L(`ไม่รวม${word}ที่มีถนนไม่ถึง 5 กม.`, `Those with less than 5 km of street are left out`) : L(`ไม่รวม${word}ที่มีถนนไม่ถึง ${least} ช่อง`, `Those with fewer than ${least} cells with a road are left out`)}</p>` : ''}${rows.length > limit ? `<p class="actions"><button type="button" class="btn quiet" data-action="table">${L(`ดูทั้ง ${num(rows.length)} ${word}ในตาราง`, `See all ${num(rows.length)} ${word} in the table`)}</button></p>` : ''}</div>`;
}

/** The kinds of a list as bars to press, each with its share here and a mark at the share of the country. */
function kindBars(kinds, {a, nation, only}) {
  return `<ul class="bar-list">${kinds.map(k => { const v = kindShare(a, k.code), ref = nation ? kindShare(nation, k.code) : null;
    return `<li><button type="button" class="bar-row s${k.series}" data-action="only" data-id="${k.code}" aria-pressed="${only === k.code}" title="${esc(k.read())}">${swatch(k.series)}<span class="bar-name">${esc(k.name())}</span><b class="bar-value data-number">${v ? pct(v) : L('ไม่มี', 'none')}</b><span class="bar-track" aria-hidden="true">${v ? `<i style="width:${v.toFixed(1)}%"></i>` : ''}${ref === null ? '' : `<span class="ref" style="left:${ref.toFixed(1)}%"></span>`}</span></button></li>`; }).join('')}</ul>`;
}
/** The spread of the 3 km circle across the cells: from the lower to the upper quarter, the middle, and the grid. */
function reachSection(ctx, a) {
  const {p25, p50, p75, n} = a.reach3, open = ctx.list === REACH;
  if (!n) return '';
  const inside = insideKind(ctx.at);
  return `<section class="section" id="reach"><div class="section-heading"><h3>${L('วงรัศมี 3 กม. ไปถึงได้กี่ส่วน', 'How much of the 3 km circle is within reach')}</h3>${estimate()}</div>
<button type="button" class="reach-row" data-action="list" data-id="${REACH}" aria-pressed="${open}"${inside ? '' : ' disabled'}><span>${L('ค่ากลาง', 'Middle')}</span><span class="track" aria-hidden="true"><i style="left:${p25}%;width:${Math.max(p75 - p25, 1)}%"></i><span class="median" style="left:${p50}%"></span><span class="ref" style="left:${GRID_SHARE}%"></span></span><b class="data-number">${pct(p50)}</b></button>
<p>${L(`ครึ่งหนึ่งของช่องอยู่ระหว่าง <strong>${pct(p25)}</strong> ถึง <strong>${pct(p75)}</strong> นับจาก ${cells(n)}ที่มีถนนหรือทางบริการ`, `Half of the cells lie between <strong>${pct(p25)}</strong> and <strong>${pct(p75)}</strong>, out of ${cells(n)} with a road or a service way`)}${inside ? ` · ${L(`กดแถบเพื่อดูราย${insideWord(ctx.at)}`, `press the bar for each of the ${insideWord(ctx.at)}`)}` : ''}</p>${p25 === 0 ? `<p class="hint">${L('ช่องที่แหล่งข้อมูลไม่มีเส้นทางให้ขับมาถึงนับเป็น 0% ในค่ากลางของพื้นที่', 'Cells that the source has no route to count as 0% in the middle value of an area')}</p>` : ''}${gridNote()}${open ? insideList({...ctx, code: REACH}) : ''}</section>`;
}

function frontageFold(ctx, a, nation) {
  const {only, folds, at} = ctx, all = total(a.frontage10), chosen = /^F\d$/.test(only) ? only : '', beside = at === 'TH' ? null : nation;
  if (!all) return '';
  return `<details class="fold" data-fold="frontage"${folds.frontage || chosen ? ' open' : ''}><summary>${L('ถนนที่ผ่านแต่ละช่อง', 'The road through each cell')}</summary><div class="fold-body">${kindBars(FRONTAGE_KINDS, {a, nation: beside, only})}
<p class="hint">${L(`% ของช่องกว้างราว 143 ม. ที่มีทาง ${cells(all)} ช่องที่มีหลายแบบนับแบบเดียว เริ่มจากถนนสายหลัก`, `% of its ${cells(all)} about 143 m wide with any way; a cell with several kinds counts once, main roads first`)}${beside ? L(` · ขีดตั้งคือทั้งประเทศ ${cells(total(beside.frontage10))}`, ` · the upright mark is the country, ${cells(total(beside.frontage10))}`) : ''} · ${L('ซูมใกล้ขึ้นเพื่อเห็นบนแผนที่', 'zoom in to see them on the map')}</p>${chosen ? insideList({...ctx, code: chosen}) : ''}</div></details>`;
}
function lengthFold(ctx, a) {
  return `<details class="fold" data-fold="length"${ctx.folds.length ? ' open' : ''}><summary>${L('ความยาวถนนแยกตามขนาด', 'Road length by size')}</summary><div class="fold-body"><dl class="facts">${ROAD_CLASSES.map(c => `<div class="fact"><dt>${esc(c.name())}</dt><dd class="data-number">${km(a.km[c.code], a.km[c.code] < 100 ? 1 : 0)}</dd></div>`).join('')}</dl><p class="hint">${L('ความยาวเส้นถนนในแหล่งข้อมูล ถนนทางคู่นับทั้งสองฝั่ง จึงไม่ใช่ระยะทางของสายทาง', 'Length of the lines in the source; both carriageways of a divided road count, so this is not the length of routes')}</p></div></details>`;
}
function blankFold(ctx, a) {
  const all = cellsOf(a), row = (name, n) => `<div class="fact"><dt>${name}</dt><dd class="data-number">${pct(share(n, all))}<small>${cells(n)}</small></dd></div>`;
  return `<details class="fold" data-fold="blank"${ctx.folds.blank ? ' open' : ''}><summary>${L('ที่ไม่มีถนนในแหล่งข้อมูล', 'Where the source has no road')}</summary><div class="fold-body"><dl class="facts">${row(L('มีถนน', 'With a road'), a.cells9.road)}${row(L('มีเฉพาะทางบริการหรือทางลูกรัง', 'Service ways or tracks only'), a.cells9.service_or_track_only)}${row(L('ไม่มีถนนในแหล่งข้อมูล', 'No road in the source'), a.cells9.no_road_in_source)}</dl>
<p class="hint">${L(`จากช่องกว้างราว 380 ม. ทั้งหมด ${cells(all)} ในพื้นที่ รวมป่า ภูเขา และน้ำ`, `Of all ${cells(all)} about 380 m wide in the area, forest, mountains and water included`)}</p><p class="actions"><button type="button" class="btn quiet" data-action="none" aria-pressed="${ctx.none}">${ctx.none ? L('ซ่อนลายบนแผนที่', 'Hide the hatching on the map') : L('แสดงเป็นลายบนแผนที่', 'Show them hatched on the map')}</button></p></div></details>`;
}

/** The people around, as support: how much of the circle can come, and where. Open while the map shows it. */
function peopleFold(ctx, name) {
  if (!has(ctx.totals(ctx.at))) return '';
  return `<details class="fold" data-fold="people"${ctx.folds.people || ['people', 'share'].includes(ctx.measure) ? ' open' : ''}><summary>${L('คนรอบทำเลมาถึงได้แค่ไหน', 'How many of the people around can come')}</summary><div class="fold-body">${peopleFinding(ctx, name)}${spotLists(ctx, name)}${insidePeople(ctx)}</div></details>`;
}
function reachFold(ctx, a) { const body = reachSection(ctx, a); return body ? `<details class="fold" data-fold="reach"${ctx.folds.reach || ctx.list === REACH ? ' open' : ''}><summary>${L('ขับเข้ามาถึงได้กี่ส่วนของวง 3 กม.', 'From how much of the 3 km circle cars can drive in')}</summary><div class="fold-body">${body}</div></details>` : ''; }

/**
 * The panel of an area. ctx: {at, areas, entry(at) → its counts of roads, totals(at) → its totals of streets and people, cities,
 * examples, spots, measure, only, list, none, folds, cityGroup, allCities, release, accessHead, day, loading}. An area with no
 * totals in this release says so; it is not shown as zero.
 */
export function areaPanel(ctx) {
  const {at, areas, entry, totals, cities, release, day, accessHead = null, only} = ctx, country = at === 'TH', kind = kindOf(at), a = entry(at), r = totals(at), city = cities?.find(c => c.id === at) || null, s = city?.streets || r?.streets || null;
  const name = areas.html(at, {word: kind !== 'province'}), head = country ? '' : areaHead(at, areas, city), boundary = country ? L('ประเทศไทย จังหวัด และเขตเทศบาล', 'Thailand, its provinces and its municipalities') : name, source = provenance({release, day, boundary, access: accessHead, people: Boolean(r?.m), monthOf: ctx.monthOf});
  if (!a && !s) return `${head}<section class="finding"><h3>${ctx.loading ? L('กำลังโหลดตัวเลขของพื้นที่…', 'Loading the figures of the area…') : L('ไม่มียอดรวมของพื้นที่นี้ในข้อมูลรุ่นนี้', 'This release has no totals for this area')}</h3>${ctx.loading ? '' : `<p>${L('แผนที่และคำตอบของทำเลยังใช้ได้', 'The map and the answers for places still work')}</p>`}</section>${contextSection('')}`;
  const folds = `<div class="folds">${peopleFold(ctx, name)}${a ? `${reachFold(ctx, a)}${frontageFold(ctx, a, entry('TH'))}${lengthFold(ctx, a)}${blankFold(ctx, a)}` : ''}</div>`;
  if (country) return `${s ? countryFinding(ctx) : ''}<p class="hint">${L('กดแผนที่เพื่อเจาะลงไปจนถึงทำเล หรือค้นชื่อเมือง', 'Press the map to go down to a place, or search for a city')}</p>${s ? `${regionsSection({streetsAt: code => ctx.totals(code)?.streets, only})}${citiesSection({cities, areas, group: ctx.cityGroup, only, all: ctx.allCities})}${patternsGuide(ctx)}${whySection()}` : ''}${folds}${contextSection('')}${source}`;
  const nation = totals('TH')?.streets, up = totals(provinceOf(at))?.streets, peers = city ? peersOfCity(city, cities) : null, lead = mainOf(s, {whole: Boolean(city)})?.k, chosen = PATTERNS.some(k => k.code === only) ? only : lead?.code;
  const beside = [...(peers && lead ? [{name: L(`${esc(peers.word)} ${num(peers.list.length)} แห่ง ค่ากลาง`, `${num(peers.list.length)} ${esc(peers.word)}, middle`), value: middle(peers.list.map(c => patternShare(c.streets, lead.code)))}] : []), ...(!city && at.includes('/') && up ? [{name: areas.html(provinceOf(at)), streets: up}] : []), ...(nation ? [{name: L('ทั้งประเทศ', 'the country'), streets: nation}] : [])];
  const mine = kind === 'province' && at !== 'BKK' ? cities.filter(c => c.id.startsWith(`${at}/M/`)) : [];
  return `${head}${s ? streetsFinding({s, name, beside, whole: Boolean(city)}) : ''}${city ? cityFacts(city, cities) : ''}${s ? patternsSection({s, only, beside: peers ? c => middle(peers.list.map(x => patternShare(x.streets, c))) : nation ? c => patternShare(nation, c) : null, besideName: peers ? L(`ค่ากลางของ${esc(peers.word)}`, `the middle of the ${esc(peers.word)}`) : L('ทั้งประเทศ', 'the country'), more: insideKind(at) && chosen ? insideList({...ctx, code: chosen}) : ''}) : ''}${examplesHtml(ctx.examples?.filter(e => patternShare(s, e.code) > 0), areas)}${mine.length ? `<section class="section" id="cities"><div class="section-heading"><h3>${L('เมืองในจังหวัดนี้', 'Cities of this province')}</h3></div><ul class="city-cards">${mine.sort((x, y) => streetKm(y.streets) - streetKm(x.streets)).map(c => cityCard(c, {areas})).join('')}</ul></section>` : ''}${folds}${contextSection('')}${source}`;
}
const middle = list => { const v = list.filter(x => x !== null).sort((a, b) => a - b); return v.length ? v[(v.length - 1) >> 1] : null; };
/** The finding in one sentence, for screen readers and the closed sheet of a phone; in HTML, since a name can be Thai on an English page. */
export function areaSentence({at, areas, totals, cities}) {
  const city = cities?.find(c => c.id === at), main = mainOf(city?.streets || totals(at)?.streets, {whole: Boolean(city)}), name = areas.html(at, {word: kindOf(at) !== 'province'});
  return main ? mainWords(main, name) : name;
}

/* ---------- the area in people ---------- */
const has = r => Boolean(r?.m);

/** How much of the circle can come, in the middle place of an area. */
export function peopleFinding({at, areas, totals}, name) {
  const r = totals(at), nation = totals('TH'), up = at.includes('/') ? totals(provinceOf(at)) : null;
  if (!has(r)) return `<section class="section" id="people-around"><p>${L(`ไม่มีทำเลใน${name}ที่มีคนอยู่รอบ ๆ ถึง ${num(LEAST_PEOPLE)} คน จึงไม่บอกเป็นสัดส่วน กดแผนที่เพื่อดูทีละทำเลได้`, `No place in ${name} has ${num(LEAST_PEOPLE)} people around it, so no share is given. Press the map to read a single place`)}</p></section>`;
  const beside = at === 'TH' ? '' : [has(up) ? `${areas.html(provinceOf(at))} ${strong(pct(up.share[1]))}` : '', has(nation) ? L(`ทั้งประเทศ ${strong(pct(nation.share[1]))}`, `the country ${strong(pct(nation.share[1]))}`) : ''].filter(Boolean).join(' · ');
  return `<section class="section" id="people-around"><div class="section-heading"><h3>${L(`ทำเลกลาง ๆ ใน${name} คนในวงรัศมี 3 กม. ขับมาถึงได้ราว ${pct(r.share[1])}`, `At the middle place in ${name}, about ${pct(r.share[1])} of the people within 3 km can drive in`)}</h3>${estimate()}</div>
<p>${L(`คือราว ${strong(people(r.in3[1]))} จาก ${strong(persons(r.all3[1]))}`, `That is about ${strong(people(r.in3[1]))} of ${strong(persons(r.all3[1]))}`)}${beside ? ` · ${L('เทียบกับ ', 'beside ')}${beside}` : ''}</p><p class="hint">${L(`ค่ากลางของทำเล ${num(r.m)} ช่องที่มีคนรอบข้างตั้งแต่ ${num(LEAST_PEOPLE)} คน ครึ่งหนึ่งได้ระหว่าง ${pct(r.share[0])} ถึง ${pct(r.share[2])} · นับคนตามทะเบียนราษฎรที่ขับไม่เกิน 3 กม.`, `The middle of ${num(r.m)} places with at least ${num(LEAST_PEOPLE)} people around; half of them lie between ${pct(r.share[0])} and ${pct(r.share[2])} · people of the civil register, a drive of up to 3 km`)}</p></section>`;
}

const spotRow = (s, areas, most, i, value) => { const share = shareOf(s.in3, s.all3); return `<li><button type="button" class="spot-row" data-action="nine" data-id="${esc(s.cell)}"><span class="spot-n data-number" aria-hidden="true">${i + 1}</span><span class="spot-name">${spotName(s, areas)}<small>${L(`จาก ${persons(s.all3)}ในวง`, `of ${persons(s.all3)} around`)}${share === null ? '' : ` · ${pct(share)}`}</small></span><b class="spot-value data-number">${people(value(s))}</b><span class="bar-track" aria-hidden="true"><i style="width:${((100 * value(s)) / most).toFixed(1)}%"></i></span></button></li>`; };
/** Two short lists of places: where most people can come, and where the circle promises more than the roads give. */
export function spotLists({areas, spots}, name) {
  if (!spots) return '';
  if (spots.state === 'loading') return `<section class="section" id="spots"><div class="section-heading"><h3>${L('ทำเลที่คนขับมาถึงได้มากที่สุด', 'Where most people can drive in')}</h3></div><p class="hint">${L('กำลังอ่านทำเลในพื้นที่…', 'Reading the places of the area…')}</p></section>`;
  const list = (id, title, note, rows, value) => (!rows?.length ? '' : `<section class="section" id="${id}"><div class="section-heading"><h3>${title}</h3>${estimate()}</div><ol class="spot-list">${rows.map((s, i) => spotRow(s, areas, value(rows[0]), i, value)).join('')}</ol><p class="hint">${note}</p></section>`);
  return `${list('spots', L('ทำเลที่คนขับมาถึงได้มากที่สุด', 'Where most people can drive in'), L(`คนตามทะเบียนราษฎรที่ขับไม่เกิน 3 กม. มาถึงได้ แต่ละแห่งห่างกันอย่างน้อย ${spots.apart} กม. กดเพื่อดูว่ามาจากฝั่งไหน`, `Registered people within a 3 km drive; each place at least ${spots.apart} km from the next. Press one to see from which side they come`), spots.top, s => s.in3)}
${list('hollow', L('วงรัศมีดูมีคนเยอะ แต่มาถึงได้น้อย', 'A full circle, but few can come'), L(`จำนวนคนที่อยู่ในวง 3 กม. แต่ต้องขับไกลกว่านั้น จากทำเลที่คนมาถึงได้ไม่เกิน ${pct(spots.limit)}`, `People within 3 km who have to drive farther than that, at places that no more than ${pct(spots.limit)} can reach`), spots.hollow, s => s.all3 - s.in3)}`;
}
/** The areas inside, by the people who can come to their middle place. */
export function insidePeople({at, areas, totals}, limit = 6) {
  if (!insideKind(at)) return '';
  const all = areas.inside(at).map(id => ({id, r: totals(id)})), rows = all.filter(x => has(x.r) && x.r.m >= 10).sort((a, b) => b.r.in3[1] - a.r.in3[1] || (a.id < b.id ? -1 : 1)), most = rows[0]?.r.in3[1] || 1, word = insideWord(at);
  if (rows.length < 2) return '';
  return `<section class="section" id="inside"><div class="section-heading"><h3>${L(`เทียบราย${word}`, `By ${word}`)}</h3>${estimate()}</div><ul class="bar-list">${rows.slice(0, limit).map(({id, r}) => `<li><button type="button" class="bar-row no-mark" data-action="open" data-id="${esc(id)}"><span class="bar-name">${areas.html(id)}<small>${L(`${pct(r.share[1])} ของคนในวง`, `${pct(r.share[1])} of the circle`)}</small></span><b class="bar-value data-number">${people(r.in3[1])}</b><span class="bar-track" aria-hidden="true"><i style="width:${((100 * r.in3[1]) / most).toFixed(1)}%"></i></span></button></li>`).join('')}</ul>
<p class="hint">${L('คนที่ขับมาถึงทำเลกลาง ๆ ของแต่ละพื้นที่ได้', 'People who can drive in to the middle place of each area')}</p>${rows.length > limit ? `<p class="actions"><button type="button" class="btn quiet" data-action="table">${L(`ดูทั้ง ${num(rows.length)} ${word}ในตาราง`, `See all ${num(rows.length)} ${word} in the table`)}</button></p>` : ''}</section>`;
}
/* ---------- the page as a table ---------- */
const dash = '–', number = v => ({text: v === null || v === undefined || v === '' ? dash : v, number: true}), word = text => ({text, number: true, word: true});
const kindCell = (kind, more = '') => ({html: kind ? `<span class="cell-kind">${swatch(kind.series)}<span>${esc(kind.short())}${more ? ` ${esc(more)}` : ''}</span></span>` : dash});
const head = (text, isNumber = false) => ({text, number: isNumber});

/** The areas inside `at` (the areas beside it when nothing lies inside): {title, hint, heads, rows: [{id, action, name, cells, selected}]}. */
export function areaTable({at, areas, entry, totals, only = ''}) {
  const scopeAt = ['subdistrict', 'city'].includes(kindOf(at)) ? parentOf(at) : at, word = insideWord(scopeAt), pattern = PATTERNS.find(k => k.code === only), kind = pattern || (only ? kindByCode(only)?.kind : null), code = kind && !/^(C|S)/.test(only) ? only : '';
  const rows = areas.inside(scopeAt).map(id => ({id, a: entry(id), s: totals(id)?.streets || null})), value = r => (pattern ? patternShare(r.s, code) : kindShare(r.a, code));
  if (code) rows.sort((x, y) => (value(y) ?? -1) - (value(x) ?? -1) || (x.id < y.id ? -1 : 1));
  return {
    title: `${areas.html(scopeAt, {word: !['country', 'province'].includes(kindOf(scopeAt))})} · ${num(rows.length)} ${esc(word)}`,
    hint: `${code ? L(`เรียงตามสัดส่วนของ “${kind.th}”`, `In the order of the share of “${kind.en}”`) : L('เรียงตามรหัสพื้นที่ กดชื่อเพื่อเปิดพื้นที่', 'In the order of the area codes; press a name to open it')} · ${L(`รูปแบบเป็น % ของความยาวถนน รูปแบบหลักดูจากเมืองและชุมชน เมื่อย่านที่มีถนนไม่กี่เส้นมีเกิน ${num(OPEN)}%`, `patterns are % of street length; the main one is that of the towns and villages where areas with few roads hold over ${num(OPEN)}%`)}`,
    heads: [head(L('พื้นที่', 'Area')), ...(code && !pattern ? [head(kind.short(), true)] : []), head(L('รูปแบบหลัก', 'Main pattern')), ...PATTERNS.map(k => head(k.short(), true)), head(L('ถนน (กม.)', 'Streets (km)'), true), head(L('วง 3 กม. ค่ากลาง (ประมาณการ)', '3 km circle, middle value (estimate)'), true), head(L('ไม่มีถนนในแหล่ง', 'No road in the source'), true)],
    rows: rows.map(({id, a, s}) => ({id, action: 'open', name: areas.html(id), selected: id === at, cells: [...(code && !pattern ? [number(pct(kindShare(a, code)))] : []), kindCell(mainOf(s)?.k), ...PATTERNS.map(k => number(pct(patternShare(s, k.code)))), number(s ? num(streetKm(s)) : null), number(a?.reach3.n ? pct(a.reach3.p50) : null), number(a ? pct(share(a.cells9.no_road_in_source, cellsOf(a))) : null)]})),
  };
}
/** Every city side by side: its patterns in % of street length, its blocks and corners. */
export function cityTable({cities, areas, only = ''}) {
  const k = PATTERNS.find(p => p.code === only) || PATTERNS[0], rows = cities.filter(c => c.kind !== 'capital' || c.id === 'BKK').sort((x, y) => (patternShare(y.streets, k.code) ?? -1) - (patternShare(x.streets, k.code) ?? -1) || (x.id < y.id ? -1 : 1));
  return {
    title: L(`${num(rows.length)} เมืองและเขต`, `${num(rows.length)} cities and districts`), hint: `${L(`เรียงตามสัดส่วนของ “${k.th}” เป็น % ของความยาวถนน`, `In the order of the share of “${k.en}”, in % of street length`)}`,
    heads: [head(L('เมือง', 'City')), head(L('ชนิด', 'Kind')), ...PATTERNS.map(p => head(p.short(), true)), head(L('วนรอบบล็อกหนึ่ง', 'Round one block'), true), head(L('มุมฉาก', 'Square corners'), true), head(L('บล็อกเล็ก', 'Small blocks'), true), head(L('ถนน (กม.)', 'Streets (km)'), true)],
    rows: rows.map(c => ({id: c.id, action: 'open', name: cityTitle(c, areas), selected: false, cells: [word(cityPlace(c, areas)), ...PATTERNS.map(p => number(pct(patternShare(c.streets, p.code)))), number(c.loop ? distance(c.loop) : null), number(c.square === null ? null : pct(c.square)), number(num(c.blocks)), number(num(streetKm(c.streets)))]})),
  };
}

/** The areas inside `at` read in people: their middle place, the most first. */
export function peopleTable({at, areas, totals, least}) {
  const parent = ['subdistrict', 'city'].includes(kindOf(at)) ? parentOf(at) : at, rows = areas.inside(parent).map(id => ({id, r: totals(id)})).sort((x, y) => (y.r?.m ? y.r.in3[1] : -1) - (x.r?.m ? x.r.in3[1] : -1) || (x.id < y.id ? -1 : 1)), mid = (r, k) => (r?.m ? people(r[k][1]) : null);
  return {
    title: `${areas.html(at, {word: kindOf(at) !== 'country' && kindOf(at) !== 'province'})} · ${num(rows.length)} ${esc(insideWord(parent))}`,
    hint: L(`ค่ากลางของทำเลที่มีคนรอบข้างตั้งแต่ ${num(least)} คน เป็นประมาณการ เรียงจากคนที่ขับมาถึงได้มากไปน้อย`, `The middle of the places with at least ${num(least)} people around, an estimate; the most people who can drive in first`),
    heads: [head(L('พื้นที่', 'Area')), head(L('คนที่ขับมาถึงได้', 'Can drive in'), true), head(L('คนในวง 3 กม.', 'People within 3 km'), true), head(L('มาถึงได้จริง', 'Share who can'), true), head(L('มาถึงได้ถ้ายอมขับ 5 กม.', 'Share within a 5 km drive'), true), head(L('ขาออกเทียบขาเข้า', 'Leaving against coming'), true), head(L('ทำเลที่นับ', 'Places counted'), true)],
    rows: rows.map(({id, r}) => ({id, action: 'open', name: areas.html(id), selected: id === at, cells: [number(mid(r, 'in3')), number(mid(r, 'all3')), number(r?.m ? pct(r.share[1]) : null), number(r?.m ? pct(r.near) : null), number(r?.m ? pct(r.out) : null), number(r ? num(r.m) : null)]})),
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
    heads: [head(L('ตำแหน่ง', 'Position')), head(L('ถนนที่ผ่าน', 'Roads that pass')), head(L('ลึกจากถนนสายหลัก (ประมาณการ)', 'From a main road (estimate)'), true), head(L('ออกได้กี่ทาง', 'Ways out')), head(L('วง 3 กม. (ประมาณการ)', '3 km circle (estimate)'), true), head(L('ถนนรอบ ๆ', 'Streets around'))],
    rows: cells.map(c => {
      const f = c.front, s = c.streets, kind = f ? frontageKind(f.frontage) : null, open = canEnter(f), others = f ? otherKinds(f) : [];
      return {id: c.cell, action: 'pick', selected: c.ring === 0, name: c.ring === 0 ? L('ทำเลที่เลือก', 'The chosen place') : L(`${compass(c.bearing)} ${distance(c.metres)}`, `${distance(c.metres)} ${compass(c.bearing)}`),
        cells: [c.outside ? {text: L('นอกประเทศไทย', 'Outside Thailand')} : kind ? {html: `<span class="cell-kind">${swatch(kind.series)}<span>${esc(frontageName(f))}${others.length ? `<small>${L('และ', 'and')} ${others.map(k => esc(k.short())).join(' · ')}</small>` : ''}</span></span>`} : {text: L('ไม่มีถนนในแหล่ง', 'No road in the source')},
          open && f.depthMain === 0 ? word(L('สายหลักผ่าน', 'main road here')) : number(open ? distance(f.depthMain) : null), {text: !open || f.exitDepth === null ? dash : f.single ? L('ทางเดียว', 'One') : L('มากกว่าหนึ่งทาง', 'More than one')},
          number(!open || s?.reach3 == null ? null : pct(s.reach3)), c.kind === undefined ? {text: dash} : {text: roundWords(c.kind)}]};
    }),
  };
}
