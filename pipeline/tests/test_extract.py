# -*- coding: utf-8 -*-
import os, sys, json, importlib.util
import numpy as np
import h3

HERE = os.path.dirname(os.path.abspath(__file__))
PIPE = os.path.dirname(HERE)
sys.path.insert(0, PIPE)
import ra_common as rc


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace(".py", ""), os.path.join(PIPE, name))
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod


CM = json.load(open(os.path.join(PIPE, "class_map.json"), encoding="utf-8"))
FIX = os.path.join(HERE, "fixtures")


def run_extract(tmp):
    return load("01_extract.py").extract(os.path.join(FIX, "mini.osm"), CM, str(tmp))


def test_class_map_is_complete():
    assert set(CM["highway"].values()) == set(rc.CLASSES)
    assert not set(CM["highway"]) & set(CM["excludedHighway"])
    assert CM["mainClasses"] == ["C2", "C3", "C4"] and CM["sampleStepM"] == 20


def test_extract_keeps_roads_and_says_what_it_left_out(tmp_path):
    meta = run_extract(tmp_path)
    w = np.load(tmp_path / "ways.npz")
    assert w["way_id"].tolist() == [101, 102, 103, 105, 106, 109]
    assert [rc.CLASSES[c] for c in w["cls"]] == ["C3", "C6", "S", "C4", "U", "C5"]
    assert meta["skipped"] == {"excluded_highway": 2, "excluded_by_access_or_area": 1, "unknown_highway_value": 1, "fewer_than_two_located_nodes": 0}
    assert meta["unknownHighwayValues"] == {"strange_new_value": 1}
    flags = dict(zip(w["way_id"].tolist(), w["flags"].tolist()))
    assert flags[101] == 0 and flags[105] == rc.F_ONEWAY | rc.F_BRIDGE
    assert flags[109] == rc.F_ONEWAY | rc.F_REVERSE | rc.F_PRIVATE
    assert w["offsets"].tolist() == [0, 3, 6, 8, 10, 13, 15] and len(w["lat"]) == 15
    assert meta["byClass"]["C3"] == {"ways": 1, "km": 2.2}      # 0.02 degrees of longitude at 13.7 N is 2.16 km, stored to one decimal
    assert meta["input"]["sha256"] and meta["kept"] == {"ways": 6, "nodesOnWays": 15}


def test_h3_parent_matches_the_library():
    rng = np.random.default_rng(3)
    cells = [h3.latlng_to_cell(float(a), float(b), 10) for a, b in zip(rng.uniform(5.6, 20.4, 500), rng.uniform(97.4, 105.6, 500))]
    ints = np.array([h3.str_to_int(c) for c in cells], dtype=np.uint64)
    for res in (9, 8, 7, 6, 5):
        want = np.array([h3.str_to_int(h3.cell_to_parent(c, res)) for c in cells], dtype=np.uint64)
        assert (rc.h3_parent(ints, res) == want).all()


def test_sample_points_never_step_more_than_asked():
    lat = np.array([13.70, 13.70, 13.70, 13.71, 13.72]); lon = np.array([100.50, 100.51, 100.52, 100.50, 100.50])
    s_lat, s_lon, s_way = rc.sample_points(lat, lon, np.array([0, 3, 5]), 20)
    assert set(s_way.tolist()) == {0, 1}
    for k in (0, 1):
        a, b = s_lat[s_way == k], s_lon[s_way == k]
        order = np.lexsort((a, b)) if k == 0 else np.argsort(a)
        d = rc.haversine_m(a[order][:-1], b[order][:-1], a[order][1:], b[order][1:])
        assert d.max() <= 20.0001 and d.min() > 0
    assert {(13.70, 100.50), (13.70, 100.52), (13.71, 100.50), (13.72, 100.50)} <= set(zip(s_lat.round(6).tolist(), s_lon.round(6).tolist()))


def test_census_counts_are_consistent_and_repeatable(tmp_path):
    run_extract(tmp_path)
    cen = load("02_census.py")
    a = cen.census(str(tmp_path), os.path.join(FIX, "box.geojson"), CM["sampleStepM"])
    b = cen.census(str(tmp_path), os.path.join(FIX, "box.geojson"), CM["sampleStepM"])
    assert json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)
    t = a["cellsTouched"]
    for r in ("10", "9", "8", "7"):
        assert t[r]["backbone_c1_c5"] <= t[r]["road_c1_c6"] <= t[r]["any_incl_service_track"]
        assert t[r]["service_or_track_only"] == t[r]["any_incl_service_track"] - t[r]["road_c1_c6"]
        assert sum(t[r]["by_class"].values()) >= t[r]["any_incl_service_track"] > 0
    assert t["10"]["any_incl_service_track"] > t["9"]["any_incl_service_track"] >= t["8"]["any_incl_service_track"]
    assert t["10"]["by_class"]["C1"] == 0 and t["10"]["by_class"]["C3"] >= 14          # 2.2 km of primary road crosses many 143 m cells
    for r in ("5", "6", "7", "8", "9", "10"):
        x, n = a["touchedInsideBoundary"][r], a["cellsInBoundary"].get(r, a["cellsInBoundary"]["10_estimated_as_res9_x7"])
        assert x["any_incl_service_track"] <= t[r]["any_incl_service_track"]
        assert x["road_c1_c6"] + x["service_or_track_only"] + x["no_road_in_source"] == n
    for r in ("7", "8", "9", "10"):
        assert sum(p["touched"][r]["road_c1_c6"] for p in a["byProvince"].values()) > 0
    assert set(a["byProvince"]) == {"AAA", "BBB"} and a["byProvince"]["BBB"]["touched"]["10"]["backbone_c1_c5"] > 0
    assert a["cellsInBoundary"]["9"] > a["cellsInBoundary"]["8"] > 0
