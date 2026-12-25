/**
 * CityMETER · Road Accessibility — the panel of an area (country, province, district, subdistrict).
 *
 * Every figure is a count of cells of that area or a middle value across them (data/areas/*.json); nothing is added from the
 * windows or the circles of single cells. A share stands beside the same share of the country, with the number of cells both
 * are taken from. Every bar and tile is a button: it keeps that kind on the map and lists the areas inside that hold it, and
 * each of those opens its own panel. The list follows the share itself; the page has no word for more or less of a kind.
 */
import {L, esc, insideKind, insideWord, kindOf, levelWord, parentOf} from './areas.js';
import {km, num, pct, share} from './format.js';
import {FABRIC_KINDS, FRONTAGE_KINDS, kindByCode, ROAD_CLASSES, swatch} from './kinds.js';
import {estimate, fromSource, gridNote, GRID_SHARE} from './site-card.js';

/** The code of the list of middle values of the 3 km circle, beside the codes of the kinds. */
export const REACH = 'R3';
export const cellsOf = a => a.cells9.road + a.cells9.service_or_track_only + a.cells9.no_road_in_source;
const total = record => Object.values(record).reduce((s, v) => s + v, 0);
/** The share of a kind in an area, 0–100: streets among the cells with a road, frontage among the small cells; null without any. */
export const kindShare = (a, code) => (!a ? null : code.startsWith('FT') ? share(a.fabric[code], a.cells9.road) : code === REACH ? a.reach3.p50 : share(a.frontage10[code], total(a.frontage10)));
/** The kind a panel leads with: the most common one of the country; elsewhere the one that stands out most against the country. */
export function leadingKind(a, nation, at) {
  const by = at === 'TH' || !nation ? k => a.fabric[k.code] : k => kindShare(a, k.code) - kindShare(nation, k.code);
  return a.cells9.road ? FABRIC_KINDS.reduce((best, k) => (by(k) > by(best) ? k : best)) : null;
}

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

/** Dataset · source · date · boundary, once at the end of every view. */
export function provenance({release, day, boundary, model = true}) {
  const date = release.asOf ? L(`ข้อมูล ณ ${day}`, `data as of ${day}`) : L('แหล่งไม่ได้ระบุวันที่', 'the source gives no date');
  return `<p class="provenance">${[L(`ชุดข้อมูล Road Accessibility รุ่น ${esc(release.release)}`, `Dataset Road Accessibility, release ${esc(release.release)}`), L('แหล่ง: © OpenStreetMap contributors (ODbL 1.0)', 'source: © OpenStreetMap contributors (ODbL 1.0)'), date,
    L(`ขอบเขต: ${boundary} ตามขอบของ CityMETER`, `boundary: ${boundary}, as CityMETER draws it`), ...(model ? [L('ค่าที่ติดป้ายประมาณการมาจากแบบจำลองโครงข่ายถนน', 'values marked as estimates come from a model of the road network')] : [])].join(' · ')}</p>`;
}

/** The limits of the four columns of the kinds, from the release's own parameters; '' when it does not name them all. */
export function limitsText(parameters) {
  const {p0MaxJunctions: few, p1MinDeadEndShare: dead, p3MaxDeadEndShare: open, p3MinFourWayShare: four, p3MinJunctions: many} = parameters || {}, share100 = v => pct(Math.round(1000 * v) / 10);
  if (![few, dead, open, four, many].every(Number.isFinite)) return '';
  return L(`ขีดแบ่งของคอลัมน์ ตั้งครั้งเดียวจากข้อมูลทั้งประเทศ: “เส้นเดียว” มีทางแยกไม่ถึง ${num(few)} แห่ง · “ซอยตัน” ปลายซอยตันตั้งแต่ ${share100(dead)} ของปลายซอยตันรวมกับทางแยก · “เป็นตาราง” ปลายซอยตันต่ำกว่า ${share100(open)} สี่แยกตั้งแต่ ${share100(four)} ของทางแยก และมีทางแยกตั้งแต่ ${num(many)} แห่ง · นอกนั้นคือ “ทะลุบางส่วน”`,
    `Limits of the columns, set once from the data of the whole country: “One road” has fewer than ${num(few)} junctions · in “Dead ends”, dead ends are at least ${share100(dead)} of dead ends and junctions together · in “Grid”, dead ends are below ${share100(open)}, crossroads at least ${share100(four)} of the junctions, and there are at least ${num(many)} junctions · the rest is “Partly joined”`);
}

/* ---------- the parts ---------- */
const cells = n => L(`${num(n)} ช่อง`, `${num(n)} cells`);
/** The middle value of the 3 km circle in a sentence: at half of the places the share is no more than this. As a heading, its Thai breaks between phrases. */
const phrase = s => `<span class="phrase">${s}</span>`;
const half = (name, v, part = s => s) => L([`ครึ่งหนึ่งของทำเลใน${name}`, `รถเข้ามาถึงได้จากไม่เกิน ${pct(v)}`, 'ของวงรัศมี 3 กม.'].map(part).join(' '), `At half of the places in ${name}, vehicles can drive in from at most ${pct(v)} of the 3 km circle`);
/** Points above the country from which a kind is said to stand out; below it the area reads as close to the country. */
const STANDS_OUT = 3;
/** The province the country's page opens with, beside the country itself. */
const FIRST = 'BKK';
function finding({areas, entry}, at, a, nation, name) {
  const lead = leadingKind(a, nation, at), country = at === 'TH', reach = a.reach3;
  if (!lead) return `<section class="finding"><h3>${L('ไม่มีถนนทั่วไปในแหล่งข้อมูล', 'No ordinary road in the source')}</h3><p>${L(`ทั้งพื้นที่มี ${cells(cellsOf(a))} ไม่มีช่องไหนมีถนนที่ไม่ใช่ทางบริการหรือทางลูกรัง`, `None of its ${cells(cellsOf(a))} has a road other than service ways or tracks`)}</p></section>`;
  const first = country && reach.n && entry(FIRST)?.reach3.n ? entry(FIRST).reach3 : null;
  const mine = kindShare(a, lead.code), said = first ? half(areas.html(FIRST), first.p50, phrase) : reach.n ? half(name, reach.p50, phrase) : L(`แบบถนนที่พบมากใน${name}คือ ${lead.th}`, `The most common streets in ${name}: ${lead.en}`);
  const beside = reach.n && (first || !country) && nation?.reach3.n ? L(`ทั้งประเทศ ${pct(nation.reach3.p50)} · `, `The country: ${pct(nation.reach3.p50)} · `) : '';
  const counted = first ? `<p class="hint">${L(`นับช่องที่มีถนนในวง ว่ามีกี่ช่องที่ขับมาถึงทำเลได้โดยไม่เกิน 3 กม. จากทำเล ${cells(first.n)}ใน${areas.html(FIRST)} และ ${cells(reach.n)}ทั้งประเทศ`, `Of the cells with a road in the circle, those that can drive to the place within 3 km; ${cells(first.n)} counted in ${areas.html(FIRST)} and ${num(reach.n)} in the country`)}</p>` : '';
  const kind = country ? L(`แบบของย่านถนนที่พบมากที่สุดคือ “${lead.th}” ${pct(mine)} ของช่องที่มีถนน`, `The most common streets are “${lead.en}”, ${pct(mine)} of the cells with a road`)
    : mine - kindShare(nation, lead.code) < STANDS_OUT ? L(`แบบของย่านถนนที่นี่ใกล้เคียงทั้งประเทศ ไม่มีแบบไหนมากกว่าถึง ${STANDS_OUT} จุดร้อยละ`, `The kinds of streets are close to the country's: none takes up ${STANDS_OUT} points more than there`)
    : L(`แบบที่ต่างจากทั้งประเทศมากที่สุดคือ “${lead.th}” ${pct(mine)} ทั้งประเทศ ${pct(kindShare(nation, lead.code))}`, `What differs most from the country is “${lead.en}”: ${pct(mine)}, against ${pct(kindShare(nation, lead.code))} in the country`);
  return `<section class="finding"><h3>${said}</h3><p>${beside}${L(`ถนนที่ตัดเป็นตารางสมบูรณ์ได้ราว ${GRID_SHARE}%`, `${beside ? 'a' : 'A'} perfect street grid gives about ${GRID_SHARE}%`)} ${estimate()}</p>${counted}<p>${kind}</p>${first ? `<p class="actions"><button type="button" class="btn quiet" data-action="open" data-id="${FIRST}">${L('เปิด', 'Open ')}${areas.html(FIRST)}</button></p>` : ''}</section>`;
}

/** The areas inside that hold a kind, by its share: each opens its panel. Areas with very few cells stay in the table. */
function insideList({at, areas, entry, code, limit = 6}) {
  const reach = code === REACH, least = insideKind(at) === 'subdistrict' ? 20 : 50, kind = reach ? null : kindByCode(code)?.kind;
  const all = areas.inside(at).map(id => ({id, a: entry(id)})).filter(r => r.a), rows = all.filter(r => (reach ? r.a.reach3.n : r.a.cells9.road) >= least).map(r => ({...r, v: kindShare(r.a, code)})).filter(r => r.v !== null && r.v > 0).sort((x, y) => y.v - x.v || (x.id < y.id ? -1 : 1));
  const small = all.some(r => (reach ? r.a.reach3.n : r.a.cells9.road) < least);
  if (!rows.length) return '';
  const word = insideWord(at), title = reach ? L(`ค่ากลางของแต่ละ${word}`, `Middle value of each of the ${word}`) : L(`${word}ที่มี “${kind.th}” เป็นสัดส่วนมากที่สุด`, `The ${word} with the largest share of “${kind.en}”`);
  return `<div class="inside-list" data-list="${code}"><h4 class="answer-sub">${esc(title)}</h4><ul class="bar-list">${rows.slice(0, limit).map(r => `<li><button type="button" class="bar-row no-mark${kind ? ` s${kind.series}` : ''}" data-action="open" data-id="${esc(r.id)}"><span class="bar-name">${areas.html(r.id)}</span><b class="bar-value data-number">${pct(r.v)}</b><span class="bar-track" aria-hidden="true"><i style="width:${r.v.toFixed(1)}%"></i></span></button></li>`).join('')}</ul>${small ? `<p class="hint">${L(`ไม่รวม${word}ที่มีถนนไม่ถึง ${least} ช่อง`, `${word.charAt(0).toUpperCase()}${word.slice(1)} with fewer than ${least} cells with a road are left out`)}</p>` : ''}${rows.length > limit ? `<p class="actions"><button type="button" class="btn quiet" data-action="table">${L(`ดูทั้ง ${num(rows.length)} ${word}ในตาราง`, `See all ${num(rows.length)} ${word} in the table`)}</button></p>` : ''}</div>`;
}

/** The kinds of a list as bars to press, each with its share here and a mark at the share of the country. */
function kindBars(kinds, {a, nation, only}) {
  return `<ul class="bar-list">${kinds.map(k => { const v = kindShare(a, k.code), ref = nation ? kindShare(nation, k.code) : null;
    return `<li><button type="button" class="bar-row s${k.series}" data-action="only" data-id="${k.code}" aria-pressed="${only === k.code}" title="${esc(k.read())}">${swatch(k.series)}<span class="bar-name">${esc(k.name())}</span><b class="bar-value data-number">${v ? pct(v) : L('ไม่มี', 'none')}</b><span class="bar-track" aria-hidden="true">${v ? `<i style="width:${v.toFixed(1)}%"></i>` : ''}${ref === null ? '' : `<span class="ref" style="left:${ref.toFixed(1)}%"></span>`}</span></button></li>`; }).join('')}</ul>`;
}
const markNote = nation => (nation ? L(` · ขีดตั้งคือทั้งประเทศ ${cells(nation.cells9.road)}`, ` · the upright mark is the country, ${cells(nation.cells9.road)}`) : '');
function streetsSection(ctx, a, nation) {
  const {at, only} = ctx, country = at === 'TH', lead = leadingKind(a, nation, at);
  if (!lead) return '';
  const code = only.startsWith('FT') ? only : lead.code, kind = kindByCode(code).kind, beside = country ? null : nation;
  return `<section class="section" id="kinds"><div class="section-heading"><h3>${L('แบบของย่านถนน', 'Kinds of streets')}</h3>${fromSource()}</div>
${kindBars([...FABRIC_KINDS].sort((x, y) => a.fabric[y.code] - a.fabric[x.code] || x.id - y.id), {a, nation: beside, only})}
<p class="hint">${L(`% ของช่องที่มีถนน ${cells(a.cells9.road)} ช่องกว้างราว 380 ม.`, `% of its ${cells(a.cells9.road)} with a road, each about 380 m wide`)}${markNote(beside)} · ${L('กดหนึ่งแบบเพื่อดูบนแผนที่', 'press a kind to see it on the map')}</p>
<p><strong>${esc(kind.name())}</strong>: ${esc(kind.read())}</p>${insideList({...ctx, code})}</section>`;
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

/**
 * The panel of an area. ctx: {at, areas, entry(at) → its totals, only, list, none, folds, release, day, loading}.
 * An area with no totals in this release says so; it is not shown as zero.
 */
export function areaPanel(ctx) {
  const {at, areas, entry, release, day} = ctx, a = entry(at), nation = entry('TH'), name = areas.html(at, {word: kindOf(at) !== 'province'}), head = at === 'TH' ? '' : areaHead(at, areas);
  if (!a) return `${head}<section class="finding"><h3>${ctx.loading ? L('กำลังโหลดตัวเลขของพื้นที่…', 'Loading the figures of the area…') : L('ไม่มียอดรวมของพื้นที่นี้ในข้อมูลรุ่นนี้', 'This release has no totals for this area')}</h3>${ctx.loading ? '' : `<p>${L('แผนที่และคำตอบของทำเลยังใช้ได้', 'The map and the answers for places still work')}</p>`}</section>${contextSection('')}`;
  const start = at === 'TH' ? `<p class="hint">${L('กดแผนที่เพื่อเจาะลงไปจนถึงทำเล หรือวางพิกัดในช่องค้นหา', 'Press the map to go down to a place, or paste coordinates in the search box')}</p>` : '';
  return `${head}${finding(ctx, at, a, nation, name)}${start}${streetsSection(ctx, a, nation)}${reachSection(ctx, a)}<div class="folds">${frontageFold(ctx, a, nation)}${lengthFold(ctx, a)}${blankFold(ctx, a)}</div>${contextSection('')}${provenance({release, day, boundary: at === 'TH' ? L('ประเทศไทยและจังหวัด', 'Thailand and its provinces') : name})}`;
}
/** The finding in one sentence, for screen readers and the closed sheet of a phone; in HTML, since a name can be Thai on an English page. */
export function areaSentence({at, areas, entry}) {
  const a = entry(at), name = areas.html(at, {word: kindOf(at) !== 'province'});
  return a?.reach3.n ? `${half(name, a.reach3.p50)} (${L('ประมาณการ', 'estimate')})` : name;
}
