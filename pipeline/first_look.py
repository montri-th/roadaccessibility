# -*- coding: utf-8 -*-
"""Distributions of every measure, for the country and for a few provinces: the evidence used to check and calibrate a release.

usage: python3 -I pipeline/first_look.py <work_dir> <provinces.geojson> <out.json>
"""
import sys, os, json, importlib.util

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np


def mod(name):
    s = importlib.util.spec_from_file_location("m_" + name[:2], os.path.join(HERE, name)); x = importlib.util.module_from_spec(s); s.loader.exec_module(x); return x


def load(work, name):
    z = np.load(os.path.join(work, name)); return {k: z[k] for k in z.files}


def q(x, none=None):
    x = np.asarray(x, dtype=np.float64); x = x[np.isfinite(x)] if none is None else x[x != none]
    return {"n": int(len(x)), **({f"p{p}": round(float(np.percentile(x, p)), 3) for p in (5, 25, 50, 75, 95)} if len(x) else {}), "mean": round(float(x.mean()), 3) if len(x) else None}


if __name__ == "__main__":
    work, G = sys.argv[1], mod("10_graph.py"); codes, p8, pc = G.province_lookup(sys.argv[2]); a, b, r = load(work, "l9.npz"), load(work, "l10.npz"), load(work, "reach.npz")
    pa, pb, pr = (G.province_of(x["cell"], p8, pc) for x in (a, b, r)); out = {"schema": "roadaccessibility-first-look/1"}
    def block(ka, kb, kr):
        road = ka & a["road"]; j, d = a["win_junctions"], a["win_dead_ends"]; tot = j + d; ok = road & (j >= 3)
        s1 = b["type"][kb]
        return {"cells9": {"all": int(ka.sum()), "road": int(road.sum())}, "fabric": {f"FT{k}": int((a["fabric"][road] == k).sum()) for k in range(1, 9)},
                "t": {f"T{k}": int((a["t"][road] == k).sum()) for k in range(4)}, "p": {f"P{k}": int((a["p"][road] == k).sum()) for k in range(4)},
                "junctionsPerKm2": q(j[ok] / a["win_area"][ok]), "deadEndShare": q(d[ok] / np.maximum(tot[ok], 1)), "fourWayShare": q(a["win_four_way"][ok] / np.maximum(j[ok], 1)),
                "roadKmPerKm2": q(a["win_density"][road]), "exits": q(a["win_exits"][road]), "flagJunction": int((a["flag_junction"] & ka).sum()), "flagC1": int((a["flag_c1"] & ka).sum()),
                "cells10": int(kb.sum()), "frontage": {f"F{k}": int((s1 == k).sum()) for k in range(1, 8)}, "singleEntrance": int(b["single"][kb].sum()), "divided": int(b["divided"][kb].sum()),
                "bothDirections": int(b["opposite"][kb].sum()), "notConnected": int(b["not_connected"][kb].sum()), "depthMainM": q(b["depth_main"][kb], 65535), "exitDepthM": q(b["exit_depth"][kb & b["single"]], 65535),
                "enclaveKm": q(b["enclave_m"][kb & b["single"]] / 1000), "nextJunctionM": q(b["junction_m"][kb]), "interchangeKm": q(b["ramp_m"][kb] / 1000),
                "reach1": q(r["reach1"][kr], 255), "reach3": q(r["reach3"][kr], 255), "reach5": q(r["reach5"][kr], 255), "oneway1": q(r["oneway1"][kr], 255), "oneway3": q(r["oneway3"][kr], 255), "detour3": q(1 + r["detour3"][kr & (r["detour3"] != 255)] / 50)}
    every = lambda p: np.ones(len(p), dtype=bool); out["national"] = block(every(pa), every(pb), every(pr))
    sr = pr[r["side_job"]]; far = lambda x: q(x, 65535)
    out["sides"] = {"cells": int(len(r["side_job"])), "turnAbM": far(r["turn_ab"]), "turnBaM": far(r["turn_ba"]), "beyondLimitShare": round(float(((r["turn_ab"] == 65535) | (r["turn_ba"] == 65535)).mean()), 4) if len(sr) else None}
    out["provinces"] = {c: block(pa == i, pb == i, pr == i) for i, c in enumerate(codes) if c in ("BKK", "NBI", "KKN", "CMI", "MSN", "TAK", "PKT", "SKA")}
    with open(sys.argv[3], "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(out, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    n = out["national"]; print(json.dumps({k: n[k] for k in ("cells9", "fabric", "frontage", "reach1", "reach3", "reach5", "depthMainM")}))
