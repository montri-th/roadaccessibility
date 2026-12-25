# -*- coding: utf-8 -*-
"""RA-31: do real branches stand on the kinds of road the frontage types describe? Branch points of the sibling CityMETER demos against the roads around them.

usage: python3 -I pipeline/31_backtest.py <data dir> <folder with clones of grocery, carservice and bank> <receipts/backtest.json>
For every branch the comparison is the road cells of its own level-7 cell (about 6 square kilometres in Thailand): what the branch would stand on if it had
been placed on a random road cell nearby. A difference says where brands choose to be, not that such a road makes a shop succeed.
"""
import sys, os, json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from h3.api.basic_int import grid_disk, latlng_to_cell
import ra_read as rr
from ra_common import h3_parent


def groups(root):
    g = json.load(open(os.path.join(root, "grocery/data/grocery.json"), encoding="utf-8")); f = {k: i for i, k in enumerate(g["fields"])}; brand = [b["id"] for b in g["brands"]]; kind = {i: v[2] for i, v in enumerate(g["venues"])}
    val = lambda r, k: r[f[k]] if len(r) > f[k] else None
    host = lambda r: kind.get(val(r, "venue")) if isinstance(val(r, "venue"), int) and val(r, "venue") >= 0 else None
    pick = lambda name, ok: [(val(r, "lat"), val(r, "lon")) for r in g["rows"] if brand[val(r, "brand")] == name and ok(host(r))]
    c = json.load(open(os.path.join(root, "carservice/data/shops.json"), encoding="utf-8")); b = json.load(open(os.path.join(root, "bank/data/shops.json"), encoding="utf-8"))
    own = lambda rows, names: [(r["latitude"], r["longitude"]) for r in rows if r["latitude"] and r["longitude"] and (names is None or any(r["brand"].startswith(n) for n in names)) and not r.get("venue") and not r.get("mallId")]
    return {"convenience_in_fuel_station": ("7-Eleven ในสถานีบริการน้ำมัน", pick("SEVEN_ELEVEN", lambda h: h == "fuel_station_or_operator_host")), "convenience_standalone": ("7-Eleven ที่ไม่ได้ระบุว่าอยู่ในอาคารหรือสถานี", pick("SEVEN_ELEVEN", lambda h: h is None)),
            "village_shop": ("ถูกดี มีมาตรฐาน", pick("TOOGDEE", lambda h: h is None)), "cj_more": ("CJ MORE", pick("CJ_MORE", lambda h: h is None)),
            "quick_car_service": ("B-Quik, COCKPIT, TYREPLUS และ AUTOBACS นอกศูนย์การค้า", own(c["rows"], ("B-Quik", "COCKPIT", "TYREPLUS", "AUTOBACS"))), "bank_branch": ("สาขาธนาคารนอกศูนย์การค้า", own(b["rows"], None))}, {"grocery": g["meta"]["asOf"], "carservice": c["meta"]["asOf"], "bank": b["meta"].get("asOf")}


if __name__ == "__main__":
    data, root, out = sys.argv[1], sys.argv[2], sys.argv[3]; ix, codes, T = rr.release(data, ("l9", "l10")); a, b = T["l9"], T["l10"]; G, dates = groups(root)
    ty = (b["type"] & 7).astype(np.int64); single = (b["type"] >> 3 & 1).astype(np.int64); par = h3_parent(b["cell"], 7); u, inv = np.unique(par, return_inverse=True)
    n7 = np.bincount(inv); share = np.bincount(inv * 8 + ty, minlength=len(u) * 8).reshape(-1, 8) / n7[:, None]; sing = np.bincount(inv, weights=single) / n7
    r9 = a["state"] & 1 == 0; ft = rr.fabric_of(a["tp"]).astype(np.int64); u9, i9 = np.unique(h3_parent(a["cell"], 7), return_inverse=True); fshare = np.bincount(i9[r9] * 9 + ft[r9], minlength=len(u9) * 9).reshape(-1, 9); fshare = fshare / np.maximum(fshare.sum(axis=1, keepdims=True), 1)
    res = {}
    for key, (label, pts) in G.items():
        p = np.array(pts, dtype=np.float64); c10 = np.array([latlng_to_cell(y, x, 10) for y, x in p], dtype=np.uint64); r = rr.rows(b, c10); hit = r >= 0
        near = np.zeros(len(p), bool)
        for ring in np.array([grid_disk(int(c), 1) for c in c10], dtype=np.uint64).T:
            q = rr.rows(b, ring); near |= (q >= 0) & np.isin(ty[np.maximum(q, 0)], (2, 3))
        w = np.searchsorted(u, h3_parent(c10, 7)); ok = hit & (w < len(u)); ok[ok] &= u[w[ok]] == h3_parent(c10[ok], 7); seen = np.bincount(ty[r[ok]], minlength=8) / ok.sum(); exp = share[w[ok]].mean(axis=0)
        k9 = rr.rows(a, h3_parent(c10, 9)); m = k9 >= 0; m &= r9[np.maximum(k9, 0)]; w9 = np.searchsorted(u9, h3_parent(c10[m], 7)); fs = np.bincount(ft[k9[m]], minlength=9) / m.sum(); fe = fshare[w9].mean(axis=0); d = b["depth_main"][r[ok]]; d = d[d != 65535]
        res[key] = {"label": label, "branches": int(len(p)), "onRoadCell": int(ok.sum()), "frontage": {f"F{j}": {"branches": round(float(seen[j]), 4), "roadsNearby": round(float(exp[j]), 4), "ratio": round(float(seen[j] / exp[j]), 2) if exp[j] > 0.002 else None} for j in range(1, 8)},
                    "mainRoad": {"branches": round(float(seen[2] + seen[3]), 4), "roadsNearby": round(float(exp[2] + exp[3]), 4), "ratio": round(float((seen[2] + seen[3]) / (exp[2] + exp[3])), 2), "inOrNextCell": round(float(near.mean()), 4)},
                    "singleEntrance": {"branches": round(float(single[r[ok]].mean()), 4), "roadsNearby": round(float(sing[w[ok]].mean()), 4)}, "depthFromMainM": {f"p{q}": int(np.percentile(d, q)) for q in (25, 50, 75, 90)},
                    "fabric": {f"FT{j}": {"branches": round(float(fs[j]), 4), "roadsNearby": round(float(fe[j]), 4), "ratio": round(float(fs[j] / fe[j]), 2) if fe[j] > 0.002 else None} for j in range(1, 9)}}
    doc = {"schema": "roadaccessibility-backtest/1", "release": ix["release"], "asOf": ix["asOf"], "branchDates": dates, "comparison": "road cells of level 10 inside the same level-7 cell as the branch", "boundary": "whole country, branches whose level-10 cell holds a road", "groups": res,
           "limits": "branch points come from store locators and maps, some are only as exact as a 10 m grid; the comparison shows where brands stand, not that a kind of road makes a shop sell more"}
    with open(out, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(doc, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    for k, v in res.items(): print(k, v["branches"], v["onRoadCell"], v["mainRoad"], v["singleEntrance"], v["depthFromMainM"])
