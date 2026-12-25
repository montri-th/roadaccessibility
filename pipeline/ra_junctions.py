# -*- coding: utf-8 -*-
"""Where roads really meet: nearby graph nodes joined into one junction, and the number of arms that leave it."""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from ra_common import CODE, EARTH_R_M, F_LINK


def unit_xyz(lat, lon):
    a, o = np.radians(lat), np.radians(lon)
    return np.stack([np.cos(a) * np.cos(o), np.cos(a) * np.sin(o), np.sin(a)], axis=1) * EARTH_R_M


def end_bearings(net, sm, at_m):
    """Bearing (degrees) in which each edge leaves its first and its last node, read about at_m along it."""
    m = len(net["u"]); key = sm["edge"].astype(np.float64) * 1e6 + sm["pos"]; e = np.arange(m)
    first = np.searchsorted(sm["edge"], e); last = np.searchsorted(sm["edge"], e, side="right") - 1
    i = np.clip(np.searchsorted(key, e * 1e6 + at_m, side="right") - 1, first + 1, last)
    j = np.clip(np.searchsorted(key, e * 1e6 + np.maximum(net["len"] - at_m, 0) - 1e-3, side="left"), first, last - 1)
    def brg(a, b):
        dy = sm["lat"][b] - sm["lat"][a]; dx = (sm["lon"][b] - sm["lon"][a]) * np.cos(np.radians(sm["lat"][a]))
        return np.degrees(np.arctan2(dx, dy)) % 360
    return brg(first, i), brg(last, j)


def count_arms(group, bearing, n_groups, gap):
    """Number of separate directions per group: directions closer than `gap` degrees are one arm (two carriageways, a slip road)."""
    o = np.lexsort((bearing, group)); g, b = group[o], bearing[o]
    if len(g) == 0:
        return np.zeros(n_groups, dtype=np.int64)
    new = np.concatenate([[True], g[1:] != g[:-1]]); st = np.nonzero(new)[0]; en = np.concatenate([st[1:], [len(g)]]) - 1
    d = np.empty(len(g)); d[:-1] = b[1:] - b[:-1]; d[en] = b[st] + 360 - b[en]
    return np.maximum(np.bincount(g, weights=d > gap, minlength=n_groups).astype(np.int64), (np.bincount(g, minlength=n_groups) > 0).astype(np.int64))


def find(net, sm, merge_m, at_m, gap):
    """Junctions of C2–C6 roads (ramps are not counted). Returns one row per junction and the junction of each node (-1 none)."""
    n, u, v, cls = len(net["node_lat"]), net["u"].astype(np.int64), net["v"].astype(np.int64), net["cls"]
    road = (cls >= CODE["C2"]) & (cls <= CODE["C6"]) & (net["flags"] & F_LINK == 0)
    deg = np.bincount(np.concatenate([u[road], v[road]]), minlength=n); cand = np.nonzero(deg >= 3)[0]
    empty = np.zeros(0)
    if len(cand) == 0:
        return {"lat": empty, "lon": empty, "arms": empty.astype(int), "arms_main": empty.astype(int), "arms_c5": empty.astype(int)}, np.full(n, -1)
    pairs = cKDTree(unit_xyz(net["node_lat"][cand], net["node_lon"][cand])).query_pairs(merge_m, output_type="ndarray")
    k, lab = connected_components(coo_matrix((np.ones(len(pairs), dtype=np.int8), (pairs[:, 0], pairs[:, 1])), shape=(len(cand), len(cand))), directed=False)
    of = np.full(n, -1, dtype=np.int64); of[cand] = lab
    bu, bv = end_bearings(net, sm, at_m)
    inner = (of[u] >= 0) & (of[u] == of[v]) & (net["len"] <= 2 * merge_m)                # short pieces inside a merged junction are not arms
    ends = lambda mask: (np.concatenate([of[u[mask & (of[u] >= 0)]], of[v[mask & (of[v] >= 0)]]]), np.concatenate([bu[mask & (of[u] >= 0)], bv[mask & (of[v] >= 0)]]))
    arms = {name: count_arms(*ends(road & ~inner & (cls <= CODE[top])), k, gap) for name, top in (("arms", "C6"), ("arms_c5", "C5"), ("arms_main", "C4"))}
    cnt = np.bincount(lab, minlength=k)
    j = {"lat": np.bincount(lab, weights=net["node_lat"][cand], minlength=k) / cnt, "lon": np.bincount(lab, weights=net["node_lon"][cand], minlength=k) / cnt, **arms}
    return j, of
