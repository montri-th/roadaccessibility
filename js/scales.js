/**
 * CityMETER · Road Accessibility — the analytical scales this page draws (pure).
 *
 * All 41 samples of each are used, copied exactly, the same HEX on both themes (DATAVIZ-02/03); nothing is interpolated here.
 *
 *   PEOPLE   `count` of LDS 0.9.7 (Landometer-Design-System-v0.9.7.md machine.analyticalScales, SHA-256 d3085cbc…96,
 *            release v0.9.7-owner.1, color-srgb-10): “จำนวนรวม ไม่ใช่อัตราหรือความหนาแน่น”. Here: registered people who can
 *            drive in to a place, and the people who live in one cell of its circle.
 *   ACCESS   `li.accessibility` of the Location Intelligence Profile for LDS 0.9.7 (SHA-256 5d485604…3b): the share of the
 *            target demand that can reach a site under a stated network, mode and distance. Here the demand is the registered
 *            people within 3 km as the crow flies, the condition a drive of at most 3 km.
 *   DENSITY  `density.area`: “จำนวนต่อหน่วยพื้นที่ ต้องระบุหน่วยพื้นที่”. Here the length of road (classes C1–C6) per square
 *            kilometre: numerator กม., denominator ตร.กม.
 *
 * Classification, declared once and fixed, so one colour is one value on every zoom and in every area. PEOPLE: a base-2 log
 * from 250 to 256,000 people in 40 equal steps for a place, and from 4 to 4,096 for one cell. DENSITY: a base-2 log from 0.25
 * to 32 กม./ตร.กม. ACCESS: 0 to 100% in 40 steps of 2.5 points. The ends of the logs are declared bins, not silent clamps: the
 * palest sample also holds everything under the first value, the darkest everything from the last one up, and the legend says
 * so. A measured 0 takes the palest sample; a cell with nothing to say takes no colour of any scale.
 *
 * What takes no scale: a distance along a road, and the share of road cells within reach. They are printed as numbers and
 * drawn in neutral ink. The kinds of roads are identity colours (js/kinds.js), not a scale.
 */
const freeze = Object.freeze;

export const DENSITY = freeze({
  scaleId: 'density.area', kind: 'sequential', labelTh: 'ความหนาแน่นต่อพื้นที่',
  anchors: freeze(['#FFF1D9', '#E6AB30', '#D6600C']),
  lut: freeze([
    '#FFF1D9', '#FEEED2', '#FDEACA', '#FCE7C3', '#FAE3BC', '#F9E0B5', '#F8DCAD', '#F7D9A6', '#F6D59E', '#F4D297',
    '#F3CF8F', '#F2CB87', '#F1C87F', '#EFC477', '#EEC06F', '#EDBD66', '#EBB95D', '#EAB653', '#E9B249', '#E7AF3D',
    '#E6AB30', '#E5A72E', '#E5A42D', '#E4A02B', '#E49D2A', '#E39928', '#E29526', '#E29225', '#E18E23', '#E08A21',
    '#DF8720', '#DF831E', '#DE7F1C', '#DD7B1A', '#DC7818', '#DB7417', '#DA7015', '#D96C13', '#D86811', '#D7640E',
    '#D6600C',
  ]),
  noData: '#D5DAD6', zeroOutline: '#7D877F',
  scaleVersion: '554812a7c19107b3a9b8658ba541fc8e13519cb19708e885a425f32d5b30f101',
  themePolicy: 'identical-light-values-on-both-themes',
  unitTh: 'กม./ตร.กม.', unitEn: 'km/km²', domain: freeze([0.25, 32]), method: 'log2, 40 equal steps, declared end bins',
});
export const PEOPLE = freeze({
  scaleId: 'count', kind: 'sequential', labelTh: 'จำนวนรวม',
  anchors: freeze(['#F4F0E7', '#7DBAC0', '#213E70']),
  lut: freeze([
    '#F4F0E7', '#EEEDE5', '#E8EBE3', '#E3E8E1', '#DDE5DF', '#D7E3DD', '#D1E0DB', '#CBDDD9', '#C5DAD7', '#C0D8D6',
    '#BAD5D4', '#B4D2D2', '#AED0D0', '#A8CDCE', '#A2CACC', '#9CC8CA', '#96C5C8', '#90C2C6', '#8ABFC4', '#83BDC2',
    '#7DBAC0', '#78B3BC', '#73ADB8', '#6EA7B4', '#69A0B0', '#649AAC', '#5F93A8', '#5A8DA4', '#5587A0', '#50809C',
    '#4C7A98', '#477494', '#436E90', '#3E688C', '#3A6288', '#355C84', '#315680', '#2D507C', '#294A78', '#254474',
    '#213E70',
  ]),
  noData: '#D5DAD6', zeroOutline: '#7D877F',
  scaleVersion: '4ff5c1fb4be71ecd13c48685b38371b528bcd4ce369ce964a75354c2eb4d0980',
  themePolicy: 'identical-light-values-on-both-themes',
  unitTh: 'คน', unitEn: 'people', domain: freeze([250, 256000]), cellDomain: freeze([4, 4096]), method: 'log2, 40 equal steps, declared end bins',
});
export const ACCESS = freeze({
  scaleId: 'li.accessibility', kind: 'sequential', labelTh: 'การเข้าถึงกลุ่มเป้าหมาย',
  anchors: freeze(['#EEF7FC', '#92B4E6', '#00858C']),
  lut: freeze([
    '#EEF7FC', '#E9F4FB', '#E5F0FA', '#E0EDF9', '#DBEAF8', '#D7E6F7', '#D2E3F6', '#CDDFF5', '#C9DCF4', '#C4D9F3',
    '#BFD5F2', '#BBD2F1', '#B6CFEF', '#B2CBEE', '#ADC8ED', '#A9C5EC', '#A4C1EB', '#9FBEEA', '#9BBBE8', '#96B7E7',
    '#92B4E6', '#8DB2E1', '#88AFDD', '#82ADD8', '#7DABD3', '#78A8CF', '#72A6CA', '#6DA4C6', '#67A1C1', '#629FBD',
    '#5C9DB8', '#569AB4', '#5098AF', '#4996AB', '#4393A6', '#3C91A2', '#348F9D', '#2C8C99', '#228A95', '#168790',
    '#00858C',
  ]),
  noData: '#D5DAD6', zeroOutline: '#7D877F',
  scaleVersion: 'b849cb61e15a8a4e333941a1e4b5e38cb1278ba55d4d723bb622e55269eff73c',
  themePolicy: 'identical-light-values-on-both-themes',
  unitTh: '%', unitEn: '%', domain: freeze([0, 100]), method: 'linear, 40 equal steps',
});
export const STEPS = DENSITY.lut.length;

/** The sample (0–40) a length of road per km² takes; null when there is no value. */
export function densityIndex(value) {
  if (!Number.isFinite(value)) return null;
  const [low, high] = DENSITY.domain;
  if (value <= low) return 0;
  if (value >= high) return STEPS - 1;
  return Math.round((Math.log2(value / low) / Math.log2(high / low)) * (STEPS - 1));
}
export const densityFill = value => { const i = densityIndex(value); return i === null ? null : DENSITY.lut[i]; };
/** The ticks of the legend, each at the sample its value takes. */
export const DENSITY_TICKS = freeze([0.25, 1, 4, 16, 32].map(value => freeze({value, index: densityIndex(value), label: value === 32 ? '32+' : String(value)})));

/** The sample (0–40) a number of people takes: at a place, or in one cell; null when there is no value. */
export function peopleIndex(value, [low, high] = PEOPLE.domain) {
  if (!Number.isFinite(value)) return null;
  if (value <= low) return 0;
  if (value >= high) return STEPS - 1;
  return Math.round((Math.log2(value / low) / Math.log2(high / low)) * (STEPS - 1));
}
/** The sample (0–40) a share 0–100 takes; null when there is no value. */
export const accessIndex = value => (Number.isFinite(value) ? Math.max(0, Math.min(STEPS - 1, Math.round(value / 2.5))) : null);
const ticks = (values, index) => freeze(values.map(value => freeze({value, index: index(value), label: value.toLocaleString('en-US')})));
export const PEOPLE_TICKS = ticks([250, 2000, 16000, 128000], v => peopleIndex(v));
export const CELL_TICKS = ticks([4, 32, 256, 2048], v => peopleIndex(v, PEOPLE.cellDomain));
export const ACCESS_TICKS = freeze([0, 25, 50, 75, 100].map(value => freeze({value, index: accessIndex(value), label: String(value)})));

/** WCAG contrast of two HEX colours: the ink on a fill, and the tests. */
export function contrastRatio(a, b) {
  const lum = hex => { const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
