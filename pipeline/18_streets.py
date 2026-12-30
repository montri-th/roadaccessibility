# -*- coding: utf-8 -*-
"""RA-61: the pattern of the streets around each level-9 cell — how they join, whatever main road runs through.

usage: python3 -I pipeline/18_streets.py <work_dir> <parameters.json> <streets.json>
Every street C2–C6 is one of five things, read from the network itself:
  small  a car can go round and come back within `smallLoopM`           large  … within `largeLoopM`
  wide   it joins the network at both ends, but the way round is longer
  stub   it lies behind one single entrance, with less than `groupMinM` of streets behind it: a dead-end lane
  group  it lies behind one single entrance, with `groupMinM` or more (up to `groupMaxM`) behind it: an estate or a deep soi
An unpaved track is no entrance. Beyond `groupMaxM` a group is a peninsula or an island on one bridge, not a gate.
The window is the cell and its six neighbours, and three questions about its streets give the pattern.
  Is there much street at all? Under `fewMetres`, about as much as a road every 500 m either way, or under `fewJunctions` junctions: `few`. On a
  coast or a border the length is held against the cells of the window that are land.
  Do the streets lead through (small, large, wide) or end (stub, group)? The side with `majorityPct` of the length or more names it; neither: `mixed`.
  Where they lead through, is the round short? `grid` when small rounds are at least as long as the other two together and `gridMinBlocks` blocks lie
  beside one another, else `blocks`. Where they end, by the larger of the two: single lanes `deadends`, whole groups `gated`.
Blocks may join at T-junctions, and a main road through the window changes nothing: what road is there is axis T of 13_fabric.py. The two
carriageways of a divided road are left out of the shares and of the length. Own lengths add up across cells; window values must never be added.
Writes work_dir/streets.npz.
"""
import sys, os, json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy.spatial import cKDTree
from h3.api.basic_int import latlng_to_cell
import ra_junctions as rj, ra_land, ra_native as nat
from ra_common import CODE, F_LINK, h3_parent

PARTS = ["small", "large", "wide", "stub", "group"]
KINDS = {"grid": 1, "blocks": 2, "mixed": 3, "deadends": 4, "gated": 5, "few": 6}       # 0: no street


def divided(net, sm, heading, near_m, turn=150):
    """Edges that are one carriageway of a divided road: for at least half of their length another one runs the other way within near_m."""
    cls = net["cls"]; one = (net["dir"] != 0) & (cls >= CODE["C2"]) & (cls <= CODE["C6"]) & (net["flags"] & F_LINK == 0); k = np.nonzero(one[sm["edge"]])[0]; m = len(cls); hit = np.zeros(len(k), dtype=bool)
    if len(k) == 0:
        return np.zeros(m, dtype=bool)
    xyz, h = rj.unit_xyz(sm["lat"][k], sm["lon"][k]), heading[k]; tree = cKDTree(xyz)
    for a in range(0, len(k), 200000):
        d, j = tree.query(xyz[a:a + 200000], k=min(12, len(k)), distance_upper_bound=near_m, workers=-1); d, j = d.reshape(len(d), -1), j.reshape(len(j), -1); ok = np.isfinite(d); j = np.where(ok, j, 0)
        hit[a:a + 200000] = (ok & (np.abs((h[j] - h[a:a + 200000][:, None] + 180) % 360 - 180) > turn)).any(axis=1)
    e = sm["edge"][k]; n = np.bincount(e, minlength=m); return (n > 0) & (2 * np.bincount(e, weights=hit, minlength=m) >= n)


def shares(parts):
    """Whole percentages that add up to 100 (largest remainder), zeros where there is nothing."""
    tot = parts.sum(axis=1, keepdims=True); x = np.where(tot > 0, 100 * parts / np.maximum(tot, 1e-9), 0); low = np.floor(x).astype(np.int64); miss = np.where(tot[:, 0] > 0, 100 - low.sum(axis=1), 0)
    rank = np.argsort(np.argsort(-(x - low), axis=1, kind="stable"), axis=1, kind="stable"); return low + (rank < miss[:, None])


def name(sh, total_m, junctions, blocks, P, land=1.0):
    """The pattern of a window: how much street there is, whether it leads through, and how long the round is. land: the part of the window that is land."""
    small, large, wide, stub, group = sh.T; most = P["majorityPct"]; k = np.full(len(sh), KINDS["mixed"])
    on = small + large + wide >= most; k[on] = np.where((small[on] >= large[on] + wide[on]) & (blocks[on] >= P["gridMinBlocks"]), KINDS["grid"], KINDS["blocks"])
    ends = stub + group >= most; k[ends] = np.where(group[ends] > stub[ends], KINDS["gated"], KINDS["deadends"])
    k[(junctions < P["fewJunctions"]) | (total_m < P["fewMetres"] * land)] = KINDS["few"]; return k


def streets(net, sm, ps, cells, nb, enc, contract, heading, P, land=1.0):
    """cells: the level-9 cells (sorted); nb: rows of the seven cells of each window (-1 none); enc: metres behind one entrance, per edge; land: as in name()."""
    cls, L, u, v = net["cls"], net["len"], net["u"].astype(np.int64), net["v"].astype(np.int64); street = (cls >= CODE["C2"]) & (cls <= CODE["C6"]) & (net["flags"] & F_LINK == 0); nn, m, n = len(net["node_lat"]), len(cls), len(cells)
    g = np.nonzero(street)[0]; cu, cv, cl, _, chain = contract(nn, u[g], v[g], L[g], np.zeros(len(g), dtype=np.int8), np.zeros(nn, dtype=bool), chains=True)
    ring = np.full(m, np.inf); ring[g] = nat.circuits(nn, cu, cv, cl, np.ones(len(cl)), P["largeLoopM"])[chain]; of_chain = np.full(m, -1, dtype=np.int64); of_chain[g] = chain
    two = divided(net, sm, heading, P["dividedNearM"]); side = street & ~two; open_ = enc == 0
    part = np.where(~open_, np.where(enc >= P["groupMinM"], 4, 3), np.where(ring <= P["smallLoopM"], 0, np.where(ring <= P["largeLoopM"], 1, 2)))
    c = np.searchsorted(cells, h3_parent(sm["cell"], 9)); e = sm["edge"]; w = sm["piece"] * side[e]; own = np.bincount(c * 5 + part[e], weights=w, minlength=5 * n).reshape(n, 5); two_m = np.bincount(c, weights=sm["piece"] * two[e] / 2, minlength=n)
    pad = lambda x: np.concatenate([x, np.zeros((1,) + x.shape[1:], dtype=x.dtype)]); win = lambda x: pad(x)[nb].sum(axis=1)
    # junctions of the streets that make small rounds: how many blocks they close, and whether they meet square
    of = ps["junction_of"]; nj = len(ps["j_lat"]); bu, bv = rj.end_bearings(net, sm, P["method"]["armReadAtM"]); inner = (of[u] >= 0) & (of[u] == of[v]) & (L <= 2 * P["junctionMergeM"]); s = street & open_ & (ring <= P["smallLoopM"]) & ~inner
    a, b = s & (of[u] >= 0), s & (of[v] >= 0); grp, brg = np.concatenate([of[u[a]], of[v[b]]]), np.concatenate([bu[a], bv[b]]); arms = rj.count_arms(grp, brg, nj, P["method"]["armGapDeg"]); jc = np.array([latlng_to_cell(float(x), float(y), 9) for x, y in zip(ps["j_lat"], ps["j_lon"])], dtype=np.uint64)
    jr = np.minimum(np.searchsorted(cells, jc), max(n - 1, 0)); ok = cells[jr] == jc if n else np.zeros(0, dtype=bool); real = ok & (arms >= 3); per = lambda x: np.bincount(jr[real], weights=x[real], minlength=n); sq = square(grp, brg, nj, P["method"]["armGapDeg"], P["squareDeg"])
    own_b, own_c, own_r = per(arms / 2 - 1), per(np.ones(nj)), per(sq.astype(np.float64)); blocks, corners, right = win(own_b), win(own_c), win(own_r)
    # where the streets of each cell point: length by bearing in 18 bins of ten degrees, the first round north and south; a carriageway counts for half
    turn = np.floor((sm["head"].astype(np.float64) / 65536 * 360 + 5) / 10).astype(np.int64) % 18; way = np.bincount(c * 18 + turn, weights=sm["piece"] * np.where(two[e], 0.5, 1.0) * street[e], minlength=18 * n).reshape(n, 18).astype(np.float32)
    # middle length of the round, over the streets that make one within largeLoopM
    k = np.nonzero(side[e] & open_[e] & np.isfinite(ring[e]))[0]; loop = middle(c[k], ring[e[k]], sm["piece"][k], nb, n)
    # streets that leave the window and lead on: each street counts once for every pair of cells it passes between, a carriageway for half
    q = np.nonzero((street & open_)[e])[0]; q = q[q + 1 < len(e)]; q = q[(e[q + 1] == e[q]) & (c[q + 1] != c[q])]; ways = np.zeros(n)
    if len(q):
        lo, hi = np.minimum(c[q], c[q + 1]), np.maximum(c[q], c[q + 1]); key = np.unique(np.stack([of_chain[e[q]], lo, hi], axis=1), axis=0); wt = np.zeros(len(cl)); wt[chain] = np.where(two[g], 0.5, 1.0)
        for x, y in ((1, 2), (2, 1)):
            wx, wy = nb[key[:, x]], nb[key[:, y]]; only = (wx >= 0) & ~(wx[:, :, None] == wy[:, None, :]).any(axis=2); np.add.at(ways, wx[only], np.repeat(wt[key[:, 0]], only.sum(axis=1)))
    W = win(own); sh = shares(W); junctions = win(np.bincount(jr[ok & (ps["j_arms"] >= 3)], minlength=n)); blocks = np.floor(blocks + 0.5).astype(np.int64)
    kind = name(sh, W.sum(axis=1), junctions, blocks, P, land); kind[(W.sum(axis=1) + win(two_m)) <= 0] = 0
    return {"cell": cells, "kind": kind, **{x: sh[:, i] for i, x in enumerate(PARTS)}, "own_m": own, "own_two_m": two_m, "own_dir": way, "own_blocks": own_b, "own_corners": own_c, "own_right": own_r, "window_m": W.sum(axis=1), "blocks": blocks, "loop_m": loop, "square": np.where(corners > 0, np.floor(100 * right / np.maximum(corners, 1) + 0.5), 0).astype(np.int64),
            "ways": np.floor(ways + 0.5).astype(np.int64), "ring": ring, "divided": two}


def square(group, bearing, n_groups, gap, tol):
    """True for the junctions whose arms all lie a quarter or half a turn apart."""
    o = np.lexsort((bearing, group)); g, b = group[o], bearing[o]; out = np.ones(n_groups, dtype=bool)
    if len(g) == 0:
        return out
    st = np.nonzero(np.concatenate([[True], g[1:] != g[:-1]]))[0]; en = np.concatenate([st[1:], [len(g)]]) - 1; d = np.empty(len(g)); d[:-1] = b[1:] - b[:-1]; d[en] = b[st] + 360 - b[en]
    off = np.abs((d + 45) % 90 - 45); return np.bincount(g, weights=(d > gap) & (off > tol), minlength=n_groups) == 0


def on_land(around, nb, inside):
    """The part of each window that is land: its cells that lie in an outline of the country or hold a road. around: ids of the seven cells; inside: sorted ids."""
    i = np.minimum(np.searchsorted(inside, around), max(len(inside) - 1, 0)); return ((nb >= 0) | (inside[i] == around)).sum(axis=1) / around.shape[1]


def middle(cell, value, weight, nb, n):
    """Weighted middle value of each window, from the pieces of its seven cells (0 where there is none). Values are read in steps of 20 m."""
    top = 101; v = np.minimum(np.floor(value / 20 + 0.5), top - 1).astype(np.int64); h = np.zeros((n + 1, top), dtype=np.float32); np.add.at(h, (cell, v), weight.astype(np.float32)); out = np.zeros(n, dtype=np.int64)
    for a in range(0, n, 20000):
        s = np.cumsum(h[nb[a:a + 20000]].sum(axis=1, dtype=np.float64), axis=1); t = s[:, -1]; out[a:a + 20000] = np.where(t > 0, 20 * (s < t[:, None] / 2).sum(axis=1), 0)
    return out


if __name__ == "__main__":
    import importlib.util
    here = os.path.dirname(os.path.abspath(__file__))
    def mod(f):
        s = importlib.util.spec_from_file_location("m_" + f[:2], os.path.join(here, f)); x = importlib.util.module_from_spec(s); s.loader.exec_module(x); return x
    work = sys.argv[1]; P = {**json.load(open(sys.argv[2], encoding="utf-8")), **json.load(open(sys.argv[3], encoding="utf-8"))}; F = mod("12_frontage.py"); net, sm = F.load(work); z = np.load(os.path.join(work, "passes.npz")); ps = {k: z[k] for k in z.files}
    cells = np.unique(h3_parent(sm["cell"], 9)); around, nb = mod("13_fabric.py").neighbours(cells); land = on_land(around, nb, ra_land.load(work)["c9"]); r = streets(net, sm, ps, cells, nb, F.entrances(net, P["groupMaxM"])[0], mod("10_graph.py").contract, F.travel_heading(net, sm), P, land)
    np.savez(os.path.join(work, "streets.npz"), **{k: v for k, v in r.items() if k not in ("ring", "divided")}); km = r["own_m"].sum(axis=0) / 1000
    print(json.dumps({"cells": len(cells), "kinds": {k: int((r["kind"] == i).sum()) for k, i in KINDS.items()}, "km": {k: round(float(x)) for k, x in zip(PARTS, km)}, "dividedKm": round(float(r["own_two_m"].sum() / 1000)), "windowsPartlyLand": int((land < 1).sum())}))
