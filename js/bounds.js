/**
 * CityMETER · Road Accessibility — where the map may go (pure; the family's module).
 *
 * Thailand stays on screen: the map does not pan far past the country. Not a hard maxBounds: on
 * a phone the open sheet needs the camera's centre far south of the country, which maxBounds would forbid. After a pan
 * or zoom, at least 60% of the view (or of Thailand, when the view is larger) overlaps Thailand's box; otherwise the
 * map eases back by the shortest move (js/app.js keepThailandInView). The zoom stops at the region (MIN_ZOOM) and the
 * world is drawn once.
 */
export const THAILAND = [[97.34, 5.61], [105.64, 20.47]];
export const MIN_ZOOM = 3.6;
export const LIMIT = Object.freeze({west: THAILAND[0][0] - 0.5, south: THAILAND[0][1] - 0.5, east: THAILAND[1][0] + 0.5, north: THAILAND[1][1] + 0.5});

/** The move [dLng, dLat] that brings a view {west, south, east, north} back over Thailand; [0, 0] when it overlaps enough. */
export function thailandShift(view, limit = LIMIT, share = 0.6) {
  const shift = (lo, hi, min, max) => {
    const need = Math.min(hi - lo, max - min) * share;
    if (lo > max - need) return max - need - lo;
    if (hi < min + need) return min + need - hi;
    return 0;
  };
  return [shift(view.west, view.east, limit.west, limit.east), shift(view.south, view.north, limit.south, limit.north)];
}
