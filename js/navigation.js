/**
 * CityMETER · Road Accessibility — this demo's navigation on the shared header code: the titles of its controls. The nav-7
 * glyphs and the help dialog are js/shell/navigation.js, the dataset picker js/shell/header.js (citymeter-shell: edit
 * those in every repository at once, js/shell/manifest.json).
 */
import {installNavigation} from './shell/navigation.js';
import {installHeader} from './shell/header.js';
import {L} from './areas.js';

const TITLES = {
  'fit-map': L('ปรับแผนที่ให้เห็นพื้นที่หรือวงรัศมีที่เปิดอยู่ทั้งหมด', 'Fit the map to the open area or the circles of the place'),
  'country-map': L('ดูทั้งประเทศรายจังหวัด', 'See the whole country by province'),
  'pick-centre': L('เลือกทำเลที่กลางแผนที่ ใช้แทนการกดบนแผนที่ได้', 'Choose the place at the middle of the map, instead of pressing the map'),
  'mobile-panel': L('เปิดแผงข้อมูล', 'Open the panel'), 'close-mobile-panel': L('กลับไปแผนที่', 'Back to the map'), 'sheet-back': L('กลับไปหน้าก่อน', 'Back'),
  'open-help': L('เปิดวิธีใช้', 'Open the help'), 'open-help-sheet': L('เปิดวิธีใช้', 'Open the help'),
  'open-table': L('เปิดตารางของสิ่งที่แผนที่แสดง', 'Open the table of what the map shows'), 'toggle-table': L('ปิดตารางและกลับไปแผนที่', 'Close the table'),
  search: L('ค้นหาจังหวัด อำเภอ ตำบล หรือวางพิกัดของทำเล', 'Search provinces, districts and subdistricts, or paste coordinates'), measure: L('เลือกสิ่งที่แผนที่แสดง', 'Choose what the map shows'),
  'prev-page': L('ดูหน้าก่อนหน้าของตาราง', 'Previous page of the table'), 'next-page': L('ดูหน้าถัดไปของตาราง', 'Next page of the table'),
};

if (typeof document !== 'undefined') {
  installNavigation({titles: TITLES});
  installHeader();
}
