# -*- coding: utf-8 -*-
"""RA-10: the road graph every later step uses, and a report on its quality.

usage: python3 -I pipeline/10_graph.py <work_dir with ways.npz> <provinces.geojson> <class_map.json> <receipts/graph-qa.json>

A graph node is a way end or a point shared by two ways (or used twice by one). An edge is the piece of a way between two
graph nodes and keeps its class, flags and direction. The whole country fits in memory, so the graph is not cut by province;
only the figures of the report are given per province. Writes work_dir/net.npz and work_dir/samples.npz (points every
20 m or less along every edge, with their level-10 cell).
"""
import sys, os, json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import h3.api.numpy_int as h3n
from h3.api.basic_int import latlng_to_cell
from ra_common import CLASSES, CODE, F_ONEWAY, F_REVERSE, F_BRIDGE, F_TUNNEL, F_LINK, haversine_m, h3_parent

FINE = 10


def build(w):
    """Graph from the way table. dir: 0 both ways, 1 from u to v, -1 from v to u (u, v in drawing order)."""
    ref, off = w["ref"], w["offsets"]; n = len(ref)
    way_of = np.repeat(np.arange(len(off) - 1), np.diff(off))
    uniq, inv, cnt = np.unique(ref, return_inverse=True, return_counts=True)
    is_node = cnt[inv] >= 2; is_node[off[:-1]] = True; is_node[off[1:] - 1] = True
    d = haversine_m(w["lat"][:-1], w["lon"][:-1], w["lat"][1:], w["lon"][1:]) if n > 1 else np.zeros(0)
    d[way_of[:-1] != way_of[1:]] = 0
    cum = np.concatenate([[0.0], np.cumsum(d)])
    pos = np.nonzero(is_node)[0]; a, b = pos[:-1], pos[1:]
    same = way_of[a] == way_of[b]; a, b = a[same], b[same]
    flag = np.zeros(len(uniq), dtype=bool); flag[inv[pos]] = True
    vid = np.cumsum(flag) - 1
    first = np.zeros(len(uniq), dtype=np.int64); first[inv[::-1]] = np.arange(n)[::-1]
    nodes = np.nonzero(flag)[0]
    u, v, length = vid[inv[a]], vid[inv[b]], cum[b] - cum[a]
    keep = ~((u == v) & (length <= 0)); a, b, u, v, length = a[keep], b[keep], u[keep], v[keep], length[keep]
    way = way_of[a]; fl = w["flags"][way]
    direction = np.where(fl & F_ONEWAY, np.where(fl & F_REVERSE, -1, 1), 0).astype(np.int8)
    return {"node_lon": w["lon"][first[nodes]], "node_lat": w["lat"][first[nodes]], "u": u.astype(np.int32), "v": v.astype(np.int32),
            "len": length, "cls": w["cls"][way], "flags": fl, "dir": direction, "way": way.astype(np.int32), "c0": a.astype(np.int64), "c1": b.astype(np.int64)}


def contract(n, u, v, length, direction, keep):
    """Join edges through nodes that only link two of them in a compatible direction; kept nodes always stay.

    Returns new u, v, length, direction. The sum of the lengths does not change.
    """
    u, v, length, direction = u.astype(np.int64), v.astype(np.int64), np.asarray(length, dtype=np.float64), direction.astype(np.int64)
    keep = keep.copy(); m = len(u)
    if m == 0:
        return u, v, length, direction
    end_node = np.concatenate([u, v]); end_edge = np.concatenate([np.arange(m)] * 2); end_side = np.repeat([0, 1], m)
    order = np.argsort(end_node, kind="stable"); deg = np.bincount(end_node, minlength=n)
    start = np.concatenate([[0], np.cumsum(deg)])[:-1]
    for _ in range(2):
        cand = np.nonzero((deg == 2) & ~keep)[0]
        i1, i2 = order[start[cand]], order[start[cand] + 1]
        e1, e2, s1, s2 = end_edge[i1], end_edge[i2], end_side[i1], end_side[i2]
        away = lambda e, s: np.where(s == 0, direction[e] >= 0, direction[e] <= 0)       # can leave the node along e
        into = lambda e, s: np.where(s == 0, direction[e] <= 0, direction[e] >= 0)       # can arrive at the node along e
        both = (direction[e1] == 0) & (direction[e2] == 0)
        through = (direction[e1] != 0) & (direction[e2] != 0) & ((into(e1, s1) & away(e2, s2)) | (into(e2, s2) & away(e1, s1)))
        ok = (e1 != e2) & (both | through); cand, e1, e2 = cand[ok], e1[ok], e2[ok]
        k, lab = connected_components(coo_matrix((np.ones(len(e1), dtype=np.int8), (e1, e2)), shape=(m, m)), directed=False)
        merged = np.zeros(n, dtype=bool); merged[cand] = True
        t = np.nonzero(~merged[end_node])[0]                       # edge ends that stay ends
        per = np.bincount(lab[end_edge[t]], minlength=k)
        rings = np.nonzero(per == 0)[0]                            # closed loops with no kept node: keep one of their nodes
        if len(rings) == 0:
            break
        in_ring = np.isin(lab[e1], rings); nd, lb = cand[in_ring], lab[e1[in_ring]]
        o = np.lexsort((nd, lb)); f = np.concatenate([[True], lb[o][1:] != lb[o][:-1]]); keep[nd[o][f]] = True
    assert (per == 2).all(), "a chain without two ends"
    o = t[np.lexsort((end_side[t], end_edge[t], lab[end_edge[t]]))]; a, b = o[0::2], o[1::2]
    out_a = np.where(end_side[a] == 0, direction[end_edge[a]] >= 0, direction[end_edge[a]] <= 0)
    one = direction[end_edge[a]] != 0
    return end_node[a], end_node[b], np.bincount(lab, weights=length, minlength=k), np.where(one, np.where(out_a, 1, -1), 0)


def sample_edges(w, net, step_m, chunk=300000):
    """Points at most step_m apart along every edge, both ends included, in edge order."""
    out = {k: [] for k in ("cell", "edge", "pos", "piece", "lat", "lon", "head")}
    c0, c1 = net["c0"], net["c1"]
    for s in range(0, len(c0), chunk):
        a, b = c0[s:s + chunk], c1[s:s + chunk]; cnt = b - a + 1
        idx = np.repeat(a - np.concatenate([[0], np.cumsum(cnt)[:-1]]), cnt) + np.arange(cnt.sum())
        lat, lon = w["lat"][idx], w["lon"][idx]; line = np.repeat(np.arange(len(a)), cnt)
        last = np.zeros(len(idx), dtype=bool); last[np.cumsum(cnt) - 1] = True
        g = np.nonzero(~last)[0]; la1, lo1, la2, lo2 = lat[g], lon[g], lat[g + 1], lon[g + 1]
        d = haversine_m(la1, lo1, la2, lo2); pieces = np.maximum(1, np.ceil(d / step_m)).astype(np.int64)
        dd = np.zeros(len(idx)); dd[g + 1] = d; run = np.cumsum(dd)
        at0 = run - np.repeat(run[np.cumsum(cnt) - cnt], cnt)                                    # distance from the start of the edge
        head = np.degrees(np.arctan2((lo2 - lo1) * np.cos(np.radians((la1 + la2) / 2)), la2 - la1)) % 360
        rep = np.repeat(np.arange(len(g)), pieces); k = np.arange(len(rep)) - np.repeat(np.cumsum(pieces) - pieces, pieces); t = k / pieces[rep]
        ends = np.nonzero(last)[0]
        cols = {"lat": np.concatenate([la1[rep] + (la2 - la1)[rep] * t, lat[ends]]), "lon": np.concatenate([lo1[rep] + (lo2 - lo1)[rep] * t, lon[ends]]),
                "edge": np.concatenate([line[g][rep], line[ends]]) + s, "pos": np.concatenate([at0[g][rep] + d[rep] * t, at0[ends]]),
                "piece": np.concatenate([(d / pieces)[rep], np.zeros(len(ends))]),
                "head": np.concatenate([head[rep], np.full(len(ends), -1.0)])}
        o = np.lexsort((np.concatenate([g[rep], ends]) * 1.0 + np.concatenate([t, np.zeros(len(ends))]),))
        for c in cols: cols[c] = cols[c][o]
        ln = np.nonzero(cols["head"] < 0)[0]; cols["head"][ln] = cols["head"][np.maximum(ln - 1, 0)]     # an end point points the way its last piece did
        out["cell"].append(np.fromiter((latlng_to_cell(y, x, FINE) for y, x in zip(cols["lat"].tolist(), cols["lon"].tolist())), dtype=np.uint64, count=len(o)))
        out["edge"].append(cols["edge"].astype(np.int32)); out["pos"].append(cols["pos"].astype(np.float32)); out["piece"].append(cols["piece"].astype(np.float32))
        out["lat"].append(cols["lat"].astype(np.float64)); out["lon"].append(cols["lon"].astype(np.float64))
        out["head"].append((np.round(cols["head"] / 360 * 65536).astype(np.int64) % 65536).astype(np.uint16))
    return {k: (np.concatenate(v) if v else np.zeros(0)) for k, v in out.items()}


def province_lookup(boundary_path):
    """Level-8 cells of the country and the province that holds each one's centre."""
    def clean(geom):
        ok = lambda ring: len({(round(x, 7), round(y, 7)) for x, y in ring}) >= 3
        polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
        return {"type": "MultiPolygon", "coordinates": [[p[0]] + [h for h in p[1:] if ok(h)] for p in polys if p and ok(p[0])]}
    feats = sorted(json.load(open(boundary_path, encoding="utf-8"))["features"], key=lambda f: f["properties"]["code"])
    codes = [f["properties"]["code"] for f in feats]
    parts = [np.asarray(h3n.geo_to_cells(clean(f["geometry"]), 8), dtype=np.uint64) for f in feats]
    c = np.concatenate(parts); k = np.repeat(np.arange(len(parts)), [len(p) for p in parts])
    o = np.argsort(c, kind="stable"); c, k = c[o], k[o]; keep = np.concatenate([[True], c[1:] != c[:-1]])
    return codes, c[keep], k[keep].astype(np.int16)


def province_of(cells, p8, p8_code):
    par = h3_parent(cells, 8); i = np.minimum(np.searchsorted(p8, par), len(p8) - 1)
    return np.where(p8[i] == par, p8_code[i], -1)


def quality(net, sm, codes, p8, p8_code, meta):
    """What is cut off, what can be entered but not left, and where — by length and per province."""
    n, u, v = len(net["node_lat"]), net["u"], net["v"]; cls = net["cls"]; km = net["len"] / 1000
    drive = np.isin(cls, [CODE[c] for c in ("C1", "C2", "C3", "C4", "C5", "C6", "S")])
    ones = lambda k: np.ones(k, dtype=np.int8)
    k_weak, weak = connected_components(coo_matrix((ones(drive.sum()), (u[drive], v[drive])), shape=(n, n)), directed=False)
    f, b = drive & (net["dir"] >= 0), drive & (net["dir"] <= 0)
    tail, head = np.concatenate([u[f], v[b]]), np.concatenate([v[f], u[b]])
    _, strong = connected_components(coo_matrix((ones(len(tail)), (tail, head)), shape=(n, n)), directed=True, connection="strong")
    wk = np.bincount(weak[u[drive]], weights=km[drive], minlength=k_weak); main = int(np.argmax(wk))
    # the strongly connected core of each weak part = its strong part with the most road
    same = drive & (strong[u] == strong[v]); sk = np.bincount(strong[u[same]], weights=km[same], minlength=strong.max() + 1)
    core_of_weak = np.zeros(k_weak, dtype=np.int64) - 1; so = np.argsort(sk, kind="stable")
    weak_of_strong = np.zeros(len(sk), dtype=np.int64); weak_of_strong[strong] = weak
    core_of_weak[weak_of_strong[so]] = so
    in_core = lambda x: strong[x] == core_of_weak[weak[x]]
    off_main = drive & (weak[u] != main); one_sided = drive & ~(in_core(u) & in_core(v))
    first = np.searchsorted(sm["edge"], np.arange(len(u))); pr = province_of(sm["cell"][first], p8, p8_code)
    per = lambda mask: np.bincount(pr[mask & (pr >= 0)], weights=km[mask & (pr >= 0)], minlength=len(codes))
    cnt = lambda mask: np.bincount(pr[mask & (pr >= 0)], minlength=len(codes))
    deg = np.bincount(np.concatenate([u, v]), minlength=n); ends = np.nonzero(deg == 1)[0]
    a, c, o = per(drive), per(off_main), per(one_sided); co = cnt(one_sided); isl = np.unique(weak[u[off_main]])
    r2 = lambda x: round(float(x), 2)
    return {
        "schema": "roadaccessibility-graph-qa/1", "input": meta["input"], "classMapVersion": meta["classMapVersion"],
        "graph": {"nodes": n, "edges": int(len(u)), "km": r2(km.sum()), "drivableKm": r2(km[drive].sum()), "samplePoints": int(len(sm["edge"]))},
        "separateParts": {"parts": int(len(np.unique(weak[u[drive]]))), "kmInLargest": r2(wk[main]), "kmElsewhere": r2(km[off_main].sum()),
                          "partsUnder1km": int((wk[isl] < 1).sum()), "kmInPartsUnder1km": r2(wk[isl][wk[isl] < 1].sum()),
                          "largestOthersKm": [r2(x) for x in sorted(wk[isl], reverse=True)[:10]],
                          "note": "islands without a road bridge are separate parts and are not errors"},
        "directionProblems": {"edges": int(one_sided.sum()), "km": r2(km[one_sided].sum()), "shareOfDrivableKm": round(float(km[one_sided].sum() / km[drive].sum()), 6),
                              "note": "edges that can be entered but not left, or left but not entered, when one-way tags are followed"},
        "wayEnds": {"nodesWithOneEdge": int(len(ends))},
        "byProvince": {codes[i]: {"drivableKm": r2(a[i]), "separateKm": r2(c[i]), "directionProblemEdges": int(co[i]), "directionProblemKm": r2(o[i])} for i in range(len(codes))},
    }


def run(work, boundary, cm, out):
    w = np.load(os.path.join(work, "ways.npz")); w = {k: w[k] for k in w.files}
    meta = json.load(open(os.path.join(work, "extract_meta.json"), encoding="utf-8"))
    net = build(w); sm = sample_edges(w, net, cm["sampleStepM"])
    drive = net["cls"] != CODE["U"]
    cu, cv, cl, cd = contract(len(net["node_lat"]), net["u"][drive], net["v"][drive], net["len"][drive], net["dir"][drive], np.zeros(len(net["node_lat"]), dtype=bool))
    codes, p8, p8_code = province_lookup(boundary)
    q = quality(net, sm, codes, p8, p8_code, meta)
    total = float(net["len"][drive].sum())
    q["contraction"] = {"edgesBefore": int(drive.sum()), "edgesAfter": int(len(cl)), "kmBefore": round(total / 1000, 2), "kmAfter": round(float(cl.sum()) / 1000, 2),
                        "relativeDifference": float(f"{abs(float(cl.sum()) - total) / max(total, 1e-9):.3e}")}
    assert q["contraction"]["relativeDifference"] <= 1e-3
    np.savez(os.path.join(work, "net.npz"), **net); np.savez(os.path.join(work, "samples.npz"), **sm)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(q, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    return q


if __name__ == "__main__":
    q = run(sys.argv[1], sys.argv[2], json.load(open(sys.argv[3], encoding="utf-8")), sys.argv[4])
    print(json.dumps({k: v for k, v in q.items() if k != "byProvince"}, ensure_ascii=False))
