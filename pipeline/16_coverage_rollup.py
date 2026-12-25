# -*- coding: utf-8 -*-
"""RA-16: totals per subdistrict, district, province and country; check of the source against agency road lines; links to counted sections.

usage: python3 -I pipeline/16_coverage_rollup.py <work_dir> <provinces.geojson> <frames_dir> <road_data_dir> <parameters.json> <out_dir> <receipts/coverage.json>
Every level-9 cell of the country belongs to exactly one subdistrict, so subdistricts add up to districts, provinces and the country.
Only the cells' own values are added (counts, lengths); window values and reach shares never are.
Writes out_dir/provinces.json, out_dir/units.json, work_dir/agency.npz and work_dir/links.npz.
"""
import sys, os, json, glob, importlib.util

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import shapely
from scipy.spatial import cKDTree
import h3.api.numpy_int as h3n
from h3.api.basic_int import cell_to_latlng, grid_disk, latlng_to_cell
from ra_common import CLASSES, CODE, EARTH_R_M, h3_parent, sample_points

HERE = os.path.dirname(os.path.abspath(__file__))
AGENCIES = ("doh", "drr", "exat")


def ring_ok(r):
    return len({(round(p[0], 7), round(p[1], 7)) for p in r}) >= 3


def clean(geom):
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    return {"type": "MultiPolygon", "coordinates": [[p[0]] + [h for h in p[1:] if ring_ok(h)] for p in polys if p and ring_ok(p[0])]}


def fill(geom, res):
    return np.asarray(h3n.geo_to_cells(clean(geom), res), dtype=np.uint64)


def country9(boundary_path):
    """Level-9 cells whose centre lies in a province, and that province (the census counts the same cells)."""
    feats = sorted(json.load(open(boundary_path, encoding="utf-8"))["features"], key=lambda f: f["properties"]["code"])
    parts = [fill(f["geometry"], 9) for f in feats]; c = np.concatenate(parts); k = np.repeat(np.arange(len(parts)), [len(p) for p in parts])
    o = np.argsort(c, kind="stable"); c, k = c[o], k[o]; first = np.concatenate([[True], c[1:] != c[:-1]])
    return [f["properties"]["code"] for f in feats], [f["properties"].get("name", "") for f in feats], c[first], k[first]


def subdistricts(cells, prov, codes, frames_dir):
    """Subdistrict of every cell: the one that holds its centre, or the nearest one of the same province where the two outlines differ."""
    ids, of_prov, geoms = [], [], []
    for i, code in enumerate(codes):
        p = os.path.join(frames_dir, code + ".json")
        for f in sorted(json.load(open(p, encoding="utf-8"))["areas"]["features"], key=lambda f: f["properties"]["id"]) if os.path.exists(p) else []:
            ids.append((code, f["properties"]["district"], f["properties"]["id"])); of_prov.append(i); geoms.append(f["geometry"])
    of_prov = np.array(of_prov); own = np.full(len(cells), -1, dtype=np.int64); parts = [fill(g, 9) for g in geoms]
    c = np.concatenate(parts); s = np.repeat(np.arange(len(parts)), [len(p) for p in parts]); r = np.minimum(np.searchsorted(cells, c), len(cells) - 1)
    ok = (cells[r] == c) & (of_prov[s] == prov[r]); own[r[ok][::-1]] = s[ok][::-1]; missing = np.nonzero(own < 0)[0]
    if len(missing):
        shape = shapely.make_valid(shapely.from_geojson([json.dumps(clean(g)) for g in geoms])); pt = np.array([cell_to_latlng(int(x)) for x in cells[missing]])
        for i in np.unique(prov[missing]):
            here = np.nonzero(of_prov == i)[0]; m = missing[prov[missing] == i]
            if len(here):
                q = pt[prov[missing] == i]; own[m] = here[shapely.STRtree(shape[here]).nearest(shapely.points(q[:, 1], q[:, 0]))]
    return ids, own, int(len(missing))


def quartiles(group, value, n):
    """25th, 50th and 75th percentile (nearest rank) and count of integer values per group."""
    o = np.lexsort((value, group)); g, v = group[o], value[o]; cnt = np.bincount(g, minlength=n); st = np.cumsum(cnt) - cnt
    at = lambda p: v[np.minimum(st + np.maximum(np.ceil(cnt * p).astype(np.int64) - 1, 0), max(len(v) - 1, 0))] if len(v) else np.zeros(n, dtype=np.int64)
    return cnt, at(0.25), at(0.5), at(0.75)


def rollup(cells, own, n, l9, l10, reach):
    """Own values per unit: arrays indexed by unit."""
    def at(c):
        i = np.minimum(np.searchsorted(cells, c), len(cells) - 1); ok = cells[i] == c; return np.where(ok, own[i], -1)
    g9 = at(l9["cell"]); m = g9 >= 0; g = g9[m]; road = l9["road"][m]; nc = len(CLASSES)
    total = np.bincount(own, minlength=n); r = np.bincount(g[road], minlength=n); s = np.bincount(g[~road], minlength=n)
    km = np.stack([np.bincount(g, weights=l9["len_m"][m][:, k], minlength=n) / 1000 for k in range(nc)], axis=1)
    fab = np.bincount(g[road] * 9 + l9["fabric"][m][road], minlength=n * 9).reshape(n, 9)[:, 1:]
    g10 = at(h3_parent(l10["cell"], 9)); k = g10 >= 0; fr = np.bincount(g10[k] * 8 + l10["type"][k], minlength=n * 8).reshape(n, 8)[:, 1:]
    gr = at(reach["cell"]); k = (gr >= 0) & (reach["reach3"] != 255); value = reach["reach3"][k].astype(np.int64)
    return {"all": total, "road": r, "service": s, "km": km, "fabric": fab, "frontage": fr, "reach_group": gr[k], "reach_value": value}


def gather(a, group, n):
    """Sum units into larger units."""
    out = {k: np.stack([np.bincount(group, weights=a[k][:, j], minlength=n) for j in range(a[k].shape[1])], axis=1) if a[k].ndim == 2 else np.bincount(group, weights=a[k], minlength=n)
           for k in ("all", "road", "service", "km", "fabric", "frontage")}
    return {**out, "reach_group": group[a["reach_group"]], "reach_value": a["reach_value"]}


def entries(a, n):
    c, q1, q2, q3 = quartiles(a["reach_group"], a["reach_value"], n); i = lambda x: int(round(float(x)))
    return [{"cells9": {"road": i(a["road"][u]), "service_or_track_only": i(a["service"][u]), "no_road_in_source": i(a["all"][u] - a["road"][u] - a["service"][u])},
             "km": {k: round(float(a["km"][u, j]), 1) for j, k in enumerate(CLASSES)}, "fabric": {f"FT{j + 1}": i(a["fabric"][u, j]) for j in range(8)},
             "frontage10": {f"F{j + 1}": i(a["frontage"][u, j]) for j in range(7)},
             "reach3": {"p25": i(q1[u]), "p50": i(q2[u]), "p75": i(q3[u]), "n": i(c[u])} if c[u] else {"p25": None, "p50": None, "p75": None, "n": 0}} for u in range(n)]


def decode(e, precision):
    out, lat, lon, i, f = [], 0, 0, 0, 10.0 ** precision
    while i < len(e):
        for axis in (0, 1):
            shift = val = 0
            while True:
                b = ord(e[i]) - 63; i += 1; val |= (b & 31) << shift; shift += 5
                if b < 32: break
            d = ~(val >> 1) if val & 1 else val >> 1
            if axis == 0: lat += d
            else: lon += d
        out.append((lat / f, lon / f))
    return out


def agency_lines(road_dir):
    """Points every 20 m or less on the agency lines of the Road demo: lat, lon, section row, agency."""
    la, lo, sec, ag = [], [], [], []
    for a, name in enumerate(AGENCIES):
        p = os.path.join(road_dir, f"lines-{name}.json")
        if not os.path.exists(p): continue
        d = json.load(open(p, encoding="utf-8")); lat, lon, off, row = [], [], [0], []
        for r in d["rows"]:
            for e in r[1]:
                q = decode(e, d["meta"]["precision"])
                if len(q) >= 2: lat += [x[0] for x in q]; lon += [x[1] for x in q]; off.append(len(lat)); row.append(r[0])
        if not row: continue
        y, x, w = sample_points(np.array(lat), np.array(lon), np.array(off), 20)
        la.append(y); lo.append(x); sec.append(np.array(row)[w]); ag.append(np.full(len(w), a, dtype=np.int8))
    return {k: np.concatenate(z) for k, z in (("lat", la), ("lon", lo), ("sec", sec), ("ag", ag))} if la else None


def coverage(road_dir, sm, net, match_m):
    """Which agency lines have no road C1–C6 of the source within match_m metres."""
    L = agency_lines(road_dir)
    if L is None: return None
    c10 = np.fromiter((latlng_to_cell(y, x, 10) for y, x in zip(L["lat"].tolist(), L["lon"].tolist())), dtype=np.uint64, count=len(L["lat"]))
    near = np.unique(np.concatenate([np.array(grid_disk(int(c), 1), dtype=np.uint64) for c in np.unique(c10)]))
    k = np.nonzero((net["cls"][sm["edge"]] <= CODE["C6"]) & np.isin(sm["cell"], near))[0]
    xyz = lambda la, lo: np.stack([np.cos(np.radians(la)) * np.cos(np.radians(lo)), np.cos(np.radians(la)) * np.sin(np.radians(lo)), np.sin(np.radians(la))], axis=1) * EARTH_R_M
    d = cKDTree(xyz(sm["lat"][k], sm["lon"][k])).query(xyz(L["lat"], L["lon"]), distance_upper_bound=match_m, workers=-1)[0] if len(k) else np.full(len(c10), np.inf)
    return {**L, "cell10": c10, "found": np.isfinite(d)}


def links(cov, road):
    """For each level-10 cell the counted section with the most points in it (record id of the Road dataset)."""
    s = road["sections"]; f = {k: i for i, k in enumerate(s["fields"])}; val = lambda r, k: r[f[k]] if len(r) > f[k] else None
    counted = np.array([bool(val(r, "aadt")) for r in s["rows"]]); k = np.nonzero(counted[cov["sec"]])[0]
    pairs, n = np.unique(np.stack([cov["cell10"][k], cov["sec"][k].astype(np.uint64)], axis=1), axis=0, return_counts=True); o = np.lexsort((pairs[:, 1], -n, pairs[:, 0])); pairs = pairs[o]
    first = np.concatenate([[True], pairs[1:, 0] != pairs[:-1, 0]]) if len(pairs) else np.zeros(0, bool); used, idx = np.unique(pairs[first, 1].astype(np.int64), return_inverse=True)
    return {"cell": pairs[first, 0], "section": idx.astype(np.int64), "ids": np.array([val(s["rows"][i], "id") for i in used])}


if __name__ == "__main__":
    work, boundary, frames, road_dir, P, out, receipt = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], json.load(open(sys.argv[5], encoding="utf-8")), sys.argv[6], sys.argv[7]
    load = lambda f: (lambda z: {k: z[k] for k in z.files})(np.load(os.path.join(work, f)))
    l9, l10, reach = load("l9.npz"), load("l10.npz"), load("reach.npz"); meta = json.load(open(os.path.join(work, "extract_meta.json"), encoding="utf-8"))
    codes, names, cells, prov = country9(boundary); ids, own, moved = subdistricts(cells, prov, codes, frames)
    sub = rollup(cells, own, len(ids), l9, l10, reach); dk = sorted({(c, d) for c, d, _ in ids}); of_d = {k: i for i, k in enumerate(dk)}
    dist = gather(sub, np.array([of_d[(c, d)] for c, d, _ in ids]), len(dk)); province = gather(sub, np.array([codes.index(c) for c, _, _ in ids]), len(codes)); nation = gather(sub, np.zeros(len(ids), dtype=np.int64), 1)
    head = {"asOf": meta["input"].get("dataUpTo"), "source": "OpenStreetMap contributors, ODbL 1.0", "unitRule": "a level-9 cell belongs to the subdistrict that holds its centre; km are lengths of road lines in OpenStreetMap, each carriageway of a dual carriageway counted"}
    os.makedirs(out, exist_ok=True); put = lambda name, doc: open(os.path.join(out, name), "w", encoding="utf-8", newline="\n").write(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    pe, de, se, ne = entries(province, len(codes)), entries(dist, len(dk)), entries(sub, len(ids)), entries(nation, 1)[0]
    put("provinces.json", {"schema": "roadaccessibility-areas/1", **head, "national": ne, "provinces": [{"code": c, "name": n, **e} for c, n, e in zip(codes, names, pe)]})
    put("units.json", {"schema": "roadaccessibility-areas/1", **head, "districts": {f"{c}/D/{d}": e for (c, d), e in zip(dk, de)}, "subdistricts": {f"{c}/S/{s}": e for (c, _, s), e in zip(ids, se)}})
    r = {"schema": "roadaccessibility-coverage/1", "input": meta["input"], "units": {"provinces": len(codes), "districts": len(dk), "subdistricts": len(ids)}, "cells9": int(len(cells)), "cellsPlacedInNearestSubdistrict": moved,
         "sumsAgree": bool(int(sub["all"].sum()) == len(cells) and np.allclose(province["km"].sum(axis=0), nation["km"][0]) and int(dist["road"].sum()) == int(nation["road"][0]))}
    spec = importlib.util.spec_from_file_location("m_12", os.path.join(HERE, "12_frontage.py")); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F); net, sm = F.load(work)
    cov = coverage(road_dir, sm, net, P["agencyLineMatchM"]) if os.path.isdir(road_dir) else None
    if cov is not None:
        z = np.load(os.path.join(work, "index.npz")); p8, pc = z["cell"], z["province"].astype(np.int64); par = h3_parent(cov["cell10"], 8); i = np.minimum(np.searchsorted(p8, par), len(p8) - 1); pp = np.where(p8[i] == par, pc[i], -1)
        c9 = h3_parent(cov["cell10"], 9); miss, n = np.unique(c9[~cov["found"]], return_counts=True)
        np.savez(os.path.join(work, "agency.npz"), cell=miss[n * 20 >= 100])                                    # at least about 100 m of agency line with no road beside it
        per = {}
        for a, name in enumerate(AGENCIES):
            m = cov["ag"] == a
            if m.any(): per[name] = {"points": int(m.sum()), "withinMatchShare": round(float(cov["found"][m].mean()), 4)}
        r["agencyLines"] = {"matchM": P["agencyLineMatchM"], "byAgency": per, "cells9Flagged": int((n * 20 >= 100).sum()),
                            "byProvince": {codes[j]: round(float(cov["found"][pp == j].mean()), 4) for j in range(len(codes)) if (pp == j).any()}, "note": "share of points every 20 m or less along agency lines that have a road C1–C6 of the source within the match distance; agency lines are simplified by up to 15 m"}
        lk = links(cov, json.load(open(os.path.join(road_dir, "road.json"), encoding="utf-8"))); np.savez(os.path.join(work, "links.npz"), **lk); r["countedSections"] = {"sections": int(len(lk["ids"])), "cells10": int(len(lk["cell"]))}
    with open(receipt, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(r, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    print(json.dumps({k: v for k, v in r.items() if k not in ("input",)} | {"national": ne["cells9"]}, ensure_ascii=False)[:1500])
