/**
 * CityMETER · Road Accessibility — the names a reader of this page may type (js/shell/finder.js lists them and opens what they name).
 * This page is about areas, so its names are those every page shares: provinces, districts and subdistricts.
 */

export const SEARCH_KINDS = Object.freeze([]);
export const SEARCH_HEADS = Object.freeze([['จังหวัด', 'จ.'], ['อำเภอ', 'อ.', 'เขต'], ['ตำบล', 'ต.', 'แขวง']]);
/** The box opens names only: there is no list here to keep by words. */
export const SEARCH_WORDS = null;
export const SEARCH_HINT = 'ลองชื่อจังหวัด เขต/อำเภอ หรือแขวง/ตำบล';
export function* searchEntries() { /* nothing of its own */ }
export const searchNote = () => '';
export const searchAddress = () => '';
export const SEARCH_FILES = Object.freeze({});
export const searchContext = files => files;
