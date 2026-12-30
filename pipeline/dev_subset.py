# -*- coding: utf-8 -*-
"""Temporary, for development only: cut a few boxes out of the national way table so that later steps can be tried on a small machine."""
import sys, os, json
import numpy as np

BOXES = {"BKK": (100.30, 13.50, 100.85, 14.05), "KKN": (102.55, 16.15, 103.15, 16.75), "PKT": (98.20, 7.70, 98.50, 8.25)}


def cut(off, lon, lat, box):
    inside = (lon >= box[0]) & (lon <= box[2]) & (lat >= box[1]) & (lat <= box[3]); c = np.concatenate([[0], np.cumsum(inside)])
    return np.nonzero(c[off[1:]] > c[off[:-1]])[0]


def take(off, rows):
    n = np.diff(off)[rows]; at = np.concatenate([[0], np.cumsum(n)]); return at, np.repeat(off[rows] - at[:-1], n) + np.arange(at[-1])


work, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
w = np.load(os.path.join(work, "ways.npz")); w = {k: w[k] for k in w.files}; c = np.load(os.path.join(work, "context.npz")); c = {k: c[k] for k in c.files}; q = lambda x: np.round(x * 1e7).astype(np.int32)
for name, box in BOXES.items():
    r = cut(w["offsets"], w["lon"], w["lat"], box); at, i = take(w["offsets"], r); raw, ref = np.unique(w["ref"][i], return_inverse=True); ref = ref.astype(np.int32); T = c["turns"]; T = T[np.isin(T[:, 1], raw) & np.isin(T[:, 0], w["way_id"][r]) & np.isin(T[:, 2], w["way_id"][r])]; T = np.column_stack([T[:, 0], np.searchsorted(raw, T[:, 1]), T[:, 2], T[:, 3]])
    s = cut(c["offsets"], c["lon"], c["lat"], box); bt, j = take(c["offsets"], s)
    np.savez_compressed(os.path.join(out, name + ".npz"), way_id=w["way_id"][r], cls=w["cls"][r], flags=w["flags"][r], offsets=at, lon=q(w["lon"][i]), lat=q(w["lat"][i]), ref=ref, way_name=c["way_name"][r], turns=T,
                        b_kind=c["kind"][s], b_name=c["name"][s], b_offsets=bt, b_lon=q(c["lon"][j]), b_lat=q(c["lat"][j]))
    print(name, len(r), "ways", len(i), "points", len(s), "lines", os.path.getsize(os.path.join(out, name + ".npz")), "bytes")
os.system(f"gzip -9 -n -c {os.path.join(work, 'names.json')} > {os.path.join(out, 'names.json.gz')}")
