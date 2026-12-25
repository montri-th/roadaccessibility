# -*- coding: utf-8 -*-
"""RA-30: what the Yolk pack must answer at the test points, worked out from the release itself (data/), not from the pack.

usage: python3 -I pipeline/32_probe_points.py <data dir> <yolk/probe-points.source.json> <out fixture.json> [<number of random points> <out random fixture.json>]
yolk/lookup.mjs reads the pack in another language; `node yolk/lookup.mjs <pack> --fixtures <fixture>` then has to give exactly these answers.
"""
import sys, os, json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from h3.api.basic_int import cell_to_latlng, cell_to_parent, grid_ring, latlng_to_cell
import ra_read as rr
from ra_common import CLASSES, haversine_m, side_of_point
from ra_pack import child_from_pos, read_gz

STATUS = ("measured", "not_yet", "few_targets", "not_connected", "no_start")
RINGS = 14


class Release:
    def __init__(self, data):
        self.index, self.codes, self.T = rr.release(data); _, o = read_gz(os.path.join(data, "occupancy.bin.gz")); c = o["cells8"]
        cell = child_from_pos(np.repeat(o["parents"]["cell"], np.diff(np.append(o["parents"]["start"], len(c["pos"])))), c["pos"], 5, 8); k = np.argsort(cell); self.c8 = {"cell": cell[k], **{n: v[k] for n, v in c.items() if n != "pos"}}

    def nearest_road(self, lat, lon, c10):
        best, last, k = None, RINGS, 1; b = self.T["l10"]
        while k <= last:
            ring = list(grid_ring(c10, k)); r = rr.rows(b, ring)
            for c, i in zip(ring, r):
                if i < 0 or not 2 <= int(b["type"][i]) & 7 <= 6: continue
                d = float(haversine_m(lat, lon, *cell_to_latlng(c)))
                if best is None or d < best[0]: best = (d, c, int(i))
            if best is not None and last == RINGS: last = min(RINGS, int(np.ceil(k * 1.16)) + 1)
            k += 1
        if best is None: return None
        d, c, i = best; x = {n: v[i] for n, v in b.items()}; a = self.T["l9"]; k9 = int(rr.rows(a, [cell_to_parent(c, 9)])[0]); ok = k9 >= 0 and int(a["state"][k9]) >> 1 & 7 == 0; pc = lambda n: None if not ok or a[n][k9] == 255 else int(a[n][k9])
        return {"distance_m": int(np.floor(d / 10 + 0.5)) * 10, "h3_10": f"{c:x}", "type": f"F{int(x['type']) & 7}", "top_class": CLASSES[x["top"]], "depth_from_main_m": None if x["depth_main"] == 65535 else int(x["depth_main"]), "single_entrance": bool(int(x["type"]) >> 3 & 1),
                "share_1km": pc("reach1"), "share_3km": pc("reach3"), "share_5km": pc("reach5")}

    def answer(self, lat, lon):
        one = lambda t, res: int(rr.rows(t, [latlng_to_cell(lat, lon, res)])[0]); T = self.T; k8 = one(self.c8, 8); val = lambda x, none: None if x == none else int(x)
        num = lambda x: int(x) if float(x).is_integer() else float(x)
        if k8 < 0: return {"state": "outside"}
        axis = None; c10 = latlng_to_cell(lat, lon, 10); k9, k10 = one(T["l9"], 9), one(T["l10"], 10)
        r = {"state": "no_road_in_source", "release": self.index["release"], "asOf": self.index["asOf"], "source": self.index["source"], "h3_10": f"{c10:x}", "nearest_road_km": int(self.c8["dist_any"][k8]) or None, "nearest_main_road_km": int(self.c8["dist_main"][k8]) or None}
        if k10 >= 0:
            x = {k: v[k10] for k, v in T["l10"].items()}; v = int(x["type"]); bit = lambda n: bool(v >> n & 1); r["state"] = "road" if x["top"] <= 5 else "service_or_track_only"
            f = {"type": f"F{v & 7}", "types_in_cell": [f"F{n}" for n in range(1, 8) if int(x["mask"]) >> n - 1 & 1], "top_class": CLASSES[x["top"]], "single_entrance": bit(3) if x["exit_depth"] != 65535 else None, "divided_main": bit(4), "both_directions_here": bit(5), "counted_section": bit(6) if int(x["mask"]) & 6 else None, "main_not_connected": bit(7) if bit(7) or x["depth_main"] != 65535 else None, "depth_from_main_m": val(x["depth_main"], 65535), "dead_end_depth_m": val(x["exit_depth"], 65535),
                 "enclave_km": num(int(x["enclave"]) / 20) if bit(3) else None, "next_junction_m": None if x["junction"] >= 254 else int(x["junction"]) * 20, "interchange_km": None if x["interchange"] >= 254 else num(int(x["interchange"]) / 5), "interchange_beyond_30_km": bool(x["interchange"] == 254)}
            a = int(rr.rows(T["axis10"], [c10])[0])
            if a >= 0:
                axis = int(T["axis10"]["bearing"][a]); y, z = cell_to_latlng(c10); s, h = side_of_point(lat, lon, y, z, int(T["axis10"]["bearing"][a]), int(T["axis10"]["offset"][a])); f["side"] = {"side": s, "traffic_heading_deg": int(h)}
            r["frontage"] = f
            if v & 7 in (1, 7):
                q = self.nearest_road(lat, lon, c10)
                if q: r["nearest_road"] = q
        else:
            q = self.nearest_road(lat, lon, c10)
            if q: r["nearest_road"] = q; r["state"] = "no_road_here_road_near"
            elif k9 >= 0: r["state"] = "no_road_here_service_or_track_near"
        if k9 >= 0:
            x = {k: v[k9] for k, v in T["l9"].items()}; tp = int(x["tp"]); st = STATUS[int(x["state"]) >> 1 & 7]; ok = st == "measured"; pc = lambda n: val(x[n], 255) if ok else None
            if not x["state"] & 1:
                r["fabric"] = {"type": f"FT{int(rr.fabric_of(np.array([x['tp']]))[0])}", "t": f"T{tp & 3}", "p": f"P{tp >> 2 & 3}", "junctions": int(x["junctions"]), "four_way": int(x["four_way"]), "dead_ends": int(x["dead_ends"]), "exits": int(x["exits"]), "road_km_per_km2": num(int(x["density"]) / 10), "access_controlled_road": bool(tp >> 5 & 1), "window_at_edge": bool(tp >> 6 & 1)}
            q = {"state": st, "reference_grid_percent": 64, "share_1km": pc("reach1"), "share_3km": pc("reach3"), "share_5km": pc("reach5"), "sectors_3km": [pc(f"s{k}") for k in range(6)] if ok else None, "oneway_penalty_1km": pc("oneway1"), "oneway_penalty_3km": pc("oneway3"), "detour_3km": num((100 + 2 * int(x["detour3"])) / 100) if ok and x["detour3"] < 254 else None}
            s = int(rr.rows(T["side9"], [T["l9"]["cell"][k9]])[0])
            if s >= 0:
                y = {k: v[s] for k, v in T["side9"].items()}; q["sides"] = {"bearing": int(y["bearing"]), "A": {"share_1km": val(y["reach1a"], 255), "share_3km": val(y["reach3a"], 255)}, "B": {"share_1km": val(y["reach1b"], 255), "share_3km": val(y["reach3b"], 255)}, "turnaround_ab_m": val(y["turn_ab"], 65535), "turnaround_ba_m": val(y["turn_ba"], 65535)}
                # the two tables can write one road's bearing from opposite ends (179 and 2 degrees): the point keeps the letter of the sides above
                if axis is not None and abs(axis - int(y["bearing"])) > 90: r["frontage"]["side"]["side"] = "B" if r["frontage"]["side"]["side"] == "A" else "A"
            r["reach"] = q
        return r


if __name__ == "__main__":
    R = Release(sys.argv[1]); src = json.load(open(sys.argv[2], encoding="utf-8"))
    def save(path, points): open(path, "w", encoding="utf-8", newline="\n").write(json.dumps({"schema": "citymeter-road-access-probe-points/1", "release": R.index["release"], "asOf": R.index["asOf"], "points": points}, ensure_ascii=False, indent=1) + "\n")
    save(sys.argv[3], [{**p, "expected": R.answer(p["lat"], p["lon"])} for p in src["points"]])
    if len(sys.argv) > 5:
        rng = np.random.default_rng(7); n = int(sys.argv[4]); pick = np.concatenate([rng.choice(R.T["l10"]["cell"], n // 2), rng.choice(R.T["axis10"]["cell"], n // 4), rng.choice(R.c8["cell"], n - n // 2 - n // 4)]); pts = []
        for i, c in enumerate(pick):
            y, x = cell_to_latlng(int(c)); y, x = round(y + rng.uniform(-4e-4, 4e-4), 6), round(x + rng.uniform(-4e-4, 4e-4), 6); pts.append({"id": f"random-{i}", "lat": y, "lon": x, "expected": R.answer(y, x)})
        save(sys.argv[5], pts)
    print(json.dumps({"named": len(src["points"]), "states": {p["id"]: R.answer(p["lat"], p["lon"])["state"] for p in src["points"]}}, ensure_ascii=False))
