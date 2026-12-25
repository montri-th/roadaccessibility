# -*- coding: utf-8 -*-
"""Read a packed release (data/) back into national tables: full H3 cell ids next to every column."""
import json, os
import numpy as np
from ra_pack import FABRIC, child_from_pos, read_gz


def release(data_dir, tables=("l9", "l10", "side9", "axis10"), provinces=None):
    """Tables of all provinces joined and sorted by cell. l9 and l10 gain `cell` and `province`; side9 and axis10 gain `cell`."""
    index = json.load(open(os.path.join(data_dir, "index.json"), encoding="utf-8")); codes = sorted(index["provinces"]); out = {t: [] for t in tables}
    for i, code in enumerate(codes):
        if provinces is not None and code not in provinces: continue
        _, T = read_gz(os.path.join(data_dir, "cells", code + ".bin.gz")); full = {}
        for t, start, res in (("l9", "start9", 9), ("l10", "start10", 10)):
            n = len(T[t]["pos"]); full[t] = child_from_pos(np.repeat(T["parents"]["cell"], np.diff(np.append(T["parents"][start], n))), T[t]["pos"], 7, res)
            if t in out: out[t].append({"cell": full[t], "province": np.full(n, i, dtype=np.uint8), **{k: v for k, v in T[t].items() if k != "pos"}})
        for t, base in (("side9", "l9"), ("axis10", "l10")):
            if t in out: out[t].append({"cell": full[base][T[t]["row"]], **{k: v for k, v in T[t].items() if k != "row"}})
    join = {}
    for t, parts in out.items():
        x = {k: np.concatenate([p[k] for p in parts]) for k in parts[0]}; o = np.argsort(x["cell"], kind="stable"); join[t] = {k: v[o] for k, v in x.items()}
    return index, codes, join


def fabric_of(tp):
    return np.array(FABRIC, dtype=np.uint8)[tp & 3, tp >> 2 & 3]


def rows(table, cells):
    """Row of each cell in a table of release(), or -1."""
    if len(table["cell"]) == 0: return np.full(len(cells), -1, dtype=np.int64)
    c = np.asarray(cells, dtype=np.uint64); i = np.minimum(np.searchsorted(table["cell"], c), len(table["cell"]) - 1); return np.where(table["cell"][i] == c, i, -1)
