# -*- coding: utf-8 -*-
"""RA-17: pack a release — one file per province, the country index, the overview, the links — with a manifest and hard limits.

usage: python3 -I pipeline/17_pack.py <work_dir> <parameters.json> <data dir with areas/> <receipts/release.json> <release number>
Stops when a file is over 25 MiB, when there are too many files, when a table does not read back equal to what was written,
or when the totals of the packs differ from the totals they were made from.
"""
import sys, os, json, gzip, hashlib, zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from h3.api.basic_int import cell_to_latlng
from ra_common import CLASSES, CODE, h3_parent
from ra_pack import CELL_TABLES, INDEX_TABLES, LINK_TABLES, OVERVIEW_TABLES, FABRIC, child_pos, decode, encode, write_gz

MAX_BYTES, MAX_FILES = 25 * 1024 * 1024, 100
MEASURED, NOT_YET, FEW, NOT_CONNECTED, NO_START = 0, 1, 2, 3, 4


def scaled(x, unit, top, cap=254, none=255):
    """x / unit as uint8: `cap` for values beyond `top` (or infinite), `none` where there is no value."""
    x = np.asarray(x, dtype=np.float64); ok = ~np.isnan(x); v = np.where(ok & np.isfinite(x), x, 0)
    return np.where(~ok, none, np.where(np.isfinite(x) & (x <= top), np.minimum(np.floor(v / unit + 0.5), cap), cap)).astype(np.uint8)


def level9(l9, r, agency, P):
    """Rows of the level-9 table in the order of l9['cell'], and the side rows."""
    n = len(l9["cell"]); i = np.searchsorted(l9["cell"], r["cell"]); assert (l9["cell"][i] == r["cell"]).all(); least = P["reachMinTargets"]
    def put(x, none=255):
        out = np.full((n,) + x.shape[1:], none, dtype=np.int64); out[i] = x; return out
    status = np.full(n, NO_START); three = r["reach3"].astype(np.int64); status[i] = np.where(r["targets3"] < least, FEW, np.where(three == 0, NOT_CONNECTED, MEASURED))
    ag = np.isin(l9["cell"], agency) if agency is not None else np.zeros(n, bool)
    tp = l9["t"].astype(np.int64) | l9["p"].astype(np.int64) << 2 | l9["flag_junction"].astype(np.int64) << 4 | l9["flag_c1"].astype(np.int64) << 5 | l9["edge"].astype(np.int64) << 6 | ag.astype(np.int64) << 7
    sec = put(r["sector"]); t = {"tp": tp, "state": (~l9["road"]).astype(np.int64) | status << 1, "junctions": l9["win_junctions"], "four_way": l9["win_four_way"], "dead_ends": l9["win_dead_ends"],
        "exits": np.minimum(l9["win_exits"], 255), "density": np.minimum(np.floor(l9["win_density"] * 10 + 0.5), 65534).astype(np.int64),
        **{k: put(r[k]) for k in ("reach1", "reach3", "reach5", "oneway1", "oneway3", "detour3")}, **{f"s{k}": sec[:, k] for k in range(6)}}
    side = {"at": i[r["side_job"]], "bearing": r["side_bearing"], "reach1a": r["side_reach1a"], "reach1b": r["side_reach1b"], "reach3a": r["side_reach3a"], "reach3b": r["side_reach3b"], "turn_ab": r["turn_ab"], "turn_ba": r["turn_ba"]}
    return t, side


def level10(l10, link_cells, P):
    counted = np.isin(l10["cell"], link_cells) & ((l10["mask"] & 0b110) > 0) if link_cells is not None else np.zeros(len(l10["cell"]), bool)
    b = lambda x, k: x.astype(np.int64) << k
    return {"type": l10["type"].astype(np.int64) | b(l10["single"], 3) | b(l10["divided"], 4) | b(l10["opposite"], 5) | b(counted, 6) | b(l10["not_connected"], 7), "mask": l10["mask"], "top": l10["top"],
            "depth_main": l10["depth_main"], "exit_depth": l10["exit_depth"], "enclave": np.where(l10["single"], np.maximum(np.ceil(l10["enclave_m"] / 50), 1), 0).astype(np.int64),
            "junction": scaled(l10["junction_m"], 20, 5070), "interchange": scaled(l10["ramp_m"], 200, P["interchangeCapKm"] * 1000)}


def by_parent(cells, res):
    """Parent cells (sorted) and the first row of each, for sorted child cells."""
    p = h3_parent(cells, res); first = np.nonzero(np.concatenate([[True], p[1:] != p[:-1]]))[0] if len(p) else np.zeros(0, dtype=np.int64); return p[first], first


def province_tables(k9, k10, c9, c10, t9, t10, side, axis):
    """Tables of one province from the rows k9, k10 (ascending cells)."""
    a, b = c9[k9], c10[k10]; pa, _ = by_parent(a, 7); pb, _ = by_parent(b, 7); par = np.union1d(pa, pb).astype(np.uint64)
    qa, qb = h3_parent(a, 7), h3_parent(b, 7)
    T = {"parents": {"cell": par, "start9": np.searchsorted(qa, par), "start10": np.searchsorted(qb, par)},
         "l9": {"pos": child_pos(a, 9, 7), **{k: v[k9] for k, v in t9.items()}}, "l10": {"pos": child_pos(b, 10, 7), **{k: v[k10] for k, v in t10.items()}}}
    def rows(at, chosen):                                                          # rows of a side table whose cell is in this province, with their new row number
        w = np.searchsorted(chosen, at); w = np.minimum(w, max(len(chosen) - 1, 0)); ok = chosen[w] == at if len(chosen) else np.zeros(len(at), bool); return np.nonzero(ok)[0], w[ok]
    m, new = rows(side["at"], k9); o = np.argsort(new, kind="stable"); T["side9"] = {"row": new[o], **{k: v[m][o] for k, v in side.items() if k != "at"}}
    m, new = rows(axis["at"], k10); o = np.argsort(new, kind="stable"); T["axis10"] = {"row": new[o], "bearing": axis["bearing"][m][o], "offset": axis["offset"][m][o]}
    return T


def store(path, meta, tables, layout):
    raw = encode(meta, tables, layout); write_gz(path, raw); head, back = decode(gzip.decompress(open(path, "rb").read()))
    for name, cols in layout.items():
        for c, _ in cols: assert (back[name][c].astype(np.uint64) == np.asarray(tables[name][c]).astype(back[name][c].dtype).astype(np.uint64)).all(), (path, name, c)
    return head


def pack(work, P, data, release):
    load = lambda f: (lambda z: {k: z[k] for k in z.files})(np.load(os.path.join(work, f))); maybe = lambda f: load(f) if os.path.exists(os.path.join(work, f)) else None
    l9, l10, r, ix, ag, lk = load("l9.npz"), load("l10.npz"), load("reach.npz"), load("index.npz"), maybe("agency.npz"), maybe("links.npz")
    meta = json.load(open(os.path.join(work, "extract_meta.json"), encoding="utf-8")); as_of = meta["input"].get("osmReplicationTimestamp"); base = {"release": release, "asOf": as_of, "source": "© OpenStreetMap contributors", "license": "ODbL-1.0"}
    codes = [str(c) for c in ix["codes"]]; p8, pc = ix["cell"], ix["province"].astype(np.int64)
    def where(cells):
        par = h3_parent(cells, 8); i = np.minimum(np.searchsorted(p8, par), len(p8) - 1); return np.where(p8[i] == par, pc[i], -1)
    t9, side = level9(l9, r, ag["cell"] if ag else None, P); t10 = level10(l10, lk["cell"] if lk else None, P); axis = {"at": l10["axis_row"], "bearing": l10["axis_bearing"], "offset": l10["axis_offset"]}
    w9, w10 = where(l9["cell"]), where(l10["cell"]); os.makedirs(os.path.join(data, "cells"), exist_ok=True); totals = {"cells9": 0, "cells10": 0}; provinces = {}
    for i, code in enumerate(codes):
        k9, k10 = np.nonzero(w9 == i)[0], np.nonzero(w10 == i)[0]; T = province_tables(k9, k10, l9["cell"], l10["cell"], t9, t10, side, axis)
        store(os.path.join(data, "cells", code + ".bin.gz"), {"schema": "roadaccessibility-cells/1", **base, "province": code, "parentRes": 7}, T, CELL_TABLES)
        c = np.array([cell_to_latlng(int(x)) for x in T["parents"]["cell"]]).reshape(-1, 2); provinces[code] = {"cells9": len(k9), "cells10": len(k10), "bounds": [round(float(x), 3) for x in (c[:, 1].min() - 0.03, c[:, 0].min() - 0.03, c[:, 1].max() + 0.03, c[:, 0].max() + 0.03)] if len(c) else None}
        totals["cells9"] += len(k9); totals["cells10"] += len(k10)
    assert totals == {"cells9": int((w9 >= 0).sum()), "cells10": int((w10 >= 0).sum())}
    par, st = by_parent(p8, 5)
    store(os.path.join(data, "occupancy.bin.gz"), {"schema": "roadaccessibility-occupancy/1", **base, "parentRes": 5, "childRes": 8, "provinces": codes, "borderCells": int(ix["border"].sum())},
          {"parents": {"cell": par, "start": st}, "cells8": {"pos": child_pos(p8, 8, 5), **{k: ix[k] for k in ("state", "top", "dist_any", "dist_main", "province")}}}, INDEX_TABLES)
    store(os.path.join(data, "overview.bin.gz"), {"schema": "roadaccessibility-overview/1", **base}, {f"cells{k}": {c: ix[f"o{k}_{c}"] for c in ("cell", "top", "fabric", "share", "density")} for k in (6, 7)}, OVERVIEW_TABLES)
    if lk is not None:
        lp, ls = by_parent(lk["cell"], 7)
        store(os.path.join(data, "road-links.bin.gz"), {"schema": "roadaccessibility-road-links/1", "release": release, "parentRes": 7, "childRes": 10, "dataset": "road", "sections": [str(x) for x in lk["ids"]]},
              {"parents": {"cell": lp, "start": ls}, "links10": {"pos": child_pos(lk["cell"], 10, 7), "section": lk["section"]}}, LINK_TABLES)
    files = {}
    for root, _, names in os.walk(data):
        for f in names:
            q = os.path.join(root, f); rel = os.path.relpath(q, data).replace(os.sep, "/")
            if rel != "index.json": b = open(q, "rb").read(); files[rel] = {"bytes": len(b), "sha256": hashlib.sha256(b).hexdigest()}
    big = {k: v["bytes"] for k, v in files.items() if v["bytes"] > MAX_BYTES}; assert not big, ("file over 25 MiB", big); assert len(files) + 1 <= MAX_FILES, ("too many files", len(files) + 1)
    prov = json.load(open(os.path.join(data, "areas", "provinces.json"), encoding="utf-8")) if os.path.exists(os.path.join(data, "areas", "provinces.json")) else {"national": None}; own = ~ix["border"]
    doc = {"schema": "roadaccessibility-index/1", **base, "attributionUrl": "https://www.openstreetmap.org/copyright", "input": meta["input"], "classMapVersion": meta["classMapVersion"], "parameters": P, "classes": CLASSES, "fabricGrid": FABRIC,
           "country": {"cells8": {"all": int(own.sum()), "road": int((ix["state"][own] == 0).sum()), "service_or_track_only": int((ix["state"][own] == 1).sum()), "no_road_in_source": int((ix["state"][own] == 2).sum())}, "areas": prov["national"]},
           "packed": totals, "provinces": provinces, "files": dict(sorted(files.items()))}
    with open(os.path.join(data, "index.json"), "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    status = {k: int(v) for k, v in zip(("measured", "not_yet", "few_targets", "not_connected", "no_start"), np.bincount(t9["state"][w9 >= 0] >> 1, minlength=5))}
    return {"schema": "roadaccessibility-release/1", "release": release, "input": meta["input"], "files": len(files) + 1, "bytes": int(sum(v["bytes"] for v in files.values())), "largest": max(files.items(), key=lambda kv: kv[1]["bytes"])[0], "largestBytes": max(v["bytes"] for v in files.values()),
            "packed": totals, "contentSha256": hashlib.sha256("".join(f"{hashlib.sha256(gzip.decompress(open(os.path.join(data, k), 'rb').read()) if k.endswith('.gz') else open(os.path.join(data, k), 'rb').read()).hexdigest()}  {k}\n" for k in sorted(files)).encode()).hexdigest(),
            "outsideCountry": {"cells9": int((w9 < 0).sum()), "cells10": int((w10 < 0).sum())}, "borderCells8": int(ix["border"].sum()), "reachStatus9": status, "zlib": zlib.ZLIB_RUNTIME_VERSION,
            "indexSha256": hashlib.sha256(open(os.path.join(data, "index.json"), "rb").read()).hexdigest()}


if __name__ == "__main__":
    work, P, data, receipt, release = sys.argv[1], json.load(open(sys.argv[2], encoding="utf-8")), sys.argv[3], sys.argv[4], sys.argv[5]
    r = pack(work, P, data, release)
    with open(receipt, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(r, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    print(json.dumps(r, ensure_ascii=False))
