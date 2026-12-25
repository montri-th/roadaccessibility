/**
 * CityMETER · Road Accessibility — the kinds this page names (pure): the 8 kinds of streets round a place, the 7 kinds of
 * frontage, the road classes, and the colour and shape each one keeps everywhere.
 *
 * Kinds and rules are the plan's (docs/access-plan/plan.json `fabricAxes`, `fabricTypes`, `frontageTypes`; the same table
 * in docs/data-contract.md); tests/kinds.test.js compares them, so the page never drifts from the contract. A kind says
 * what the streets are like, and that a road passes, never that a place stands on it. No kind is called better or worse
 * than another.
 *
 * Colour is identity, never a scale (LDS 0.9.7 DATAVIZ-05, landometer-series-10-v8): each kind is bound by its id to one
 * series, which brings the fill of the page's theme (assets/theme.css) and the shape LDS assigns to that series. The two
 * lists share their colours where they mean the same thing: passing through (blue), the main road (coral, apricot), the
 * collector (yellow), streets that connect (sky), dead ends (lime), a single road or a service way (slate).
 */
import {L} from './areas.js';

const freeze = Object.freeze;
const kind = (id, code, series, th, en, shortTh, shortEn, readTh, readEn) => freeze({id, code, series, name: () => L(th, en), short: () => L(shortTh, shortEn), read: () => L(readTh, readEn), th, en});

/** FABRIC[t][p] → the kind of streets: the row is the biggest road round the place (T0–T3), the column how the side streets connect (P0–P3). */
export const FABRIC = freeze([freeze([8, 7, 6, 5]), freeze([8, 4, 4, 5]), freeze([1, 2, 3, 3]), freeze([1, 2, 3, 3])]);

export const FABRIC_KINDS = freeze([
  kind(1, 'FT1', 8, 'ทางผ่าน', 'Through road', 'ทางผ่าน', 'Through road',
    'ถนนสายหลักผ่านพื้นที่ที่แทบไม่มีถนนแยก เช่น ทางเลี่ยงเมือง ทางหลวงนอกเมือง', 'A main road crosses land with hardly any side road, such as a bypass or a highway outside town'),
  kind(2, 'FT2', 2, 'ถนนใหญ่ ซอยตัน', 'Main road with dead-end streets', 'ถนนใหญ่ ซอยตัน', 'Main road, dead ends',
    'มีถนนสายหลักผ่าน แต่ซอยส่วนใหญ่ตัน ต้องออกทางถนนใหญ่', 'A main road passes, but most side streets are dead ends, so the way out is the main road'),
  kind(3, 'FT3', 1, 'ถนนใหญ่ ซอยทะลุ', 'Main road with connected streets', 'ถนนใหญ่ ซอยทะลุ', 'Main road, connected',
    'มีถนนสายหลักผ่าน และถนนย่อยเชื่อมถึงกัน มีทางเลือกเข้าออก', 'A main road passes, and the side streets join up, so there is more than one way in and out'),
  kind(4, 'FT4', 3, 'แกนสายรอง', 'Collector spine', 'แกนสายรอง', 'Collector spine',
    'ถนนสายรองเป็นแกน มีซอยแตกออก', 'A collector road is the spine and side streets branch off it'),
  kind(5, 'FT5', 7, 'ถนนแบบตาราง', 'Street grid', 'ถนนแบบตาราง', 'Street grid',
    'ถนนตัดกันเป็นตาราง เดินทางในย่านได้หลายเส้นทาง มีทั้งในเมืองและในหมู่บ้านที่วางผังเป็นตาราง', 'Streets cross in a grid, with several routes inside the area; found in towns and in estates laid out as a grid'),
  kind(6, 'FT6', 6, 'ซอยลึกที่ทะลุได้', 'Connected inner streets', 'ซอยลึก ทะลุได้', 'Inner, through',
    'อยู่ในซอยที่ไม่มีถนนสายรอง แต่ยังออกได้หลายทาง', 'Local streets with no collector road, still with several ways out'),
  kind(7, 'FT7', 4, 'ซอยตัน หมู่บ้านทางเข้าเดียว', 'Dead-end enclave', 'ซอยตัน หมู่บ้าน', 'Dead-end enclave',
    'อยู่ในกลุ่มถนนที่ส่วนใหญ่ตัน', 'Inside a group of streets that are mostly dead ends'),
  kind(8, 'FT8', 9, 'ถนนเส้นเดียว', 'Single road', 'ถนนเส้นเดียว', 'Single road',
    'มีถนนย่อยหรือสายรองเส้นเดียวผ่าน พบมากนอกเมือง', 'One local or collector road passes; common outside towns'),
]);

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

export const fabricKind = id => FABRIC_KINDS[id - 1] || null;
export const frontageKind = id => FRONTAGE_KINDS[id - 1] || null;
export const classKind = top => CLASS_KINDS.find(k => k.of.includes(top)) || null;
/** Any kind by its code (FT3, F6, C5, S), with the list it belongs to. */
export function kindByCode(code) {
  for (const [list, kinds] of [['fabric', FABRIC_KINDS], ['frontage', FRONTAGE_KINDS], ['class', CLASS_KINDS]]) {
    const found = kinds.find(k => k.code === code);
    if (found) return {list, kind: found};
  }
  return null;
}

/** The two axes in words: rows merge T2 and T3, which give the same kinds. The last row has neither a main road nor a collector; streets with only an expressway across them land there too. */
export const ROWS = freeze([
  freeze({t: [2, 3], name: () => L('ถนนสายหลัก', 'Main road')}), freeze({t: [1], name: () => L('ถนนสายรอง', 'Collector')}), freeze({t: [0], name: () => L('ไม่มีทั้งคู่', 'Neither')}),
]);
export const COLUMNS = freeze([
  freeze({p: 0, name: () => L('เส้นเดียว', 'One road')}), freeze({p: 1, name: () => L('ซอยตัน', 'Dead ends')}), freeze({p: 2, name: () => L('ทะลุบางส่วน', 'Partly joined')}), freeze({p: 3, name: () => L('เป็นตาราง', 'Grid')}),
]);
/**
 * Where each kind stands on the two-axis table of three rows and four columns: {id, row, rows, column, columns}, from 1.
 * The eight kinds tile the table exactly (tests/kinds.test.js).
 */
export const TILES = freeze(FABRIC_KINDS.map(({id}) => {
  const cells = ROWS.flatMap((r, y) => COLUMNS.map((c, x) => (r.t.every(t => FABRIC[t][c.p] === id) ? [y, x] : null)).filter(Boolean));
  const ys = cells.map(c => c[0]), xs = cells.map(c => c[1]);
  return freeze({id, row: Math.min(...ys) + 1, rows: Math.max(...ys) - Math.min(...ys) + 1, column: Math.min(...xs) + 1, columns: Math.max(...xs) - Math.min(...xs) + 1});
}));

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
