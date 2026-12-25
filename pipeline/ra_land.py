# -*- coding: utf-8 -*-
"""The land the release covers: H3 cells of the country and the subdistrict, district and province each one belongs to.

usage: python3 -I pipeline/ra_land.py <frames dir> <provinces.geojson> <work_dir>
frames dir: one <CODE>.json per province with the outlines of its subdistricts (simplified by about 30 m, as the CityMETER demos draw them).
provinces.geojson only gives the names of the provinces: its own outlines are simplified by 250 m, miss islands such as Ko Tao and include open sea.
A cell belongs to the unit that holds its centre. Writes work_dir/land.npz.
"""
import sys, os, json

import numpy as np
import shapely
import h3.api.numpy_int as h3n


def ring_ok(r):
    return len({(round(p[0], 7), round(p[1], 7)) for p in r}) >= 3


def clean(geom):
    """Drop rings with fewer than three distinct points, which simplified outlines can hold."""
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    return {"type": "MultiPolygon", "coordinates": [[p[0]] + [h for h in p[1:] if ring_ok(h)] for p in polys if p and ring_ok(p[0])]}


def fill(geoms, res):
    """Cells whose centre lies in one of the outlines, sorted, and the outline that holds each one (the first where two overlap)."""
    parts = [np.asarray(h3n.geo_to_cells(clean(g), res), dtype=np.uint64) for g in geoms]; c = np.concatenate(parts); k = np.repeat(np.arange(len(parts)), [len(p) for p in parts])
    o = np.argsort(c, kind="stable"); c, k = c[o], k[o]; first = np.concatenate([[True], c[1:] != c[:-1]]); return c[first], k[first].astype(np.int32)


def land(frames_dir, names):
    """names: {province code: name}. Every array of land.npz as a dict."""
    codes = sorted(names); units, geoms = [], []
    for code in codes:
        for f in sorted(json.load(open(os.path.join(frames_dir, code + ".json"), encoding="utf-8"))["areas"]["features"], key=lambda f: f["properties"]["id"]):
            units.append((code, f["properties"]["district"], f["properties"]["id"])); geoms.append(f["geometry"])
    c8, u8 = fill(geoms, 8); c9, u9 = fill(geoms, 9); wkb = shapely.to_wkb(shapely.make_valid(shapely.from_geojson([json.dumps(clean(g)) for g in geoms])))
    return {"codes": np.array(codes), "names": np.array([names[c] for c in codes]), "unit_province": np.array([codes.index(u[0]) for u in units], dtype=np.int16), "unit_district": np.array([u[1] for u in units]), "unit_id": np.array([u[2] for u in units]),
            "c8": c8, "u8": u8, "c9": c9, "u9": u9, "wkb": np.frombuffer(b"".join(wkb), dtype=np.uint8), "wkb_at": np.concatenate([[0], np.cumsum([len(x) for x in wkb])])}


def load(work):
    z = np.load(os.path.join(work, "land.npz")); return {k: z[k] for k in z.files}


def outlines(L):
    b = L["wkb"].tobytes(); at = L["wkb_at"]; return shapely.from_wkb([b[i:j] for i, j in zip(at[:-1], at[1:])])


def lookup8(L):
    """Province codes, level-8 cells of the country and the province index of each."""
    return [str(c) for c in L["codes"]], L["c8"], L["unit_province"][L["u8"]].astype(np.int16)


if __name__ == "__main__":
    names = {f["properties"]["code"]: f["properties"].get("name", "") for f in json.load(open(sys.argv[2], encoding="utf-8"))["features"]}
    L = land(sys.argv[1], names); os.makedirs(sys.argv[3], exist_ok=True); np.savez(os.path.join(sys.argv[3], "land.npz"), **L)
    print(json.dumps({"provinces": len(L["codes"]), "subdistricts": len(L["unit_id"]), "cells8": len(L["c8"]), "cells9": len(L["c9"])}))
