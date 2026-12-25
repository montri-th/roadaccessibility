/**
 * CityMETER · Road Accessibility · page language (citymeter-shell, js/shell/i18n.js). js/app.js imports this module first,
 * so an English page is translated before anything renders. The fixed words of the page are in js/lang-en.js; sentences
 * built from data are written in both languages where they are built (js/areas.js L). Names come from the family's own
 * files and are never translated here: a district or subdistrict without an English name stays Thai, marked lang="th".
 */
import {LANG, keepThai, registerDictionary, registerNames, startTranslation} from './shell/i18n.js';
import ROAD_ACCESS_EN from './lang-en.js';

if (LANG === 'en') {
  registerDictionary(ROAD_ACCESS_EN);
  startTranslation();
}

const WORD = {D: ['อำเภอ', 'เขต', 'District'], S: ['ตำบล', 'แขวง', 'Subdistrict']};
/** Register the names of areas for the shared parts of the page (the crumbs): [[at, thai, english], …]. */
export function registerAreaNames(list) {
  if (LANG !== 'en') return;
  const pairs = [], thai = [];
  for (const [at, th, en] of list) {
    if (!th) continue;
    if (!en) { thai.push(th); continue; }
    pairs.push([th, en]);
    const word = WORD[at.split('/')[1]];
    if (word) pairs.push([`${word[at.startsWith('BKK') ? 1 : 0]}${th}`, `${en} ${word[2]}`]);
  }
  registerNames(pairs);
  keepThai(thai);
}
