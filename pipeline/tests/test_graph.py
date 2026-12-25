# -*- coding: utf-8 -*-
import os, sys, importlib.util
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra, connected_components

HERE = os.path.dirname(os.path.abspath(__file__)); PIPE = os.path.dirname(HERE)
sys.path.insert(0, PIPE); sys.path.insert(0, HERE)
import ra_native as nat
import make_ways as mw
from ra_common import CODE


def load(name):
    spec = importlib.util.spec_from_file_location("m_" + name[:2], os.path.join(PIPE, name)); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


G = load("10_graph.py")


def test_grid_has_the_expected_nodes_edges_and_length():
    net = G.build(mw.ways(mw.grid(5, 100)))
    assert len(net["node_lat"]) == 25 and len(net["u"]) == 40
    assert abs(net["len"].sum() - 40 * 100) < 1
    deg = np.bincount(np.concatenate([net["u"], net["v"]]))
    assert sorted(np.unique(deg, return_counts=True)[1].tolist()) == [4, 9, 12]


def test_direction_follows_the_tag():
    net = G.build(mw.ways([("C3", [(0, 0), (100, 0)], ("oneway",)), ("C3", [(0, 50), (100, 50)], ("reverse",)), ("C6", [(0, 90), (100, 90)])]))
    assert net["dir"].tolist() == [1, -1, 0]


def test_contraction_keeps_length_direction_and_kept_nodes():
    chain = [("C6", [(i * 100, 0), (i * 100 + 50, 10), (i * 100 + 100, 0)]) for i in range(6)]                       # one street drawn as six ways
    one = [("C4", [(0, 500), (100, 500)], ("oneway",)), ("C4", [(200, 500), (100, 500)], ("reverse",)), ("C4", [(200, 500), (300, 500)], ("oneway",))]
    ring = [("C6", [(900, 0), (1000, 0)]), ("C6", [(1000, 0), (1000, 100)]), ("C6", [(1000, 100), (900, 0)])]            # a loop on its own
    clash = [("C6", [(0, 900), (100, 900)], ("oneway",)), ("C6", [(200, 900), (100, 900)], ("oneway",))]                  # two one-ways that meet head on stay apart
    net = G.build(mw.ways(chain + one + ring + clash)); n = len(net["node_lat"])
    keep = np.zeros(n, dtype=bool); stop = mw.node_at(net, 300, 0); keep[stop] = True
    u, v, l, d = G.contract(n, net["u"], net["v"], net["len"], net["dir"], keep)
    assert abs(l.sum() - net["len"].sum()) < 1e-6
    assert len(l) == 2 + 1 + 1 + 2 and stop in u.tolist() + v.tolist()
    a, b = mw.node_at(net, 0, 500), mw.node_at(net, 300, 500)
    i = [k for k in range(len(l)) if {u[k], v[k]} == {a, b}][0]
    assert abs(l[i] - 300) < 0.5 and d[i] == (1 if u[i] == a else -1)
    assert sum(1 for k in range(len(l)) if u[k] == v[k]) == 1                                                              # the ring became one loop


def test_contracted_graph_gives_the_same_distances():
    rng = np.random.default_rng(8); pts = [(float(x), float(y)) for x, y in rng.uniform(0, 3000, (60, 2))]
    spec = []
    for i in range(60):
        for j in rng.choice(60, 2, replace=False):
            if i != j:
                mid = ((pts[i][0] + pts[j][0]) / 2 + 7, (pts[i][1] + pts[j][1]) / 2 - 7)
                kind = ("oneway",) if rng.random() < 0.3 else ()
                spec += [("C6", [pts[i], mid], kind), ("C6", [mid, pts[j]], kind)]
    net = G.build(mw.ways(spec)); n = len(net["node_lat"]); keep = np.zeros(n, dtype=bool); keep[[mw.node_at(net, *p) for p in pts if True and any(p in s[1] for s in spec)]] = True
    u, v, l, d = G.contract(n, net["u"], net["v"], net["len"], net["dir"], keep)
    def full(u, v, l, d):
        f, b = d >= 0, d <= 0; t, h, w = np.concatenate([u[f], v[b]]), np.concatenate([v[f], u[b]]), np.concatenate([l[f], l[b]])
        o = np.lexsort((w, h, t)); t, h, w = t[o], h[o], w[o]; first = np.concatenate([[True], (t[1:] != t[:-1]) | (h[1:] != h[:-1])])
        return dijkstra(coo_matrix((w[first], (t[first], h[first])), shape=(n, n)).tocsr())
    k = np.nonzero(keep)[0]; A, B = full(net["u"], net["v"], net["len"], net["dir"])[np.ix_(k, k)], full(u, v, l, d)[np.ix_(k, k)]
    assert len(l) < len(net["len"]) and (np.isinf(A) == np.isinf(B)).all() and np.nanmax(np.abs(np.where(np.isinf(A), 0, A - np.where(np.isinf(B), 0, B)))) < 1e-6


def test_native_searches_agree_with_scipy():
    rng = np.random.default_rng(4); n, m = 400, 700
    u, v, w = rng.integers(0, n, m), rng.integers(0, n, m), rng.uniform(5, 300, m); src = rng.choice(n, 9, replace=False)
    keep = {}
    for a, b, c in zip(np.concatenate([u, v]), np.concatenate([v, u]), np.concatenate([w, w])): keep[(a, b)] = min(keep.get((a, b), 1e18), c)
    A = coo_matrix((list(keep.values()), tuple(np.array(list(keep)).T)), shape=(n, n)).tocsr()      # the shorter of parallel edges
    for lim in (np.inf, 400.0):
        got = nat.nearest_source(n, u, v, w, src, lim); want = dijkstra(A, indices=src, min_only=True, limit=lim)
        assert (np.isinf(got) == np.isinf(want)).all() and np.allclose(got[np.isfinite(got)], want[np.isfinite(want)])
    br = nat.bridges(n, u, v); base = connected_components(A, directed=False)[0]
    for e in range(m):
        k = np.arange(m) != e
        parts = connected_components(coo_matrix((np.ones(m - 1), (u[k], v[k])), shape=(n, n)), directed=False)[0]
        assert (parts > base) == br[e], e


def test_samples_cover_every_edge_in_order():
    w = mw.ways(mw.grid(3, 130) + [("C3", [(0, 700), (55, 700), (400, 760)], ("oneway",))]); net = G.build(w); sm = G.sample_edges(w, net, 20, chunk=4)
    assert (np.diff(sm["edge"]) >= 0).all() and set(sm["edge"].tolist()) == set(range(len(net["u"])))
    same = sm["edge"][1:] == sm["edge"][:-1]
    assert (np.diff(sm["pos"])[same] > 0).all() and np.diff(sm["pos"])[same].max() <= 20.001
    assert abs(sm["piece"].sum() - net["len"].sum()) < 0.1
    e = int(np.nonzero(net["cls"] == CODE["C3"])[0][0]); h = sm["head"][sm["edge"] == e] / 65536 * 360
    assert abs(h[0] - 90) < 0.5 and 79 < h[-1] < 82 and sm["pos"][sm["edge"] == e][-1] > 400


def test_one_sided_and_separate_roads_are_reported():
    spec = mw.grid(4, 100) + [("C6", [(150, 150), (300, 150)], ("oneway",))] + [("C6", [(5000, 5000), (5100, 5000)])]           # a way in with no way back, and a road on its own
    w = mw.ways(spec); net = G.build(w); sm = G.sample_edges(w, net, 20)
    cells = np.unique(__import__("ra_common").h3_parent(sm["cell"], 8))
    q = G.quality(net, sm, ["AAA"], cells, np.zeros(len(cells), dtype=np.int16), {"input": {}, "classMapVersion": "test"})
    assert q["directionProblems"]["edges"] == 1 and abs(q["directionProblems"]["km"] - 0.15) < 0.01
    assert q["separateParts"]["parts"] == 2 and abs(q["separateParts"]["kmElsewhere"] - 0.1) < 0.01
    assert abs(q["byProvince"]["AAA"]["drivableKm"] - 2.65) < 0.02
