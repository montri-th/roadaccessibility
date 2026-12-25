# -*- coding: utf-8 -*-
import os, sys, json, importlib.util
import numpy as np
import h3

HERE = os.path.dirname(os.path.abspath(__file__)); PIPE = os.path.dirname(HERE)
sys.path.insert(0, PIPE); sys.path.insert(0, HERE)
import make_ways as mw
import ra_common as rc
import ra_junctions as rj


def load(name):
    spec = importlib.util.spec_from_file_location("m_" + name[:2], os.path.join(PIPE, name)); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


G, F = load("10_graph.py"), load("12_frontage.py")
P = json.load(open(os.path.join(PIPE, "parameters.json"), encoding="utf-8"))


def solve(spec):
    w = mw.ways(spec); net = G.build(w); sm = G.sample_edges(w, net, 20); ps = F.passes(net, sm, P)
    return net, sm, ps, F.frontage(net, sm, ps, P)


def ll(x, y):
    return mw.LAT0 + y / mw.M_LAT, mw.LON0 + x / mw.M_LON


def at(f, x, y):
    i = np.nonzero(f["cell"] == h3.str_to_int(h3.latlng_to_cell(*ll(x, y), 10)))[0]
    assert len(i) == 1, (x, y, "no road in this cell")
    return i[0]


TOWN = [("C3", [(x, 0) for x in range(-3000, 3001, 100)])] + [("C6", [(x, 0), (x, 300), (x, 600)]) for x in (-900, -600, -300)] + [("C6", [(-900, 600), (-600, 600), (-300, 600)])]
ESTATE = [("C6", [(900, 0), (900, 250), (900, 500)]), ("C6", [(900, 500), (1200, 500), (1200, 900), (900, 900), (900, 500)])]


def test_estate_with_one_gate_is_a_single_entrance_even_with_a_loop_inside():
    net, sm, ps, f = solve(TOWN + ESTATE); i = at(f, 1200, 900)
    assert f["type"][i] == 6 and f["single"][i]
    assert abs(f["enclave_m"][i] - (500 + 300 + 400 + 300 + 400)) < 5
    # half way round the loop is 1,200 m in; a cell reads its nearest point, so up to one cell width (143 m) less
    assert 1200 - 143 <= int(f["exit_depth"][i]) <= 1200 and abs(int(f["depth_main"][i]) - int(f["exit_depth"][i])) <= 1
    j = at(f, -600, 450); assert f["type"][j] == 5 and not f["single"][j] and f["exit_depth"][j] == 0 and f["depth_main"][j] > 300


def test_main_road_wins_and_the_mask_keeps_both():
    _, _, _, f = solve(TOWN + ESTATE); i = at(f, 900, 0)
    assert f["type"][i] == 3 and f["mask"][i] & (1 << 2) and f["mask"][i] & (1 << 5) and f["depth_main"][i] == 0 and f["top"][i] == rc.CODE["C3"]


def test_every_touched_cell_gets_one_type_and_flyovers_give_no_frontage():
    spec = TOWN + [("C2", [(-3000, 5000), (0, 5000), (3000, 5000)], ("bridge",)), ("C1", [(-3000, 7000), (3000, 7000)], ("oneway",)), ("S", [(0, 7600), (0, 7900)]), ("U", [(2000, 7600), (2000, 7900)])]
    _, _, _, f = solve(spec)
    assert set(np.unique(f["type"])) <= set(range(1, 8)) and (f["type"] > 0).all()
    assert f["type"][at(f, 1500, 5000)] == 1 and f["type"][at(f, 1500, 7000)] == 1 and f["depth_main"][at(f, 1500, 7000)] == F.NONE16
    s, u = at(f, 0, 7750), at(f, 2000, 7750)
    assert f["type"][s] == 7 and f["not_connected"][s] and f["type"][u] == 7 and f["depth_main"][u] == F.NONE16 and not f["not_connected"][u]


def test_two_sides_of_a_divided_road_receive_opposite_traffic():
    # driving on the left: eastbound traffic runs on the northern carriageway
    spec = [("C2", [(-2000, 12), (2000, 12)], ("oneway",)), ("C2", [(2000, -12), (-2000, -12)], ("oneway",))]
    _, _, _, f = solve(spec); i = at(f, 500, 12); r = int(np.nonzero(f["axis_row"] == i)[0][0])
    assert f["type"][i] == 2 and f["divided"][i] and f["opposite"][i] and f["axis_bearing"][r] in (89, 90, 91)
    c = h3.cell_to_latlng(h3.int_to_str(int(f["cell"][i]))); b, o = int(f["axis_bearing"][r]), int(f["axis_offset"][r])
    north, south = rc.side_of_point(*ll(500, 40), *c, b, o), rc.side_of_point(*ll(500, -40), *c, b, o)
    assert north[0] == "A" and abs(north[1] - 90) <= 1 and south[0] == "B" and abs(south[1] - 270) <= 1
    # the same road drawn the other way round and tagged in reverse must give the same answer
    _, _, _, g = solve([("C2", [(2000, 12), (-2000, 12)], ("reverse",)), ("C2", [(2000, -12), (-2000, -12)], ("oneway",))])
    assert g["type"][at(g, 500, 12)] == 2 and (g["axis_bearing"] == f["axis_bearing"]).all() and np.abs(g["axis_offset"] - f["axis_offset"]).max() <= 1


def test_one_way_street_has_no_opposite_side():
    _, _, _, f = solve([("C3", [(-2000, 0), (2000, 0)], ("oneway",)), ("C3", [(-2000, 900), (2000, 900)], ("oneway",))])
    assert f["divided"][at(f, 500, 0)] and not f["opposite"].any()


def test_arms_of_real_junctions():
    dual = [("C3", [(-500, 8), (0, 8), (500, 8)], ("oneway",)), ("C3", [(500, -8), (0, -8), (-500, -8)], ("oneway",))]
    net = G.build(mw.ways(dual + [("C5", [(0, -400), (0, -8), (0, 8), (0, 400)])])); sm = G.sample_edges(mw.ways(dual + [("C5", [(0, -400), (0, -8), (0, 8), (0, 400)])]), net, 20)
    j, _ = rj.find(net, sm, 20, 25, 30); assert j["arms"].tolist() == [4]                                                    # two carriageways and a cross street are one four-way junction
    turn = [("C3", [(0, 8), (0, -8)], ("oneway",))]                                                                          # only a U-turn opening: no junction
    w = mw.ways(dual + turn); net = G.build(w); j, _ = rj.find(net, G.sample_edges(w, net, 20), 20, 25, 30); assert j["arms"].tolist() == [2]
    w = mw.ways([("C6", [(0, 0), (300, 0)]), ("C6", [(150, 0), (150, 200)])]); w2 = mw.ways([("C6", [(0, 0), (150, 0), (300, 0)]), ("C6", [(150, 0), (150, 200)])])
    net = G.build(w2); j, _ = rj.find(net, G.sample_edges(w2, net, 20), 20, 25, 30); assert j["arms"].tolist() == [3]
