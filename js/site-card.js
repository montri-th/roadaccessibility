/**
 * CityMETER · Road Accessibility — what the roads at one place answer (pure HTML), after the pattern of the streets round it
 * (js/streets.js) and beside the people who can drive in (js/drive-in.js).
 *
 *   roadCard     what kinds of road pass through its cell of about 143 m, how deep they lie from a main road, how many ways
 *                out there are
 *   circleCard   how much of the circles of 1, 3 and 5 km is within reach, which side is cut off, the two sides of a divided
 *                main road, and the junctions near by: the detail behind the first answers
 *
 * The cell says which roads pass, never that the point touches one of them, so no sentence puts the place on the main road.
 * A place with no road that can be entered gets its answers from the nearest road that can, and each says whose they are. A
 * value that comes from the network model carries the word ประมาณการ. Circles are drawn in neutral ink beside the share a
 * perfect street grid gives (LDS has no colour scale for this quantity). Nothing here scores a place.
 */
import {EN, L, esc} from './areas.js';
import {compass, distance, num, pct} from './format.js';
import {FRONTAGE_KINDS, frontageKind, swatch} from './kinds.js';
import {cellWidth} from './legend.js';

/** What a perfect street grid reaches of a circle: 2 ÷ π, at every radius (docs/data-contract.md). */
export const GRID_SHARE = 64;
export const RADII = Object.freeze([1, 3, 5]);
const about = text => `${L('ราว', 'about')} ${text}`;
const direction = degrees => L(`ทิศ${compass(degrees)}`, compass(degrees));
export const estimate = () => `<span class="tag is-model">${L('ประมาณการ', 'estimate')}</span>`;
export const fromSource = () => `<span class="tag">${L('ตามแหล่ง', 'as in the source')}</span>`;
/** The label of an answer that is not the place's own. */
const ofNearest = near => (near ? `<span class="tag">${L('ของถนนที่ใกล้ที่สุด', 'of the nearest road')}</span>` : '');
const answer = (question, tags, says, body) => `<li class="answer"><p class="answer-q"><span>${question}</span><span class="answer-tags">${tags}</span></p>${says ? `<p class="answer-a">${says}</p>` : ''}${body}</li>`;
const p = text => (text ? `<p>${text}</p>` : '');
const km = c => (c ? (c.capped ? L(`${num(c.km)} กม. ขึ้นไป`, `${num(c.km)} km or more`) : c.km === 0 ? L('ไม่ถึง 1 กม.', 'less than 1 km') : L(`ราว ${num(c.km)} กม.`, `about ${num(c.km)} km`)) : '');

/** The name of the main kind of road in a cell; a main road says whether traffic also runs the other way beside it. */
export function frontageName(front) {
  if (front.frontage === 2) return front.opposite ? L('ถนนสายหลักแบบทางคู่', 'Divided main road') : L('ถนนสายหลักเดินรถทางเดียว', 'One-way main road');
  return frontageKind(front.frontage)?.name() || '';
}
/** The other kinds in the same cell. */
export const otherKinds = front => front.kinds.filter(k => k !== front.frontage).map(k => FRONTAGE_KINDS[k - 1]);
/** Where the first answer looks: in the cell round the point, never “on” a road. */
const here = more => L(`ในช่องกว้าง${cellWidth(10)} รอบจุดนี้${more}`, `In a cell ${cellWidth(10)} wide around this point:`);
/** A distance to 10 m, always in metres: the search ends at about 2 km. */
const metres = m => `${num(m)} ${L('ม.', 'm')}`;

/* ---------- 1. what roads ---------- */
/** Every kind of road in the cell, the main one first and large: “มีทั้ง … และ …”. */
function kindsHere(front) {
  const others = otherKinds(front), first = `<li class="answer-a">${swatch(frontageKind(front.frontage).series, 'is-large')}<span>${esc(frontageName(front))}</span></li>`;
  return `<p class="answer-lead">${here(others.length ? 'มีทั้ง' : 'มี')}</p><ul class="kinds-here">${first}${others.map((k, i) => `<li>${swatch(k.series)}<span>${i === others.length - 1 ? L('และ', '') : ''}${esc(k.name())}</span></li>`).join('')}</ul>`;
}
/** How deep the roads of a cell lie from a main road, in one paragraph; '' where there is nothing to say. */
function depthText(front, whose) {
  if (front.unconnected) return L('แหล่งข้อมูลไม่มีทางต่อจากตรงนี้ไปถึงถนนสายหลัก', 'The source has no way from here to a main road');
  return front.depthMain ? L(`${whose}ลึกจากถนนสายหลัก<strong>ราว ${distance(front.depthMain)}</strong> ตามแนวถนน ${estimate()}`, `${whose} <strong>about ${distance(front.depthMain)}</strong> from a main road, along the road ${estimate()}`) : '';
}
function roadAnswer({state, front, near, far}) {
  const question = L('มีถนนแบบไหนผ่าน', 'What kinds of road pass here?');
  if (state === 'road') {
    const kind = frontageKind(front.frontage), main = front.frontage <= 3, depth = depthText(front, L('ถนนในช่องนี้', 'The roads of this cell are'));
    return answer(question, fromSource(), '', `${kindsHere(front)}${p(main ? L(`ถ้าทำเลติดถนนสายหลักนี้ ${kind.read()}`, `If the place opens onto this main road: ${kind.read().charAt(0).toLowerCase()}${kind.read().slice(1)}`) : esc(kind.read()))}${p(depth)}
<p class="hint">${main ? L('ถนนสายหลักผ่านช่องนี้ แต่จุดที่เลือกอาจอยู่ในซอยข้าง ๆ', 'The main road passes this cell, but the point may stand in a side street') : L('ช่องนี้บอกว่ามีถนนอะไรผ่าน ไม่ได้บอกว่าจุดที่เลือกติดถนนเส้นไหน', 'The cell says which roads pass, not which of them the point opens onto')}${depth && !front.unconnected ? ` · ${L('ความลึกวัดตรงที่ใกล้ถนนสายหลักที่สุดของช่อง จุดที่เลือกอาจลึกกว่านี้', 'the depth is measured where the cell comes closest to the main road, so the point may lie deeper')}` : ''}</p>`);
  }
  const own = front ? `${kindsHere(front)}${p(esc(frontageKind(front.frontage).read()))}`
    : `<p class="answer-lead">${here('')}</p><p class="answer-a"><i class="nodata-key" aria-hidden="true"></i><span>${L('ไม่มีถนนในแหล่งข้อมูล', 'No road in the source')}</span></p>${p(L('แหล่งข้อมูลอาจยังไม่ได้วาดถนนที่มีอยู่จริง', 'The source may not have drawn a road that exists on the ground'))}`;
  if (near) {
    const kind = frontageKind(near.front.frontage);
    return answer(question, fromSource(), '', `${own}<div class="near-road"><p class="answer-a">${L(`ถนนที่ใกล้ที่สุดห่างราว ${metres(near.metres)}`, `The nearest road is about ${metres(near.metres)} away`)}</p><p class="near-kind">${swatch(kind.series)}<span>${esc(frontageName(near.front))}</span></p>
${p(L(`อยู่ทาง${direction(near.bearing)} วัดเป็นเส้นตรงถึงกลางช่องที่มีถนนนั้น`, `To the ${direction(near.bearing)}, in a straight line to the middle of the cell that holds it`))}${p(depthText(near.front, L('ถนนนั้น', 'That road is')))}<p class="hint">${L('สองคำตอบถัดไปเป็นค่าของถนนนั้น ไม่ใช่ของจุดที่เลือก', 'The next two answers are those of that road, not of the chosen point')}</p></div>`);
  }
  const line = (c, th, en) => (c ? p(L(`${th}อยู่ห่าง<strong>${km(c)}</strong>`, `${en} is <strong>${km(c)}</strong> away`)) : '');
  return answer(question, fromSource(), '', `${own}${line(far?.any, 'ถนนที่ใกล้ที่สุด', 'The nearest road')}${line(far?.main, 'ถนนสายหลักที่ใกล้ที่สุด', 'The nearest main road')}${far?.any || far?.main ? `<p class="hint">${L('วัดเป็นเส้นตรง ปัดเป็นกิโลเมตรเต็ม', 'In a straight line, in whole kilometres')} ${estimate()}</p>` : ''}`);
}

/* ---------- 2. ways out ---------- */
function waysAnswer({read: {front, streets}, near}) {
  const question = L('ออกได้กี่ทาง', 'How many ways out?'), tags = `${ofNearest(near)}${estimate()}`, round = near ? L('รอบถนนนั้น', 'Around that road,') : L('รอบทำเล', 'Around the place,');
  if (!front || front.exitDepth === null) return answer(question, '', L('ยังบอกไม่ได้', 'Cannot be told'), p(L('ไม่มีถนนให้เข้าในระยะค้นหาราว 2 กม. จึงไม่มีทางออกให้นับ', 'There is no road to enter within the search of about 2 km, so there is no way out to count')));
  const exits = streets?.exits ? p(L(`${round}มีถนนสายหลักหรือสายรองตัดออกจากย่าน <strong>${num(streets.exits)} จุด</strong>`, `${round} main or collector roads leave the streets at <strong>${num(streets.exits)} ${streets.exits === 1 ? 'point' : 'points'}</strong>`)) : '';
  if (!front.single) {
    const dead = front.kinds.includes(6);
    return answer(question, tags, dead ? L('มากกว่าหนึ่งทาง ยกเว้นในซอยตัน', 'More than one, except in the dead end') : L('มากกว่าหนึ่งทาง', 'More than one'),
      `${p(L('ถนนในช่องนี้ไปต่อได้ ไม่ต้องย้อนกลับทางเดิม', 'A road of this cell leads on, without turning back the same way'))}${dead ? p(L('ช่องเดียวกันมีซอยตันหรือกลุ่มถนนทางเข้าเดียวด้วย ถ้าทำเลอยู่ในซอยนั้นจะออกได้ทางเดียว', 'The same cell also has a dead end or a group of streets with one entrance; a place in there has one way out')) : ''}${exits}`);
  }
  const depth = front.exitDepth > 0 ? L(`ลึกเข้ามา<strong>ราว ${distance(front.exitDepth)}</strong> จากจุดที่เริ่มเลือกทางได้`, `<strong>About ${distance(front.exitDepth)}</strong> in from the first point with a choice of ways`) : '';
  const shared = front.enclaveKm ? L(`ถนนที่ใช้ทางเข้าออกเดียวกันนี้ยาวรวม<strong>${front.enclaveKm.capped ? 'กว่า' : 'ราว'} ${num(front.enclaveKm.km, front.enclaveKm.km < 10 ? 1 : 0)} กม.</strong>`, `The roads that share this one entrance add up to <strong>${front.enclaveKm.capped ? 'more than' : 'about'} ${num(front.enclaveKm.km, front.enclaveKm.km < 10 ? 1 : 0)} km</strong>`) : '';
  return answer(question, tags, L('ทางเดียว', 'One'), `${p(depth)}${p(shared)}${exits}`);
}

/* ---------- 3. circles ---------- */
const REACH_WORDS = {
  few_targets: () => L('ถนนในวง 3 กม. มีน้อยเกินกว่าจะอ่านเป็นสัดส่วน', 'There are too few roads within 3 km to read a share'),
  not_connected: () => L('ในวง 3 กม. มีถนน แต่แหล่งข้อมูลไม่มีเส้นทางให้ขับมาถึงที่นี่', 'There are roads within 3 km, but the source has no route that drives here'),
  no_start_road: () => L('ย่านนี้มีเฉพาะทางลูกรังหรือทางควบคุมการเข้าออก จึงไม่มีจุดให้เริ่มนับ', 'Only tracks or access-controlled roads are here, so there is no point to count from'),
  not_yet: () => L('ข้อมูลรุ่นนี้ยังไม่ได้คำนวณ', 'Not computed in this release'),
};
/** One share of a circle as a row to press: the bar, the reference and the figure, or a word when there is none. */
export function reachRow({id, label, value, word = '', pressed = false, action = 'ring'}) {
  return `<button type="button" class="reach-row" data-action="${action}" data-id="${id}" aria-pressed="${pressed}"><span>${label}</span>${value === null ? `<span class="is-word">${word || L('ถนนในวงน้อยเกินกว่าจะอ่าน', 'too few roads to read')}</span>` : `<span class="track" aria-hidden="true"><i style="width:${value}%"></i><span class="ref" style="left:${GRID_SHARE}%"></span></span><b class="data-number">${pct(value)}</b>`}</button>`;
}
export const gridNote = () => `<p class="hint"><i class="ref-key" aria-hidden="true"></i>${L(`เส้นประ = ถนนที่ตัดเป็นตารางสมบูรณ์ ได้ราว ${GRID_SHARE}% สูงกว่านี้ได้เมื่อถนนในวงมุ่งตรงมาที่ทำเล`, `Dashed line = a perfect street grid, about ${GRID_SHARE}%. A share can be higher where the roads in the circle run straight to the place`)}</p>`;

/**
 * The six directions at 3 km as petals: the area of a petal, not its length, follows the share. A direction with too few
 * roads is an empty outline, never a petal of zero. Each one is a button that shows the direction on the map; its figure
 * stands outside the rim, so it is never read against the ink.
 */
export function rose(sectors, chosen = null) {
  const R = 78, X = 110, Y = 112, at = (r, deg) => [X + r * Math.sin(deg * Math.PI / 180), Y - r * Math.cos(deg * Math.PI / 180)].map(v => v.toFixed(1)), radius = v => R * Math.sqrt(v / 100);
  const wedge = (r, k) => `M${X} ${Y}L${at(r, k * 60 - 30).join(' ')}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${at(r, k * 60 + 30).join(' ')}Z`;
  const petal = (v, k) => {
    const [x, y] = at(k % 3 ? R + 17 : R + 11, k * 60), name = `${direction(k * 60)} ${v === null ? L('ถนนน้อยเกินกว่าจะอ่าน', 'too few roads to read') : pct(v)}`;
    return `<g class="sector" role="button" tabindex="0" data-action="sector" data-id="${k}" aria-pressed="${chosen === k}" aria-label="${esc(name)}"><path class="${v === null ? 'petal-none' : 'petal'}" d="${wedge(v === null ? R * 0.5 : radius(v), k)}"/><path class="hit" d="${wedge(R, k)}"/><text x="${x}" y="${y}">${v === null ? '–' : pct(v)}</text></g>`;
  };
  return `<svg class="rose" viewBox="0 0 220 212" role="group" aria-label="${L('หกทิศในวง 3 กม. พื้นที่ของกลีบเท่ากับส่วนที่ไปถึงได้', 'Six directions within 3 km; the area of a petal is the share within reach')}">
<circle class="rim" cx="${X}" cy="${Y}" r="${R}"/>${[0, 1, 2, 3, 4, 5].map(k => `<path class="spoke" d="M${X} ${Y}L${at(R, k * 60 + 30).join(' ')}"/>`).join('')}
${sectors.map(petal).join('')}
<circle class="grid-ref" cx="${X}" cy="${Y}" r="${radius(GRID_SHARE).toFixed(1)}"/><text class="north" x="${X}" y="8">${L('เหนือ', 'North')}</text></svg>`;
}
/** Which side is cut off: the directions with the least and the most, in words. */
function cutWords(sectors) {
  const read = sectors.map((v, k) => ({v, k})).filter(s => s.v !== null).sort((a, b) => a.v - b.v);
  if (read.length < 2) return '';
  const low = read[0], high = read.at(-1);
  if (high.v - low.v < 10) return `<p>${L('หกทิศใกล้เคียงกัน ไม่มีด้านไหนถูกตัดชัดเจน', 'The six directions are alike; no side is clearly cut off')}</p>`;
  return `<p>${L('ด้านที่ไปถึงได้น้อยที่สุด', 'Least within reach')}<br><strong>${direction(low.k * 60)} ${pct(low.v)}</strong></p><p>${L('ด้านที่ไปถึงได้มากที่สุด', 'Most within reach')}<br><strong>${direction(high.k * 60)} ${pct(high.v)}</strong></p>`;
}
function circlesAnswer({read: {streets}, near}, {ring = 0, sector = null, sectorAreas = '', compare = []}) {
  const question = L('วงรัศมี 1, 3, 5 กม. ไปถึงได้กี่ส่วน', 'How much of the circles of 1, 3 and 5 km is within reach?'), goal = near ? L('ถนนนั้น', 'that road') : L('ทำเล', 'the place');
  if (!streets) return answer(question, '', L('ไม่มีค่า', 'No value'), p(L('ไม่มีถนนให้เข้าในระยะค้นหา จึงไม่มีจุดให้เริ่มนับ', 'There is no road to enter within the search, so there is no point to count from')));
  const {reachState, reach1, reach3, reach5, sectors, oneway3, detour3} = streets, word = REACH_WORDS[reachState]?.();
  if (reach3 === null && reach1 === null && reach5 === null) return answer(question, '', L('ไม่มีค่า', 'No value'), p(word));
  const rows = `<div class="reach-rows">${[[1, reach1], [3, reach3], [5, reach5]].map(([r, value]) => reachRow({id: r, label: L(`วง ${r} กม.`, `${r} km`), value, pressed: ring === r})).join('')}</div>`;
  const says = reach3 === null ? L('อ่านวง 3 กม. ไม่ได้', 'The 3 km circle cannot be read') : L(`ราว ${pct(reach3)} ของวง 3 กม.`, `About ${pct(reach3)} of the 3 km circle`);
  const means = L(`จากช่องที่มีถนนหรือทางบริการทั้งหมดในวง มีเท่านี้ที่ขับรถมาถึง${goal}ได้โดยไม่ไกลเกินรัศมีของวง`, `Of the cells with a road or a service way in the circle, this share can drive to ${goal} without going farther than the radius`);
  const wider = `<p class="hint">${L(`ค่าของช่องกว้าง${cellWidth(9)} ที่${goal}อยู่ นับจากถนนที่ใกล้กลางช่องนั้นที่สุด`, `Read for the cell ${cellWidth(9)} wide that holds ${goal}, from the road closest to its middle`)}</p>`;
  const others = compare.length ? p(compare.map(c => L(`ค่ากลางของ${c.name} <strong>${pct(c.value)}</strong> (${num(c.n)} ช่อง)`, `Middle value of ${c.name} <strong>${pct(c.value)}</strong> (${num(c.n)} cells)`)).join(' · ')) : '';
  const petals = reach3 === null ? p(word) : `<h4 class="answer-sub">${L('ด้านไหนถูกตัด ในวง 3 กม.', 'Which side is cut off, within 3 km')}</h4><div class="rose-box">${rose(sectors, sector)}<div class="rose-words">${cutWords(sectors)}<p class="hint">${L('แหล่งข้อมูลไม่ได้บอกว่าอะไรกั้น กดทิศเพื่อดูบนแผนที่', 'The source does not say what is in the way. Press a direction to see it on the map')}</p></div></div>${sectorAreas}`;
  const more = [detour3 ? L(`ระยะขับจริงยาวเฉลี่ย<strong>ราว ${num(detour3.ratio, 1)} เท่า</strong>${detour3.capped ? 'ขึ้นไป' : ''}ของเส้นตรง`, `The drive is on average <strong>about ${num(detour3.ratio, 1)} times</strong>${detour3.capped ? ' or more' : ''} the straight line`) : '',
    oneway3 ? L(`ถนนเดินรถทางเดียวและเกาะกลางทำให้ไปถึงได้น้อยลง<strong>ราว ${num(oneway3)} จุดร้อยละ</strong>`, `One-way roads and medians take away <strong>about ${num(oneway3)} percentage points</strong>`) : ''].filter(Boolean).map(p).join('');
  return answer(question, `${ofNearest(near)}${estimate()}`, says, `${p(means)}${rows}${gridNote()}${wider}${others}${petals}${more}`);
}

/* ---------- the two sides of a divided main road ---------- */
function sidesHtml({sides, side}) {
  if (!sides) return '';
  const card = (key, s) => `<div class="side${side === key ? ' is-here' : ''}"><h4>${key === 'a' ? L('ฝั่ง A', 'Side A') : L('ฝั่ง B', 'Side B')}${side === key ? ` · ${L('จุดที่เลือกอยู่ฝั่งนี้', 'the point is here')}` : ''}</h4><p>${L(`รับรถที่มุ่งไปทาง${direction(s.towards)}`, `Meets vehicles heading ${direction(s.towards)}`)}</p>${sides.directionOnly ? '' : `<dl><div><dt>${L('ไปถึงได้ในวง 1 กม.', 'Within reach, 1 km')}</dt><dd class="data-number">${s.reach1 === null ? '–' : pct(s.reach1)}</dd></div><div><dt>${L('ไปถึงได้ในวง 3 กม.', 'Within reach, 3 km')}</dt><dd class="data-number">${s.reach3 === null ? '–' : pct(s.reach3)}</dd></div>
<div><dt>${L('ขับไปถึงอีกฝั่ง', 'Drive to the other side')}</dt><dd>${s.turn === null ? L('เกิน 5 กม. หรือไม่พบทาง', 'over 5 km, or no way found') : about(distance(s.turn))}</dd></div></dl>`}</div>`;
  const lead = side ? '' : `<p>${L('จุดที่เลือกอยู่ใกล้แนวกลางถนน จึงแสดงทั้งสองฝั่ง กดให้ห่างแนวกลางเพื่อดูว่าอยู่ฝั่งไหน', 'The point is close to the middle of the road, so both sides are shown. Press farther from the middle to see which side it is on')}</p>`;
  return `<section class="section" id="sides"><div class="section-heading"><h3>${L('สองฝั่งของถนนสายหลักที่ผ่านช่องนี้', 'The two sides of the main road that passes')}</h3>${estimate()}</div>${lead}<div class="sides">${card('a', sides.a)}${card('b', sides.b)}</div><p class="hint">${sides.directionOnly ? L('ถนนอีกฝั่งอยู่ในช่องข้างเคียง จึงไม่มีวงรัศมีและระยะกลับรถแยกฝั่งของจุดนี้ ทิศของรถไม่ใช่จำนวนรถ', 'The other carriageway lies in the next cell, so there are no circles or turning distance by side for this point. The direction of vehicles is not a count')
    : L('บอกทิศของรถบนแต่ละฝั่งและระยะกลับรถ ไม่ใช่จำนวนรถ', 'This tells which way vehicles head on each side and the distance to turn round, not how many pass')}</p></section>`;
}

/* ---------- junctions and ramps near by ---------- */
function nearbyHtml({streets, front, link}) {
  if (!streets) return '';
  const facts = [], fact = (name, value, note = '') => facts.push(`<div class="fact"><dt>${name}${note ? `<small>${note}</small>` : ''}</dt><dd>${value}</dd></div>`), places = n => L(`${num(n)} แห่ง`, num(n));
  if (front?.nextJunction) fact(L('ทางแยกถนนสายหลักถัดไป', 'Next main junction'), front.nextJunction.capped ? L('เกิน 5 กม.', 'over 5 km') : front.nextJunction.metres < 20 ? L('ตรงนี้เอง', 'right here') : about(distance(front.nextJunction.metres)), L('ตามแนวถนน · ประมาณการ', 'along the road · estimate'));
  if (front?.interchange) fact(L('ทางขึ้นลงทางด่วนหรือมอเตอร์เวย์', 'Expressway or motorway ramp'), front.interchange.capped ? L('ไกลกว่า 30 กม.', 'over 30 km') : about(distance(front.interchange.km * 1000)), L('ตามแนวถนน · ประมาณการ', 'along the road · estimate'));
  if (!streets.serviceOnly) {
    fact(L('ทางแยกในย่าน', 'Junctions around'), places(streets.junctions), streets.fourWay ? L(`สี่แยกขึ้นไป ${num(streets.fourWay)} แห่ง`, `${num(streets.fourWay)} with four arms or more`) : '');
    fact(L('ปลายซอยตันในย่าน', 'Dead ends around'), places(streets.deadEnds));
    fact(L('ความยาวถนนต่อพื้นที่', 'Road length per area'), `${num(streets.density, 1)} ${L('กม. ต่อ ตร.กม.', 'km per km²')}`);
  }
  const notes = [streets.accessControlled ? L('มีทางด่วนหรือมอเตอร์เวย์ผ่านย่านนี้', 'An expressway or a motorway passes') : '', streets.edge ? L('ย่านนี้ติดขอบประเทศหรือขอบข้อมูล จึงนับเฉพาะฝั่งที่มีข้อมูล', 'The streets touch the edge of the country or of the data; only the side with data is counted') : '',
    streets.agencyLineMissing ? L('หน่วยงานทางหลวงมีถนนในย่านนี้ที่แหล่งหลักยังไม่มี', 'A highway agency has a road here that the main source lacks') : ''].filter(Boolean);
  const road = link ? `<p>${L('มีช่วงถนนที่หน่วยงานนับรถผ่านช่องนี้ หน้านี้ไม่แสดงจำนวนรถ', 'A road section where an agency counts vehicles passes this cell. This page does not show the counts')}</p><p class="actions"><a class="btn" href="../road/?e=section:${encodeURIComponent(link).replace(/%3A/gi, ':')}${EN ? '&lang=en' : ''}">${L('ดูจำนวนรถในเดโม Road', 'See the counts in the Road demo')}</a></p>` : '';
  if (!facts.length && !notes.length && !road) return '';
  return `<section class="section" id="nearby"><div class="section-heading"><h3>${L('ทางแยกและทางขึ้นลงที่ใกล้', 'Junctions and ramps near by')}</h3>${fromSource()}</div><dl class="facts">${facts.join('')}</dl><p class="hint">${[L('ย่าน คือช่องกว้างราว 380 ม. กับอีก 6 ช่องที่ล้อมรอบ', 'Around: a cell about 380 m wide and the six beside it'), ...notes].join(' · ')}</p>${road}</section>`;
}

const outside = () => `<section class="finding"><h3>${L('จุดนี้อยู่นอกประเทศไทย', 'This point is outside Thailand')}</h3><p>${L('ข้อมูลมีเฉพาะในประเทศไทย ลองเลือกจุดอื่น', 'The data covers Thailand only. Choose another point.')}</p></section>`;
/** The first two answers: the road here, and the ways out. */
export const roadCard = place => (place.state === 'outside' ? outside() : `<ol class="answers" id="road-here">${roadAnswer(place)}${waysAnswer(place)}</ol>`);
/** The detail: the circles, the sides of a divided road, what is near. `more`: the open ring and direction, the areas behind it, the comparison. */
export const circleCard = (place, more = {}) => `<ol class="answers">${circlesAnswer(place, more)}</ol>${sidesHtml(place)}${nearbyHtml(place)}`;
/** The card in one sentence, for screen readers and the closed sheet of a phone; `pattern`: the streets round the place in words. */
export function placeSentence({state, front, near, far, read}, pattern = '') {
  if (state === 'outside') return L('จุดนี้อยู่นอกประเทศไทย', 'This point is outside Thailand');
  const more = front ? otherKinds(front).length : 0, own = front ? L(`รอบจุดนี้มี${frontageName(front)}${more ? ` และอีก ${more} แบบ` : ''}`, `Around this point: ${frontageName(front)}${more ? ` and ${more} more` : ''}`) : L('รอบจุดนี้ไม่มีถนนในแหล่งข้อมูล', 'No road in the source around this point');
  const nearest = near ? L(`ถนนที่ใกล้ที่สุดห่างราว ${metres(near.metres)}`, `the nearest road is about ${metres(near.metres)} away`) : state !== 'road' && far?.any ? L(`ถนนที่ใกล้ที่สุดอยู่ห่าง${km(far.any)}`, `the nearest road is ${km(far.any)} away`) : '';
  const ways = !read.front || read.front.exitDepth === null ? '' : read.front.single ? L('ออกได้ทางเดียว', 'one way out') : L('ออกได้มากกว่าหนึ่งทาง', 'more than one way out');
  const reach = read.streets?.reach3 != null ? L(`ไปถึงได้ราว ${pct(read.streets.reach3)} ของวง 3 กม.`, `about ${pct(read.streets.reach3)} of the 3 km circle within reach`) : '';
  return `${[pattern, own, nearest, ways, pattern ? '' : reach].filter(Boolean).join(' · ')}${ways || (reach && !pattern) ? ` (${L('ประมาณการ', 'estimate')})` : ''}`;
}
