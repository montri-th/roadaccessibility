# -*- coding: utf-8 -*-
"""The binary container of the roadaccessibility release files ("RAC1") — see docs/data-contract.md.

Layout: b"RAC1" · uint32 header length · JSON header (padded to a multiple of 8) · column blocks, each aligned to 8 bytes.
All numbers are little-endian. Files are stored gzip-compressed with no time stamp, so the same input gives the same bytes.
"""
import gzip, json, struct
import numpy as np

DTYPES = {"uint8": "<u1", "int8": "<i1", "uint16": "<u2", "int16": "<i2", "uint32": "<u4", "uint64": "<u8"}

FABRIC = [  # FABRIC[t][p] -> number of the fabric type FT1..FT8
    [8, 7, 6, 5],   # T0: P0 FT8, P1 FT7, P2 FT6, P3 FT5
    [8, 4, 4, 5],   # T1: P0 FT8, P1 FT4, P2 FT4, P3 FT5
    [1, 2, 3, 3],   # T2: P0 FT1, P1 FT2, P2 FT3, P3 FT3
    [1, 2, 3, 3],   # T3: P0 FT1, P1 FT2, P2 FT3, P3 FT3
]

L9 = [("pos", "uint8"), ("tp", "uint8"), ("state", "uint8"), ("junctions", "uint16"), ("four_way", "uint16"), ("dead_ends", "uint16"), ("exits", "uint8"),
      ("density", "uint16"), ("reach1", "uint8"), ("reach3", "uint8"), ("reach5", "uint8"),
      ("s0", "uint8"), ("s1", "uint8"), ("s2", "uint8"), ("s3", "uint8"), ("s4", "uint8"), ("s5", "uint8"),
      ("oneway1", "uint8"), ("oneway3", "uint8"), ("detour3", "uint8")]
L10 = [("pos", "uint16"), ("type", "uint8"), ("mask", "uint8"), ("top", "uint8"), ("depth_main", "uint16"), ("exit_depth", "uint16"),
       ("enclave", "uint8"), ("junction", "uint8"), ("interchange", "uint8")]
SIDE9 = [("row", "uint32"), ("bearing", "uint8"), ("reach1a", "uint8"), ("reach1b", "uint8"), ("reach3a", "uint8"), ("reach3b", "uint8"),
         ("turn_ab", "uint16"), ("turn_ba", "uint16")]
AXIS10 = [("row", "uint32"), ("bearing", "uint8"), ("offset", "int16")]
PARENTS = [("cell", "uint64"), ("start9", "uint32"), ("start10", "uint32")]
CELL_TABLES = {"parents": PARENTS, "l9": L9, "l10": L10, "side9": SIDE9, "axis10": AXIS10}

INDEX_PARENTS = [("cell", "uint64"), ("start", "uint32")]
INDEX8 = [("pos", "uint16"), ("state", "uint8"), ("top", "uint8"), ("dist_any", "uint8"), ("dist_main", "uint8"), ("province", "uint8")]
INDEX_TABLES = {"parents": INDEX_PARENTS, "cells8": INDEX8}

LINKS10 = [("pos", "uint16"), ("section", "uint16")]
LINK_TABLES = {"parents": INDEX_PARENTS, "links10": LINKS10}

OVER = [("cell", "uint64"), ("top", "uint8"), ("fabric", "uint8"), ("share", "uint8"), ("density", "uint16")]
OVERVIEW_TABLES = {"cells6": OVER, "cells7": OVER}


def encode(meta, tables, layout):
    """meta: dict put in the header. tables: {name: {column: array}}. layout: {name: [(column, type)]}."""
    head = dict(meta); head["tables"] = {}
    blocks, at = [], 0
    for name, cols in layout.items():
        t = tables[name]; n = len(t[cols[0][0]])
        head["tables"][name] = {"n": n, "columns": {}}
        for col, typ in cols:
            a = np.asarray(t[col]); assert len(a) == n, (name, col, len(a), n)
            b = a.astype(DTYPES[typ], casting="unsafe")
            assert n == 0 or (b.astype(np.int64 if typ != "uint64" else np.uint64) == a.astype(np.int64 if typ != "uint64" else np.uint64)).all(), (name, col, "value out of range for", typ)
            raw = b.tobytes(); pad = -len(raw) % 8
            head["tables"][name]["columns"][col] = {"type": typ, "offset": at}
            blocks.append(raw + b"\0" * pad); at += len(raw) + pad
    h = json.dumps(head, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8")
    h += b" " * (-(8 + len(h)) % 8)
    return b"RAC1" + struct.pack("<I", len(h)) + h + b"".join(blocks)


def decode(buf):
    assert buf[:4] == b"RAC1", "not a RAC1 file"
    n = struct.unpack("<I", buf[4:8])[0]
    head = json.loads(buf[8:8 + n].decode("utf-8")); base = 8 + n
    out = {}
    for name, t in head["tables"].items():
        out[name] = {c: np.frombuffer(buf, dtype=DTYPES[d["type"]], count=t["n"], offset=base + d["offset"]) for c, d in t["columns"].items()}
    return head, out


def write_gz(path, raw):
    with open(path, "wb") as f:
        f.write(gzip.compress(raw, compresslevel=9, mtime=0))


def read_gz(path):
    with open(path, "rb") as f:
        return decode(gzip.decompress(f.read()))


def child_pos(cells, child_res, parent_res):
    """Position of each cell among the children of its parent (H3 child position order; no pentagon lies in Thailand)."""
    c = np.asarray(cells, dtype=np.uint64); pos = np.zeros(len(c), dtype=np.int64)
    for r in range(parent_res + 1, child_res + 1):
        pos = pos * 7 + ((c >> np.uint64(3 * (15 - r))) & np.uint64(7)).astype(np.int64)
    return pos


def child_from_pos(parents, pos, parent_res, child_res):
    """Inverse of child_pos."""
    p = np.asarray(parents, dtype=np.uint64); pos = np.asarray(pos, dtype=np.int64)
    c = (p & ~np.uint64(0xF << 52)) | np.uint64(child_res << 52)
    for r in range(child_res, parent_res, -1):
        sh = np.uint64(3 * (15 - r))
        c = (c & ~(np.uint64(7) << sh)) | ((pos % 7).astype(np.uint64) << sh); pos = pos // 7
    return c
