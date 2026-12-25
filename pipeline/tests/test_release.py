# -*- coding: utf-8 -*-
"""RA-11, RA-16, RA-17: index, totals and packs on a made-up town, read back the way a page reads them."""
import sys, os, re, json, hashlib, importlib.util

HERE = os.path.dirname(os.path.abspath(__file__)); PIPE = os.path.dirname(HERE); sys.path[:0] = [PIPE, HERE]
import numpy as np, h3, pytest, shapely
import make_ways as mw, ra_land as RL
from ra_common import h3_parent, haversine_m
from ra_pack import child_from_pos, child_pos, read_gz

P = json.load(open(os.path.join(PIPE, "parameters.json"), encoding="utf-8"))


def mod(name):
    s = importlib.util.spec_from_file_location("t_" + name[:2], os.path.join(PIPE, name)); x = importlib.util.module_from_spec(s); s.loader.exec_module(x); return x


G, F, B, R, I, C, K, Y = (mod(n) for n in ("10_graph.py", "12_frontage.py", "13_fabric.py", "15_reach.py", "11_index.py", "16_coverage_rollup.py", "17_pack.py", "30_yolk_pack.py"))


def ll(x, y):
    return mw.LAT0 + y / mw.M_LAT, mw.LON0 + x / mw.M_LON


def box(x0, y0, x1, y1):
    (a, b), (c, d) = ll(x0, y0), ll(x1, y1); return {"type": "Polygon", "coordinates": [[[b, a], [d, a], [d, c], [b, c], [b, a]]]}


@pytest.fixture(scope="module")
def town(tmp_path_factory):
    """Two provinces side by side, one road grid across the line, a road that leaves the country in the east."""
    d = tmp_path_factory.mktemp("town"); work, frames, road = (os.path.join(d, x) for x in ("work", "frames", "road"))
    for x in (work, frames, road): os.makedirs(x)
    spec = mw.grid(21, 200) + [("C3", [(x, 2300) for x in range(-2000, 9001, 250)]), ("C6", [(0, 2000), (0, 2300)]), ("U", [(-6000, -6000), (-5000, -6000)])]
    east = [(x, -2500) for x in range(-3000, 3001, 250)]; west = [(x, -2475) for x in range(3000, -3001, -250)]                    # a divided main road south of the grid
    spec += [("C2", east, ("oneway",)), ("C2", west, ("oneway",)), ("C2", [(1000, -2500), (1000, -2475)], ("oneway",)), ("C2", [(-1000, -2475), (-1000, -2500)], ("oneway",)), ("C6", [(0, -2000), (0, -2475)])]
    w = mw.ways(spec); net = G.build(w); sm = G.sample_edges(w, net, 20); ps = F.passes(net, sm, P)
    feat = lambda code, g: {"type": "Feature", "properties": {"code": code, "name": code}, "geometry": g}
    boundary = os.path.join(d, "provinces.geojson"); json.dump({"type": "FeatureCollection", "features": [feat("AAA", box(-9000, -9000, 0, 9000)), feat("BBB", box(0, -9000, 7000, 9000))]}, open(boundary, "w"))
    for code, parts in {"AAA": [("0101", "010101", box(-9000, -9000, 0, 0)), ("0102", "010201", box(-9000, 0, 0, 8800))], "BBB": [("0201", "020101", box(0, -9000, 7000, 0)), ("0201", "020102", box(0, 0, 7000, 9000))]}.items():
        json.dump({"areas": {"features": [{"properties": {"id": s, "district": q, "name": s}, "geometry": g} for q, s, g in parts]}}, open(os.path.join(frames, code + ".json"), "w"))
    L = RL.land(frames, {"AAA": "A", "BBB": "B"}); np.savez(os.path.join(work, "land.npz"), **L); codes, p8, pc = RL.lookup8(L); save = lambda n, x: np.savez(os.path.join(work, n), **x)
    l10 = F.frontage(net, sm, ps, P); l9 = B.fabric(net, sm, ps, P, lambda c: np.isin(h3_parent(c, 8), p8)); r = R.solve(net, sm, ps, P, G.contract); ix = I.index(l9, l10, p8, pc, RL.outlines(L), L["unit_province"])
    for n, x in (("net.npz", net), ("samples.npz", sm), ("l9.npz", l9), ("l10.npz", l10), ("reach.npz", r), ("index.npz", {"codes": np.array(codes), **ix})): save(n, x)
    json.dump({"input": {"file": "made-up", "osmReplicationTimestamp": "2026-01-01T00:00:00Z"}, "classMapVersion": "t"}, open(os.path.join(work, "extract_meta.json"), "w"))
    return {"dir": str(d), "work": work, "frames": frames, "boundary": boundary, "l9": l9, "l10": l10, "r": r, "ix": ix, "p8": p8}


def test_index_covers_the_country_and_keeps_border_roads(town):
    ix = town["ix"]; own = ~ix["border"]; assert (np.sort(ix["cell"][own]) == np.sort(town["p8"])).all() and (np.diff(ix["cell"].astype(np.int64)) > 0).all()
    at = lambda x, y: int(np.nonzero(ix["cell"] == h3.str_to_int(h3.latlng_to_cell(*ll(x, y), 8)))[0][0])
    i = at(0, 0); assert ix["state"][i] == 0 and ix["dist_any"][i] == 0 and ix["top"][i] == 5
    j = at(-8000, -1500); assert ix["state"][j] == 2 and ix["top"][j] == 255 and 5 <= ix["dist_any"][j] <= 7 and ix["dist_main"][j] >= ix["dist_any"][j]      # the grid ends at -2000
    k = at(-5500, -6000); assert ix["state"][k] == 1 and ix["dist_any"][k] >= 4
    assert ix["border"].any()
    for c in ix["cell"][ix["border"]]:                                                   # border cells hold a road cell whose centre is inside
        kids = town["l10"]["cell"][h3_parent(town["l10"]["cell"], 8) == c]; xy = [h3.cell_to_latlng(h3.int_to_str(int(q))) for q in kids]
        assert len(kids) and any(lo <= ll(7000, 0)[1] for _, lo in xy)
    assert (ix["o7_share"] <= 100).all() and set(ix["o7_fabric"].tolist()) <= set(range(1, 9))


def test_totals_add_up_from_subdistrict_to_country(town):
    out = os.path.join(town["dir"], "areas"); L = RL.load(town["work"]); cells, own = L["c9"], L["u9"].astype(np.int64); ids = L["unit_id"]
    assert len(ids) == 4 and (np.bincount(own, minlength=4) > 0).all() and (np.diff(cells.astype(np.int64)) > 0).all()
    sub = C.rollup(cells, own, len(ids), town["l9"], town["l10"], town["r"]); one = C.gather(sub, np.zeros(len(ids), dtype=np.int64), 1); e = C.entries(sub, len(ids)); n = C.entries(one, 1)[0]
    for k in ("road", "service_or_track_only", "no_road_in_source"): assert sum(x["cells9"][k] for x in e) == n["cells9"][k]
    assert sum(n["cells9"].values()) == len(cells) and sum(n["fabric"].values()) == n["cells9"]["road"]
    inside = np.isin(town["l9"]["cell"], cells); assert abs(sum(n["km"].values()) - town["l9"]["len_m"][inside].sum() / 1000) < 0.5
    v = np.sort(town["r"]["reach3"][np.isin(town["r"]["cell"], cells) & (town["r"]["reach3"] != 255)]); assert n["reach3"] == {"p25": int(v[int(np.ceil(len(v) * .25)) - 1]), "p50": int(v[int(np.ceil(len(v) * .5)) - 1]), "p75": int(v[int(np.ceil(len(v) * .75)) - 1]), "n": len(v)}


def test_agency_line_without_a_road_beside_it_is_found(town):
    enc = lambda pts: "".join(_poly(pts)); line = [ll(x, 2300 + 30) for x in range(-2000, 2001, 500)]; lost = [ll(x, 5000) for x in range(-2000, 2001, 500)]; road = os.path.join(town["dir"], "road")
    json.dump({"meta": {"precision": 5}, "rows": [[0, [enc(line)]], [1, [enc(lost)]]]}, open(os.path.join(road, "lines-doh.json"), "w"))
    json.dump({"sections": {"fields": ["id", "aadt"], "rows": [["A", [{"v": 1000}]], ["B", None]]}}, open(os.path.join(road, "road.json"), "w"))
    net, sm = F.load(town["work"]); cov = C.coverage(road, sm, net, 50); assert cov["found"][cov["sec"] == 0].all() and not cov["found"][cov["sec"] == 1].any()
    lk = C.links(cov, json.load(open(os.path.join(road, "road.json")))); assert lk["ids"].tolist() == ["A"] and set(lk["cell"].tolist()) == set(cov["cell10"][cov["sec"] == 0].tolist())
    miss, n = np.unique(h3_parent(cov["cell10"][~cov["found"]], 9), return_counts=True); np.savez(os.path.join(town["work"], "agency.npz"), cell=miss[n * 20 >= 100]); np.savez(os.path.join(town["work"], "links.npz"), **lk)


def _poly(pts):
    last = [0, 0]
    for p in pts:
        for i in (0, 1):
            v = int(round(p[i] * 1e5)); d = v - last[i]; last[i] = v; d = ~(d << 1) if d < 0 else d << 1
            while d >= 32: yield chr((32 | (d & 31)) + 63); d >>= 5
            yield chr(d + 63)


def test_packs_answer_a_point_like_the_tables_they_came_from(town):
    data = os.path.join(town["dir"], "data"); os.makedirs(os.path.join(data, "areas"), exist_ok=True); rep = K.pack(town["work"], P, data, "0.0.0-test"); again = os.path.join(town["dir"], "data2"); os.makedirs(again); rep2 = K.pack(town["work"], P, again, "0.0.0-test")
    assert json.load(open(os.path.join(data, "index.json")))["asOf"] == "2026-01-01T00:00:00Z"
    assert rep["indexSha256"] == rep2["indexSha256"] and rep["packed"]["cells9"] + rep["outsideCountry"]["cells9"] == len(town["l9"]["cell"])
    ih, occ = read_gz(os.path.join(data, "occupancy.bin.gz")); l9, l10, r = town["l9"], town["l10"], town["r"]
    for x, y in ((-900, 300), (100, -700), (450, 2300), (1500, 1500)):
        la, lo = ll(x, y); c = {k: h3.str_to_int(h3.latlng_to_cell(la, lo, k)) for k in (8, 9, 10)}; up = lambda q, k: int(h3_parent(np.array([q], dtype=np.uint64), k)[0])
        i = int(np.searchsorted(occ["parents"]["cell"], up(c[8], 5))); a = int(occ["parents"]["start"][i]); b = int(occ["parents"]["start"][i + 1]) if i + 1 < len(occ["parents"]["cell"]) else len(occ["cells8"]["pos"])
        k = a + int(np.nonzero(occ["cells8"]["pos"][a:b] == child_pos([c[8]], 8, 5)[0])[0][0]); code = ih["provinces"][occ["cells8"]["province"][k]]
        head, T = read_gz(os.path.join(data, "cells", code + ".bin.gz"))
        for level, table, start, src in ((9, "l9", "start9", l9["cell"]), (10, "l10", "start10", l10["cell"])):
            j = int(np.searchsorted(T["parents"]["cell"], up(c[level], 7))); a = int(T["parents"][start][j]); b = int(T["parents"][start][j + 1]) if j + 1 < len(T["parents"]["cell"]) else len(T[table]["pos"])
            hit = np.nonzero(T[table]["pos"][a:b] == child_pos([c[level]], level, 7)[0])[0]; row = np.nonzero(src == c[level])[0]; assert len(hit) == len(row) <= 1
            if not len(hit): continue
            q, row = a + int(hit[0]), int(row[0])
            if level == 9:
                assert T["l9"]["tp"][q] & 3 == l9["t"][row] and T["l9"]["tp"][q] >> 2 & 3 == l9["p"][row] and T["l9"]["junctions"][q] == l9["win_junctions"][row]
                z = np.nonzero(r["cell"] == c[9])[0]; assert len(z) == 0 or T["l9"]["reach3"][q] == r["reach3"][z[0]]
            else:
                assert T["l10"]["type"][q] & 7 == l10["type"][row] and T["l10"]["depth_main"][q] == l10["depth_main"][row]
                assert bool(T["l10"]["type"][q] >> 6 & 1) == (y == 2300)                      # the counted agency line runs along the main road
        full = child_from_pos(np.repeat(T["parents"]["cell"], np.diff(np.append(T["parents"]["start10"], len(T["l10"]["pos"])))), T["l10"]["pos"], 7, 10); assert (np.diff(full.astype(np.int64)) > 0).all() and np.isin(full, l10["cell"]).all()


@pytest.mark.parametrize("limit, level", [(Y.SPLIT_BYTES, 4), (1, 5)])                    # areas as they are, and every area split because it is "too large"
def test_yolk_pack_holds_the_same_values_in_one_file_per_point(town, monkeypatch, limit, level):
    monkeypatch.setattr(Y, "SPLIT_BYTES", limit); data = os.path.join(town["dir"], "data"); out = os.path.join(town["dir"], f"yolk{level}"); rep = Y.build(data, out); rng = np.random.default_rng(5); l9, l10, ix = town["l9"], town["l10"], town["ix"]; seen = 0
    man = json.load(open(os.path.join(out, "manifest.json"), encoding="utf-8")); wide = np.unique(h3_parent(ix["cell"], 4)); assert man["split"] == ([] if level == 4 else [f"{int(c):x}" for c in wide])
    assert rep["files"] == len(np.unique(h3_parent(ix["cell"], level))) == len(man["sha256"]) and sorted(os.listdir(out)) == sorted([*man["sha256"], "SHA256SUMS", "manifest.json"])
    assert all(hashlib.sha256(open(os.path.join(out, k), "rb").read()).hexdigest() == v for k, v in man["sha256"].items())
    for x, y in rng.uniform(-3000, 3000, (150, 2)):
        la, lo = ll(x, y); c10, c9, c8 = (h3.str_to_int(h3.latlng_to_cell(la, lo, k)) for k in (10, 9, 8)); path = os.path.join(out, f"{int(h3_parent(np.array([c10], dtype=np.uint64), level)[0]):x}.bin.gz"); _, T = read_gz(path)
        assert (T["cells8"]["cell"] == c8).sum() == 1                                    # the level-8 answer is always in the same file
        for t, c, src, col, name in (("l10", c10, l10, "depth_main", "depth_main"), ("l9", c9, l9, "junctions", "win_junctions")):
            i, j = np.nonzero(T[t]["cell"] == c)[0], np.nonzero(src["cell"] == c)[0]; assert len(i) == len(j)
            if len(i): assert T[t][col][i[0]] == src[name][j[0]]; seen += 1
        k = np.nonzero(T["l9"]["cell"] == c9)[0]
        if len(k) and k[0] in T["side9"]["row"]: seen += 1000
    assert seen > 2000                                                                  # places on the divided road carry their two sides


def test_a_pack_over_the_limits_of_the_importer_is_not_accepted(town, monkeypatch):
    data = os.path.join(town["dir"], "data")
    for name, limit in (("MAX_FILES", 0), ("MAX_BYTES", 100)):
        with monkeypatch.context() as m:
            m.setattr(Y, name, limit)
            with pytest.raises(AssertionError): Y.build(data, os.path.join(town["dir"], "yolk-over"))


def test_every_empty_value_of_the_pack_has_a_reason(town):
    data = os.path.join(town["dir"], "data"); e = Y.build(data, os.path.join(town["dir"], "yolk-empty"))["emptyValues"]; T = Y.rr.release(data)[2]; d = e["depth_from_main_m"]
    assert d["rows"] == len(T["l10"]["cell"]) and d["empty"] == int((T["l10"]["depth_main"] == 65535).sum()) > 0 and e["fabric"]["empty"] == int((T["l9"]["state"] & 1).sum())
    assert all(sum(v["why"].values()) == v["empty"] <= v["rows"] for v in e.values())
    # every field that yolk/read.mjs can return as null is in the list, under the same name
    reader = open(os.path.join(os.path.dirname(Y.__file__), "..", "yolk", "read.mjs"), encoding="utf-8").read(); answer = reader[reader.index("export function lookup("):reader.index("export async function lookupAsync")]
    named = set(re.findall(r"(\w+): (?:value\(|ok |x\.(?:junction|interchange)\[k10\] >=|\(v >> 3 & 1\) \?|t\.cells8\.dist)", answer)) | {"fabric", "single_entrance", "counted_section", "main_not_connected"}
    assert named == set(e), (named - set(e), set(e) - named)
    m = json.load(open(os.path.join(town["dir"], "yolk-empty", "manifest.json"), encoding="utf-8")); assert m["name"] and len(m["createdOn"]) == 10 and m["nextRound"] is None and m["nextRoundWhy"] and "createdOn" not in Y.build(data, os.path.join(town["dir"], "yolk-empty"))


def test_a_file_that_is_too_large_stops_the_release(town, monkeypatch):
    monkeypatch.setattr(K, "MAX_BYTES", 100); d = os.path.join(town["dir"], "data3"); os.makedirs(d)
    with pytest.raises(AssertionError): K.pack(town["work"], P, d, "0.0.0-test")


def test_scaled_values_and_their_reserved_codes():
    v = K.scaled([0, 9, 10, 5070, 5071, np.inf, np.nan], 20, 5070); assert v.tolist() == [0, 0, 1, 254, 254, 254, 255]
    v = K.scaled([0, 30000, 30001, np.nan], 200, 30000); assert v.tolist() == [0, 150, 254, 255]


def test_two_readers_give_the_same_answer_for_every_kind_of_point(town, monkeypatch):
    """The Python reader of the release and the JavaScript lookup of the pack (when Node and h3-js are here) must agree."""
    import shutil, subprocess
    Z = mod("32_probe_points.py"); data = os.path.join(town["dir"], "data"); R0 = Z.Release(data); rng = np.random.default_rng(3); pts = []
    for i, (x, y) in enumerate(np.concatenate([rng.uniform(-3500, 3500, (120, 2)), rng.uniform(-9500, 9500, (80, 2))])): la, lo = (round(v, 6) for v in ll(x, y)); pts.append({"id": str(i), "lat": la, "lon": lo, "expected": R0.answer(la, lo)})
    kinds = {p["expected"]["state"] for p in pts}; assert {"road", "no_road_here_road_near", "no_road_in_source", "outside"} <= kinds and any("side" in p["expected"].get("frontage", {}) for p in pts)
    near = [p for p in pts if p["expected"]["state"] == "no_road_here_road_near"]; best = min((haversine_m(near[0]["lat"], near[0]["lon"], *h3.cell_to_latlng(h3.int_to_str(int(c)))) for c, t in zip(town["l10"]["cell"], town["l10"]["type"]) if 2 <= t <= 6))
    assert abs(near[0]["expected"]["nearest_road"]["distance_m"] - best) <= 5
    root = os.path.dirname(PIPE); node = shutil.which("node")
    if node and os.path.isdir(os.path.join(root, "yolk", "node_modules", "h3-js")):
        f = os.path.join(town["dir"], "pts.json"); json.dump({"points": pts}, open(f, "w"))
        for limit in (Y.SPLIT_BYTES, 1):
            monkeypatch.setattr(Y, "SPLIT_BYTES", limit); pack = os.path.join(town["dir"], f"yolk-read-{limit}"); Y.build(data, pack); r = subprocess.run([node, os.path.join(root, "yolk", "lookup.mjs"), pack, "--fixtures", f], capture_output=True, text=True); assert r.returncode == 0, r.stdout[-600:]
