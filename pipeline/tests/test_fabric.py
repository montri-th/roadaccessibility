# -*- coding: utf-8 -*-
import os, sys, json
import numpy as np
import h3

HERE = os.path.dirname(os.path.abspath(__file__)); PIPE = os.path.dirname(HERE)
sys.path.insert(0, PIPE); sys.path.insert(0, HERE)
import make_ways as mw
from test_frontage import load, G, F, P, ll
from ra_common import CODE

B = load("13_fabric.py")


def solve(spec):
    w = mw.ways(spec); net = G.build(w); sm = G.sample_edges(w, net, 20); ps = F.passes(net, sm, P)
    return net, B.fabric(net, sm, ps, P)


def at(f, x, y):
    return int(np.nonzero(f["cell"] == h3.str_to_int(h3.latlng_to_cell(*ll(x, y), 9)))[0][0])


def test_grid_comb_and_single_road_land_on_the_right_axis():
    _, f = solve(mw.grid(17, 125)); i = at(f, 0, 0)
    assert f["t"][i] == 0 and f["p"][i] == 3 and f["fabric"][i] == 5                                          # a street grid
    comb = [("C5", [(x, 0) for x in range(-1500, 1501, 100)])] + [("C6", [(x, 0), (x, s * 220)]) for x in range(-1500, 1501, 100) for s in (1, -1)]
    _, f = solve(comb); i = at(f, 0, 0); assert f["t"][i] == 1 and f["p"][i] == 1 and f["fabric"][i] == 4     # one collector with dead-end lanes
    _, f = solve([("C2", [(-4000, 0), (4000, 0)])]); i = at(f, 0, 0); assert f["t"][i] == 3 and f["p"][i] == 0 and f["fabric"][i] == 1
    assert f["win_exits"][i] == 2


def test_own_values_add_up_and_every_cell_has_a_type():
    net, f = solve(mw.grid(9, 140) + [("C3", [(-3000, 900), (3000, 900)]), ("U", [(0, 2000), (500, 2500)])])
    by = np.bincount(net["cls"], weights=net["len"], minlength=8)
    assert np.allclose(f["len_m"].sum(axis=0), by, rtol=5e-3, atol=0.5)
    assert (f["fabric"] >= 1).all() and (f["fabric"] <= 8).all()
    assert (f["junctions3"] + f["junctions4"]).sum() == 81 - 4 and f["junctions4"].sum() == 49 and f["dead_ends"].sum() == 2       # 7x7 crossings, 28 T-junctions, 4 corners; the main road's two ends


def test_all_sixteen_combinations_have_exactly_one_type():
    J = np.array([0, 10, 10, 40]); four = np.array([0, 0, 0, 10]); dead = np.array([5, 20, 5, 5])
    seen = set()
    for t, (c2, m, c5) in enumerate([(0, 0, 0), (0, 0, 1), (0, 1, 1), (1, 1, 1)]):
        o = lambda x: np.full(4, bool(x)); tt, pp = B.levels(J, four, dead, o(c2), o(m), o(c5), P)
        assert (tt == t).all() and pp.tolist() == [0, 1, 2, 3]
        seen |= {(int(x), int(y)) for x, y in zip(tt, pp)}
    assert len(seen) == 16


def test_the_limits_of_axis_p_hold_exactly_at_the_edge():
    no = np.zeros(8, bool)                         # junctions, crossroads, dead ends -> level
    J, four, dead, want = np.array([(2, 2, 0, 0), (3, 0, 0, 2), (11, 0, 9, 1), (12, 0, 9, 2), (10, 2, 3, 3), (9, 2, 2, 2), (10, 1, 3, 2), (12, 3, 4, 2)]).T
    _, p = B.levels(J, four, dead, no, no, no, P); assert p.tolist() == want.tolist()
    assert (P["p0MaxJunctions"], P["p1MinDeadEndShare"], P["p3MaxDeadEndShare"], P["p3MinFourWayShare"], P["p3MinJunctions"]) == (3, 0.45, 0.25, 0.2, 10)
