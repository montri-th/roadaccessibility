# -*- coding: utf-8 -*-
"""RA-11: the level-8 index of the whole country (is there a road here, how far is the nearest one, which province file) and the overview levels.

usage: python3 -I pipeline/11_index.py <work_dir with l9.npz and l10.npz> <provinces.geojson>
The country is every level-8 cell whose centre lies in a province. Cells just over the line that hold a road inside the country
(river banks, border markets) are added as border cells, so a place beside the border still finds its road.
Writes work_dir/index.npz.
"""
import sys, os, json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import shapely
from scipy.spatial import cKDTree
from h3.api.basic_int import cell_area, cell_to_latlng
from ra_common import CODE, CLASSES, EARTH_R_M, h3_parent

ROAD, SERVICE_OR_TRACK, NONE = 0, 1, 2


def centres(cells):
    return np.array([cell_to_latlng(int(c)) for c in cells], dtype=np.float64).reshape(-1, 2)


def unit(lat_lon):
    la, lo = np.radians(lat_lon[:, 0]), np.radians(lat_lon[:, 1])
    return np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], axis=1)


def with_border(p8, p8_code, cells10, polygons):
    """Country cells plus the level-8 cells over the line that hold a road cell inside a province: cells, province, is border."""
    par = h3_parent(cells10, 8); i = np.minimum(np.searchsorted(p8, par), max(len(p8) - 1, 0)); out = np.nonzero(p8[i] != par)[0] if len(p8) else np.arange(len(par))
    if len(out) == 0:
        return p8, p8_code, np.zeros(len(p8), dtype=bool)
    c = centres(cells10[out]); tree = shapely.STRtree(polygons); k, poly = tree.query(shapely.points(c[:, 1], c[:, 0]), predicate="intersects")
    if len(k) == 0:
        return p8, p8_code, np.zeros(len(p8), dtype=bool)
    pairs, n = np.unique(np.stack([par[out][k], poly.astype(np.uint64)], axis=1), axis=0, return_counts=True)
    o = np.lexsort((pairs[:, 1], -n, pairs[:, 0])); pairs = pairs[o]; first = np.concatenate([[True], pairs[1:, 0] != pairs[:-1, 0]]); new, code = pairs[first, 0], pairs[first, 1].astype(p8_code.dtype)
    cells = np.concatenate([p8, new]); o = np.argsort(cells, kind="stable")
    return cells[o], np.concatenate([p8_code, code])[o], np.concatenate([np.zeros(len(p8), bool), np.ones(len(new), bool)])[o]


def far_km(where, sources):
    """Straight-line distance in whole kilometres (at least 1) from cell centres to the nearest source cell; 254 when there is none."""
    if len(where) == 0 or len(sources) == 0:
        return np.full(len(where), 254, dtype=np.uint8)
    d, _ = cKDTree(unit(centres(sources))).query(unit(centres(where)), workers=-1)
    return np.clip(np.floor(2 * EARTH_R_M * np.arcsin(np.minimum(d / 2, 1)) / 1000 + 0.5), 1, 254).astype(np.uint8)


def index(l9, l10, p8, p8_code, polygons):
    cells, prov, border = with_border(p8, p8_code, l10["cell"], polygons); n = len(cells)
    par = h3_parent(l10["cell"], 8); i = np.minimum(np.searchsorted(cells, par), n - 1); ok = cells[i] == par
    top = np.full(n, 255, dtype=np.int64); np.minimum.at(top, i[ok], l10["top"][ok].astype(np.int64))
    state = np.where(top <= CODE["C6"], ROAD, np.where(top <= CODE["U"], SERVICE_OR_TRACK, NONE)).astype(np.uint8)
    main = (l10["mask"] & 0b110) > 0; has_main = np.zeros(n, dtype=bool); has_main[i[ok & main]] = True          # frontage types F2 and F3: roads C2–C4
    any_, mn = np.zeros(n, dtype=np.uint8), np.zeros(n, dtype=np.uint8)
    w = np.nonzero(state != ROAD)[0]; any_[w] = far_km(cells[w], l10["cell"][l10["top"] <= CODE["C6"]])
    w = np.nonzero(~has_main)[0]; mn[w] = far_km(cells[w], l10["cell"][main])
    out = {"cell": cells, "state": state, "top": top.astype(np.uint8), "dist_any": any_, "dist_main": mn, "province": prov.astype(np.uint8), "border": border}
    # overview: cells of level 6 and 7 that hold a road C1–C6
    r9 = l9["road"]; km = l9["len_m"][:, :CODE["C6"] + 1].sum(axis=1) / 1000; i9 = np.minimum(np.searchsorted(cells, h3_parent(l9["cell"], 8)), n - 1); inside = cells[i9] == h3_parent(l9["cell"], 8)
    for res, inner in ((6, 49), (7, 7)):
        ch = h3_parent(cells, res); u, inv = np.unique(ch, return_inverse=True); kids = np.bincount(inv) * 7                                  # level-9 cells of the country inside
        t = np.full(len(u), 255); np.minimum.at(t, inv, out["top"].astype(np.int64)); m = np.nonzero(inside)[0]; g = np.searchsorted(u, h3_parent(l9["cell"][m], res))
        roads = np.bincount(g[r9[m]], minlength=len(u)); length = np.bincount(g, weights=km[m], minlength=len(u))
        f = np.bincount(g[r9[m]] * 9 + l9["fabric"][m][r9[m]], minlength=len(u) * 9).reshape(-1, 9)
        area = np.array([cell_area(int(c), unit="km^2") for c in u]) * kids / (inner * 7)
        keep = t <= CODE["C6"]
        out.update({f"o{res}_cell": u[keep], f"o{res}_top": t[keep].astype(np.uint8), f"o{res}_fabric": f.argmax(axis=1)[keep].astype(np.uint8),
                    f"o{res}_share": np.clip(np.floor(100 * roads / kids + 0.5), 0, 100)[keep].astype(np.uint8), f"o{res}_density": np.minimum(np.floor(length / area * 10 + 0.5), 65534)[keep].astype(np.uint16)})
    return out


def polygons_of(boundary_path, codes):
    f = {x["properties"]["code"]: x["geometry"] for x in json.load(open(boundary_path, encoding="utf-8"))["features"]}
    g = shapely.make_valid(shapely.from_geojson([json.dumps(f[c]) for c in codes])); shapely.prepare(g); return g


if __name__ == "__main__":
    import importlib.util
    here = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location("m_10", os.path.join(here, "10_graph.py")); G = importlib.util.module_from_spec(s); s.loader.exec_module(G)
    work, boundary = sys.argv[1], sys.argv[2]; load = lambda f: (lambda z: {k: z[k] for k in z.files})(np.load(os.path.join(work, f)))
    codes, p8, pc = G.province_lookup(boundary); r = index(load("l9.npz"), load("l10.npz"), p8, pc, polygons_of(boundary, codes))
    np.savez(os.path.join(work, "index.npz"), codes=np.array(codes), **r); c = ~r["border"]
    print(json.dumps({"cells8": int(c.sum()), "border": int(r["border"].sum()), "road": int((r["state"][c] == ROAD).sum()), "serviceOrTrackOnly": int((r["state"][c] == SERVICE_OR_TRACK).sum()),
                      "noRoadInSource": int((r["state"][c] == NONE).sum()), "farthestKm": int(r["dist_any"][c].max()), "cells7": len(r["o7_cell"]), "cells6": len(r["o6_cell"])}))
