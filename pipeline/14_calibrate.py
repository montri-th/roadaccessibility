# -*- coding: utf-8 -*-
"""RA-14: look at the national distributions once, compare candidate limits of axis P, and check frontage types against sources that are not OpenStreetMap.

usage: python3 -I pipeline/14_calibrate.py <data dir> <data folder of the Road dataset> <parameters.json> <receipts/calibration.json>
"""
import sys, os, json, importlib.util

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from h3.api.basic_int import cell_area, grid_disk, latlng_to_cell
import ra_read as rr
from ra_common import h3_parent


def mod(name):
    s = importlib.util.spec_from_file_location("m_" + name[:2], os.path.join(HERE, name)); x = importlib.util.module_from_spec(s); s.loader.exec_module(x); return x


def pct(x, ps=(5, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95)):
    return {f"p{p}": round(float(np.percentile(x, p)), 4) for p in ps} | {"n": int(len(x)), "mean": round(float(np.mean(x)), 4)}


def window_area(cells, n=4000):
    """Window area in square kilometres from the latitude of the cell: areas change by less than 2% over the country, so a straight line is enough."""
    from h3.api.basic_int import cell_to_latlng
    rng = np.random.default_rng(1); k = rng.choice(len(cells), min(n, len(cells)), replace=False)
    a = np.array([sum(cell_area(int(c), unit="km^2") for c in grid_disk(int(cells[i]), 1)) for i in k]); la = np.array([cell_to_latlng(int(cells[i])) for i in k]); X = np.stack([np.ones(len(k)), la[:, 0], la[:, 1]], axis=1)
    w, *_ = np.linalg.lstsq(X, a, rcond=None); allc = np.array([cell_to_latlng(int(c)) for c in cells]); return w[0] + allc[:, 0] * w[1] + allc[:, 1] * w[2]


if __name__ == "__main__":
    data, road_dir, P, out = sys.argv[1], sys.argv[2], json.load(open(sys.argv[3], encoding="utf-8")), sys.argv[4]
    ix, codes, T = rr.release(data, ("l9", "l10")); a, b = T["l9"], T["l10"]; road = a["state"] & 1 == 0; B = mod("13_fabric.py"); G16 = mod("16_coverage_rollup.py")
    J, F, D = (a[k].astype(np.int64) for k in ("junctions", "four_way", "dead_ends")); area = window_area(a["cell"]); ok = road & (J >= 3); t = a["tp"] & 3
    share, four, dens = D / np.maximum(J + D, 1), F / np.maximum(J, 1), J / area; bkk = a["province"] == codes.index("BKK")
    def outcome(P):
        _, p = B.levels(J, F, D, area, t == 3, t == 2, t == 1, P); ft = rr.fabric_of(t | p << 2); return p, ft
    p0, f0 = outcome(P); assert (f0[road] == rr.fabric_of(a["tp"])[road]).mean() > 0.9995, "the limits here and in the release differ"
    cand = {"release": {}, "deadEnd40": {"p1MinDeadEndShare": 0.4}, "deadEnd45": {"p1MinDeadEndShare": 0.45}, "deadEndMedianSplit": {"p1MinDeadEndShare": round(float(np.percentile(share[ok], 75)), 2), "p3MaxDeadEndShare": round(float(np.percentile(share[ok], 25)), 2)},
            "grid20": {"p3MinJunctionDensity": 20.0}, "grid15": {"p3MinJunctionDensity": 15.0}, "grid20four15": {"p3MinJunctionDensity": 20.0, "p3MinFourWayShare": 0.15}}
    table = {}
    for name, ch in cand.items():
        p, ft = outcome({**P, **ch}); q = lambda m: {f"FT{k}": int((ft[m] == k).sum()) for k in range(1, 9)}
        table[name] = {"changes": ch, "p": {f"P{k}": int((p[road] == k).sum()) for k in range(4)}, "national": q(road), "bangkok": q(road & bkk), "cellsThatChangeType": int((ft[road] != f0[road]).sum())}
    # frontage against road lines drawn by the agencies themselves (not from OpenStreetMap)
    L = G16.agency_lines(road_dir); c10 = np.fromiter((latlng_to_cell(y, x, 10) for y, x in zip(L["lat"].tolist(), L["lon"].tolist())), dtype=np.uint64, count=len(L["lat"])); check = {}
    for i, name in enumerate(G16.AGENCIES):
        cells, n = np.unique(c10[L["ag"] == i], return_counts=True); cells = cells[n >= 4]                            # at least about 80 m of the line inside the cell
        r = rr.rows(b, cells); hit = r >= 0; ty = b["type"][r[hit]] & 7; top = b["top"][r[hit]]
        check[name] = {"cells": int(len(cells)), "withAnyRoadInSource": round(float(hit.mean()), 4), "frontage": {f"F{k}": int((ty == k).sum()) for k in range(1, 8)}, "topClass": {c: int((top == j).sum()) for j, c in enumerate(ix["classes"])},
                       "mainShare": round(float(np.isin(ty, (2, 3)).sum() / len(cells)), 4), "mainOrCollectorShare": round(float(np.isin(ty, (2, 3, 4)).sum() / len(cells)), 4)}
    doc = {"schema": "roadaccessibility-calibration/1", "release": ix["release"], "asOf": ix["asOf"], "limits": {k: P[k] for k in ("p0MaxJunctions", "p1MinDeadEndShare", "p3MaxDeadEndShare", "p3MinFourWayShare", "p3MinJunctionDensity")},
           "roadCells9": int(road.sum()), "windowsWith3Junctions": int(ok.sum()), "national": {"deadEndShare": pct(share[ok]), "fourWayShare": pct(four[ok]), "junctionsPerKm2": pct(dens[ok])},
           "bangkok": {"deadEndShare": pct(share[ok & bkk]), "fourWayShare": pct(four[ok & bkk]), "junctionsPerKm2": pct(dens[ok & bkk])}, "candidates": table, "againstAgencyLines": check}
    with open(out, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(doc, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    print(json.dumps({k: doc[k] for k in ("national", "againstAgencyLines")}, ensure_ascii=False))
