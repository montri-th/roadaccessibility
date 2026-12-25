# -*- coding: utf-8 -*-
"""RA-14: look at the national distributions once, compare candidate limits of axis P, and check frontage types against sources that are not OpenStreetMap.

usage: python3 -I pipeline/14_calibrate.py <data dir> <data folder of the Road dataset> <parameters.json> <receipts/calibration.json>
"""
import sys, os, json, importlib.util

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from h3.api.basic_int import latlng_to_cell
import ra_read as rr
from ra_common import h3_parent, sample_points


def mod(name):
    s = importlib.util.spec_from_file_location("m_" + name[:2], os.path.join(HERE, name)); x = importlib.util.module_from_spec(s); s.loader.exec_module(x); return x


def pct(x, ps=(5, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95)):
    return {f"p{p}": round(float(np.percentile(x, p)), 4) for p in ps} | {"n": int(len(x)), "mean": round(float(np.mean(x)), 4)}


PLANNED = {"p1MinDeadEndShare": 0.5, "p3MaxDeadEndShare": 0.25, "p3MinFourWayShare": 0.1, "p3MinJunctions": 25}      # the limits proposed before the national data: 28.5 junctions per km2 is 25 in a window


def median_by(x, edges, values, keep):
    """Rows of (from, to, cells, median of each value) over the ranges of x."""
    out = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = keep & (x >= lo) & (x < hi)
        if m.sum() >= 50: out.append({"from": lo, "to": hi, "cells": int(m.sum()), **{k: round(float(np.nanmedian(v[m]) if how == "median" else np.nanmean(v[m])), 3) for k, (v, how) in values.items()}})
    return out


if __name__ == "__main__":
    data, road_dir, P, out = sys.argv[1], sys.argv[2], json.load(open(sys.argv[3], encoding="utf-8")), sys.argv[4]
    ix, codes, T = rr.release(data, ("l9", "l10")); a, b = T["l9"], T["l10"]; road = a["state"] & 1 == 0; B = mod("13_fabric.py"); G16 = mod("16_coverage_rollup.py")
    J, F, D = (a[k].astype(np.int64) for k in ("junctions", "four_way", "dead_ends")); ok = road & (J >= 3); t = a["tp"] & 3
    share, four = D / np.maximum(J + D, 1), F / np.maximum(J, 1); bkk = a["province"] == codes.index("BKK")
    def outcome(P):
        _, p = B.levels(J, F, D, t == 3, t == 2, t == 1, P); ft = rr.fabric_of(t | p << 2); return p, ft
    p0, f0 = outcome(P); assert (f0[road] == rr.fabric_of(a["tp"])[road]).all(), "the limits here and in the release differ"
    cand = {"release": {}, "planned": PLANNED, "deadEnd40": {"p1MinDeadEndShare": 0.40}, "deadEnd50": {"p1MinDeadEndShare": 0.50}, "crossroads10": {"p3MinFourWayShare": 0.10}, "junctions25": {"p3MinJunctions": 25}, "junctions5": {"p3MinJunctions": 5}}
    table = {}
    for name, ch in cand.items():
        p, ft = outcome({**P, **ch}); q = lambda m: {f"FT{k}": int((ft[m] == k).sum()) for k in range(1, 9)}
        table[name] = {"changes": ch, "p": {f"P{k}": int((p[road] == k).sum()) for k in range(4)}, "national": q(road), "bangkok": q(road & bkk), "cellsThatDifferFromRelease": int((ft[road] != f0[road]).sum())}
    # what the limits separate: reach inside 1 km and the share of lanes behind one entrance
    lanes = (b["type"] & 7) >= 5; one = (b["type"] >> 3 & 1).astype(float); u, inv = np.unique(h3_parent(b["cell"], 9), return_inverse=True); tot = np.bincount(inv[lanes], minlength=len(u))
    behind = np.bincount(inv[lanes], weights=one[lanes], minlength=len(u)) / np.where(tot > 0, tot, np.nan); i = np.minimum(np.searchsorted(u, a["cell"]), len(u) - 1); behind = np.where(u[i] == a["cell"], behind[i], np.nan)
    use = ok & (a["state"] >> 1 & 7 == 0) & (a["reach1"] != 255); r1 = a["reach1"].astype(float); r3 = a["reach3"].astype(float); vals = {"reach1Median": (r1, "median"), "reach3Median": (r3, "median"), "lanesBehindOneEntranceMean": (behind, "mean")}; edges = [0, .05, .1, .15, .2, .25, .3, .35, .4, .45, .5, .55, .6, .7, 1.01]
    evidence = {"byDeadEndShare": median_by(share, edges, vals, use), "byDeadEndShareBangkok": median_by(share, edges, vals, use & bkk),
                "byJunctionsWhenConnected": median_by(J, [3, 5, 10, 15, 20, 25, 35, 50, 100, 1000], vals, use & (share < 0.25) & (four >= 0.2)), "byCrossroadShareWhenConnected": median_by(four, [0, .05, .1, .15, .2, .3, .5, 1.01], vals, use & (share < 0.25) & (J >= 10))}
    # frontage against road lines drawn by the agencies themselves (not from OpenStreetMap)
    L = G16.agency_lines(road_dir); c10 = np.fromiter((latlng_to_cell(y, x, 10) for y, x in zip(L["lat"].tolist(), L["lon"].tolist())), dtype=np.uint64, count=len(L["lat"])); check = {}
    for i, name in enumerate(G16.AGENCIES):
        cells, n = np.unique(c10[L["ag"] == i], return_counts=True); cells = cells[n >= 4]                            # at least about 80 m of the line inside the cell
        r = rr.rows(b, cells); hit = r >= 0; ty = b["type"][r[hit]] & 7; top = b["top"][r[hit]]
        check[name] = {"cells": int(len(cells)), "withAnyRoadInSource": round(float(hit.mean()), 4), "frontage": {f"F{k}": int((ty == k).sum()) for k in range(1, 8)}, "topClass": {c: int((top == j).sum()) for j, c in enumerate(ix["classes"])},
                       "mainShare": round(float(np.isin(ty, (2, 3)).sum() / len(cells)), 4), "mainOrCollectorShare": round(float(np.isin(ty, (2, 3, 4)).sum() / len(cells)), 4)}
    # Bangkok's own road map names the kind of every road: main road, secondary road, lane
    sec = json.load(open(os.path.join(road_dir, "road.json"), encoding="utf-8"))["sections"]; col = {k: i for i, k in enumerate(sec["fields"])}; bma = json.load(open(os.path.join(road_dir, "lines-bma.json"), encoding="utf-8")); hits = {}
    for r in bma["rows"]:
        rec = sec["rows"][r[0]]; k = rec[col["rt"]] if len(rec) > col["rt"] else None; name = sec["dict"]["rt"][k] if isinstance(k, int) else ""
        if name not in ("สายหลัก", "สายรอง", "ซอย"): continue
        for e in r[1]:
            q = G16.decode(e, bma["meta"]["precision"])
            if len(q) > 1: y, x, _ = sample_points(np.array([z[0] for z in q]), np.array([z[1] for z in q]), np.array([0, len(q)]), 20); hits.setdefault(name, []).extend(latlng_to_cell(u, v, 10) for u, v in zip(y.tolist(), x.tolist()))
    city = {}
    for name, v in sorted(hits.items()):
        cells, n = np.unique(np.array(v, dtype=np.uint64), return_counts=True); cells = cells[n >= 4]; r = rr.rows(b, cells); hit = r >= 0; ty = b["type"][r[hit]] & 7; mask = b["mask"][r[hit]]
        city[name] = {"cells": int(len(cells)), "withAnyRoadInSource": round(float(hit.mean()), 4), "frontage": {f"F{k}": int((ty == k).sum()) for k in range(1, 8)}, "mainShare": round(float(np.isin(ty, (2, 3)).sum() / len(cells)), 4),
                      "mainOrCollectorShare": round(float(np.isin(ty, (2, 3, 4)).sum() / len(cells)), 4), "holdsALaneShare": round(float(((mask & 0b110000) > 0).sum() / len(cells)), 4)}
    doc = {"schema": "roadaccessibility-calibration/1", "release": ix["release"], "asOf": ix["asOf"], "limits": {k: P[k] for k in ("p0MaxJunctions", "p1MinDeadEndShare", "p3MaxDeadEndShare", "p3MinFourWayShare", "p3MinJunctions")},
           "roadCells9": int(road.sum()), "windowsWith3Junctions": int(ok.sum()), "national": {"deadEndShare": pct(share[ok]), "fourWayShare": pct(four[ok]), "junctions": pct(J[ok])},
           "bangkok": {"deadEndShare": pct(share[ok & bkk]), "fourWayShare": pct(four[ok & bkk]), "junctions": pct(J[ok & bkk])}, "candidates": table, "evidence": evidence, "againstAgencyLines": check,
           "againstBangkokRoadMap": {"source": bma["meta"]["sourceId"], "kinds": city, "note": "kind of road as Bangkok names it (main road, secondary road, lane) against the frontage type of the level-10 cells its line crosses; a cell at the mouth of a lane also holds the larger road and takes its type"}}
    with open(out, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(doc, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    print(json.dumps({k: doc[k] for k in ("national", "againstAgencyLines")}, ensure_ascii=False))
