/**
 * CityMETER · Road Accessibility — how one place is reached: from which sides the roads let people in, by which road they come,
 * what a median changes, and what that means for whoever opens a shop here; then, as support, how many people that is (pure
 * HTML).
 *
 * People are those of the civil register by home (CityMETER · Resident); the drive is the shortest way on the road network. So
 * a share is an estimate and says so, and nobody is called a customer. Opportunities and obstacles are read off the figures by
 * the rules in LIMITS, the author's judgement, each with its figure; the page gives no score and no verdict. What lies between
 * is said as a fact of the map (“a railway lies between”), never as the proven cause.
 */
import {EN, L, esc, provinceOf} from './areas.js';
import {compass, distance, num, pct, tidy} from './format.js';
import {KINDS, LEAST_PEOPLE, MAGNETS, shareOf, SHOPS} from './catchment.js';
import {patternOf} from './kinds.js';
import {estimate} from './site-card.js';

/** Where a line begins to be said: the author's judgement, not a law and not a percentile of the data. */
export const LIMITS = Object.freeze({
  apart: 8,          // percentage points from similar places before “easier” or “harder”
  apartRatio: 1.25,  // and this many times
  openSide: 0.6,     // share of a side that can come before it is called open: what a perfect street grid gives its worst sides
  leastSide: 300,    // people on a side before a share of them is said
  lostSide: 0.12,    // share of the circle that one side loses before it is an obstacle
  shutSide: 0.4,     // share of a side that can come under which people there are said to go round
  oneRoad: 0.85,     // share that comes by one road, other than the one in front, before the place depends on it
  manyRoads: 0.5,    // largest share of one road when there are at least three
  someRoad: 0.1,     // share before a road counts among those three
  far: 0.2,          // share of the circle that needs over 5 km
  otherSide: 1.3,    // times more people on the other side of a divided road
  outward: 0.75,     // vehicles leaving reach this share of those who can come
  deep: 600,         // metres from a main road before it is worth checking
  turn: 2000,        // metres to the other side of the road before it is worth checking
});

/** A number of people as an estimate: three figures, tens below a thousand. */
export function people(v) {
  if (!Number.isFinite(v)) return '';
  if (v < 5) return num(0);
  const step = v < 1000 ? 10 : 10 ** (Math.floor(Math.log10(v)) - 2);
  return num(Math.max(10, Math.round(v / step) * step));
}
export const persons = v => `${people(v)} ${L('คน', 'people')}`;
const strong = text => `<strong class="data-number">${text}</strong>`;
const KIND_WORDS = {river: ['แม่น้ำ', 'a river'], canal: ['คลอง', 'a canal'], rail: ['ทางรถไฟ', 'a railway'], motorway: ['ทางด่วนหรือมอเตอร์เวย์', 'a motorway'], coast: ['ทะเล', 'the sea'], water: ['แหล่งน้ำใหญ่', 'open water'],
  airfield: ['สนามบิน', 'an airfield'], military: ['พื้นที่ทหาร', 'military land'], campus: ['พื้นที่มหาวิทยาลัย', 'a campus'], park: ['สวนหรือสนามกอล์ฟ', 'a park or golf course']};
/** What lies between, by its name when the source gives one: “แม่น้ำเจ้าพระยา”, “ทางรถไฟ”. */
export function barrierName(cut) {
  const words = KIND_WORDS[KINDS[cut.kind]], [th, en] = cut.name, name = EN ? en || th : th || en;
  if (!name) return L(words[0], words[1]);
  const thai = EN && !en;
  return thai ? `${words[1]} (<span lang="th" translate="no">${esc(name)}</span>)` : esc(name);
}
/** The name of a road, Thai kept as Thai on an English page. */
export function roadHtml([th, en]) { const name = EN ? en || th : th || en; return !name ? L('ถนนที่แหล่งไม่บอกชื่อ', 'a road without a name in the source') : EN && !en ? `<span lang="th" translate="no">${esc(name)}</span>` : esc(name); }
const roadText = ([th, en]) => (EN ? en || th : th || en) || L('ถนนที่แหล่งไม่บอกชื่อ', 'a road without a name in the source');

/* ---------- the six sides ---------- */
/** Each side with the name a reader knows: a neighbourhood or a centre there, else a subdistrict no other side has, else the direction alone. */
export function namedSides(site, {areas, names = null}) {
  const used = new Set();
  return site.sides.map(s => {
    const hood = names?.sides?.[s.k], unit = s.units.find(u => u.at && u.at !== site.at && !used.has(u.at) && u.all >= s.all * 0.2), way = L(`ทิศ${compass(s.k * 60)}`, compass(s.k * 60));
    const known = hood && (!EN || hood.en), named = known ? esc(EN ? hood.en : hood.th) : unit ? areas.html(unit.at, {word: false}) : '';
    if (!known && unit) used.add(unit.at);
    return {...s, way: capital(way), html: named || esc(capital(way)), hasName: Boolean(named), lost: s.all - s.got, share: s.all ? s.got / s.all : null};
  });
}
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const side = s => L(`ฝั่ง${s.html}`, s.hasName ? `the side of ${s.html}` : `the ${compass(s.k * 60)} side`);
/** The side of a divided road by where its traffic heads: “ฝั่งรถไปทางสีลม–ศาลาแดง”. */
const heading = (bearing, sides) => { const s = sides[Math.floor((((bearing + 30) % 360) + 360) % 360 / 60)]; return s.hasName ? L(`ฝั่งรถไปทาง${s.html}`, `Traffic towards ${s.html}`) : L(`ฝั่งรถไปทาง${s.html}`, `Traffic heading ${compass(bearing)}`); };

/* ---------- opportunities, obstacles, what to check ---------- */
const shut = ({parts}) => { const v = strong(pct(parts[3] + parts[4])); return L(`${v} ของถนนรอบทำเลเป็นซอยตันหรืออยู่หลังทางเข้าเดียว ข้างในไม่มีคนผ่านทาง`, `${v} of the streets around are dead ends or lie behind one entrance, where nobody passes by`); };
/** What the pattern of the streets is worth saying first: [the list it goes to, its line]. */
const PATTERN_LINE = Object.freeze({
  grid: ['opportunity', x => L(`ถนนรอบทำเลเป็นตาราง มีถนนทะลุออกนอกย่านราว ${strong(num(x.ways))} เส้น คนผ่านทางมาได้หลายเส้น`, `The streets around form a grid: about ${strong(num(x.ways))} of them lead on out, so people pass on several`)],
  blocks: ['opportunity', ({parts: [small, large, wide]}) => { const far = wide > small + large ? 2 : large + wide > small ? 1 : 0; return L(`ถนนรอบทำเลทะลุถึงกัน มีคนผ่านทางได้ ${far ? `แต่เลยแล้วมักต้องวนเกิน ${far} กม.` : 'แต่มีบล็อกเล็กไม่กี่บล็อก'}`, `The streets around lead through, so people pass by; ${far ? `a missed turn often costs over ${far} km` : 'they form few blocks, though'}`); }],
  mixed: ['check', () => L('ถนนรอบทำเลทะลุบ้าง ตันบ้าง ดูว่าซอยที่ร้านจะอยู่ทะลุหรือตัน', 'Some streets around lead through, some end: look which the shop would stand on')],
  deadends: ['obstacle', x => shut(x)],
  gated: ['obstacle', x => shut(x)],
  few: ['obstacle', () => L('รอบทำเลมีถนนไม่กี่เส้น เส้นหนึ่งปิดต้องอ้อมไกล', 'There are few roads around: when one closes, the way round is long')],
});
/**
 * The lines read off a place: {opportunity, obstacle, check}, each [{id, html, to, side?}], the strongest first. `to` is the
 * part of the card it rests on; `side` opens that side.
 */
export function signals({site, sides, cuts, peers, front = null, sidesInfo = null, streets = null}) {
  const X = LIMITS, out = {opportunity: [], obstacle: [], check: []}, say = (list, id, weight, html, to, more = {}) => out[list].push({id, weight, html, to, ...more}), share = site.all ? site.got / site.all : 0, coming = !site.out;
  const pattern = streets && PATTERN_LINE[patternOf(streets.kind)?.code];
  if (pattern) say(pattern[0], 'pattern', 1.5, pattern[1](streets), 'pattern');
  if (site.all < LEAST_PEOPLE) return order(out);
  if (peers && coming && !site.side) { // similar places are read with both sides of their road together
    const own = Math.round(share * 100), gap = own - peers.middle, beside = L(`ทำเลอื่นในจังหวัดที่มีคนรอบข้างพอ ๆ กันได้ราว ${pct(peers.middle)}`, `places in the province with about as many around get ${pct(peers.middle)}`);
    if (gap >= X.apart && own >= peers.middle * X.apartRatio) say('opportunity', 'peers', 0.6 + gap / 100, L(`คนรอบข้าง ${strong(pct(own))} ขับมาถึงได้ ${beside}`, `${strong(pct(own))} of the people around can drive in; ${beside}`), 'people-here');
    if (-gap >= X.apart && peers.middle >= own * X.apartRatio) say('obstacle', 'peers', 0.6 - gap / 100, L(`วงรัศมีดูกว้าง แต่คนรอบข้างขับมาถึงได้ ${strong(pct(own))} ${beside}`, `The circle looks wide, yet only ${strong(pct(own))} of the people around can drive in; ${beside}`), 'people-here');
  }
  const said = sides.filter(s => s.all >= X.leastSide), open = said.filter(s => s.share >= X.openSide).sort((a, b) => b.got - a.got), worst = said.filter(s => s.lost >= site.all * X.lostSide && s.share <= X.shutSide).sort((a, b) => b.lost - a.lost);
  if (open.length) say('opportunity', 'side', 0.5 + open.length / 20, L(`${open.length >= 3 ? `เปิดถึง ${strong(num(open.length))} ฝั่ง` : `เปิดทาง${open.map(side).join('และ')}`} คนฝั่งนั้นตั้งแต่ ${pct(X.openSide * 100)} ${coming ? 'ขับมาถึงได้ใน 3 กม.' : 'อยู่ในระยะขับ 3 กม.'}`, `${open.length >= 3 ? `Open on ${strong(num(open.length))} sides` : `Open on ${open.map(side).join(' and ')}`}: at least ${pct(X.openSide * 100)} of the people there ${coming ? 'can drive in within 3 km' : 'lie within a 3 km drive'}`), 'from-sides', {side: open[0].k});
  for (const s of worst.slice(0, 2)) say('obstacle', `cut-${s.k}`, 0.5 + s.lost / site.all, L(`${side(s)}ต้องอ้อม${cuts?.[s.k] ? ` มี${barrierName(cuts[s.k])}คั่น` : ''} ${coming ? 'มาถึงได้' : 'ไปถึงได้'} ${strong(pct(s.share * 100))} ของคนฝั่งนั้น`,
    `${capital(side(s))} has a long way round${cuts?.[s.k] ? `; ${barrierName(cuts[s.k])} lies between` : ''}: ${strong(pct(s.share * 100))} of the people there ${coming ? 'can come' : 'can be reached'}`), 'from-sides', {side: s.k});
  if (coming && site.got >= LEAST_PEOPLE) {
    const others = byRoad(site.roads).filter(r => r.id !== site.frontId), top = others[0], ways = others.filter(r => r.share >= X.someRoad * 100), of = v => strong(pct((100 * v) / site.all));
    if (top && top.share >= X.oneRoad * 100) say('obstacle', 'one-road', 0.35 + top.share / 400, L(`${strong(pct(top.share))} ของคนที่มาถึงได้ ต้องผ่าน${roadHtml(top.name)}เส้นเดียวก่อนเข้ามา`, `${strong(pct(top.share))} of those who can come have to use one road first, ${roadHtml(top.name)}`), 'roads');
    else if (ways.length >= 3 && top.share <= X.manyRoads * 100) say('opportunity', 'roads', 0.55, L(`เข้ามาได้หลายถนน ไม่พึ่งเส้นเดียว: ${ways.slice(0, 3).map(r => roadHtml(r.name)).join(' · ')}`, `Several roads lead here, not one alone: ${ways.slice(0, 3).map(r => roadHtml(r.name)).join(' · ')}`), 'roads');
    const far = site.all - site.near3;
    if (far >= site.all * X.far) say('obstacle', 'far', 0.3 + far / site.all, L(`${of(far)} ของคนในวงเดียวกันต้องขับเกิน 5 กม. หรือไม่มีทางมา`, `${of(far)} of the people in the circle need more than 5 km, or have no way in`), 'people-here');
    if (site.out3 <= site.in3 * X.outward) say('obstacle', 'outward', 0.35, L(`ขาออกแคบกว่าขาเข้า ขับออกไปถึงคนในวงได้ ${of(site.out3)} ขับเข้ามาได้ ${of(site.in3)}`, `Leaving reaches less than coming: ${of(site.out3)} of the circle, against ${of(site.in3)}`), 'from-sides');
    else if (site.out3 * X.outward >= site.in3) say('opportunity', 'outward', 0.35, L(`ขาออกกว้างกว่าขาเข้า ขับออกไปถึงคนในวงได้ ${of(site.out3)} ขับเข้ามาได้ ${of(site.in3)}`, `Leaving reaches farther than coming: ${of(site.out3)} of the circle, against ${of(site.in3)}`), 'from-sides');
  }
  if (site.both && site.side) {
    const key = coming ? 'in3' : 'out3', mine = site.both[site.side][key], other = site.both[site.side === 'a' ? 'b' : 'a'][key], of = v => pct((100 * v) / site.all);
    if (other >= mine * X.otherSide && other >= LEAST_PEOPLE) say('obstacle', 'bank', 0.75, L(`อีกฝั่งของถนนเข้าถึงง่ายกว่า ${strong(of(other))} ของวง ฝั่งนี้ ${of(mine)}`, `The other side of the road is easier to reach: ${strong(of(other))} of the circle, against ${of(mine)} here`), 'bank');
    if (mine >= other * X.otherSide && mine >= LEAST_PEOPLE) say('opportunity', 'bank', 0.75, L(`ฝั่งนี้ของถนนเข้าถึงง่ายกว่าอีกฝั่ง ${strong(of(mine))} ของวง เทียบกับ ${of(other)}`, `This side of the road is easier to reach than the other: ${strong(of(mine))} of the circle, against ${of(other)}`), 'bank');
  }
  if (front?.single) say('obstacle', 'single', 0.5, L('ถนนตรงนี้มีทางเข้าออกทางเดียว', 'The road here has a single way in and out'), 'road-here');
  const turn = sidesInfo && site.side ? sidesInfo[site.side === 'a' ? 'b' : 'a']?.turn : null;
  if (sidesInfo && site.side && (turn === null || turn >= X.turn)) say('check', 'turn', 0.9, turn === null ? L('จุดกลับรถสำหรับคนที่มาอีกฝั่ง: เกิน 5 กม. หรือแหล่งไม่มีทาง', 'Where those on the other side turn round: over 5 km, or no way in the source') : L(`จุดกลับรถสำหรับคนที่มาอีกฝั่ง: แบบจำลองได้ราว ${distance(turn)}`, `Where those on the other side turn round: about ${distance(turn)} in the model`), 'road-here');
  if (front?.depthMain >= X.deep) say('check', 'deep', 0.6, L(`ถนนตรงนี้ลึกจากถนนสายหลักราว ${distance(front.depthMain)} ดูว่ามองเห็นหรือมีป้ายบอกทางไหม`, `The road here lies about ${distance(front.depthMain)} from a main road: is it seen, or signed?`), 'road-here');
  say('check', 'entry', 0.5, L('ทางเข้าที่ดิน ป้ายห้ามเลี้ยว และเกาะกลางหน้างาน แหล่งข้อมูลอาจไม่ครบ', 'The way into the plot, no-turn signs and the median on the spot: the source may miss some'), 'road-here');
  say('check', 'time', 0.4, L('เวลาขับจริงช่วงคนมา หน้านี้วัดระยะทาง ไม่ได้วัดรถติด', 'The real driving time when people come: this page measures distance, not traffic'), 'people-here');
  return order(out);
}
function order(out) {
  for (const list of Object.values(out)) list.sort((a, b) => b.weight - a.weight);
  return {opportunity: out.opportunity.slice(0, 3), obstacle: out.obstacle.slice(0, 4), check: out.check.slice(0, 3)};
}
/** The roads people come in by, one row per road: [{id, name, share, from: [{way, share}]}]. */
export function byRoad({list}) {
  const rows = new Map();
  for (const r of list) { const row = rows.get(r.id) || {id: r.id, name: r.name, share: 0, from: []}; row.share += r.share; row.from.push({way: r.from * 45, share: r.share}); rows.set(r.id, row); }
  return [...rows.values()].sort((a, b) => b.share - a.share);
}

/* ---------- the parts of the card ---------- */
const section = (id, title, tag, body) => `<section class="section" id="${id}"><div class="section-heading"><h3 tabindex="-1">${title}</h3>${tag}</div>${body}</section>`;
const segment = (label, action, list, on) => `<div class="segmented" role="group" aria-label="${esc(label)}">${list.map(([id, text]) => `<button type="button" data-action="${action}" data-id="${id}" aria-pressed="${id === on}">${text}</button>`).join('')}</div>`;

/** Which way the place is read: people coming to it, or a drive that leaves it. */
const wayPart = site => segment(L('มองทางไหน', 'Which way to look'), 'way', [['in', L('ขับเข้ามาที่นี่', 'Driving in')], ['out', L('ขับออกจากที่นี่', 'Driving out')]], site.out ? 'out' : 'in');
/** The people behind the shares: the figure, what it is out of, how far the rest have to go, and similar places. */
function finding({site, peers, provinceName}) {
  const share = shareOf(site.got, site.all), parts = site.out ? [[site.got, L('ไม่เกิน 3 กม.', 'Within 3 km'), 'is-in'], [site.all - site.got, L('ไกลกว่านั้น', 'Farther'), 'is-far']]
    : [[site.got, L('ขับไม่เกิน 3 กม.', 'A drive of up to 3 km'), 'is-in'], [Math.max(0, site.near3 - site.got), L('อ้อม 3–5 กม.', '3–5 km, going round'), 'is-near'], [site.all - site.near3, L('เกิน 5 กม. หรือไม่มีทาง', 'Over 5 km, or no way'), 'is-far']];
  const bar = site.all ? `<div class="people-bar" aria-hidden="true">${parts.map(([v, , cls]) => (v > 0 ? `<i class="${cls}" style="flex-grow:${v}"></i>` : '')).join('')}</div><ul class="people-key">${parts.map(([v, text, cls]) => `<li><i class="${cls}" aria-hidden="true"></i><span>${text}</span><b class="data-number">${people(v)}</b></li>`).join('')}</ul>` : '';
  const says = !site.all ? L('ไม่มีคนในทะเบียนราษฎรอยู่ในวงรัศมี 3 กม.', 'Nobody of the civil register lives within 3 km') : site.out ? L(`${share === null ? '' : `${pct(share)} ของคนในวงรัศมี 3 กม. `}อยู่ในระยะขับ 3 กม. จากที่นี่ ราว ${persons(site.got)} จาก ${people(site.all)}`, share === null ? `About ${people(site.got)} of the ${people(site.all)} people within 3 km lie within a 3 km drive from here` : `${pct(share)} of the people within 3 km lie within a 3 km drive from here: about ${people(site.got)} of ${people(site.all)}`)
    : L(`${share === null ? '' : `${pct(share)} ของคนในวงรัศมี 3 กม. `}ขับมาถึงได้ใน 3 กม. ราว ${persons(site.got)} จาก ${people(site.all)}`, share === null ? `About ${people(site.got)} of the ${people(site.all)} people within 3 km can drive in within 3 km` : `${pct(share)} of the people within 3 km can drive in within 3 km: about ${people(site.got)} of ${people(site.all)}`);
  const beside = peers && !site.out ? `<p>${L(`ทำเลอื่นใน${provinceName}ที่มีคนรอบข้างพอ ๆ กัน ${num(peers.n)} ช่อง ได้ราว ${strong(pct(peers.middle))}${site.side ? ' (รวมสองฝั่งถนน)' : ''}`, `Another ${num(peers.n)} places in ${provinceName} with about as many people around get ${strong(pct(peers.middle))}${site.side ? ' (both sides of the road)' : ''}`)}</p>` : '';
  return `<section class="section" id="people-here"><div class="section-heading"><h3 tabindex="-1">${says}</h3>${estimate()}</div>${bar}${beside}<p class="hint">${L('นับคนตามทะเบียนราษฎร ไม่รวมคนทำงาน นักเรียน และนักท่องเที่ยวที่มาจากที่อื่น ไม่ใช่จำนวนผู้มาเยือน', 'Counts people of the civil register; workers, students and tourists from elsewhere are not among them. It is not a number of visitors')}</p></section>`;
}
/**
 * The two sides of the divided main road in the cell, each entered from its own carriageway. Where the place itself is entered
 * from another street, the page says so: its figures are then those of that street, not of both sides together.
 */
function bank({site, sides, seen, sidesInfo}) {
  if (!site.both) return '';
  const key = site.out ? 'out3' : 'in3', {bearing, own, a, b} = site.both, road = roadHtml(site.both.road), named = site.both.road.some(Boolean), street = site.front.some(Boolean) ? roadHtml(site.front) : L('ถนนที่ใกล้กลางช่องที่สุด', 'the street nearest the middle of the cell');
  const row = (id, v, way) => { const share = shareOf(v[key], site.all), turn = sidesInfo?.[id]?.turn;
    return `<li><button type="button" class="bar-row no-mark" data-action="bank" data-id="${id}" aria-pressed="${site.side === id}"><span class="bar-name">${heading(way, sides)}<small>${[seen === id ? L('จุดที่กดอยู่ฝั่งนี้', 'the point is here') : '', turn ? L(`ไปอีกฝั่งต้องขับราว ${distance(turn)}`, `about ${distance(turn)} to the other side`) : ''].filter(Boolean).join(' · ')}</small></span><b class="bar-value data-number">${share === null ? '–' : pct(share)}</b><span class="bar-track" aria-hidden="true"><i style="width:${share ?? 0}%"></i></span></button></li>`; };
  const says = site.side ? L(`หน้านี้อ่านจากฝั่งที่เลือก คนที่มาอีกฝั่งต้องกลับรถก่อน กดซ้ำเพื่อดู${own ? 'รวมสองฝั่ง' : 'ถนนที่ใกล้ที่สุดของช่องนี้'}`, `The page reads the chosen side; those who come on the other side have to turn round first. Press again to read ${own ? 'both together' : 'the nearest street of this cell'}`)
    : own ? L('หน้านี้อ่านรวมสองฝั่ง กดฝั่งที่ร้านจะอยู่เพื่อดูเฉพาะฝั่งนั้น', 'The page reads both sides together. Press the side the shop will stand on')
      : L(`หน้านี้อ่านจาก${street} ถ้าร้านติด${named ? road : 'ถนนใหญ่'} ให้กดฝั่งที่ร้านอยู่`, `The page reads ${street}. If the shop opens onto ${named ? road : 'the main road'}, press the side it stands on`);
  return section('bank', named ? L(`${road}มีเกาะกลาง อยู่ฝั่งไหนเข้าง่ายกว่า`, `${road} is divided: which side is easier to reach`) : L('ถนนใหญ่มีเกาะกลาง อยู่ฝั่งไหนเข้าง่ายกว่า', 'The main road is divided: which side is easier to reach'), estimate(),
    `<ul class="bar-list">${row('a', a, bearing)}${row('b', b, (bearing + 180) % 360)}</ul><p class="hint">${site.out ? L('% ของคนในวงรัศมี 3 กม. ที่ขับออกไปถึงได้จากฝั่งนั้น', '% of the people within 3 km that a drive from that side reaches') : L('% ของคนในวงรัศมี 3 กม. ที่ขับมาถึงฝั่งนั้นได้', '% of the people within 3 km who can drive in to that side')} · ${says}</p>`);
}
const GROUPS = [['opportunity', 'โอกาส', 'Opportunities'], ['obstacle', 'อุปสรรค', 'Obstacles'], ['check', 'ดูหน้างานก่อน', 'Check on site first']];
function meaning(lines) {
  const some = GROUPS.filter(([k]) => lines[k].length);
  if (!some.length) return '';
  const quiet = GROUPS.slice(0, 2).filter(([k]) => !lines[k].length);
  return section('meaning', L('โอกาสและอุปสรรคของการเข้าถึง', 'What it means for getting here'), `<span class="tag is-model">${L('ข้อสรุปจากข้อมูล', 'read off the figures')}</span>`,
    `${some.map(([k, th, en]) => `<div class="says is-${k}"><h4>${L(th, en)}</h4><ul>${lines[k].map(x => `<li><button type="button" class="say" data-action="go" data-id="${x.to}"${x.side === undefined ? '' : ` data-side="${x.side}"`}>${x.html}</button></li>`).join('')}</ul></div>`).join('')}${quiet.length ? `<p class="hint">${quiet.map(([, th, en]) => L(th, en)).join(L(' และ', ' and '))}: ${L('ไม่มีข้อไหนเด่นพอจะบอก', 'nothing stands out enough to say')}</p>` : ''}`);
}
/** The six sides, the most open first: the share of the people there who can come, what lies between, and how many they are. */
function sidesPart({site, sides, cuts, open, areas, magnets}) {
  const X = LIMITS, some = sides.filter(s => s.all > 0), known = some.filter(s => s.all >= X.leastSide).sort((a, b) => b.share - a.share || b.all - a.all), rows = [...known, ...some.filter(s => s.all < X.leastSide).sort((a, b) => b.all - a.all)];
  if (!rows.length) return '';
  const wide = known.filter(s => s.share >= X.openSide).length, round = known.filter(s => s.share <= X.shutSide).length, half = known.length - wide - round;
  const sum = [wide ? L(`เปิด ${strong(num(wide))} ฝั่ง`, `${strong(num(wide))} open`) : '', half ? L(`เปิดบางส่วน ${strong(num(half))} ฝั่ง`, `${strong(num(half))} partly open`) : '', round ? L(`ต้องอ้อม ${strong(num(round))} ฝั่ง`, `${strong(num(round))} a long way round`) : ''].filter(Boolean).join(' · ');
  const detail = s => {
    const units = s.units.filter(u => u.at && u.all >= 5).slice(0, 5), here = magnets?.found ? MAGNETS.map(([id]) => ({id, r: magnets.found[id]?.sides[s.k]})).filter(x => x.r?.all) : [];
    return `<div class="side-detail"><ul>${units.map(u => `<li><button type="button" class="link-button" data-action="open" data-id="${esc(u.at)}">${areas.html(u.at, {word: true})}</button> <span class="data-number">${L(`${people(u.got)} จาก ${persons(u.all)}`, `${people(u.got)} of ${persons(u.all)}`)}</span></li>`).join('')}</ul>${here.length ? `<p class="hint">${here.map(x => `${esc(magnets.nameOf(x.id))} ${num(x.r.got)}/${num(x.r.all)}`).join(' · ')}</p>` : ''}</div>`;
  };
  const row = s => { const on = open === s.k, cut = cuts?.[s.k], few = s.all < X.leastSide;
    return `<li${on ? ' class="is-open"' : ''}><button type="button" class="side-row" data-action="sector" data-id="${s.k}" aria-pressed="${on}"><span class="side-name">${s.html}${s.hasName ? `<small>${s.way}</small>` : ''}</span><b class="side-value data-number">${few ? '–' : pct(s.share * 100)}<small>${few ? L('คนอยู่น้อย', 'few people') : L(`จาก ${persons(s.all)}`, `of ${persons(s.all)}`)}</small></b>
${few ? '' : `<span class="side-track" aria-hidden="true"><i class="got" style="width:${(100 * s.share).toFixed(1)}%"></i></span>`}${cut && s.lost >= site.all * 0.02 && s.share < 0.8 ? `<span class="side-cut">${L(`มี${barrierName(cut)}คั่น`, `${capital(barrierName(cut))} lies between`)}</span>` : ''}</button>${on ? detail(s) : ''}</li>`; };
  return section('from-sides', site.out ? L('ขับออกไปฝั่งไหนได้บ้าง', 'Which sides a drive can reach') : L('ถนนพาคนเข้ามาจากฝั่งไหนได้บ้าง', 'From which sides the roads let people in'), estimate(), `${wayPart(site)}${sum ? `<p class="sides-sum">${sum}</p>` : ''}<ul class="side-list">${rows.map(row).join('')}</ul>
<p class="hint">${site.out ? L('% ของคนที่อยู่ฝั่งนั้นในวงรัศมี 3 กม. ที่ขับไปถึงได้ใน 3 กม.', '% of the people on that side of the 3 km circle that a 3 km drive reaches') : L('% ของคนที่อยู่ฝั่งนั้นในวงรัศมี 3 กม. ที่ขับมาถึงได้ใน 3 กม.', '% of the people on that side of the 3 km circle who can drive in within 3 km')} · ${L(`เปิด คือตั้งแต่ ${pct(X.openSide * 100)} ใกล้เคียงกับที่ถนนตารางสมบูรณ์ให้ ต้องอ้อม คือไม่เกิน ${pct(X.shutSide * 100)}`, `open: ${pct(X.openSide * 100)} or more, about what a perfect street grid gives; a long way round: ${pct(X.shutSide * 100)} or less`)} · ${L('สิ่งที่คั่นอ่านจากแผนที่ ไม่ใช่ข้อพิสูจน์ว่าเป็นสาเหตุ', 'what lies between is taken from the map; it does not prove the cause')}</p>`);
}
function roadsPart({site}) {
  if (site.out || site.all < LEAST_PEOPLE || site.got < 100) return ''; // a share of a handful says nothing
  const rows = byRoad(site.roads), none = site.roads.none, rest = Math.max(0, 100 - none - rows.reduce((s, r) => s + r.share, 0));
  if (!rows.length && !none) return '';
  const from = r => r.from.map(f => L(`จากทิศ${compass(f.way)} ${pct(f.share)}`, `from the ${compass(f.way)} ${pct(f.share)}`)).join(' · ');
  const line = (name, share, more = '') => `<li><span class="bar-row is-static"><span class="bar-name">${name}${more ? `<small>${more}</small>` : ''}</span><b class="bar-value data-number">${pct(share)}</b><span class="bar-track" aria-hidden="true"><i style="width:${share}%"></i></span></span></li>`;
  return section('roads', L('เข้ามาทางถนนไหน', 'By which road they come in'), estimate(), `<ul class="bar-list">${rows.map(r => line(r.id === site.frontId ? L(`${roadHtml(r.name)} ถนนหน้าทำเลเอง`, `${roadHtml(r.name)}, the road in front`) : roadHtml(r.name), r.share, from(r))).join('')}${none ? line(L('ซอยในย่าน ไม่ผ่านถนนสายหลักที่มีชื่อ', 'Side streets, without a named main road'), none) : ''}${rest >= 2 ? line(L('ถนนอื่น', 'Other roads'), rest) : ''}</ul>
<p class="hint">${L('ถนนสายหลักที่มีชื่อเส้นสุดท้ายก่อนเข้าถนนหน้าทำเล ตามทางที่สั้นที่สุด นับเป็นคนที่อยู่รอบ ๆ ไม่ใช่จำนวนรถบนถนน', 'The last named main road before the one in front, by the shortest way; counted in people who live around, not in vehicles on the road')}</p>`);
}
/** Places that draw people and one kind of shop, among the cells that can be reached. */
function magnetsPart({site, magnets, shop}) {
  if (!magnets) return '';
  if (magnets.state === 'loading') return section('magnets', L('ในพื้นที่นั้นมีอะไรอยู่บ้าง', 'What stands in that area'), '', `<p class="hint">${L('กำลังโหลด…', 'Loading…')}</p>`);
  const {found, nameOf, unitOf, dayOf, edgeOf = () => ''} = magnets, rows = MAGNETS.map(([id, th, en]) => ({id, th, en, r: found[id]})).filter(x => x.r?.all);
  const line = ({id, th, en, r}) => `<div class="fact"><dt>${esc(nameOf(id))}${r.weight > 0 && (th || en) ? `<small>${L(`${th} ${people(r.weightGot)} จาก ${people(r.weight)}`, `${people(r.weightGot)} of ${people(r.weight)} ${en}`)}</small>` : ''}</dt><dd class="data-number">${num(r.got)}<small>${L(`จาก ${num(r.all)} แห่ง`, `of ${num(r.all)}`)}</small></dd></div>`;
  const kinds = SHOPS.filter(id => found[id]?.all || magnets.has(id)), chosen = kinds.includes(shop) ? shop : kinds[0], s = found[chosen] || {got: 0, all: 0}, edge = kinds.length ? edgeOf(chosen) : '';   // a register on one sheet of a map: no people per shop beyond it
  const same = kinds.length ? `<div class="same-shop"><label><span>${L('นับร้านแบบเดียวกัน', 'Count shops of one kind')}</span><select data-change="shop">${kinds.map(id => `<option value="${id}"${id === chosen ? ' selected' : ''}>${esc(nameOf(id))}</option>`).join('')}</select></label>
<p>${s.got ? L(`${site.out ? 'ในพื้นที่ที่ไปถึงได้' : 'ในพื้นที่ที่คนมาจากได้'} มี${esc(nameOf(chosen))}ในทะเบียน ${strong(num(s.got))} ${esc(unitOf(chosen, s.got))} จาก ${num(s.all)} ในวง 3 กม.${!edge && site.got >= LEAST_PEOPLE ? ` เท่ากับคนราว ${strong(people(site.got / s.got))} คนต่อ 1 ${esc(unitOf(chosen, 1))}` : ''}`, `${site.out ? 'In the area that can be reached' : 'In the area people can come from'}: ${strong(num(s.got))} ${esc(unitOf(chosen, s.got))} of the register, out of ${num(s.all)} within 3 km${!edge && site.got >= LEAST_PEOPLE ? `, or one for about ${strong(people(site.got / s.got))} people` : ''}`)
    : L(`ยังไม่พบ${esc(nameOf(chosen))}ในทะเบียนในพื้นที่นี้ ไม่ได้แปลว่าไม่มี ดูหน้างานก่อน`, `The register has no ${esc(nameOf(chosen))} in this area. That does not mean there is none: look on site`)}</p>${edge ? `<p class="hint">${esc(edge)}</p>` : ''}</div>` : '';
  const used = [...rows.map(x => x.id), ...(same ? [chosen] : [])];
  return section('magnets', site.out ? L('ในพื้นที่ที่ไปถึงได้ มีอะไรอยู่บ้าง', 'What stands where a drive can reach') : L('ในพื้นที่ที่คนขับมาจากได้ มีอะไรอยู่บ้าง', 'What stands where people can come from'), `<span class="tag">${L('ตามทะเบียน', 'registers')}</span>`,
    `${rows.length ? `<dl class="facts">${rows.map(line).join('')}</dl>` : ''}${same}<p class="hint">${L('แหล่ง: ชุดข้อมูลของ CityMETER', 'Source: CityMETER datasets')} · ${used.map(id => `${esc(nameOf(id))} ${esc(dayOf(id))}`).join(' · ')} · ${L('นับเฉพาะที่มีพิกัด ไม่ใช่จำนวนคนที่มาซื้อ', 'only records with a point; not a number of buyers')}</p>`);
}
function distancesPart({site, ring}) {
  const rows = [[1, site.in1, site.all1], [3, site.in3, site.all3], [5, site.in5, site.all5]];
  return section('distances', L('ถ้าคนมาจากใกล้หรือไกลกว่านี้', 'If people come from nearer or farther'), estimate(), `<ul class="bar-list">${rows.map(([km, got, all]) => { const share = shareOf(got, all); return `<li><button type="button" class="bar-row no-mark" data-action="ring" data-id="${km}" aria-pressed="${ring === km}"><span class="bar-name">${L(`ขับไม่เกิน ${km} กม.`, `A drive of up to ${km} km`)}<small>${L(`จาก ${persons(all)}ในวงรัศมี ${km} กม.`, `of ${persons(all)} within ${km} km`)}</small></span><b class="bar-value data-number">${people(got)}</b><span class="bar-track" aria-hidden="true"><i style="width:${share ?? 0}%"></i></span></button></li>`; }).join('')}</ul>`);
}

/**
 * How the place is reached. `ctx`: {site, sides (namedSides), cuts, peers, front, sidesInfo, streets, seen, areas, open, ring,
 * magnets, shop, provinceName}. The pattern of the streets (js/streets.js) and the road here (js/site-card.js) stand before it in the
 * page; the people behind the shares, and what stands where they live, follow in a fold.
 */
export const reachCard = ctx => tidy(`${sidesPart(ctx)}${bank(ctx)}${roadsPart(ctx)}${meaning(signals(ctx))}`);
export const peopleCard = ctx => tidy(`${finding(ctx)}${distancesPart(ctx)}${magnetsPart(ctx)}`);
/** A place in a list by the road it is entered from: “ถนนพระรามที่ 4 · ลุมพินี”. */
export const spotName = ({road, at}, areas) => `${road && (road[0] || road[1]) ? roadHtml(road) : L('ซอยไม่มีชื่อในแหล่ง', 'A street without a name in the source')}${at ? ` · ${areas.html(areas.known(at) ? at : provinceOf(at))}` : ''}`; // the country's list is read before the names of its subdistricts
export {roadText};
