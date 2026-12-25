/**
 * CityMETER · Road Accessibility — the H3 library, one pinned file kept in this repository.
 *
 * vendor/h3-js-4.5.0.umd.js is dist/h3-js.umd.js of the npm package h3-js 4.5.0 (Uber Technologies, Apache-2.0; its licence
 * and notice stand beside it), byte for byte: the smallest build that runs in a browser. It is loaded when the map or a
 * place first needs it, the way js/shell/vendors.js loads MapLibre: a script element with the file's SHA-384, so a file
 * that differs does not run, and a failed load can be tried again. The library turns a point into a cell and a cell into
 * its outline; the ids themselves are put together in js/cells.js.
 */
export const H3_VERSION = '4.5.0';
export const H3_FILE = `vendor/h3-js-${H3_VERSION}.umd.js`;
export const H3_INTEGRITY = 'sha384-btAksX4N/Qw1lEPyJQdtZC59TR3dvM7HgYngL8bCs7Dtysie9D3TiJ0GGFZBbXAy';
const TIMEOUT_MS = 30000;

const ready = () => (['latLngToCell', 'cellToLatLng', 'cellToBoundary', 'gridDisk'].every(name => typeof globalThis.h3?.[name] === 'function') ? globalThis.h3 : null);
let task = null;

export function loadH3() {
  if (ready()) return Promise.resolve(ready());
  task ||= new Promise((resolve, reject) => {
    const script = document.createElement('script'), fail = () => { clearTimeout(timer); script.remove(); task = null; reject(Object.assign(new Error(`${H3_FILE} did not load`), {phase: 'library', resource: H3_FILE})); };
    const timer = setTimeout(fail, TIMEOUT_MS);
    script.src = new URL(`../${H3_FILE}`, import.meta.url).href;
    script.integrity = H3_INTEGRITY;
    script.crossOrigin = 'anonymous';
    script.onload = () => { clearTimeout(timer); if (ready()) resolve(ready()); else fail(); };
    script.onerror = fail;
    document.head.append(script);
  });
  return task;
}
