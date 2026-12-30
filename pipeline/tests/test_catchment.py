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

R, C, H = load("15_reach.py"), load("22_catchment.py"), load("21_people.py")
cell = lambda x, y, r: h3.str_to_int(h3.latlng_to_cell(*ll(x, y), r))


def crowd(size, step=40, where=lambda x, y: True, tenths=10):
    """One person every `step` metres, as people.npz holds them."""
    n = int(size // step); pts = [(i * step, j * step) for i in range(-n, n + 1) for j in range(-n, n + 1) if where(i * step, j * step)]; out = {}
    for r in (9, 10):
        u, k = np.unique(np.array([cell(x, y, r) for x, y in pts], dtype=np.uint64), return_counts=True); out[f"cell{r}"], out[f"tenths{r}"] = u, k * tenths
    return out


def solve(spec, people, names=None):
    w = mw.ways(spec); net = G.build(w); sm = G.sample_edges(w, net, 20); ps = F.passes(net, sm, P); nm = np.zeros(len(w["way_id"]), dtype=np.int64)
    for i, k in (names or {}).items(): nm[i] = k
    log = {}; r = C.solve(R, net, sm, ps, G.contract, nm, people, None, log); return (net, sm, ps, nm), r, log


def row_at(r, x, y):
    return int(np.nonzero(r["ground_cell"][r["place"]] == np.uint64(cell(x, y, 9)))[0][0])


def reached(r, i, side):
    """Ground rows of the 3 km circle of place i that are reached, read the way the page reads them."""
    g = np.array([h3.cell_to_latlng(h3.int_to_str(int(c))) for c in r["ground_cell"]]); at = g[r["place"][i]]; inside = np.nonzero(haversine_m(at[0], at[1], g[:, 0], g[:, 1]) <= 3000)[0]
    assert len(inside) == r["n3"][i]; bits = np.unpackbits(r["bits_" + side][i], bitorder="little")[:len(inside)]; return inside, inside[bits == 1]


def test_a_perfect_grid_brings_about_two_thirds_of_the_people_and_the_bits_say_which():
    _, r, log = solve(mw.grid(61, 200), crowd(6000)); i = row_at(r, 0, 0); people = r["ground_tenths"] / 10
    for a, b in (("in1", "all1"), ("in3", "all3"), ("in5", "all5"), ("out3", "all3")): assert 0.59 <= r[a][i] / r[b][i] <= 0.68, (a, r[a][i] / r[b][i])
    assert r["near3"][i] == r["all3"][i]                                                                  # nobody in the circle has to drive more than 5 km on a grid
    inside, got = reached(r, i, "in"); assert abs(people[inside].sum() - r["all3"][i]) < 1e-6 and abs(people[got].sum() - r["in3"][i]) < 1e-6
    assert abs(people[reached(r, i, "out")[1]].sum() - r["out3"][i]) < 1e-6 and 17200 <= r["all3"][i] <= 18100           # pi * 3000^2 / 40^2 = 17,671, counted by whole cells
    assert log["withoutRoad"] == 0 and r["side_streets"][i] == r["in3"][i]                                # no named main road anywhere


def test_people_behind_a_river_are_in_the_circle_but_do_not_drive_in():
    s = mw.grid(41, 200); cut = lambda up: [(c, p) for c, p in ((c, [q for q in pts if (q[1] >= 200) == up and abs(q[1]) >= 200]) for c, pts in s) if len(p) > 1]
    _, r, _ = solve(cut(True) + cut(False), crowd(4000)); i = row_at(r, 0, 400); lat = np.array([h3.cell_to_latlng(h3.int_to_str(int(c)))[0] for c in r["ground_cell"]])
    inside, got = reached(r, i, "in"); assert (lat[got] > mw.LAT0 - 0.001).all() and (lat[inside] < mw.LAT0 - 0.003).sum() > 60 and r["near3"][i] < 0.75 * r["all3"][i]
    _, r2, _ = solve(cut(True) + cut(False) + [("C5", [(3800, 200), (3800, -200)])], crowd(4000)); j = row_at(r2, 0, 400)       # a bridge far to the east: nobody within 3 km gains
    assert r2["in3"][j] == r["in3"][i] and r2["in5"][j] >= r["in5"][i]


def test_one_way_streets_tell_driving_in_from_driving_out():
    x = list(range(-3000, 3001, 200)); spec = [("C6", [(a, 0) for a in x], ("oneway",))] + [("C6", [(a, 0), (a, 600)]) for a in x] + [("C6", [(a, 600) for a in x])]       # eastward below, both ways 600 m above
    _, r, _ = solve(spec, crowd(3000, where=lambda x, y: -100 <= y <= 700)); i = row_at(r, 0, 0); ln = np.array([h3.cell_to_latlng(h3.int_to_str(int(c)))[1] for c in r["ground_cell"]])
    west, east = lambda k: (ln[k] < mw.LON0 - 0.004).sum(), lambda k: (ln[k] > mw.LON0 + 0.004).sum(); a, b = reached(r, i, "in")[1], reached(r, i, "out")[1]
    assert west(a) > east(a) and east(b) > west(b)


def test_the_road_people_come_in_by_and_from_where():
    x = list(range(-4000, 4001, 200)); streets = [("C6", [(a, 0), (a, 200), (a, 400), (a, 600)]) for a in x]
    spec = [("C3", [(a, 0) for a in x])] + streets + [("C4", [(-4000, 0), (-4000, 200)])]
    _, r, _ = solve(spec, crowd(4000, where=lambda x, y: -100 <= y <= 700), {0: 7, len(spec) - 1: 9}); i = row_at(r, 0, 500); lab, got = r["label"][i], r["label_people"][i]
    # all come by road 7, half from the east (2) and half from the west (6); those of the same street never use it
    assert {int(k) for k in lab[:2]} == {7 * 8 + 2, 7 * 8 + 6} and lab[2] == 0 and abs(got[0] - got[1]) < 0.15 * got[0]
    assert abs(got.sum() + r["side_streets"][i] - r["in3"][i]) < 1e-6 and 0 < r["side_streets"][i] < 0.2 * r["in3"][i] and r["front"][i] == 0
    k = row_at(r, 0, 0); assert r["front"][k] == 7 and r["front_class"][k] == mw.CODE["C3"]


def test_native_result_equals_a_plain_shortest_path_count():
    rng = np.random.default_rng(5); spec = []
    for c, pts in mw.grid(16, 260):
        for a, b in zip(pts[:-1], pts[1:]):
            if rng.random() < 0.8: spec.append(("C6", [a, b], ("oneway",) if rng.random() < 0.3 else ()))
    people = crowd(2300, 60, tenths=7); (net, sm, ps, _), r, _ = solve(spec, people); p = R.places(net, sm, ps, 9); picks = np.concatenate([p["first"], p["second"][p["second"] >= 0]])
    n, u, v, l, d, node = R.split_edges(net, sm, picks); f, b = d >= 0, d <= 0; g = coo_matrix((np.concatenate([l[f], l[b]]), (np.concatenate([u[f], v[b]]), np.concatenate([v[f], u[b]]))), shape=(n, n)).tocsr()
    start = node[p["first"]]; D = dijkstra(g, indices=start)[:, start]; w = r["ground_tenths"][r["place"]] / 10; S = haversine_m(p["lat"][:, None], p["lon"][:, None], p["lat"][None], p["lon"][None])
    # D[i, j]: driving from i to j. Inbound to j: column j; outbound from j: row j. The contracted lengths are kept as 32-bit numbers.
    away = (np.abs(D - 3000) > 0.01).all() and (np.abs(D - 5000) > 0.01).all(); assert away
    for name, near, far, M in (("in3", 3000, 3000, D), ("near3", 3000, 5000, D), ("out3", 3000, 3000, D.T), ("in5", 5000, 5000, D)): assert np.allclose(r[name], (w[:, None] * ((S <= near) & (M <= far))).sum(axis=0), atol=1e-6), name


def test_people_without_a_road_join_the_nearest_cell_that_has_one_and_nobody_is_lost():
    people = crowd(2500, 100); _, r, log = solve([("C6", [(a, 0) for a in range(-1000, 1001, 100)])], people); total = people["tenths9"].sum()
    assert r["ground_tenths"].sum() == total and log["moved"] > 0 and log["withoutRoad"] > 0                    # up to about 1 km joins, farther stays without a road
    i = row_at(r, 0, 0); lone = np.setdiff1d(np.arange(len(r["ground_cell"])), r["place"]); assert not np.isin(reached(r, i, "in")[1], lone).any() and r["all3"][i] > r["near3"][i]


def test_people_file_of_the_sibling_demo(tmp_path):
    leb = lambda v: bytes([(v & 127) | 128, *leb(v >> 7)]) if v > 127 else bytes([v]); row = 8700; first = row * 10800 + 4200                       # 13.7496 N, 100.5004 E
    block = b"".join(map(leb, [first, 125, 1, 30, 10799, 2005])); (tmp_path / "BKK.bin").write_bytes(b"RSC1" + b"".join(map(leb, [1, 100101, 2160, 3, len(block)])) + block); (tmp_path / "TH.bin").write_bytes(b"RSN1")
    p, files, n = H.people(str(tmp_path)); assert (files, n, p["tenths9"].sum(), p["tenths10"].sum()) == (1, 3, 2160, 2160)
    assert h3.latlng_to_cell(21 - 8700.5 / 1200, 97 + 4200.5 / 1200, 10) in {h3.int_to_str(int(c)) for c in p["cell10"]} and (np.diff(p["cell9"].astype(np.int64)) > 0).all()
    assert H.varints(b"\x7f\x80\x01\xff\xff\x03").tolist() == [127, 128, 65535]


def by_road(r, i):
    """{(name, direction): share of those who can come} of a place."""
    return {(int(k) >> 3, int(k) & 7): round(float(v) / r["in3"][i], 3) for k, v in zip(r["label"][i], r["label_people"][i]) if v > 0}


def test_the_road_in_front_gives_way_to_the_road_people_come_from():
    x = list(range(-2400, 2401, 200)); y = list(range(0, 2401, 200))                                     # road 7 in front, road 9 joins it 1 km to the east and runs north
    spec = [("C3", [(a, 0) for a in x]), ("C3", [(1000, b) for b in y])] + [("C6", [(1000, b), (1400, b)]) for b in y[2:]]
    _, r, _ = solve(spec, crowd(2600, where=lambda a, b: abs(b) <= 40 or (900 <= a <= 1450 and b >= 300)), {0: 7, 1: 9}); i = row_at(r, 0, 0); at = by_road(r, i); assert r["front"][i] == 7
    assert set(at) == {(9, 0), (7, 2), (7, 6)} and at[(9, 0)] > 0.25 and abs(sum(at.values()) + r["side_streets"][i] / r["in3"][i] - 1) < 0.01, at      # from the north by road 9; along the road in front from the east and the west
    away = by_road(r, row_at(r, 1000, 1000)); assert r["front"][row_at(r, 1000, 1000)] == 9 and (7, 6) in away and all(k[0] in (7, 9) for k in away), away


def test_a_main_road_that_is_only_crossed_is_not_the_road_people_come_by():
    spec = [("C6", [(0, b) for b in range(0, 601, 200)]), ("C2", [(-2000, 600), (0, 600), (30, 600), (2000, 600)]), ("C6", [(30, 600), (30, 1000), (30, 2000)]), ("C6", [(-300, 1000), (30, 1000), (400, 1000)])]
    _, r, _ = solve(spec, crowd(2200, where=lambda a, b: b >= 900 and abs(a) <= 420), {1: 5}); i = row_at(r, 0, 0); assert sum(by_road(r, i).values()) < 0.01 and r["in3"][i] > 100          # but for whoever lives on it
    _, r, _ = solve(spec, crowd(2200, where=lambda a, b: b >= 500), {1: 5}); at = by_road(r, row_at(r, 0, 0)); assert {k[0] for k in at} == {5} and 0 < sum(at.values()) < 1, at


def test_where_a_place_is_entered_is_kept_in_metres_from_the_middle_of_its_cell():
    _, r, _ = solve(mw.grid(21, 200), crowd(1800)); i = row_at(r, 0, 0); lat, lon = h3.cell_to_latlng(h3.int_to_str(int(r["ground_cell"][r["place"][i]]))); dx, dy = r["start"][i]
    e, n = (lon - mw.LON0) * 111194.93 * np.cos(np.radians(lat)) + dx, (lat - mw.LAT0) * 111194.93 + dy; off = lambda v: abs(v - 200 * round(v / 200))
    assert min(off(e), off(n)) < 1.5 and np.abs(r["start"]).max() < 240                                   # on a street of the grid, inside its cell
