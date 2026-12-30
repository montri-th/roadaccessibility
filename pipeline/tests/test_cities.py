# -*- coding: utf-8 -*-
import json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); PIPE = os.path.dirname(HERE)
sys.path.insert(0, PIPE); sys.path.insert(0, HERE)
import make_ways as mw
import ra_land
from test_frontage import load, ll
from test_streets import solve

C = load("19_cities.py")
ring = lambda x0, y0, x1, y1: {"type": "Polygon", "coordinates": [[(lambda q: [q[1], q[0]])(ll(a, b)) for a, b in ((x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0))]]}


def folder(tmp_path, west, east):
    d = tmp_path / "data"; (d / "frames").mkdir(parents=True); names = ["เทศบาลนคร ตะวันตก", "เทศบาลเมือง ตะวันออก", "องค์กรปกครองส่วนท้องถิ่นรูปแบบพิเศษ เมืองพัทยา", "เทศบาลตำบล เล็ก", "แขวง หนึ่ง"]
    (d / "index.json").write_text(json.dumps({"types": [{"id": x} for x in ("city", "town", "subdistrict-municipality", "special", "khwaeng")], "units": {"code": ["03", "04", "3", "05", "100101"], "kind": ["M", "M", "M", "M", "S"], "type": [0, 1, 3, 2, 4], "name": names, "province": ["AAA"] * 4 + ["BKK"], "label": [[100.5, 13.7]] * 5, "bbox": [[1, 2, 3, 4]] * 5}}))
    (d / "frames" / "AAA.json").write_text(json.dumps({"units": {"features": [{"properties": {"i": i}, "geometry": g} for i, g in enumerate((west, east, ring(9000, 9000, 9500, 9500), west))]}})); return str(d)


def test_every_municipality_has_an_english_name():
    names = json.load(open(os.path.join(PIPE, "city_names_en.json"), encoding="utf-8"))["names"]; assert len(names) == 226 and all(v and v.isascii() and k.split("/")[1] == "M" for k, v in names.items()) and names["CMI/M/03500102"] == "Chiang Mai"


def test_a_city_is_the_sum_of_its_own_cells(tmp_path):
    lean = [(c, [(x * 0.8 - y * 0.6 + 4000, x * 0.6 + y * 0.8) for x, y in p]) for c, p in mw.grid(17, 125)]; _, f, r = solve(mw.grid(17, 125) + lean)                 # two street grids: one square to the north, one turned by about 37 degrees
    places = C.outlines(folder(tmp_path, ring(-1500, -1500, 1500, 1500), ring(2500, -1500, 5500, 1500))); assert [(p["id"], p["kind"], p["name"], p["full"]) for p in places] == [("AAA/M/03", "city", "ตะวันตก", "เทศบาลนครตะวันตก"), ("AAA/M/04", "town", "ตะวันออก", "เทศบาลเมืองตะวันออก"), ("AAA/M/3", "special", "พัทยา", "เมืองพัทยา")]
    land = {"codes": np.array(["AAA", "BKK"]), "unit_province": np.array([1, 1]), "unit_district": np.array(["1001", "1002"]), "c9": f["cell"], "u9": (np.arange(len(f["cell"])) % 2).astype(np.int32)}; a, b, none, whole, one, two = C.cities(r, land, places)
    m = 34 * 2000 / 100; assert abs(sum(a["streets"]["k"]) - m) < 60 and a["streets"]["k"][0] > 0.9 * m and a["square"] == b["square"] == 100 and a["loop"] == b["loop"] == 500 and abs(a["blocks"] - 256) < 40
    rose = np.array(a["rose"]); assert rose[[0, 9]].sum() >= rose.sum() - 1 and abs(rose[0] - rose[9]) < 40; turned = np.argsort(b["rose"])[-2:]; assert abs(turned[0] - turned[1]) == 9 and 0 not in turned                       # its streets point two ways, a quarter turn apart
    assert none["cells"] == 0 and sum(none["streets"]["k"]) == 0 and none["square"] is None and none["all"] > 0
    assert whole["id"] == "BKK" and [one["id"], two["id"]] == ["BKK/D/1001", "BKK/D/1002"] and abs(sum(one["streets"]["k"]) + sum(two["streets"]["k"]) - sum(whole["streets"]["k"])) <= 6 and abs(sum(whole["rose"]) - (r["own_m"].sum() + r["own_two_m"].sum()) / 100) <= 9
