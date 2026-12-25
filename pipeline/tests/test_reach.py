# -*- coding: utf-8 -*-
import os, sys
import numpy as np
import h3
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

HERE = os.path.dirname(os.path.abspath(__file__)); PIPE = os.path.dirname(HERE)
sys.path.insert(0, PIPE); sys.path.insert(0, HERE)
import make_ways as mw
from test_frontage import load, G, F, P, ll
from ra_common import haversine_m, h3_parent

R = load("15_reach.py")


def solve(spec, **kw):
    w = mw.ways(spec); net = G.build(w); sm = G.sample_edges(w, net, 20); ps = F.passes(net, sm, P)
    return (net, sm, ps), R.solve(net, sm, ps, P, G.contract, **kw)


def row_at(r, x, y):
    return int(np.nonzero(r["cell"] == h3.str_to_int(h3.latlng_to_cell(*ll(x, y), 9)))[0][0])


def test_a_perfect_grid_reaches_about_two_thirds_of_the_circle_at_every_radius():
    _, r = solve(mw.grid(61, 200)); near = [row_at(r, x, y) for x in (-500, 0, 500) for y in (-500, 0, 500)]          # 12 x 12 km of streets every 200 m
    for k in ("reach1", "reach3", "reach5"):
        assert 60 <= r[k][near].mean() <= 67, (k, r[k][near])
    i = row_at(r, 0, 0); assert (r["sector"][i] != 255).all() and r["sector"][i].min() > 45 and r["oneway1"][i] == 0 and r["oneway3"][i] == 0
    assert 1.2 <= 1 + r["detour3"][i] / 50 <= 1.35                      # mean of (|x|+|y|)/r inside the reached diamond
    assert r["targets1"][i] > 150 and r["targets3"][i] > 200


def test_a_river_with_no_bridge_cuts_the_side_behind_it():
    s = mw.grid(41, 200)
    north = [(c, [p for p in pts if p[1] >= 200]) for c, pts in s]; south = [(c, [p for p in pts if p[1] <= -200]) for c, pts in s]
    spec = [(c, p) for c, p in north + south if len(p) > 1]
    _, r = solve(spec); i = row_at(r, 0, 400); sec = r["sector"][i]
    assert sec[3] <= 5 and sec[0] >= 45 and r["reach3"][i] < 45         # 0 = north, 3 = south
    _, r2 = solve(spec + [("C5", [(0, 200), (0, -200)])]); j = row_at(r2, 0, 400)
    assert r2["sector"][j][3] > sec[3] + 20 and r2["reach3"][j] > r["reach3"][i]


def test_sides_of_a_divided_road_and_the_turn_between_them():
    x = list(range(-4000, 4001, 200))
    spec = [("C2", [(a, 12) for a in x], ("oneway",)), ("C2", [(a, -12) for a in reversed(x)], ("oneway",))]
    spec += [("C2", [(1600, 12), (1600, -12)], ("oneway",)), ("C2", [(-1600, -12), (-1600, 12)], ("oneway",))]          # one U-turn opening on each side
    spec += [("C6", [(a, 12), (a, 700)]) for a in x[::2]] + [("C6", [(a, -12), (a, -700)]) for a in x[::2]]
    _, r = solve(spec); i = row_at(r, 0, 0); k = int(np.nonzero(r["side_job"] == i)[0][0]); assert abs(int(r["side_bearing"][k]) - 90) <= 1
    # from the northern side (A, eastbound) go on to the opening at +1600, cross, and come back: about 1600 + 24 + 1600
    assert 3000 <= r["turn_ab"][k] <= 3600 and 3000 <= r["turn_ba"][k] <= 3600
    assert r["oneway1"][i] > 0 and r["reach3"][i] >= max(r["side_reach3a"][k], r["side_reach3b"][k]) and r["side_reach1a"][k] != 255


def test_native_result_equals_a_plain_shortest_path_count():
    rng = np.random.default_rng(12); spec = []
    for c, pts in mw.grid(16, 260):
        for a, b in zip(pts[:-1], pts[1:]):
            if rng.random() < 0.78: spec.append(("C6", [a, b], ("oneway",) if rng.random() < 0.25 else ()))
    (net, sm, ps), r = solve(spec); p9 = R.places(net, sm, ps, 9)
    for level, radii in ((9, {"reach3": 3000, "reach5": 5000}), (10, {"reach1": 1000})):
        T = p9 if level == 9 else R.places(net, sm, ps, 10); g, ptr, nd, _, _ = R.network(net, sm, G.contract, T, p9); N = len(g["rptr"]) - 1
        tail = np.repeat(np.arange(N), np.diff(g["rptr"])); best = {}
        for t, h, w in zip(tail, g["radj"], g["rw"]): best[(t, h)] = min(best.get((t, h), 1e18), float(w))
        A = coo_matrix((list(best.values()), tuple(np.array(list(best)).T)), shape=(N, N)).tocsr(); tn = np.nonzero(g["node_target"] >= 0)[0]
        for i in rng.choice(len(r["cell"]), 20, replace=False):
            d = np.full(len(T["lat"]), np.inf); np.minimum.at(d, g["node_target"][tn], dijkstra(A, indices=nd[ptr[i]])[tn])
            far = haversine_m(T["lat"], T["lon"], p9["lat"][i], p9["lon"][i]); other = np.arange(len(far)) != (i if level == 9 else -1)
            for k, rad in radii.items():
                inside = other & (far <= rad); num = int((inside & (d <= rad)).sum())
                assert int(r[k][i]) == (255 if inside.sum() < P["reachMinTargets"] else int(np.floor(100 * num / inside.sum() + 0.5))), (i, rad)


def test_few_targets_have_no_share_and_a_subset_gives_the_same_values():
    _, r = solve([("C6", [(0, 0), (500, 0)])]); assert (r["reach3"] == 255).all() and (r["reach5"] == 255).all() and (r["sector"] == 255).all() and (r["detour3"] == 255).all()
    spec = mw.grid(15, 210); _, full = solve(spec); some = full["cell"][::7]; _, part = solve(spec, only=some); k = np.isin(full["cell"], some)
    for name in ("reach1", "reach3", "reach5", "sector", "oneway1", "detour3"):
        assert (full[name][k] == part[name]).all()
