/**
 * CityMETER · Road Accessibility — the one analytical scale this page draws (pure).
 *
 * `density.area` of LDS 0.9.7 (Landometer-Design-System-v0.9.7.md machine.analyticalScales, SHA-256 d3085cbc…96,
 * release v0.9.7-owner.1, color-srgb-10): “จำนวนต่อหน่วยพื้นที่ ต้องระบุหน่วยพื้นที่”, a quantity per area with the area
 * named. Here it is the length of road (classes C1–C6) per square kilometre: numerator กม., denominator ตร.กม.
 * All 41 samples are used, copied exactly, the same HEX on both themes (DATAVIZ-02/03); nothing is interpolated here.
 *
 * Classification, declared once and fixed, so one colour is one length on every zoom and in every area: a base-2 log
 * from 0.25 to 32 กม./ตร.กม. in 40 equal steps. The two ends are declared bins, not silent clamps: the palest sample
 * also holds everything under 0.25, the darkest everything from 32 up, and the legend says so. A measured 0 takes the
 * palest sample with the zero outline; a cell with no road in the source takes no colour of this scale at all.
 *
 * What takes no scale: LDS has none for a distance or for a generic share, and `li.accessibility` is defined on target
 * demand reached, not on road cells reached. Distances, depths and the share of a circle that can be reached are
 * therefore printed as numbers and drawn in neutral ink, never in a data colour. The kinds of roads are identity
 * colours (js/kinds.js), not a scale.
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

/** WCAG contrast of two HEX colours: the ink on a fill, and the tests. */
export function contrastRatio(a, b) {
  const lum = hex => { const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
