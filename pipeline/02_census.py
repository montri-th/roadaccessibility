# -*- coding: utf-8 -*-
"""RA-02 step 2: count the H3 cells that roads touch, nationwide and per province.

usage: python3 -I pipeline/02_census.py <work_dir with ways.npz and extract_meta.json> <provinces.geojson> <out census.json>

The work starts from the road lines: every way is walked in steps of at most `sampleStepM` metres and each
point is mapped to its resolution-10 cell. Coarser levels are the parents of those cells. No cell of the
country is enumerated to look for roads. The same input always gives the same bytes.
"""
import sys, os, json, hashlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import h3
import h3.api.numpy_int as h3n
from h3.api.basic_int import latlng_to_cell
from ra_common import CLASSES, CODE, h3_parent, sample_points

FINE, LEVELS = 10, (10, 9, 8, 7, 6, 5)
TIERS = {"backbone_c1_c5": ["C1", "C2", "C3", "C4", "C5"], "road_c1_c6": ["C1", "C2", "C3", "C4", "C5", "C6"],
         "any_incl_service_track": CLASSES}
CHUNK_WAYS = 20000


def clean_geom(geom):
    """Drop degenerate rings that simplified boundaries can hold (H3 needs three distinct points per ring)."""
    ok = lambda ring: len({(round(x, 7), round(y, 7)) for x, y in ring}) >= 3
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    out = [[p[0]] + [h for h in p[1:] if ok(h)] for p in polys if p and ok(p[0])]
    return {"type": "MultiPolygon", "coordinates": out}


def touched_cells(w, step_m):
    """Unique resolution-10 cells per road class."""
    per_class = [[] for _ in CLASSES]
    off, cls = w["offsets"], w["cls"]
    for a in range(0, len(cls), CHUNK_WAYS):
        b = min(a + CHUNK_WAYS, len(cls))
        lo, hi = off[a], off[b]
        s_lat, s_lon, s_way = sample_points(w["lat"][lo:hi], w["lon"][lo:hi], off[a:b + 1] - lo, step_m)
        cells = np.fromiter((latlng_to_cell(y, x, FINE) for y, x in zip(s_lat.tolist(), s_lon.tolist())), dtype=np.uint64, count=len(s_lat))
        c_of = cls[a:b][s_way]
        for k in range(len(CLASSES)):
            m = c_of == k
            if m.any():
                per_class[k].append(np.unique(cells[m]))
    return [np.unique(np.concatenate(x)) if x else np.zeros(0, dtype=np.uint64) for x in per_class]


def census(work_dir, boundary_path, step_m=None):
    meta = json.load(open(os.path.join(work_dir, "extract_meta.json"), encoding="utf-8"))
    w = np.load(os.path.join(work_dir, "ways.npz"))
    cm_step = step_m or 20
    fine = touched_cells(w, cm_step)
    union = lambda names: np.unique(np.concatenate([fine[CODE[c]] for c in names])) if names else np.zeros(0, dtype=np.uint64)
    tier_fine = {t: union(names) for t, names in TIERS.items()}
    # province of each resolution-8 cell (centre inside the province polygon)
    gj = json.load(open(boundary_path, encoding="utf-8"))
    codes, p8, p8_code, th_cells = [], [], [], {}
    per_prov_cells = {}
    for i, f in enumerate(sorted(gj["features"], key=lambda f: f["properties"]["code"])):
        code = f["properties"]["code"]; codes.append(code)
        g = clean_geom(f["geometry"])
        c8 = np.asarray(h3n.geo_to_cells(g, 8), dtype=np.uint64)
        p8.append(c8); p8_code.append(np.full(len(c8), i, dtype=np.int32))
        per_prov_cells[code] = {"8": int(len(c8)), "9": int(len(h3n.geo_to_cells(g, 9)))}
    p8 = np.concatenate(p8); p8_code = np.concatenate(p8_code)
    order = np.argsort(p8, kind="stable"); p8, p8_code = p8[order], p8_code[order]
    keep = np.concatenate([[True], p8[1:] != p8[:-1]]) if len(p8) else np.zeros(0, dtype=bool)
    p8, p8_code = p8[keep], p8_code[keep]
    for r in (5, 6, 7):
        th_cells[str(r)] = int(len(np.unique(h3_parent(p8, r))))
    th_cells["8"] = int(len(p8))
    th_cells["9"] = int(sum(v["9"] for v in per_prov_cells.values()))
    th_cells["10_estimated_as_res9_x7"] = th_cells["9"] * 7

    def province_of(cells):
        par = h3_parent(cells, 8)
        idx = np.searchsorted(p8, par)
        idx[idx >= len(p8)] = 0
        return np.where(p8[idx] == par, p8_code[idx], -1) if len(p8) else np.full(len(cells), -1, dtype=np.int32)

    out_cells, by_prov = {}, {c: {"cells": per_prov_cells[c], "touched": {}} for c in codes}
    outside = {}
    for r in LEVELS:
        lvl = {}
        cls_r = [np.unique(h3_parent(x, r)) if r != FINE else x for x in fine]
        lvl["by_class"] = {c: int(len(cls_r[i])) for i, c in enumerate(CLASSES)}
        tier_r = {t: (np.unique(h3_parent(x, r)) if r != FINE else x) for t, x in tier_fine.items()}
        for t, x in tier_r.items():
            lvl[t] = int(len(x))
        lvl["service_or_track_only"] = int(len(np.setdiff1d(tier_r["any_incl_service_track"], tier_r["road_c1_c6"], assume_unique=True)))
        out_cells[str(r)] = lvl
        if r >= 8:
            for t, x in tier_r.items():
                pr = province_of(x)
                cnt = np.bincount(pr[pr >= 0], minlength=len(codes))
                for i, c in enumerate(codes):
                    by_prov[c]["touched"].setdefault(str(r), {})[t] = int(cnt[i])
                outside.setdefault(str(r), {})[t] = int((pr < 0).sum())
    return {
        "schema": "roadaccessibility-census/1",
        "input": meta["input"], "classMapVersion": meta["classMapVersion"], "ways": meta["byClass"], "skipped": meta["skipped"],
        "parameters": {"sampleStepM": cm_step, "fineResolution": FINE, "tiers": TIERS},
        "boundary": {"file": os.path.basename(boundary_path), "sha256": hashlib.sha256(open(boundary_path, "rb").read()).hexdigest(), "provinces": len(codes),
                     "note": "simplified province outlines; a cell belongs to the province that holds the centre of its resolution-8 parent"},
        "cellsInBoundary": th_cells,
        "cellsTouched": out_cells,
        "touchedOutsideBoundary": outside,
        "byProvince": by_prov,
    }


if __name__ == "__main__":
    work_dir, boundary, out = sys.argv[1], sys.argv[2], sys.argv[3]
    cm = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "class_map.json"), encoding="utf-8"))
    res = census(work_dir, boundary, cm["sampleStepM"])
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    t = res["cellsTouched"]
    print(json.dumps({r: {k: v for k, v in t[r].items() if k != "by_class"} for r in t}, ensure_ascii=False))
