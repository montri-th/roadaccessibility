# -*- coding: utf-8 -*-
"""RA-15: of the road cells inside a circle, how many can really drive to this cell within the same distance.

usage: python3 -I pipeline/15_reach.py <work_dir> <parameters.json> [--cells <file with level-9 cells to compute>]

Every cell with a usable road has one start point: the road point nearest its centre (both carriageways when that point lies
on a divided main road). A target counts when its centre is inside the circle and the driving distance from its start point is
no longer than the radius. Places are level-9 cells. Targets are level-9 cells for the 3 and 5 km circles and level-10 cells for
the 1 km circle: only about 18 level-9 centres fall inside 1 km, none of them in its outer ring, and a perfect street grid would
then read about 89% instead of the 64% (2/pi) it reads at every radius when the targets are dense. The searches run inbound (customers come to the place) and follow one-way tags;
a second set ignores them. The result is a network model, not travel time and not a number of customers.
Writes work_dir/reach.npz.
"""
import sys, os, json, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from h3.api.basic_int import cell_to_latlng
import ra_native as nat
from ra_common import CODE, EARTH_R_M, F_LINK, h3_parent, haversine_m


def start_points(net, sm, ps, cells, centres, level):
    """Start point (sample row) of each cell, and of each side of its divided main road."""
    import importlib.util
    here = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location("m_12", os.path.join(here, "12_frontage.py"))
    F = importlib.util.module_from_spec(s); s.loader.exec_module(F)
    e = sm["edge"]; code, cls = ps["code"][e], net["cls"][e]; use = np.nonzero((code != 1) & (cls != CODE["U"]) & (cls != CODE["C1"]))[0]
    at = lambda k: np.searchsorted(cells, sm["cell"][k] if level == 10 else h3_parent(sm["cell"][k], level))
    def nearest(k, g, extra=0):
        d = haversine_m(sm["lat"][k], sm["lon"][k], centres[g, 0], centres[g, 1]) + extra; o = np.lexsort((sm["pos"][k], e[k], d, g))
        f = np.concatenate([[True], g[o][1:] != g[o][:-1]]) if len(o) else np.zeros(0, bool); return g[o][f], k[o][f]
    row, pick = nearest(use, at(use), np.where(cls[use] == CODE["S"], 1e6, 0))                       # a service road only where no other road is
    m = use[code[use] == 2]; side = {"cell": np.zeros(0, np.int64), "a": np.zeros(0, np.int64), "b": np.zeros(0, np.int64), "bearing": np.zeros(0)}
    if len(m):
        gm = at(m); hd = F.travel_heading(net, {"head": sm["head"][m], "edge": e[m]}); w = np.maximum(sm["piece"][m].astype(float), 0.1)
        ax = F.axis_of(gm, len(cells), hd, w); along = np.cos(np.radians(hd - ax[gm])) >= 0; best = {}
        for name, k in (("a", along), ("b", ~along)):
            r, q = nearest(m[k], gm[k]); best[name] = np.full(len(cells), -1, dtype=np.int64); best[name][r] = q
        both = np.nonzero((best["a"] >= 0) & (best["b"] >= 0))[0]
        side = {"cell": both, "a": best["a"][both], "b": best["b"][both], "bearing": ax[both]}
    return row, pick, side


def split_edges(net, sm, picks, full=False, off=None):
    """Cut the edges at the picked sample points. Returns the new edges and the node of each pick; full: the edge each came from and where the nodes lie.

    off: nodes no pick may stand on; a pick there moves 1 m along its road.
    """
    drive = np.nonzero(net["cls"] != CODE["U"])[0]; n = len(net["node_lat"]); L = net["len"]
    p = np.unique(picks); e, pos = sm["edge"][p], sm["pos"][p].astype(np.float64)
    if off is not None:
        step = np.minimum(1.0, L[e] / 3); pos = np.where((pos <= 0.01) & off[net["u"][e]], step, np.where((pos >= L[e] - 0.01) & off[net["v"][e]], L[e] - step, pos))
    at_u, at_v = pos <= 0.01, pos >= L[e] - 0.01; mid = ~(at_u | at_v)
    node = np.where(at_u, net["u"][e], net["v"][e]).astype(np.int64); node[mid] = n + np.arange(mid.sum())
    cuts_e = np.concatenate([drive, e[mid], drive]); cuts_pos = np.concatenate([np.zeros(len(drive)), pos[mid], L[drive]])
    cuts_node = np.concatenate([net["u"][drive], node[mid], net["v"][drive]]).astype(np.int64); rank = np.concatenate([np.zeros(len(drive)), np.ones(mid.sum()), np.full(len(drive), 2)])
    o = np.lexsort((cuts_pos, rank, cuts_e)); ce, cp, cn = cuts_e[o], cuts_pos[o], cuts_node[o]; k = np.nonzero(ce[1:] == ce[:-1])[0]
    out = np.full(len(sm["edge"]) if len(p) else 0, -1, dtype=np.int64); out[p] = node
    cut = (n + int(mid.sum()), cn[k], cn[k + 1], cp[k + 1] - cp[k], net["dir"][ce[k]].astype(np.int64), out)
    return cut if not full else (*cut, ce[k], np.concatenate([net["node_lat"], sm["lat"][p[mid]]]), np.concatenate([net["node_lon"], sm["lon"][p[mid]]]))


def arcs(n, u, v, l, d):
    f, b = d >= 0, d <= 0
    # reversed arcs: from the head of a drivable direction back to its tail
    rptr, radj, rw = nat.csr(n, np.concatenate([v[f], u[b]]), np.concatenate([u[f], v[b]]), np.concatenate([l[f], l[b]]).astype(np.float32))
    uptr, uadj, uw = nat.csr(n, np.concatenate([u, v]), np.concatenate([v, u]), np.concatenate([l, l]).astype(np.float32))
    return {"rptr": rptr, "radj": radj, "rw": rw, "uptr": uptr, "uadj": uadj, "uw": uw}


def places(net, sm, ps, level):
    """Cells of one level with a start point: their centres, the samples they start from (one, or one per carriageway) and their sides."""
    cells = np.unique(sm["cell"] if level == 10 else h3_parent(sm["cell"], level)); centres = np.array([cell_to_latlng(int(c)) for c in cells]).reshape(-1, 2)
    row, pick, side = start_points(net, sm, ps, cells, centres, level)
    sa, sb = np.full(len(cells), -1, dtype=np.int64), np.full(len(cells), -1, dtype=np.int64); sa[side["cell"]], sb[side["cell"]] = side["a"], side["b"]
    two = (ps["code"][sm["edge"][pick]] == 2) & (sa[row] >= 0)
    of_row = np.full(len(cells), -1, dtype=np.int64); of_row[row] = np.arange(len(row)); keep = of_row[side["cell"]] >= 0
    return {"cells": cells, "row": row, "lat": centres[row, 0], "lon": centres[row, 1], "first": np.where(two, sa[row], pick), "second": np.where(two, sb[row], -1),
            "side": {"job": of_row[side["cell"]][keep], **{k: side[k][keep] for k in ("a", "b", "bearing")}}}


def network(net, sm, contract, targets, jobs):
    """Contracted graph whose nodes include every start point of the targets and of the jobs."""
    picks = np.concatenate([targets["first"], targets["second"][targets["second"] >= 0], jobs["first"], jobs["second"][jobs["second"] >= 0], jobs["side"]["a"], jobs["side"]["b"]])
    n, u, v, l, d, node_of = split_edges(net, sm, picks); keep = np.zeros(n, dtype=bool); keep[node_of[picks]] = True
    cu, cv, cl, cd = contract(n, u, v, l, d, keep)
    used = keep.copy(); used[cu] = True; used[cv] = True; new = np.cumsum(used) - 1; g = arcs(int(used.sum()), new[cu], new[cv], cl, cd)
    node = lambda k: np.where(k >= 0, new[node_of[np.maximum(k, 0)]], -1)
    t1, t2 = node(targets["first"]), node(targets["second"]); nt = np.full(len(g["rptr"]) - 1, -1, dtype=np.int32); k = np.nonzero(t2 >= 0)[0]
    nt[t2[k][::-1]] = k[::-1]; nt[t1[::-1]] = np.arange(len(t1))[::-1]; g["node_target"] = nt
    j1, j2 = node(jobs["first"]), node(jobs["second"]); ptr = np.zeros(len(j1) + 1, dtype=np.int64); np.cumsum(1 + (j2 >= 0), out=ptr[1:]); nd = np.empty(ptr[-1], dtype=np.int32); nd[ptr[:-1]] = j1; nd[ptr[1:][j2 >= 0] - 1] = j2[j2 >= 0]
    return g, ptr, nd, node(jobs["side"]["a"]), node(jobs["side"]["b"])


def shares(num, den, least):
    return np.where(den >= least, np.floor(100 * num / np.maximum(den, 1) + 0.5), 255).astype(np.uint8)


def solve(net, sm, ps, P, contract, only=None, log=None):
    """All reach values. only: level-9 cells to compute (all when None). log: dict that receives seconds and sizes per part."""
    log = {} if log is None else log; clock = time.time; least = P["reachMinTargets"]; r1, r3, r5 = P["reachRadiiM"]
    t = clock(); p9 = places(net, sm, ps, 9); m = len(p9["row"]); job = np.arange(m) if only is None else np.nonzero(np.isin(p9["cells"][p9["row"]], only))[0]
    s_all = p9["side"]; sk = np.nonzero(np.isin(s_all["job"], job))[0]; where = np.full(m, -1, dtype=np.int64); where[job] = np.arange(len(job)); sj = where[s_all["job"][sk]]
    log["startPoints9"] = clock() - t; out = {"cell": p9["cells"][p9["row"][job]], "side_job": sj, "side_bearing": s_all["bearing"][sk].astype(np.uint8)}
    for level, radii, turn in ((9, [r3, r5], P["method"]["turnLimitM"]), (10, [r1], None)):
        t = clock(); T = p9 if level == 9 else places(net, sm, ps, 10); g, ptr, nd, a, b = network(net, sm, contract, T, p9); log[f"graph{level}"] = clock() - t; log[f"nodes{level}"] = len(ptr) and int(len(g["rptr"]) - 1)
        cnt = np.diff(ptr)[job]; jp = np.concatenate([[0], np.cumsum(cnt)]); jn = nd[np.repeat(ptr[job] - jp[:-1], cnt) + np.arange(jp[-1])]
        J = {"lat": p9["lat"][job], "lon": p9["lon"][job], "self": job if level == 9 else np.full(len(job), -1), "ptr": jp, "node": jn}
        t = clock(); c = nat.reach(g, T, J, radii, 1, 0 if level == 9 else -1, EARTH_R_M); log[f"search{level}"] = clock() - t
        name = {9: ["3", "5"], 10: ["1"]}[level]
        for k, x in enumerate(name): out["reach" + x] = shares(c["got"][:, k], c["all"][:, k], least); out["targets" + x] = c["all"][:, k]
        free = shares(c["got_any_direction"][:, 0], c["all"][:, 0], least); mine = out["reach" + name[0]]
        out["oneway" + name[0]] = np.where((free == 255) | (mine == 255), 255, np.maximum(free.astype(int) - mine.astype(int), 0)).astype(np.uint8)
        if level == 9:
            out["sector"] = shares(c["sector_got"], c["sector_all"], least); got = (c["all"][:, 0] >= least) & (c["got"][:, 0] > 0) & (c["straight_m"] > 0)
            out["detour3"] = np.where(got, np.clip(np.floor((c["drive_m"] / np.maximum(c["straight_m"], 1e-9) - 1) * 50 + 0.5), 0, 254), 255).astype(np.uint8)
        t = clock(); SJ = {"lat": J["lat"][sj], "lon": J["lon"][sj], "self": J["self"][sj]}
        sc, st = nat.reach_sides(g, T, SJ, a[sk], b[sk], radii[0], turn or radii[0], EARTH_R_M); log[f"sides{level}"] = clock() - t
        out[f"side_reach{name[0]}a"], out[f"side_reach{name[0]}b"] = shares(sc[:, 0], c["all"][sj, 0], least), shares(sc[:, 1], c["all"][sj, 0], least)
        if level == 9:
            m16 = lambda x: np.where(np.isfinite(x), np.floor(np.where(np.isfinite(x), x, 0) + 0.5), 65535).astype(np.uint16)
            out["turn_ba"], out["turn_ab"] = m16(st[:, 0]), m16(st[:, 1])                       # from B to A, from A to B
    return out


if __name__ == "__main__":
    import importlib.util, resource
    here = os.path.dirname(os.path.abspath(__file__))
    def mod(name):
        s = importlib.util.spec_from_file_location("m_" + name[:2], os.path.join(here, name)); x = importlib.util.module_from_spec(s); s.loader.exec_module(x); return x
    work = sys.argv[1]; P = json.load(open(sys.argv[2], encoding="utf-8")); net, sm = mod("12_frontage.py").load(work)
    z = np.load(os.path.join(work, "passes.npz")); ps = {k: z[k] for k in z.files}; log = {}
    r = solve(net, sm, ps, P, mod("10_graph.py").contract, log=log); np.savez(os.path.join(work, "reach.npz"), **r); ok = r["reach3"] != 255
    print(json.dumps({"cells": len(r["cell"]), "divided": len(r["side_job"]), "medianReach3km": float(np.median(r["reach3"][ok])) if ok.any() else None,
                      "log": {k: round(v, 1) for k, v in log.items()}, "peakGB": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024 / 1e9, 2)}))
