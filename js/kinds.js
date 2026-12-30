/**
 * CityMETER · Road Accessibility — the kinds this page names (pure): the 6 patterns of the streets round a place, the 7 kinds
 * of frontage, the road classes, and the colour and shape each one keeps everywhere.
 *
 * A pattern says how the streets join, never that a main road passes: a street grid stays a grid beside a highway. Three questions
 * give it (pipeline/18_streets.py; the limits stand in the release, data/access/index.json `streets`): is there much street at
 * all, do most of the streets lead through or end, and is the way round a block short. The words after “for getting here” are what follows from the way the streets join; no pattern is
 * called better or worse than another. The kinds of frontage are the plan's (docs/access-plan/plan.json `frontageTypes`).
 *
 * Colour is identity, never a scale (LDS 0.9.7 DATAVIZ-05, landometer-series-10-v8): each kind is bound by its id to one
 * series, which brings the fill of the page's theme (assets/theme.css) and the shape LDS assigns to that series. The map
 * shows one list at a time, and the key says which. A drawing of a pattern is a scheme, not a map of a place.
 */
import {L} from './areas.js';

const freeze = Object.freeze;
const kind = (id, code, series, th, en, shortTh, shortEn, readTh, readEn) => freeze({id, code, series, name: () => L(th, en), short: () => L(shortTh, shortEn), read: () => L(readTh, readEn), th, en});

const pattern = (id, code, series, draw, th, en, shortTh, shortEn, readTh, readEn, meansTh, meansEn) => freeze({...kind(id, code, series, th, en, shortTh, shortEn, readTh, readEn), draw, means: () => L(meansTh, meansEn)});
/** The patterns in the order of the data (`kind` 1–6 of the release); `draw` is a scheme on a 48 × 48 view box: [the streets, the main road]. */
export const PATTERNS = freeze([
  pattern(1, 'grid', 8, ['M8 4V44M18 4V44M28 4V44M38 4V44M4 9H44M4 19H44M4 29H44M4 39H44', ''], 'ตาราง', 'Street grid', 'ตาราง', 'Grid',
    'ถนนต่อกันเป็นบล็อกเล็ก ออกไปแล้ววนกลับทางอื่นได้ภายใน 1 กม.', 'Streets join in small blocks: a car can go round and come back within 1 km',
    'มีหลายเส้นให้ผ่าน เลยแล้ววนกลับได้ใกล้ เส้นหนึ่งปิดก็ยังมีเส้นอื่น', 'There are several ways through. Miss a turn and you are soon back; if one street closes, others remain'),
  pattern(2, 'blocks', 6, ['M8 4V44M40 4V44M4 9H44M4 39H44', ''], 'บล็อกใหญ่', 'Large blocks', 'บล็อกใหญ่', 'Large blocks',
    'ถนนทะลุถึงกัน แต่บล็อกใหญ่หรือมีไม่กี่บล็อก มักต้องวนเกิน 1 กม.', 'Streets lead through, but the blocks are large or few: going round often takes over 1 km',
    'มีคนผ่านทางได้ แต่มีเส้นให้เลือกน้อย เลยแล้วมักต้องวนไกล อยู่ฝั่งไหนของถนนจึงสำคัญ', 'People pass through on fewer streets, and a missed turn often costs a long way round, so the side of the road matters'),
  pattern(3, 'mixed', 5, ['M8 4V44M4 9H44M4 25H26M26 9V25M8 39H22M34 9V20M40 9V30', ''], 'ทะลุบ้าง ตันบ้าง', 'Mixed', 'ผสม', 'Mixed',
    'บางซอยทะลุ บางซอยตัน ไม่มีฝั่งไหนถึง 60%', 'Some streets lead through, some end; neither side reaches 60%',
    'ต่างกันไปทีละซอย ต้องดูว่าทำเลอยู่ซอยไหน', 'It differs from street to street: look at the one the place stands on'),
  pattern(4, 'deadends', 3, ['M12 6V24M20 6V24M28 6V24M36 6V24M8 24V42M16 24V42M24 24V42M32 24V42M40 24V42', 'M4 24H44'], 'ซอยตัน', 'Dead-end lanes', 'ซอยตัน', 'Dead ends',
    'ส่วนใหญ่เป็นซอยสั้นที่เข้าทางไหนต้องออกทางนั้น', 'Mostly short lanes with one way in and out',
    'ในซอยมีแต่คนที่อยู่หรือตั้งใจมา คนผ่านทางอยู่ที่ถนนหน้าปากซอย', 'Only those who live there or mean to come enter a lane; people pass on the road at its mouth'),
  pattern(5, 'gated', 2, ['M14 8H40V32H14ZM14 16H40M14 24H40M22 8V32M31 8V32M22 32V42', 'M4 42H44'], 'ทางเข้าเดียว', 'One way in', 'ทางเข้าเดียว', 'One way in',
    'ส่วนใหญ่เป็นหมู่บ้านหรือซอยลึกที่ถนนทั้งกลุ่มใช้ปากทางเดียว', 'Mostly estates and deep lanes, where a whole group of streets shares one entrance',
    'รถทุกคันของทั้งกลุ่มผ่านปากทางเดียวกัน ข้างในไม่มีคนผ่านไปที่อื่น', 'Every car of the group passes the same entrance; nobody drives through to somewhere else'),
  pattern(6, 'few', 9, ['M30 24C34 32 32 38 36 44', 'M4 18C16 20 30 26 44 22'], 'ถนนไม่กี่เส้น', 'Few roads', 'ไม่กี่เส้น', 'Few roads',
    'มีถนนไม่กี่เส้น น้อยกว่ามีถนนทุก 500 ม.', 'Hardly any road: less than a road every 500 m',
    'เข้าออกได้ไม่กี่ทาง เส้นหนึ่งปิดต้องอ้อมไกล', 'There are few ways in: when one road closes, the way round is long'),
]);
/** What a street around a place is, in the order of the data: [id, series, words]. The five add up to all of its street length. */
export const PARTS = freeze([
  ['small', 8, () => L('วนกลับได้ใน 1 กม.', 'Back round within 1 km')], ['large', 6, () => L('วนกลับได้ใน 1–2 กม.', 'Back round within 1–2 km')], ['wide', 9, () => L('ทะลุ แต่ต้องวนไกลกว่า 2 กม.', 'Leads through, over 2 km round')],
  ['stub', 3, () => L('ซอยตัน', 'Dead-end lanes')], ['group', 2, () => L('อยู่หลังทางเข้าเดียว', 'Behind one entrance')],
].map(freeze));
/** The scheme of a pattern in HTML: thin lines for the streets, a thick one for the road they hang on. */
export const scheme = ({draw: [streets, road], series}, cls = '') => `<svg class="scheme s${series}${cls ? ` ${cls}` : ''}" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path class="lines" d="${streets}"/>${road ? `<path class="road" d="${road}"/>` : ''}</svg>`;

export const FRONTAGE_KINDS = freeze([
  kind(1, 'F1', 8, 'ทางควบคุมการเข้าออก ทางเชื่อม สะพาน หรืออุโมงค์', 'Access-controlled road, ramp, bridge or tunnel', 'ทางด่วน ทางเชื่อม สะพาน', 'Expressway, ramp, bridge',
    'มองเห็นจากถนนได้ แต่เปิดหน้าร้านติดถนนช่วงนี้ไม่ได้', 'It can be seen from the road, but no frontage can open onto this stretch'),
  kind(2, 'F2', 1, 'ถนนสายหลักแบบทางคู่หรือเดินรถทางเดียว', 'Main road, divided or one-way', 'สายหลัก ทางคู่', 'Main road, divided',
    'รถเข้าได้จากฝั่งเดียว อีกฝั่งต้องกลับรถหรืออ้อม', 'Vehicles enter from one side only; the other side has to turn round or go round'),
  kind(3, 'F3', 2, 'ถนนสายหลักที่รถสวนกันได้', 'Main road, two-way', 'สายหลัก รถสวนได้', 'Main road, two-way',
    'รถเข้าได้จากสองทิศ', 'Vehicles can enter from both directions'),
  kind(4, 'F4', 3, 'ถนนสายรอง', 'Collector road', 'ถนนสายรอง', 'Collector road',
    'ถนนเชื่อมระหว่างถนนสายหลักกับซอย', 'The road that joins main roads and local streets'),
  kind(5, 'F5', 6, 'ซอยหรือถนนย่อยที่ทะลุได้', 'Through local street', 'ซอยทะลุ', 'Through street',
    'มีรถและคนผ่านไปที่อื่นได้', 'Vehicles and people can pass through to somewhere else'),
  kind(6, 'F6', 4, 'ซอยตันหรือกลุ่มถนนทางเข้าเดียว', 'Dead-end or single-entrance street', 'ซอยตัน ทางเข้าเดียว', 'Dead end, one entrance',
    'ผู้มาถึงต้องตั้งใจมา ไม่มีคนผ่านทาง', 'Whoever arrives means to come here; nobody passes through'),
  kind(7, 'F7', 9, 'ทางบริการ ทางส่วนบุคคล หรือทางลูกรัง', 'Service, private or unpaved way', 'ทางบริการ ลูกรัง', 'Service or unpaved',
    'เข้าถึงผ่านทางที่ไม่ใช่ถนนทั่วไป', 'Reached by a way that is not an ordinary road'),
]);

/** Road classes in the order of the data: 0–5 = C1–C6, 6 = S, 7 = U. */
export const ROAD_CLASSES = freeze([
  ['C1', 'ทางด่วน มอเตอร์เวย์', 'Expressway, motorway'], ['C2', 'ถนนสายหลักระดับประเทศ', 'National main road'], ['C3', 'ถนนสายหลักระดับภูมิภาค', 'Regional main road'],
  ['C4', 'ถนนสายหลักรอง', 'Secondary main road'], ['C5', 'ถนนสายรอง', 'Collector road'], ['C6', 'ถนนย่อย ซอย', 'Local street'], ['S', 'ทางบริการ', 'Service way'], ['U', 'ทางลูกรัง', 'Unpaved track'],
].map(([code, th, en]) => freeze({code, name: () => L(th, en), th, en})));

/** The highest road class of a cell of the 1 km index, in five groups; `of` are positions in ROAD_CLASSES. */
export const CLASS_KINDS = freeze([
  {...kind('C1', 'C1', 8, 'ทางด่วนหรือมอเตอร์เวย์', 'Expressway or motorway', 'ทางด่วน มอเตอร์เวย์', 'Expressway, motorway', 'มีทางควบคุมการเข้าออกผ่าน', 'An access-controlled road passes'), of: [0]},
  {...kind('C2', 'C2', 1, 'ถนนสายหลัก', 'Main road', 'ถนนสายหลัก', 'Main road', 'มีถนนสายหลักผ่าน', 'A main road passes'), of: [1, 2, 3]},
  {...kind('C5', 'C5', 3, 'ถนนสายรอง', 'Collector road', 'ถนนสายรอง', 'Collector road', 'ถนนใหญ่สุดคือถนนสายรอง', 'The biggest road is a collector'), of: [4]},
  {...kind('C6', 'C6', 6, 'ถนนย่อยหรือซอย', 'Local street', 'ถนนย่อย ซอย', 'Local street', 'มีเฉพาะถนนย่อยหรือซอย', 'Local streets only'), of: [5]},
  {...kind('S', 'S', 9, 'ทางบริการหรือทางลูกรังเท่านั้น', 'Service way or track only', 'ทางบริการ ลูกรัง', 'Service or unpaved', 'มีเฉพาะทางบริการหรือทางลูกรัง', 'Only service ways or unpaved tracks'), of: [6, 7]},
].map(freeze));

export const patternOf = id => PATTERNS[id - 1] || null;
export const frontageKind = id => FRONTAGE_KINDS[id - 1] || null;
export const classKind = top => CLASS_KINDS.find(k => k.of.includes(top)) || null;
/** Any kind by its code (grid, F6, C5, S), with the list it belongs to. */
export function kindByCode(code) {
  for (const [list, kinds] of [['pattern', PATTERNS], ['frontage', FRONTAGE_KINDS], ['class', CLASS_KINDS]]) {
    const found = kinds.find(k => k.code === code);
    if (found) return {list, kind: found};
  }
  return null;
}

/* ---------- the shape cues of landometer-series-10-v8 ---------- */
export const CUES = freeze(['circle', 'square', 'triangle', 'diamond', 'cross', 'star', 'hexagon', 'ring', 'dash', 'plus']);
export const cueOf = series => CUES[series - 1];
/** 12 × 12 viewBox paths, centred on (6, 6); the ring uses the even-odd rule. */
export const CUE_PATHS = freeze({
  circle: 'M6 1.2a4.8 4.8 0 1 1 0 9.6a4.8 4.8 0 1 1 0-9.6z',
  square: 'M1.8 1.8h8.4v8.4H1.8z',
  triangle: 'M6 1.1l5.2 9.3H0.8z',
  diamond: 'M6 0.8l5.2 5.2L6 11.2L0.8 6z',
  cross: 'M8.62 1.40L10.60 3.38L7.98 6.00L10.60 8.62L8.62 10.60L6.00 7.98L3.38 10.60L1.40 8.62L4.02 6.00L1.40 3.38L3.38 1.40L6.00 4.02Z',
  star: 'M6.00 0.90L7.35 4.44L11.14 4.63L8.19 7.01L9.17 10.67L6.00 8.60L2.83 10.67L3.81 7.01L0.86 4.63L4.65 4.44Z',
  hexagon: 'M6 1l4.5 2.5v5L6 11L1.5 8.5v-5z',
  ring: 'M6 1.2a4.8 4.8 0 1 1 0 9.6a4.8 4.8 0 1 1 0-9.6zM6 3.7a2.3 2.3 0 1 0 0 4.6a2.3 2.3 0 1 0 0-4.6z',
  dash: 'M0.8 4.4h10.4v3.2H0.8z',
  plus: 'M4.6 1h2.8v3.6H11v2.8H7.4V11H4.6V7.4H1V4.6h3.6z',
});
/** The swatch of a kind in HTML: its fill with a hairline edge and its shape in ink on it. The words beside it carry the meaning. */
export const swatch = (series, cls = '') => `<span class="swatch s${series}${cls ? ` ${cls}` : ''}" aria-hidden="true"><svg viewBox="0 0 12 12" focusable="false"><path d="${CUE_PATHS[cueOf(series)]}" fill-rule="evenodd"/></svg></span>`;
