# -*- coding: utf-8 -*-
import os, sys, json
import numpy as np
import h3

HERE = os.path.dirname(os.path.abspath(__file__)); PIPE = os.path.dirname(HERE)
sys.path.insert(0, PIPE); sys.path.insert(0, HERE)
import make_ways as mw
import ra_native as nat
from test_frontage import load, G, F, P, ll

B, S = load("13_fabric.py"), load("18_streets.py")
Q = {**P, **json.load(open(os.path.join(PIPE, "streets.json"), encoding="utf-8"))}; K = S.KINDS
RING = [("C4", [(-9000, -9000), (9000, -9000), (9000, -600), (9000, 0), (9000, 9000), (-9000, 9000), (-9000, 0), (-9000, -600), (-9000, -9000)])]                      # a far ring road, so that what hangs on it can be told apart


def solve(spec):
    w = mw.ways(spec); net = G.build(w); sm = G.sample_edges(w, net, 20); ps = F.passes(net, sm, P); f = B.fabric(net, sm, ps, P); r = S.streets(net, sm, ps, f["cell"], B.neighbours(f["cell"])[1], F.entrances(net, Q["groupMaxM"])[0], G.contract, F.travel_heading(net, sm), Q)
    return net, f, r


def at(f, x=0, y=0):
    return int(np.nonzero(f["cell"] == h3.str_to_int(h3.latlng_to_cell(*ll(x, y), 9)))[0][0])


def brick(n, across, down, cls="C6"):
    """Rows of blocks, each row shifted by half a block: every junction is a T."""
    half = n * across / 2; rows = [(cls, sorted({(round(x * across / 2 - half, 1), y * down) for x in range(2 * n + 1)})) for y in range(-n // 2, n // 2 + 1)]
    return rows + [(cls, [(x * across - half + (across / 2 if y % 2 else 0), y * down), (x * across - half + (across / 2 if y % 2 else 0), (y + 1) * down)]) for y in range(-n // 2, n // 2) for x in range(n + 1) if x * across - half + (across / 2 if y % 2 else 0) <= half]


def test_a_grid_is_a_grid_with_or_without_a_main_road():
    _, f, r = solve(mw.grid(17, 125)); i = at(f); assert r["kind"][i] == K["grid"] and r["small"][i] == 100 and r["loop_m"][i] == 500 and r["square"][i] == 100
    whole = f["win_area"][i] * 1e6 / 125 ** 2; assert abs(r["blocks"][i] - whole) < 5 and r["ways"][i] > 15                      # as many blocks as fit
    main = [("C2", [(-3000, 60), (3000, 60)])]; _, f, r = solve(mw.grid(17, 125) + main); i = at(f); assert f["t"][i] == 3 and f["fabric"][i] != 5 and r["kind"][i] == K["grid"]        # the rule of release 0.1.0 lost it
    two = [("C2", [(3000, 72), (-3000, 72)], ("oneway",)), ("C2", [(-3000, 48), (3000, 48)], ("oneway",))]; _, f, r = solve(mw.grid(17, 125) + two); i = at(f); assert r["kind"][i] == K["grid"] and r["own_two_m"].sum() > 5900 and r["small"][i] == 100


def test_blocks_that_meet_at_t_junctions_are_a_grid():
    _, f, r = solve(brick(14, 200, 100)); i = at(f); assert f["win_four_way"][i] == 0 and f["p"][i] == 2                          # no crossroads at all: the earlier rule asked for a fifth
    assert r["kind"][i] == K["grid"] and r["small"][i] == 100 and r["loop_m"][i] == 600 and r["square"][i] == 100 and abs(r["blocks"][i] - f["win_area"][i] * 1e6 / 20000) < 5


def test_streets_that_cross_askew_are_a_grid_that_is_not_square():
    lean = lambda pts: [(x + 0.7 * y, y) for x, y in pts]; _, f, r = solve([(c, lean(p)) for c, p in mw.grid(17, 125)]); i = at(f); assert r["kind"][i] == K["grid"] and r["square"][i] == 0


def test_large_blocks_lanes_estates_and_single_roads():
    _, f, r = solve(mw.grid(9, 400)); i = at(f); assert r["kind"][i] == K["blocks"] and r["large"][i] == 100 and r["loop_m"][i] == 1600 and r["blocks"][i] == 0
    lanes = RING + [("C5", [(-9000, 0), *[(x, 0) for x in range(-1500, 1501, 100)], (9000, 0)])] + [("C6", [(x, 0), (x, s * 220)]) for x in range(-1500, 1501, 100) for s in (1, -1)]
    _, f, r = solve(lanes); i = at(f); assert r["kind"][i] == K["deadends"] and r["stub"][i] > 70 and r["group"][i] == 0 and r["wide"][i] == 100 - r["stub"][i]
    estate = RING + [("C5", [(-9000, -600), (0, -600), (9000, -600)]), ("C6", [(0, -600), (0, -250)])] + [(c, p) for c, p in mw.grid(9, 62.5)]; _, f, r = solve(estate); i = at(f); assert r["kind"][i] == K["gated"] and r["group"][i] > 70 and r["small"][i] == 0      # a grid behind one gate
    second = estate + [("C6", [(-250, -250), (-250, -600), (-300, -600)])]; _, f, r = solve([*second[:1], ("C5", [(-9000, -600), (-300, -600), (-250, -600), (0, -600), (9000, -600)]), *second[2:]]); i = at(f); assert r["kind"][i] == K["grid"]                                      # with a second one it is not
    _, f, r = solve(RING + [("C5", [(-9000, 0), (9000, 0)])]); i = at(f); assert r["kind"][i] == K["few"] and r["wide"][i] == 100 and r["ways"][i] == 2
    _, f, r = solve([("C2", [(3000, 12), (-3000, 12)], ("oneway",)), ("C2", [(-3000, -12), (3000, -12)], ("oneway",))]); i = at(f); assert r["kind"][i] == K["few"] and r["window_m"][i] == 0 and [r[x][i] for x in S.PARTS] == [0] * 5


def test_how_much_street_then_through_or_not_then_how_long_the_round_is():
    named = lambda parts, blocks=9, metres=5000.0, junctions=20: S.name(np.array([parts]), np.array([metres]), np.array([junctions]), np.array([blocks]), Q)[0]
    for parts, blocks, kind in (([60, 0, 0, 40, 0], 4, "grid"), ([59, 0, 0, 41, 0], 9, "mixed"), ([60, 0, 0, 40, 0], 3, "blocks"), ([30, 20, 10, 40, 0], 4, "grid"), ([29, 21, 10, 40, 0], 9, "blocks"), ([48, 12, 0, 30, 10], 9, "grid"), ([20, 20, 20, 20, 20], 9, "blocks"),
                                ([0, 0, 60, 40, 0], 0, "blocks"), ([0, 0, 59, 41, 0], 0, "mixed"), ([0, 0, 40, 35, 25], 0, "deadends"), ([0, 0, 40, 30, 30], 0, "deadends"), ([0, 0, 40, 29, 31], 0, "gated"), ([41, 0, 0, 30, 29], 9, "mixed"), ([0, 0, 0, 0, 100], 0, "gated")):
        assert named(parts, blocks) == K[kind], (parts, blocks, kind)
    assert named([100, 0, 0, 0, 0], metres=3499.0) == K["few"] and named([100, 0, 0, 0, 0], metres=3500.0) == K["grid"] and named([100, 0, 0, 0, 0], junctions=2) == K["few"]
    coast = S.name(np.array([[100, 0, 0, 0, 0]] * 2), np.array([2000.0, 1999.0]), np.array([9, 9]), np.array([9, 9]), Q, np.array([4 / 7, 4 / 7])); assert coast.tolist() == [K["grid"], K["few"]]      # four of seven cells are land: 2 km there are as much as 3.5 km inland
    around = np.array([[10, 11, 12], [11, 10, 13]], dtype=np.uint64); assert np.allclose(S.on_land(around, np.array([[0, 1, -1], [1, 0, -1]]), np.array([5, 10, 13], dtype=np.uint64)), [2 / 3, 1])
    x = S.shares(np.array([[1.0, 1, 1, 0, 0], [0, 0, 0, 0, 0], [2, 1, 0, 0, 0]])); assert x.tolist() == [[34, 33, 33, 0, 0], [0] * 5, [67, 33, 0, 0, 0]]


def test_own_lengths_add_up_to_the_network():
    net, f, r = solve(mw.grid(9, 140) + [("C3", [(-3000, 900), (3000, 900)]), ("C1", [(-3000, 1200), (3000, 1200)]), ("S", [(0, 2000), (500, 2500)])]); street = (net["cls"] >= 1) & (net["cls"] <= 5)
    assert abs(r["own_m"].sum() + r["own_two_m"].sum() - net["len"][street].sum()) < 1 and set(np.unique(r["kind"][r["window_m"] == 0])) <= {0}


def test_the_shortest_round_is_the_one_a_plain_search_finds():
    rng = np.random.default_rng(5); n, m = 60, 130; u, v = rng.integers(0, n, m), rng.integers(0, n, m); w = rng.uniform(1, 9, m); out = nat.circuits(n, u, v, w, np.ones(m), 14.0)
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    for e in range(m):
        k = np.arange(m) != e; best = {}
        for a, b, x in zip(u[k], v[k], w[k]): key = (min(a, b), max(a, b)); best[key] = min(best.get(key, 1e9), x)
        a, b = np.array(list(best)).T; d = 0.0 if u[e] == v[e] else dijkstra(coo_matrix((list(best.values()), (a, b)), shape=(n, n)), directed=False, indices=u[e])[v[e]]; want = d + w[e]; assert (np.isinf(out[e]) and want > 14 - 1e-9) or abs(out[e] - want) < 1e-9, e
    assert np.isinf(nat.circuits(2, [0], [1], [5.0], [1], 100.0)[0]) and nat.circuits(2, [0, 0], [1, 1], [5.0, 6.0], [1, 0], 100.0).tolist() == [11.0, np.inf]
