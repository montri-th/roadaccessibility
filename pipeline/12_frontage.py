# -*- coding: utf-8 -*-
"""RA-12: what kind of road each level-10 cell stands on, how deep it lies, and the two sides of a divided main road.

usage: python3 -I pipeline/12_frontage.py <work_dir with net.npz and samples.npz> <parameters.json>
Writes work_dir/l10.npz and work_dir/passes.npz.
"""
import sys, os, json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from h3.api.basic_int import cell_to_latlng, grid_disk
import ra_native as nat, ra_junctions as rj
from ra_common import CODE, EARTH_R_M, F_ONEWAY, F_REVERSE, F_BRIDGE, F_TUNNEL, F_LINK

ORDER = [2, 3, 4, 5, 6, 7, 1]          # the best accessible road decides the type; F1 only when nothing else touches the cell
NONE16 = 65535


def entrances(net, limit):
    """Per edge: metres of road behind the one entrance it lies behind, 0 when it lies behind none of up to `limit` metres. Per node: lies behind none.

    Groups behind one road: parts joined only by bridges form a forest hanging on the largest part.
    """
    n, u, v, L = len(net["node_lat"]), net["u"], net["v"], net["len"]; g = np.nonzero(net["cls"] != CODE["U"])[0]; br = nat.bridges(n, u[g], v[g]); solid, cut = g[~br], g[br]
    nc, part = connected_components(coo_matrix((np.ones(len(solid), dtype=np.int8), (u[solid], v[solid])), shape=(n, n)), directed=False)
    own = np.bincount(part[u[solid]], weights=L[solid], minlength=nc); a, b = part[u[cut]], part[v[cut]]
    _, tree = connected_components(coo_matrix((np.ones(len(cut), dtype=np.int8), (a, b)), shape=(nc, nc)), directed=False)
    inc = np.bincount(np.concatenate([a, b]), weights=np.concatenate([L[cut], L[cut]]), minlength=nc)
    o = np.lexsort((np.arange(nc), -inc, -own, tree)); roots = o[np.concatenate([[True], tree[o][1:] != tree[o][:-1]])]
    group = nat.single_entrance(nc, a, b, L[cut], own, roots, limit)
    enc = np.zeros(len(u)); enc[solid] = group[part[u[solid]]]; enc[cut] = np.maximum(group[a], group[b]); return enc, group[part] == 0


def passes(net, sm, P):
    """Measures that one walk over the whole network gives: distance to a main road, to an interchange, to the next junction, dead ends."""
    n, u, v, L, cls, fl = len(net["node_lat"]), net["u"], net["v"], net["len"], net["cls"], net["flags"]
    link, drive = fl & F_LINK > 0, cls != CODE["U"]
    main = (cls >= CODE["C2"]) & (cls <= CODE["C4"]) & ~link
    street = drive & (cls != CODE["C1"])
    near = lambda g, src, lim=np.inf: nat.nearest_source(n, u[g], v[g], L[g], src, lim)
    d_main = near(street, np.concatenate([u[main], v[main]]))
    on_c1 = np.zeros(n, dtype=bool); on_c1[u[cls == 0]] = True; on_c1[v[cls == 0]] = True
    on_st = np.zeros(n, dtype=bool); on_st[u[street]] = True; on_st[v[street]] = True
    ramps = np.nonzero(on_c1 & on_st)[0]
    d_ramp = near(street, ramps, P["interchangeCapKm"] * 1000)
    j, of = rj.find(net, sm, P["junctionMergeM"], P["method"]["armReadAtM"], P["method"]["armGapDeg"])
    real = np.nonzero((of >= 0) & (np.where(of >= 0, j["arms_c5"][of] if len(j["arms_c5"]) else 0, 0) >= 3))[0]
    mg = (cls >= CODE["C2"]) & (cls <= CODE["C4"])
    d_junc = near(mg, real)
    enc, free = entrances(net, P["singleEntranceMaxKm"] * 1000)
    d_exit = near(drive, np.nonzero(free)[0])
    code = np.full(len(u), 7, dtype=np.int8)
    code[main] = np.where(fl[main] & F_ONEWAY > 0, 2, 3); code[(cls == CODE["C5"])] = 4
    c6 = cls == CODE["C6"]; code[c6] = np.where(enc[c6] > 0, 6, 5)
    code[(cls == 0) | link | ((fl & (F_BRIDGE | F_TUNNEL) > 0) & (cls <= CODE["C6"]))] = 1
    return {"d_main": d_main, "d_ramp": d_ramp, "d_junc": d_junc, "d_exit": d_exit, "enclave": enc, "code": code, "main": main, "junction_of": of, "ramps": ramps,
            **{"j_" + k: x for k, x in j.items()}}


def travel_heading(net, sm):
    """Direction of travel in degrees at each sample of a one-way edge (drawing direction turned round when tagged in reverse)."""
    return (sm["head"].astype(np.float64) / 65536 * 360 + np.where(net["flags"][sm["edge"]] & F_REVERSE > 0, 180, 0)) % 360


def axis_of(group, n, heading, weight):
    """Axis (0-179 degrees) of the road in each group: the mean of the doubled angles."""
    t = np.radians(2 * heading)
    c, s = np.bincount(group, weights=weight * np.cos(t), minlength=n), np.bincount(group, weights=weight * np.sin(t), minlength=n)
    return np.floor(np.degrees(np.arctan2(s, c)) / 2 % 180 + 0.5) % 180


def sides(cells, group, heading, weight, lat, lon, match_deg):
    """Axis, whether traffic also runs the other way in the cell or next to it, and the offset of the road's centre line.

    Side A receives traffic that travels along the axis bearing and, driving on the left, lies on its left; side B the opposite.
    """
    n = len(cells); ax = axis_of(group, n, heading, weight); ctr = np.array([cell_to_latlng(int(c)) for c in cells]).reshape(-1, 2)
    k = np.radians(1) * EARTH_R_M; la0, lo0 = ctr[:, 0], ctr[:, 1]; cl = np.cos(np.radians(la0))
    along = np.cos(np.radians(heading - ax[group])) >= 0
    x, y = (lon - lo0[group]) * k * cl[group], (lat - la0[group]) * k
    S = {s: [np.bincount(group[m], weights=q[m], minlength=n) for q in (weight, weight * x, weight * y)] for s, m in (("A", along), ("B", ~along))}
    # add the six neighbours whose road runs the same way
    nb = np.array([[int(c) for c in grid_disk(int(c0), 1) if c != int(c0)] for c0 in cells], dtype=np.uint64).reshape(n, 6)
    idx = np.searchsorted(cells, nb); idx[idx >= n] = 0; hit = cells[idx] == nb
    diff = (ax[idx] - ax[:, None] + 90) % 180 - 90; hit &= np.abs(diff) <= match_deg
    flip = np.abs((ax[idx] - ax[:, None] + 180) % 360 - 180) > 90
    dx, dy = (lo0[idx] - lo0[:, None]) * k * cl[:, None], (la0[idx] - la0[:, None]) * k
    T = {}
    for s, o in (("A", "B"), ("B", "A")):
        w = np.where(flip, S[o][0][idx], S[s][0][idx]) * hit; sx = np.where(flip, S[o][1][idx], S[s][1][idx]) * hit; sy = np.where(flip, S[o][2][idx], S[s][2][idx]) * hit
        T[s] = [S[s][0] + w.sum(1), S[s][1] + (sx + w * dx).sum(1), S[s][2] + (sy + w * dy).sum(1)]
    both_here = (S["A"][0] > 0) & (S["B"][0] > 0); both = (T["A"][0] > 0) & (T["B"][0] > 0)
    a = np.radians(ax); right = lambda s: (s[1] * np.cos(a) - s[2] * np.sin(a)) / np.maximum(s[0], 1e-9)
    off = np.where(both_here, (right(S["A"]) + right(S["B"])) / 2, np.where(both, (right(T["A"]) + right(T["B"])) / 2, np.where(S["A"][0] > 0, right(S["A"]), right(S["B"]))))
    return ax, both, off


def frontage(net, sm, ps, P):
    o = np.argsort(sm["cell"], kind="stable"); cell = sm["cell"][o]; e = sm["edge"][o]; pos = sm["pos"][o].astype(np.float64)
    st = np.nonzero(np.concatenate([[True], cell[1:] != cell[:-1]]))[0]; cells = cell[st]; n = len(cells); g = np.repeat(np.arange(n), np.diff(np.append(st, len(cell))))
    u, v, L, cls = net["u"], net["v"], net["len"], net["cls"]; code = ps["code"][e].astype(np.int64)
    has = np.bincount(g * 8 + code, minlength=8 * n).reshape(n, 8) > 0
    typ = np.zeros(n, dtype=np.int64)
    for k in reversed(ORDER): typ[has[:, k]] = k
    mask = sum((has[:, k].astype(np.int64) << (k - 1)) for k in range(1, 8))
    top = np.argmax(np.bincount(g * 8 + cls[e], minlength=8 * n).reshape(n, 8) > 0, axis=1)
    along = lambda d: np.minimum(d[u[e]] + pos, d[v[e]] + L[e] - pos)
    low = lambda x: np.minimum.reduceat(x, st)
    acc = (code != 1) & (cls[e] != CODE["U"]); INF = np.inf
    depth = low(np.where(acc, np.where(ps["main"][e], 0, along(ps["d_main"])), INF))
    ramp = low(np.where(acc, along(ps["d_ramp"]), INF))
    town = acc & (cls[e] <= CODE["C6"]); any_town = np.bincount(g[town], minlength=n) > 0
    use = np.where(any_town[g], town, acc)                                                      # roads C2–C6 decide; service roads only where nothing else is
    enc = ps["enclave"][e]
    exit_m = low(np.where(use, np.where(enc == 0, 0, along(ps["d_exit"])), INF))
    any_use = np.bincount(g[use], minlength=n) > 0; opened = np.bincount(g[use & (enc == 0)], minlength=n) > 0
    single = any_use & ~opened; enc_len = np.maximum.reduceat(np.where(use, enc, 0), st) * single
    onmain = (code == 2) | (code == 3); junc = low(np.where(onmain, along(ps["d_junc"]), INF))
    has_acc = np.bincount(g[acc], minlength=n) > 0
    m16 = lambda x, ok: np.where(ok & np.isfinite(x), np.minimum(np.floor(np.where(np.isfinite(x), x, 0) + 0.5), NONE16 - 1), NONE16).astype(np.uint16)
    div = np.nonzero(has[:, 2])[0]; s2 = code == 2; back = np.full(n, -1); back[div] = np.arange(len(div))
    ax, both, off = (np.zeros(0),) * 3
    if len(div):
        hd = travel_heading(net, {"head": sm["head"][o][s2], "edge": e[s2]}); w = np.maximum(sm["piece"][o][s2].astype(np.float64), 0.1)
        ax, both, off = sides(cells[div], back[g[s2]], hd, w, sm["lat"][o][s2], sm["lon"][o][s2], P["method"]["axisMatchDeg"])
    opposite = np.zeros(n, dtype=bool); opposite[div] = both.astype(bool) if len(div) else False
    return {"cell": cells, "type": typ.astype(np.uint8), "mask": mask.astype(np.uint8), "top": top.astype(np.uint8),
            "depth_main": m16(depth, has_acc), "exit_depth": m16(exit_m, any_use), "single": single, "enclave_m": enc_len,
            "junction_m": np.where(np.bincount(g[onmain], minlength=n) > 0, junc, np.nan), "ramp_m": np.where(has_acc, ramp, np.nan),
            "divided": has[:, 2], "opposite": opposite, "not_connected": has_acc & ~np.isfinite(depth),
            "axis_row": div, "axis_bearing": ax.astype(np.int64) if len(div) else np.zeros(0, dtype=np.int64),
            "axis_offset": np.clip(np.floor(off + 0.5), -32000, 32000).astype(np.int64) if len(div) else np.zeros(0, dtype=np.int64)}


def load(work):
    a = np.load(os.path.join(work, "net.npz")); b = np.load(os.path.join(work, "samples.npz"))
    return {k: a[k] for k in a.files}, {k: b[k] for k in b.files}


if __name__ == "__main__":
    work = sys.argv[1]; P = json.load(open(sys.argv[2], encoding="utf-8")); net, sm = load(work)
    ps = passes(net, sm, P); np.savez(os.path.join(work, "passes.npz"), **ps)
    f = frontage(net, sm, ps, P); np.savez(os.path.join(work, "l10.npz"), **f)
    print(json.dumps({"cells": len(f["cell"]), "types": {f"F{k}": int((f["type"] == k).sum()) for k in range(1, 8)}, "singleEntrance": int(f["single"].sum()),
                      "divided": int(f["divided"].sum()), "bothDirections": int(f["opposite"].sum()), "notConnected": int(f["not_connected"].sum())}))
