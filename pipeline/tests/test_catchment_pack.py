# -*- coding: utf-8 -*-
import gzip, hashlib, json, os, sys
import numpy as np
import h3

HERE = os.path.dirname(os.path.abspath(__file__)); PIPE = os.path.dirname(HERE)
sys.path.insert(0, PIPE); sys.path.insert(0, HERE)
import make_ways as mw
import ra_land, ra_turns
from ra_common import haversine_m
from ra_pack import child_from_pos, decode
from test_catchment import C, G, F, P, R, crowd, ll
from test_frontage import load

K = load("23_catchment_pack.py")


def sub(folder, name):
    (folder / name).mkdir(); return folder / name


def build(tmp_path, east=5000):
    """Two provinces side by side, a divided main road across both, a river with one bridge, and a crowd."""
    x = list(range(-4000, 4001, 200)); spec = [("C2", [(a, 12) for a in reversed(x)], ("oneway",)), ("C2", [(a, -12) for a in x], ("oneway",))] + [("C2", [(a, 12), (a, -12)]) for a in (-3000, 0, 3000)]
    spec += [("C6", [(a, 12), *[(a, y) for y in range(200, 2001, 200)]]) for a in x] + [("C6", [(a, -12), *[(a, -y) for y in range(200, 2001, 200)]]) for a in x] + [("C6", [(a, y) for a in x]) for y in (600, 1200, 1800, -600, -1200, -1800) if y != 1200]
    w = mw.ways(spec); net = G.build(w); sm = G.sample_edges(w, net, 20); ps = F.passes(net, sm, P); name = np.zeros(len(w["way_id"]), dtype=np.int64); name[:5] = 1
    r = C.solve(R, net, sm, ps, G.contract, name, crowd(4000, 50, tenths=13)); work, frames = tmp_path / "work", tmp_path / "frames"; work.mkdir(); frames.mkdir()
    box = lambda x0, x1: [[(lambda q: [q[1], q[0]])(ll(a, b)) for a, b in ((x0, -5000), (x1, -5000), (x1, 5000), (x0, 5000), (x0, -5000))]]; names = {"AAA": "ก", "BBB": "ข"}
    for code, x0, x1, unit in (("AAA", -5000, 0, "010101"), ("BBB", 0, east, "020101")): (frames / f"{code}.json").write_text(json.dumps({"areas": {"features": [{"properties": {"id": unit, "district": unit[:4]}, "geometry": {"type": "Polygon", "coordinates": box(x0, x1)}}]}}))
    np.savez(work / "land.npz", **ra_land.land(str(frames), names)); np.savez(work / "catchment.npz", **r); (work / "names.json").write_text(json.dumps([["", ""], ["ถนนใหญ่", "Main Road"], ["แม่น้ำ", "The River"]])); (work / "extract_meta.json").write_text(json.dumps({"input": {"osmReplicationTimestamp": "2026-12-24T21:21:14Z", "file": "test"}}))
    river = [ll(a, 900) for a in range(-4000, 4001, 50)]; np.savez(work / "context.npz", kind=np.array([1], dtype=np.uint8), name=np.array([2]), offsets=np.array([0, len(river)]), lon=np.array([q[1] for q in river]), lat=np.array([q[0] for q in river]))
    snap = {"people": {"asOf": "2026-11", "release": "0.0.0", "commit": "x"}}; return r, K.run(str(work), snap, str(tmp_path / "out"), str(tmp_path / "qa.json"), "9.9.9"), tmp_path / "out"


def test_a_province_file_answers_like_the_national_arrays(tmp_path):
    r, qa, out = build(tmp_path); index = json.loads((out / "index.json").read_text()); assert qa["samples"] and set(index["provinces"]) == {"AAA", "BBB"} and index["files"]["AAA.bin"]["bytes"] == (out / "AAA.bin").stat().st_size
    for code in ("AAA", "BBB"):
        blob = (out / f"{code}.bin").read_bytes(); parts = index["files"][f"{code}.bin"]["parts"]; a, b = blob[:parts[0]["bytes"]], blob[parts[0]["bytes"]:]; assert [hashlib.sha256(x).hexdigest() for x in (a, b)] == [p["sha256"] for p in parts]
        h1, t1 = decode(gzip.decompress(a)); h2, t2 = decode(gzip.decompress(b)); g = t1["ground"]; n = len(g["pos"]); cell = child_from_pos(np.repeat(t1["parents"]["cell"], np.diff(np.append(t1["parents"]["start"], n))), g["pos"], 7, 9); assert (np.diff(cell.astype(np.int64)) > 0).all()
        mid = np.array([h3.cell_to_latlng(h3.int_to_str(int(c))) for c in cell]); own = np.nonzero(g["place"] == 2)[0]; assert len(own) == h2["places"] == len(t1["places"]["all3"]) and h1["names"][0] == ["", ""]
        for s in [x for x in qa["samples"] if x["province"] == code]:
            row = int(np.searchsorted(cell, np.uint64(int(s["cell"], 16)))); i = int(np.nonzero(own == row)[0][0]); k = np.nonzero(haversine_m(mid[row, 0], mid[row, 1], mid[:, 0], mid[:, 1]) <= 3000)[0]; assert len(k) == t2["jobs"]["n3"][i]      # the circle of a border place is whole
            mb = h2["maskBytes"]; read = lambda name: t2["bits"][name][i * mb:(i + 1) * mb]; into = read("into"); outward = into ^ read("out"); on = lambda q: np.unpackbits(q, bitorder="little")[:len(k)] == 1
            tenths = g["tenths"][k].astype(np.int64); half = lambda v: int(np.floor(v / 10 + 0.5)); assert half(tenths.sum()) == s["all3"] == t1["places"]["all3"][i] and half(tenths[on(into)].sum()) == s["in3"] == t1["places"]["in3"][i] == t2["jobs"]["in3"][i] and half(tenths[on(outward)].sum()) == s["out3"] == t2["jobs"]["out3"][i]
            assert sum(s["all"]) == tenths.sum() and sum(s["in"]) == tenths[on(into)].sum()
        for v in (h1, h2): assert v["release"] == "9.9.9" and v["province"] == code


def test_sides_roads_lines_and_totals(tmp_path):
    r, qa, out = build(tmp_path); index = json.loads((out / "index.json").read_text()); blob = (out / "AAA.bin").read_bytes(); cut = index["files"]["AAA.bin"]["parts"][0]["bytes"]; h1, t1 = decode(gzip.decompress(blob[:cut])); h2, t2 = decode(gzip.decompress(blob[cut:])); n, m = h2["places"], len(t2["sides"]["place"])
    assert m > 5 and len(t2["jobs"]["in3"]) == n + 2 * m; a, b = t2["jobs"]["in3"][n:n + m], t2["jobs"]["in3"][n + m:]; assert (a != b).any()                       # the two sides of the divided road differ
    road = {h1["names"][i][1] for i in t2["jobs"]["road0"]}; assert "Main Road" in road and t2["jobs"]["part0"].max() <= 100 and all((t2["jobs"][f"part{i}"][:-1] <= 100).all() for i in range(5))
    g = t1["ground"]; cell = child_from_pos(np.repeat(t1["parents"]["cell"], np.diff(np.append(t1["parents"]["start"], len(g["pos"])))), g["pos"], 7, 9)[g["place"] == 2]; at = {int(c): i for i, c in enumerate(r["ground_cell"][r["place"]].tolist())}; own = [at[int(c)] for c in cell]
    j = t2["jobs"]; assert (np.abs(j["sx"][:n].astype(int) * 2) < 240).all() and np.array_equal(j["sx"][:n], np.floor(r["start"][own, 0] / 2 + 0.5).astype(np.int8)) and (j["sy"][n:n + m] != j["sy"][n + m:]).any()       # where each side is entered
    q = t2["sides"]; assert {h1["names"][i][1] for i in q["road"]} <= {"", "Main Road"} and set(q["own"].tolist()) == {0, 1}; both = np.maximum(a, b)       # some places are entered from the divided road itself, others from a street beside it
    assert (t2["jobs"]["in3"][:n][q["place"]][q["own"] == 1] >= both[q["own"] == 1]).all()                # entered from both sides together, a place gets no fewer people than from either
    k = t2["lines"]; assert (k["kind"] == 1).all() and h1["names"][k["name"][0]] == ["แม่น้ำ", "The River"]; x = k["x0"][0] + np.cumsum(t2["steps"]["dx"][:3]); assert abs(k["y0"][0] / 1e5 - ll(0, 900)[0]) < 2e-5 and (np.diff(x) > 0).all() and k["start"][0] == 0
    areas = json.loads((out / "areas.json").read_text()); units = json.loads((out / "units.json").read_text()); assert areas["national"]["n"] == qa["places"] == sum(p["n"] for p in areas["provinces"]) == sum(u["n"] for u in units["subdistricts"].values())
    top = areas["national"]["top"][0]; assert top["in3"] == max(int(v) for v in np.floor(r["in3"][:qa["places"]] + 0.5)) and top["road"] in (["", ""], ["ถนนใหญ่", "Main Road"]); assert areas["national"]["in3"][0] <= areas["national"]["in3"][1] <= areas["national"]["in3"][2] and set(units["districts"]) == {"AAA/D/0101", "BBB/D/0201"}
    _, over = decode(gzip.decompress((out / "TH.bin").read_bytes())); assert over["cells6"]["places"].sum() == over["cells7"]["places"].sum() == qa["places"] == len(r["place"]) - qa["placesOutsideTheCountry"]


def test_places_across_the_border_are_in_no_figure_of_the_country(tmp_path):
    _, whole, _ = build(sub(tmp_path, "a")); r, qa, out = build(sub(tmp_path, "b"), east=2000)
    assert whole["placesOutsideTheCountry"] == 0 < qa["placesOutsideTheCountry"] and qa["places"] + qa["placesOutsideTheCountry"] == whole["places"] == len(r["place"])
    areas = json.loads((out / "areas.json").read_text()); _, over = decode(gzip.decompress((out / "TH.bin").read_bytes())); assert areas["national"]["n"] == qa["places"] == over["cells7"]["places"].sum() == sum(p["n"] for p in areas["provinces"])
    assert qa["peoplePlaced"] == whole["peoplePlaced"]                                                  # but those who live there stay in the circles they are in


def test_a_barred_turn_sends_drivers_round():
    # a crossing at (0, 0); from the west the turn north is barred, so drivers go on to the next street and come back
    spec = [("C6", [(-600, 0), (0, 0)]), ("C6", [(0, 0), (300, 0), (600, 0)]), ("C6", [(0, 0), (0, 300), (0, 600)]), ("C6", [(0, 0), (0, -600)])]; w = mw.ways(spec); net = G.build(w); via = int(w["ref"][w["offsets"][2]]); ref = w["ref"]
    find = lambda t: ra_turns.find(net, ref[net["c0"]], ref[net["c1"]], w["way_id"], np.array(t, dtype=np.int64)); allowed, lost = find([(1000, via, 1002, 0)]); (edge, end), go = next(iter(allowed.items())); assert lost == 0 and len(go) == 2
    n, u, v, l, d, src, lat, lon = ra_turns.split(len(net["node_lat"]), net["u"].astype(np.int64), net["v"].astype(np.int64), net["len"], net["dir"].astype(np.int64), np.arange(len(net["u"])), net["node_lat"], net["node_lon"], allowed)
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    def far(n, u, v, l, d, a, b):
        f, r = d >= 0, d <= 0; g = coo_matrix((np.concatenate([l[f], l[r]]), (np.concatenate([u[f], v[r]]), np.concatenate([v[f], u[r]]))), shape=(n, n)).tocsr(); return dijkstra(g, indices=a)[b]
    west, north, south, east = (mw.node_at(net, *q) for q in ((-600, 0), (0, 600), (0, -600), (600, 0))); plain = (len(net["node_lat"]), net["u"], net["v"], net["len"], net["dir"]); new = (n, u, v, l, d)
    assert abs(far(*plain, west, north) - 1200) < 2 and abs(far(*new, west, north) - 2400) < 4                       # to the end of the nearest other street and back
    for a, b in ((west, east), (west, south), (north, west), (east, north), (south, north)): assert abs(far(*plain, a, b) - far(*new, a, b)) < 1e-6
    only, _ = find([(1000, via, 1003, 1)]); assert [len(x) for x in only.values()] == [1] and find([(1000, via + 999, 1002, 0)]) == ({}, 1)
