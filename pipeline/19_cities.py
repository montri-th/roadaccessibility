# -*- coding: utf-8 -*-
"""RA-62: the streets of every city, so that one can be read beside another.

usage: python3 -I pipeline/19_cities.py <work_dir> <folder with index.json and frames/ of the Administrative Area demo>
A city here is a city municipality, a town municipality, the City of Pattaya, Bangkok, or one of Bangkok's districts. A cell belongs to
the city that holds its centre. Everything is added up from the cells' own streets (18_streets.py). Writes work_dir/cities.json.
"""
import sys, os, json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import ra_land

TYPES = {"city": "city", "town": "town", "special": "special"}
PREFIX = ("เทศบาลนคร", "เทศบาลเมือง", "องค์กรปกครองส่วนท้องถิ่นรูปแบบพิเศษ")
CAPITAL = "BKK"
whole = lambda x: np.floor(np.asarray(x, dtype=np.float64) + 0.5).astype(np.int64)


def outlines(folder, english=None):
    """[{id, kind, name, full, en, province, geometry}] of the municipalities, by code."""
    doc = json.load(open(os.path.join(folder, "index.json"), encoding="utf-8")); u, kinds, frames, out = doc["units"], [t["id"] for t in doc["types"]], {}, []
    for i, k in enumerate(u["type"]):
        if u["kind"][i] != "M" or kinds[k] not in TYPES: continue
        code = u["province"][i]
        if code not in frames: frames[code] = {f["properties"]["i"]: f["geometry"] for f in json.load(open(os.path.join(folder, "frames", code + ".json"), encoding="utf-8"))["units"]["features"]}
        full = " ".join(u["name"][i].split()); head = next((p for p in PREFIX if full.startswith(p)), ""); name = full[len(head):].strip()
        ref = f"{code}/M/{u['code'][i]}"; out.append({"id": ref, "en": (english or {}).get(ref, ""), "kind": TYPES[kinds[k]], "name": name.removeprefix("เมือง") if kinds[k] == "special" else name, "full": name if kinds[k] == "special" else head + name, "province": code, "geometry": frames[code][i], "at": u["label"][i], "box": u["bbox"][i]})
    return sorted(out, key=lambda c: c["id"])


def signature(s, rows):
    """What the streets of a set of cells are: length by pattern and by part in hundreds of metres, blocks, the middle round, square corners, bearings."""
    own, two = s["own_m"][rows], s["own_two_m"][rows]; m = own.sum(axis=1) + two; k = np.bincount(s["kind"][rows], weights=m, minlength=7)[1:]; loop = s["loop_m"][rows]; o = np.argsort(loop, kind="stable"); w = np.cumsum(np.where(loop[o] > 0, m[o], 0)); c = s["own_corners"][rows].sum()
    return {"cells": int((s["kind"][rows] > 0).sum()), "streets": {"k": whole(k / 100).tolist(), "p": whole(own.sum(axis=0) / 100).tolist(), "d": int(whole(two.sum() / 100))}, "blocks": int(whole(s["own_blocks"][rows].sum())), "loop": int(loop[o][np.searchsorted(w, w[-1] / 2)]) if len(w) and w[-1] > 0 else 0,
            "square": int(whole(100 * s["own_right"][rows].sum() / c)) if c else None, "rose": whole(s["own_dir"][rows].sum(axis=0) / 100).tolist()}


def cities(s, land, places):
    """land: ra_land.load; places: outlines(). Rows of a cell are looked up by its id."""
    cell, of = ra_land.fill([p["geometry"] for p in places], 9); i = np.minimum(np.searchsorted(s["cell"], cell), len(s["cell"]) - 1); ok = s["cell"][i] == cell; size = np.bincount(of, minlength=len(places)); rows, of = i[ok], of[ok]; out = []
    for k, p in enumerate(places): out.append({**{x: p[x] for x in ("id", "kind", "name", "full", "en", "at", "box")}, "all": int(size[k]), **signature(s, rows[of == k])})
    codes = [str(c) for c in land["codes"]]; j = np.minimum(np.searchsorted(land["c9"], s["cell"]), len(land["c9"]) - 1); unit = np.where(land["c9"][j] == s["cell"], land["u9"][j].astype(np.int64), -1); at = np.array([codes[p] for p in land["unit_province"]]); dist = np.array([str(d) for d in land["unit_district"]])
    known = unit >= 0; mine = np.nonzero(known & (at[np.maximum(unit, 0)] == CAPITAL))[0]
    if len(mine):
        out.append({"id": CAPITAL, "kind": "capital", "name": "", "full": "", "en": "", "all": len(mine), **signature(s, mine)}); d = dist[unit[mine]]
        for x in np.unique(d): out.append({"id": f"{CAPITAL}/D/{x}", "kind": "khet", "name": "", "full": "", "en": "", "all": int((d == x).sum()), **signature(s, mine[d == x])})
    return out


if __name__ == "__main__":
    work = sys.argv[1]; z = np.load(os.path.join(work, "streets.npz")); s = {k: z[k] for k in z.files}; places = outlines(sys.argv[2], json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "city_names_en.json"), encoding="utf-8"))["names"]); r = cities(s, ra_land.load(work), places); json.dump(r, open(os.path.join(work, "cities.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print(json.dumps({"cities": len(r), "byKind": {k: sum(c["kind"] == k for c in r) for k in ("city", "town", "special", "capital", "khet")}, "withoutEnglish": [c["id"] for c in r if c["name"] and not c["en"]], "withoutStreets": [c["id"] for c in r if not sum(c["streets"]["k"])]}, ensure_ascii=False))
