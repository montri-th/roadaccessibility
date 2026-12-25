# -*- coding: utf-8 -*-
"""RA-13: the road fabric around each level-9 cell — its own counts, the counts of its window, the axes T and P.

usage: python3 -I pipeline/13_fabric.py <work_dir> <provinces.geojson> <parameters.json>
Own values (length per class, junctions, dead ends) add up across cells. Window values cover the cell and its six
neighbours and must never be added. Writes work_dir/l9.npz.
"""
import sys, os, json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from h3.api.basic_int import cell_area, grid_disk, latlng_to_cell
from ra_common import CODE, CLASSES, F_LINK, h3_parent
from ra_pack import FABRIC


def neighbours(cells):
    """Row of each of the seven cells of the window (itself first), -1 where the neighbour holds no road."""
    d = np.array([[int(c)] + [x for x in grid_disk(int(c), 1) if x != int(c)] for c in cells], dtype=np.uint64).reshape(len(cells), 7)
    i = np.searchsorted(cells, d); i[i >= len(cells)] = 0
    return d, np.where(cells[i] == d, i, -1)


def levels(junctions, four_way, dead_ends, area, has_c2, has_main, has_c5, P):
    """Axes T (rank of the main road in the window) and P (how far the streets connect)."""
    t = np.where(has_c2, 3, np.where(has_main, 2, np.where(has_c5, 1, 0)))
    tot = junctions + dead_ends; share = np.where(tot > 0, dead_ends / np.maximum(tot, 1), 0.0)
    four = np.where(junctions > 0, four_way / np.maximum(junctions, 1), 0.0); dens = junctions / area
    p = np.full(len(junctions), 2)
    p[(share < P["p3MaxDeadEndShare"]) & (four >= P["p3MinFourWayShare"]) & (dens >= P["p3MinJunctionDensity"])] = 3
    p[share >= P["p1MinDeadEndShare"]] = 1
    p[junctions < P["p0MaxJunctions"]] = 0
    return t.astype(np.uint8), p.astype(np.uint8)


def fabric(net, sm, ps, P, inside9=None):
    cls, fl = net["cls"], net["flags"]; link = fl & F_LINK > 0
    c9 = h3_parent(sm["cell"], 9); cells = np.unique(c9); n = len(cells); g = np.searchsorted(cells, c9); e = sm["edge"]
    k = len(CLASSES)
    length = np.bincount(g * k + cls[e], weights=sm["piece"], minlength=n * k).reshape(n, k)                       # own, additive, ramps included
    touch = np.bincount(g[~link[e]] * k + cls[e][~link[e]], minlength=n * k).reshape(n, k) > 0
    row = lambda lat, lon: np.array([latlng_to_cell(float(a), float(b), 9) for a, b in zip(lat, lon)], dtype=np.uint64)
    jr = np.searchsorted(cells, row(ps["j_lat"], ps["j_lon"])); jc = row(ps["j_lat"], ps["j_lon"]); jr[jr >= n] = 0; ok = cells[jr] == jc if n else np.zeros(0, bool)
    arms = ps["j_arms"]
    j3 = np.bincount(jr[ok & (arms >= 3)], minlength=n); j4 = np.bincount(jr[ok & (arms >= 4)], minlength=n)
    jm = np.bincount(jr[ok & (ps["j_arms_main"] >= 3)], minlength=n) > 0
    nn = len(net["node_lat"]); deg = np.bincount(np.concatenate([net["u"], net["v"]]), minlength=nn)
    street = (cls >= CODE["C2"]) & (cls <= CODE["C6"]) & ~link
    tip = np.zeros(nn, dtype=bool); tip[net["u"][street]] = True; tip[net["v"][street]] = True
    dn = np.nonzero(tip & (deg == 1))[0]; dr = np.searchsorted(cells, row(net["node_lat"][dn], net["node_lon"][dn])); dead = np.bincount(np.minimum(dr, n - 1), minlength=n)
    rr = np.searchsorted(cells, row(net["node_lat"][ps["ramps"]], net["node_lon"][ps["ramps"]])); jm |= np.bincount(np.minimum(rr, max(n - 1, 0)), minlength=n) > 0
    disk, nb = neighbours(cells); pad = lambda x: np.concatenate([x, np.zeros((1,) + x.shape[1:], dtype=x.dtype)])
    win = lambda x: pad(x)[nb].sum(axis=1)
    area = np.array([sum(cell_area(int(c), unit="km^2") for c in d) for d in disk])
    wj, w4, wd = win(j3), win(j4), win(dead); road_km = length[:, :CODE["C6"] + 1].sum(axis=1) / 1000
    any_ = lambda a, b: pad(touch[:, CODE[a]:CODE[b] + 1].any(axis=1))[nb].any(axis=1)
    t, p = levels(wj, w4, wd, area, any_("C2", "C2"), any_("C3", "C4"), any_("C5", "C5"), P)
    # roads C2–C5 that leave the window: distinct pairs of touching cells a road passes between, one inside and one outside
    m = (np.isin(cls, [CODE[c] for c in ("C2", "C3", "C4", "C5")]) & ~link)[e]
    cross = np.nonzero(m[:-1] & m[1:] & (e[1:] == e[:-1]) & (g[1:] != g[:-1]))[0]; exits = np.zeros(n, dtype=np.int64)
    if len(cross):
        a, b = np.minimum(g[cross], g[cross + 1]), np.maximum(g[cross], g[cross + 1]); q = np.unique(a.astype(np.int64) * n + b); a, b = q // n, q % n
        for x, y in ((a, b), (b, a)):                         # windows that hold x but not y
            wx, wy = nb[x], nb[y]; only = (wx >= 0) & ~(wx[:, :, None] == wy[:, None, :]).any(axis=2); np.add.at(exits, wx[only], 1)
    edge_of_land = np.zeros(n, dtype=bool) if inside9 is None else ~inside9(disk.ravel()).reshape(n, 7).all(axis=1)
    return {"cell": cells, "len_m": length, "junctions3": j3 - j4, "junctions4": j4, "dead_ends": dead, "road": touch[:, :CODE["C6"] + 1].any(axis=1) | (length[:, :CODE["C6"] + 1].sum(axis=1) > 0),
            "win_junctions": wj, "win_four_way": w4, "win_dead_ends": wd, "win_area": area, "win_density": win(road_km) / area, "win_exits": exits,
            "t": t, "p": p, "fabric": np.array(FABRIC, dtype=np.uint8)[t, p], "flag_junction": jm, "flag_c1": touch[:, 0], "edge": edge_of_land}


if __name__ == "__main__":
    import importlib.util
    here = os.path.dirname(os.path.abspath(__file__))
    def mod(name):
        s = importlib.util.spec_from_file_location("m_" + name[:2], os.path.join(here, name)); x = importlib.util.module_from_spec(s); s.loader.exec_module(x); return x
    work = sys.argv[1]; P = json.load(open(sys.argv[3], encoding="utf-8")); net, sm = mod("12_frontage.py").load(work)
    z = np.load(os.path.join(work, "passes.npz")); ps = {k: z[k] for k in z.files}
    codes, p8, p8_code = mod("10_graph.py").province_lookup(sys.argv[2])
    f = fabric(net, sm, ps, P, lambda c: np.isin(h3_parent(c, 8), p8)); np.savez(os.path.join(work, "l9.npz"), **f)
    r = f["road"]
    print(json.dumps({"cells": len(f["cell"]), "withRoad": int(r.sum()), "fabric": {f"FT{k}": int((f["fabric"][r] == k).sum()) for k in range(1, 9)}, "km": {c: round(float(f["len_m"][:, i].sum()) / 1000, 1) for i, c in enumerate(CLASSES)}}))
