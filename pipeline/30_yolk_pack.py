# -*- coding: utf-8 -*-
"""RA-30: the import pack for Yolk — at most 1,000 small files for the whole country, so one point needs one file.

usage: python3 -I pipeline/30_yolk_pack.py <data dir> <out dir> <receipts/yolk-pack.json>
A file holds one level-4 cell of the country. A level-4 cell with a lot of road would make a large file, so it is written as its level-5 cells instead;
`split` in manifest.json lists those cells. Each file holds the level-10 rows of its area and the level-9 and level-8 rows of the same area plus one ring
around it, because a point near an edge can fall in a level-9 or level-8 cell of the neighbour. Values are copied from the release without change.
Format of the files: RAC1 (docs/data-contract.md).
"""
import sys, os, json, gzip, hashlib, zlib
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from h3.api.basic_int import grid_disk
import ra_read as rr
from ra_common import h3_parent
from ra_pack import AXIS10, INDEX8, L10, L9, SIDE9, child_from_pos, encode, read_gz

SCHEMA, WIDE, NARROW = "citymeter-road-access-yolk-pack/2", 4, 5
MAX_FILES, MAX_BYTES = 1000, 300_000   # what the importing system accepts: files in the pack, bytes of one compressed file
SPLIT_BYTES = 850_000                  # a level-4 area is split when its uncompressed file is larger: this size is the same on every machine, the compressed one is not
cell = [("cell", "uint64")]
LAYOUT = {"l9": cell + L9[1:], "l10": cell + L10[1:], "side9": SIDE9, "axis10": AXIS10, "cells8": cell + INDEX8[1:]}


def area_of(cells, split):
    """The area whose file holds each cell: its level-4 cell, or its level-5 cell where the level-4 cell is split."""
    wide = h3_parent(cells, WIDE); return np.where(np.isin(wide, split), h3_parent(cells, NARROW), wide)


def ring(cells):
    return np.array([grid_disk(int(c), 1) for c in cells], dtype=np.uint64) if len(cells) else np.zeros((0, 7), dtype=np.uint64)


def with_ring(cells, near, split, areas):
    """Pairs (row, area) of every cell in its own area and in the areas its neighbours belong to."""
    own = area_of(cells, split); p = area_of(near.ravel(), split).reshape(near.shape); r, k = np.nonzero(p != own[:, None]); pairs = np.unique(np.stack([r.astype(np.uint64), p[r, k]], axis=1), axis=0)
    pairs = pairs[np.isin(pairs[:, 1], areas)]; return np.concatenate([np.arange(len(cells)), pairs[:, 0].astype(np.int64)]), np.concatenate([own, pairs[:, 1]])


def by_area(rows, to, order_key):
    """Rows of each area, sorted by cell: dict area -> row numbers."""
    o = np.lexsort((order_key[rows], to)); r, t = rows[o], to[o]; at = np.nonzero(np.concatenate([[True], t[1:] != t[:-1]]))[0] if len(t) else np.zeros(0, dtype=np.int64)
    return {int(t[i]): r[i:j] for i, j in zip(at, np.append(at[1:], len(t)))}


def empty_values(T, cells8):
    """How many values are empty, field by field under the names the reader gives them, and why. A reader shows the reason, never a zero."""
    a, b, side = T["l9"], T["l10"], T["side9"]; n9, n10 = len(a["cell"]), len(b["cell"]); track, apart, far = b["top"] == 7, b["type"] >> 7 == 1, b["interchange"] == 254; out = {}
    def put(name, rows, **why): why = {k: int(v.sum()) for k, v in why.items()}; out[name] = {"rows": rows, "empty": sum(why.values()), "why": {k: v for k, v in why.items() if v}}
    for name, col in (("depth_from_main_m", "depth_main"), ("dead_end_depth_m", "exit_depth")): none = b[col] == 65535; put(name, n10, track_only=none & track, main_not_connected=none & ~track & apart, no_open_road=none & ~track & ~apart)
    none = b["interchange"] == 255; put("interchange_km", n10, track_only=none & track, no_open_road=none & ~track, beyond_30_km=far); put("next_junction_m", n10, no_main_road_in_cell=b["junction"] == 255, beyond_5_km=b["junction"] == 254)
    none = b["exit_depth"] == 65535; put("enclave_km", n10, not_single_entrance=~none & (b["type"] >> 3 & 1 == 0), track_only=none & track, no_open_road=none & ~track); put("single_entrance", n10, track_only=none & track, no_open_road=none & ~track)
    none = (b["depth_main"] == 65535) & ~apart; put("main_not_connected", n10, track_only=none & track, no_open_road=none & ~track); put("counted_section", n10, no_main_road_in_cell=b["mask"] & 6 == 0)
    put("fabric", n9, service_or_track_only=a["state"] & 1 == 1); state = a["state"] >> 1 & 7
    def reach(none, rows=n9, **more): return put(name, rows, few_targets=none & np.isin(state, (0, 2)), not_yet=none & (state == 1), not_connected=none & (state == 3), no_start=none & (state == 4), **more)
    for name, col in [(f"share_{k}km", f"reach{k}") for k in (1, 3, 5)] + [(f"oneway_penalty_{k}km", f"oneway{k}") for k in (1, 3)]: reach((state != 0) | (a[col] == 255))
    name = "detour_3km"; reach((state != 0) | (a["detour3"] == 255), above_6_times=(state == 0) & (a["detour3"] == 254))
    sectors = np.stack([a[f"s{k}"] for k in range(6)], axis=1); each = np.repeat(state, 6).reshape(sectors.shape); none = (each != 0) | (sectors == 255)   # six values in each row
    put("sectors_3km", 6 * n9, few_targets_in_sector=none & (each == 0), few_targets=none & (each == 2), not_yet=none & (each == 1), not_connected=none & (each == 3), no_start=none & (each == 4))
    for name, col in (("turnaround_ab_m", "turn_ab"), ("turnaround_ba_m", "turn_ba")): put(name, len(side[col]), beyond_5_km_or_no_way=side[col] == 65535)
    for name, col in (("nearest_road_km", "dist_any"), ("nearest_main_road_km", "dist_main")): put(name, len(cells8[col]), such_a_road_in_the_level_8_cell=cells8[col] == 0)
    return out


def build(data, out):
    index, codes, T = rr.release(data); h, occ = read_gz(os.path.join(data, "occupancy.bin.gz")); par = occ["parents"]["cell"]; c8 = child_from_pos(np.repeat(par, np.diff(np.append(occ["parents"]["start"], len(occ["cells8"]["pos"])))), occ["cells8"]["pos"], 5, 8)
    a, b, side, axis = T["l9"], T["l10"], T["side9"], T["axis10"]; os.makedirs(out, exist_ok=True); near8, near9 = ring(c8), ring(a["cell"]); s_row, x_row = rr.rows(side, a["cell"]), rr.rows(axis, b["cell"]); none = np.zeros(0, dtype=np.int64)
    head = {"schema": SCHEMA, "release": index["release"], "asOf": index["asOf"], "source": index["source"], "license": index["license"]}

    def files_of(split, only=None):
        areas = np.unique(area_of(par, split)); r8, r9 = by_area(*with_ring(c8, near8, split, areas), c8), by_area(*with_ring(a["cell"], near9, split, areas), a["cell"]); r10 = by_area(np.arange(len(b["cell"])), area_of(b["cell"], split), b["cell"])
        for s in areas.tolist() if only is None else [s for s in areas.tolist() if int(h3_parent(np.array([s], dtype=np.uint64), WIDE)[0]) in only]:
            i8, i9, i10 = r8.get(s, none), r9.get(s, none), r10.get(s, none); k9, k10 = np.nonzero(s_row[i9] >= 0)[0], np.nonzero(x_row[i10] >= 0)[0]
            tables = {"cells8": {"cell": c8[i8], **{k: occ["cells8"][k][i8] for k, _ in INDEX8[1:]}}, "l9": {"cell": a["cell"][i9], **{k: a[k][i9] for k, _ in L9[1:]}}, "l10": {"cell": b["cell"][i10], **{k: b[k][i10] for k, _ in L10[1:]}},
                      "side9": {"row": k9, **{k: side[k][s_row[i9[k9]]] for k, _ in SIDE9[1:]}}, "axis10": {"row": k10, **{k: axis[k][x_row[i10[k10]]] for k, _ in AXIS10[1:]}}}
            yield s, encode({**head, "area": f"{s:x}"}, tables, LAYOUT)

    # an area keeps the same rows whether or not its neighbours are split, so only the areas that turn out too large are made a second time
    raw = dict(files_of(np.zeros(0, dtype=np.uint64))); large = sorted(s for s, x in raw.items() if len(x) > SPLIT_BYTES)
    for s in large: del raw[s]
    raw.update(files_of(np.array(large, dtype=np.uint64), set(large)) if large else {}); files = {}
    for s, x in raw.items():
        z = gzip.compress(x, compresslevel=9, mtime=0); name = f"{s:x}.bin.gz"; files[name] = (len(z), len(x), hashlib.sha256(z).hexdigest(), hashlib.sha256(x).hexdigest())
        with open(os.path.join(out, name), "wb") as f: f.write(z)
    assert len(files) <= MAX_FILES, (len(files), "files"); assert max(v[0] for v in files.values()) <= MAX_BYTES, max(v[0] for v in files.values())
    lines = "".join(f"{v[2]}  {k}\n" for k, v in sorted(files.items())); size, full = np.array([v[0] for v in files.values()]), np.array([v[1] for v in files.values()])
    with open(os.path.join(out, "SHA256SUMS"), "w", newline="\n") as f: f.write(lines)
    report = {**head, "areaResolutions": [WIDE, NARROW], "splitAreas": len(large), "files": len(files), "bytes": int(size.sum()), "largestBytes": int(size.max()), "largestUncompressedBytes": int(full.max()), "medianBytes": int(np.median(size)),
              "rows": {"l10": int(len(b["cell"])), "l9": int(len(a["cell"])), "cells8": int(len(c8))}, "sha256sums": hashlib.sha256(lines.encode()).hexdigest(), "compressedWith": "zlib " + zlib.ZLIB_RUNTIME_VERSION,
              "contentSha256": hashlib.sha256("".join(f"{v[3]}  {k}\n" for k, v in sorted(files.items())).encode()).hexdigest(), "contentNote": "over the uncompressed files: equal on every machine, while the compressed bytes depend on the zlib version", "emptyValues": empty_values(T, occ["cells8"])}
    manifest = {**report, "name": "CityMETER Road Accessibility: import pack for Yolk", "createdOn": datetime.now(timezone(timedelta(hours=7))).date().isoformat(), "nextRound": None, "nextRoundWhy": "not_scheduled", "evidence": "modelled", "attributionUrl": index["attributionUrl"], "input": index["input"], "split": [f"{s:x}" for s in large], "sha256": {k: v[2] for k, v in sorted(files.items())}}
    with open(os.path.join(out, "manifest.json"), "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(manifest, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    return report


if __name__ == "__main__":
    r = build(sys.argv[1], sys.argv[2])
    with open(sys.argv[3], "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(r, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    print(json.dumps(r, ensure_ascii=False))
