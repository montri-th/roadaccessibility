/** CityMETER · Road Accessibility — numbers, distances, directions and dates in the page's language (pure). */
import {EN, L} from './areas.js';
import {dateLabel} from './shell/trend.js';

const LOCALE = EN ? 'en-GB' : 'th-TH-u-nu-latn';
export const num = (v, digits = 0) => (Number.isFinite(v) ? new Intl.NumberFormat(LOCALE, {maximumFractionDigits: digits}).format(v) : '');
/** A share 0–100 as printed: whole numbers, one decimal under 10, and “less than 0.1%” instead of a rounded zero. */
export function pct(v) {
  if (!Number.isFinite(v)) return '';
  if (v > 0 && v < 0.1) return L('ไม่ถึง 0.1%', 'under 0.1%');
  return `${num(v, v < 10 ? 1 : 0)}%`;
}
/** part ÷ whole as a share 0–100, or null when there is nothing to divide by. */
export const share = (part, whole) => (whole > 0 && Number.isFinite(part) ? (100 * part) / whole : null);

/** A distance along roads, rounded to what a model can carry: 10 m under 1 km, 0.1 km above. */
export function distance(metres) {
  if (!Number.isFinite(metres)) return '';
  if (metres < 1000) return `${num(Math.max(10, Math.round(metres / 10) * 10))} ${L('ม.', 'm')}`;
  return `${num(metres / 1000, metres < 10000 ? 1 : 0)} ${L('กม.', 'km')}`;
}
export const km = (v, digits = 0) => `${num(v, digits)} ${L('กม.', 'km')}`;
/** An area for Thai readers: ตร.กม., or ไร่ under 1 km² (1 ไร่ = 1,600 m²). */
export const areaText = sqm => (!Number.isFinite(sqm) ? '' : sqm >= 1e6 ? `${num(sqm / 1e6, sqm < 1e7 ? 1 : 0)} ${L('ตร.กม.', 'km²')}` : `${num(sqm / 1600)} ${L('ไร่', 'rai')}`);

const COMPASS = [['เหนือ', 'north'], ['ตะวันออกเฉียงเหนือ', 'north-east'], ['ตะวันออก', 'east'], ['ตะวันออกเฉียงใต้', 'south-east'], ['ใต้', 'south'], ['ตะวันตกเฉียงใต้', 'south-west'], ['ตะวันตก', 'west'], ['ตะวันตกเฉียงเหนือ', 'north-west']];
/** The nearest of eight compass words for a bearing in degrees clockwise from north. */
export const compass = degrees => L(...COMPASS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]);

/** The day of the data: a date as it stands (24 ธ.ค. 2569), a moment in Thai time (25 ธันวาคม 2569 เวลา 04:21 น. · 25 December 2026, 04:21 Thai time). */
const THAI_TIME = {timeZone: 'Asia/Bangkok'}, DATE = new Intl.DateTimeFormat(EN ? 'en-GB' : 'th-TH-u-nu-latn', {...THAI_TIME, day: 'numeric', month: 'long', year: 'numeric'}), CLOCK = new Intl.DateTimeFormat('en-GB', {...THAI_TIME, hour: '2-digit', minute: '2-digit'});
export function day(iso) {
  const text = String(iso ?? ''), moment = /^\d{4}-\d{2}-\d{2}T/.test(text) ? new Date(text) : null;
  if (moment && Number.isFinite(moment.getTime())) return L(`${DATE.format(moment)} เวลา ${CLOCK.format(moment)} น.`, `${DATE.format(moment)}, ${CLOCK.format(moment)} Thai time`);
  return dateLabel(text, EN ? 'en' : 'th') || text;
}

/** The same day in short, for the credit on the map: 25 ธ.ค. 2569 · 25 Dec 2026. */
export function dayShort(iso) {
  const text = String(iso ?? ''), moment = /^\d{4}-\d{2}-\d{2}T/.test(text) ? new Date(text) : null;
  return dateLabel(moment && Number.isFinite(moment.getTime()) ? new Intl.DateTimeFormat('en-CA', THAI_TIME).format(moment) : text, EN ? 'en' : 'th');
}

/** Metres and the bearing from a to b ([lng, lat]), on a sphere of the radius the family uses for its circles. */
const RADIUS_M = 6371008.8, RAD = Math.PI / 180;
export function between([lng1, lat1], [lng2, lat2]) {
  const p1 = lat1 * RAD, p2 = lat2 * RAD, dl = (lng2 - lng1) * RAD;
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const bearing = Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / RAD;
  return {metres: 2 * RADIUS_M * Math.asin(Math.sqrt(h)), bearing: (bearing + 360) % 360};
}
/** The point `metres` from [lng, lat] at a bearing. */
export function towards([lng, lat], metres, bearing) {
  const d = metres / RADIUS_M, b = bearing * RAD, p = lat * RAD;
  const p2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(b));
  return [lng + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(p2)) / RAD, p2 / RAD];
}

/**
 * Written HTML made ready to be set: a distance and its unit stay on one line, “ๆ” stays with its word, and Thai that goes on
 * after a number is set off by a space (“พระราม 4 มี…”). Said twice, it changes nothing.
 */
export const tidy = html => html.replace(/(\d) (กม\.|ม\.|km\b)/g, '$1\u00a0$2').replace(/([ก-๙]) ๆ/g, '$1\u00a0ๆ').replace(/(\d(?:<\/[^>]+>)*)(?=[ก-ฮเ-ไ])/g, '$1 ');
