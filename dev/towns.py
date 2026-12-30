# -*- coding: utf-8 -*-
"""Temporary, for development only: cut town boxes out of the national way table so that the street patterns can be drawn and looked at one by one."""
import sys, os, json, gzip
import numpy as np

BOXES = {"RET": (103.58, 15.99, 103.74, 16.12), "CMI": (98.90, 18.70, 99.09, 18.87), "NAN": (100.73, 18.74, 100.81, 18.82), "PRE": (100.10, 18.11, 100.18, 18.18), "SGK": (100.53, 7.12, 100.64, 7.25), "HDY": (100.40, 6.95, 100.53, 7.06),
         "NMA": (102.02, 14.91, 102.18, 15.03), "UDN": (102.72, 17.34, 102.86, 17.47), "UBN": (104.78, 15.15, 104.94, 15.31), "LPN": (98.97, 18.54, 99.05, 18.61), "LPG": (99.44, 18.24, 99.56, 18.34), "AYA": (100.50, 14.30, 100.64, 14.41),
         "NST": (99.91, 8.36, 100.03, 8.50), "YLA": (101.23, 6.50, 101.34, 6.59), "NKI": (102.68, 17.83, 102.80, 17.92), "CRI": (99.78, 19.86, 99.89, 19.96), "SNK": (104.09, 17.11, 104.20, 17.21), "KRI": (99.47, 13.97, 99.59, 14.07),
         "HHN": (99.91, 12.52, 99.99, 12.62), "PTY": (100.85, 12.85, 100.97, 13.00), "SRN": (103.44, 14.84, 103.54, 14.93), "MKM": (103.25, 16.14, 103.35, 16.24), "TKP": (98.33, 8.82, 98.40, 8.90), "BTG": (101.04, 5.74, 101.11, 5.81)}


def cut(off, lon, lat, box):
    inside = (lon >= box[0]) & (lon <= box[2]) & (lat >= box[1]) & (lat <= box[3]); c = np.concatenate([[0], np.cumsum(inside)])
    return np.nonzero(c[off[1:]] > c[off[:-1]])[0]


def take(off, rows):
    n = np.diff(off)[rows]; at = np.concatenate([[0], np.cumsum(n)]); return at, np.repeat(off[rows] - at[:-1], n) + np.arange(at[-1])


work, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
w = np.load(os.path.join(work, "ways.npz")); w = {k: w[k] for k in w.files}; c = np.load(os.path.join(work, "context.npz")); name = c["way_name"]; q = lambda x: np.round(x * 1e7).astype(np.int32)
for code, box in BOXES.items():
    r = cut(w["offsets"], w["lon"], w["lat"], box); at, i = take(w["offsets"], r); raw, ref = np.unique(w["ref"][i], return_inverse=True)
    np.savez_compressed(os.path.join(out, code + ".npz"), way_id=w["way_id"][r], cls=w["cls"][r], flags=w["flags"][r], offsets=at, lon=q(w["lon"][i]), lat=q(w["lat"][i]), ref=ref.astype(np.int32), way_name=name[r]); print(code, len(r), "ways", len(i), "points")
with gzip.open(os.path.join(out, "names.json.gz"), "wb") as f: f.write(open(os.path.join(work, "names.json"), "rb").read())
