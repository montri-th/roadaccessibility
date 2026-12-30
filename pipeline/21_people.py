# -*- coding: utf-8 -*-
"""RA-51: how many registered people live in each cell, from the people grid of the Resident demo.

usage: python3 -I pipeline/21_people.py <folder with the RSC1 files of Resident> <work_dir>

Resident shares the registered people of every subdistrict over its homes and stores them by squares of 3 arc-seconds (about
90 m). A square goes to the cell that holds its middle, so the sum does not change. These are people in the civil register by
home: not customers, not workers, not visitors. Writes work_dir/people.npz (level 9 and level 10, in tenths of a person).
"""
import sys, os, json, glob

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from h3.api.basic_int import latlng_to_cell
from ra_common import h3_parent

LON0, LAT0, STEP, COLS = 97, 21, 1 / 1200, 10800


def varints(b):
    """Unsigned LEB128 numbers, all of a block at once."""
    b = np.frombuffer(b, dtype=np.uint8)
    if len(b) == 0: return np.zeros(0, dtype=np.int64)
    end = b < 128; first = np.concatenate([[0], np.nonzero(end)[0][:-1] + 1]); at = np.arange(len(b)) - first[np.cumsum(end) - end]
    return np.add.reduceat((b & 127).astype(np.uint64) << (7 * at).astype(np.uint64), first).astype(np.int64)


def squares(path):
    """Square and tenths of a person of one province; the total of every subdistrict is checked against its head."""
    raw = open(path, "rb").read(); assert raw[:4] == b"RSC1", path; at = 4
    def number():
        nonlocal at
        v = k = 0
        while True:
            c = raw[at]; at += 1; v |= (c & 127) << k; k += 7
            if c < 128: return v
    heads = [(number(), number(), number(), number()) for _ in range(number())]; out = []
    for code, total, n, length in heads:
        v = varints(raw[at:at + length]); at += length; assert len(v) == 2 * n and v[1::2].sum() == total, (path, code); out.append((np.cumsum(v[0::2]), v[1::2]))
    assert at == len(raw), path
    return tuple(np.concatenate(x) if out else np.zeros(0, np.int64) for x in zip(*out)) if out else (np.zeros(0, np.int64),) * 2


def people(folder):
    files = [p for p in sorted(glob.glob(os.path.join(folder, "*.bin"))) if os.path.basename(p) != "TH.bin"]; parts = [squares(p) for p in files]
    sq, t = (np.concatenate(x) for x in zip(*parts)); lat, lon = LAT0 - (sq // COLS + 0.5) * STEP, LON0 + (sq % COLS + 0.5) * STEP
    c10 = np.fromiter((latlng_to_cell(a, b, 10) for a, b in zip(lat.tolist(), lon.tolist())), dtype=np.uint64, count=len(sq)); out = {}
    for level, c in ((10, c10), (9, h3_parent(c10, 9))):
        u, i = np.unique(c, return_inverse=True); out[f"cell{level}"], out[f"tenths{level}"] = u, np.bincount(i, weights=t, minlength=len(u)).astype(np.int64)
    assert out["tenths9"].sum() == out["tenths10"].sum() == t.sum()
    return out, len(files), len(sq)


if __name__ == "__main__":
    p, files, n = people(sys.argv[1]); np.savez(os.path.join(sys.argv[2], "people.npz"), **p)
    print(json.dumps({"files": files, "squares": n, "people": int(p["tenths9"].sum()) / 10, "cells9": len(p["cell9"]), "cells10": len(p["cell10"])}))
