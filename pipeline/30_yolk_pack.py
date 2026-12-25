# -*- coding: utf-8 -*-
"""RA-30: the import pack for Yolk — one small file per level-5 cell of the country, so one point needs one file.

usage: python3 -I pipeline/30_yolk_pack.py <data dir> <out dir> <receipts/yolk-pack.json>
Each file holds the level-10 rows of its level-5 cell and the level-9 and level-8 rows of the same cell plus one ring around it, because a point near an
edge can fall in a level-9 or level-8 cell of the neighbour. Values are copied from the release without change. Format: RAC1 (docs/data-contract.md).
"""
import sys, os, json, gzip, hashlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from h3.api.basic_int import grid_disk
import ra_read as rr
from ra_common import h3_parent
from ra_pack import AXIS10, INDEX8, L10, L9, SIDE9, child_from_pos, encode, read_gz

SCHEMA, PARENT = "citymeter-road-access-yolk-pack/1", 5
cell = [("cell", "uint64")]
LAYOUT = {"l9": cell + L9[1:], "l10": cell + L10[1:], "side9": SIDE9, "axis10": AXIS10, "cells8": cell + INDEX8[1:]}


def with_ring(cells, shard, all_shards):
    """Pairs (row, shard) of every cell in its own shard and in the shards its neighbours belong to."""
    row, to = [np.arange(len(cells))], [shard]
    # only cells next to a different shard need the extra copy: look at the neighbours once
    nb = np.array([[x for x in grid_disk(int(c), 1)] for c in cells], dtype=np.uint64) if len(cells) else np.zeros((0, 7), dtype=np.uint64)
    p = h3_parent(nb.ravel(), PARENT).reshape(nb.shape); r, k = np.nonzero(p != shard[:, None]); pairs = np.unique(np.stack([r.astype(np.uint64), p[r, k]], axis=1), axis=0)
    pairs = pairs[np.isin(pairs[:, 1], all_shards)]; row.append(pairs[:, 0].astype(np.int64)); to.append(pairs[:, 1]); return np.concatenate(row), np.concatenate(to)


def split(rows, to, order_key):
    """Rows of each shard, sorted by cell: dict shard -> row numbers."""
    o = np.lexsort((order_key[rows], to)); r, t = rows[o], to[o]; at = np.nonzero(np.concatenate([[True], t[1:] != t[:-1]]))[0] if len(t) else np.zeros(0, dtype=np.int64)
    return {int(t[i]): r[i:j] for i, j in zip(at, np.append(at[1:], len(t)))}


def build(data, out):
    index, codes, T = rr.release(data); h, occ = read_gz(os.path.join(data, "occupancy.bin.gz")); par = occ["parents"]["cell"]; c8 = child_from_pos(np.repeat(par, np.diff(np.append(occ["parents"]["start"], len(occ["cells8"]["pos"])))), occ["cells8"]["pos"], 5, 8)
    a, b, side, axis = T["l9"], T["l10"], T["side9"], T["axis10"]; shards = np.unique(par); os.makedirs(out, exist_ok=True); files = {}
    r8 = split(*with_ring(c8, h3_parent(c8, PARENT), shards), c8); r9 = split(*with_ring(a["cell"], h3_parent(a["cell"], PARENT), shards), a["cell"]); r10 = split(np.arange(len(b["cell"])), h3_parent(b["cell"], PARENT), b["cell"])
    s_row, x_row = rr.rows(side, a["cell"]), rr.rows(axis, b["cell"]); none = np.zeros(0, dtype=np.int64)
    for s in shards.tolist():
        i8, i9, i10 = r8.get(s, none), r9.get(s, none), r10.get(s, none); k9, k10 = np.nonzero(s_row[i9] >= 0)[0], np.nonzero(x_row[i10] >= 0)[0]
        tables = {"cells8": {"cell": c8[i8], **{k: occ["cells8"][k][i8] for k, _ in INDEX8[1:]}}, "l9": {"cell": a["cell"][i9], **{k: a[k][i9] for k, _ in L9[1:]}}, "l10": {"cell": b["cell"][i10], **{k: b[k][i10] for k, _ in L10[1:]}},
                  "side9": {"row": k9, **{k: side[k][s_row[i9[k9]]] for k, _ in SIDE9[1:]}}, "axis10": {"row": k10, **{k: axis[k][x_row[i10[k10]]] for k, _ in AXIS10[1:]}}}
        raw = encode({"schema": SCHEMA, "release": index["release"], "asOf": index["asOf"], "source": index["source"], "license": index["license"], "shard": f"{s:x}"}, tables, LAYOUT); z = gzip.compress(raw, compresslevel=9, mtime=0)
        with open(os.path.join(out, f"{s:x}.bin.gz"), "wb") as f: f.write(z)
        files[f"{s:x}.bin.gz"] = (len(z), len(raw), hashlib.sha256(z).hexdigest(), hashlib.sha256(raw).hexdigest())
    lines = "".join(f"{v[2]}  {k}\n" for k, v in sorted(files.items())); open(os.path.join(out, "SHA256SUMS"), "w", newline="\n").write(lines); size = np.array([v[0] for v in files.values()]); raw = np.array([v[1] for v in files.values()])
    return {"schema": SCHEMA, "release": index["release"], "asOf": index["asOf"], "shardResolution": PARENT, "files": len(files), "bytes": int(size.sum()), "largestBytes": int(size.max()), "largestUncompressedBytes": int(raw.max()), "medianBytes": int(np.median(size)),
            "rows": {"l10": int(len(b["cell"])), "l9": int(len(a["cell"])), "cells8": int(len(c8))}, "sha256sums": hashlib.sha256(lines.encode()).hexdigest(),
            "contentSha256": hashlib.sha256("".join(f"{v[3]}  {k}\n" for k, v in sorted(files.items())).encode()).hexdigest(), "contentNote": "over the uncompressed files: equal on every machine, while the compressed bytes depend on the zlib version"}


if __name__ == "__main__":
    r = build(sys.argv[1], sys.argv[2])
    with open(sys.argv[3], "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(r, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    print(json.dumps(r))
