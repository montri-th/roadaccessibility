# -*- coding: utf-8 -*-
import os, sys, json, gzip
import numpy as np
import h3

HERE = os.path.dirname(os.path.abspath(__file__)); PIPE = os.path.dirname(HERE)
sys.path.insert(0, PIPE)
import ra_pack as rp
import ra_common as rc


def make_tables(seed=5, n10=900):
    """A small made-up release around one level-7 neighbourhood; values are arbitrary but in range."""
    rng = np.random.default_rng(seed)
    centre = h3.latlng_to_cell(13.7563, 100.5018, 7)
    parents = sorted(h3.str_to_int(c) for c in h3.grid_disk(centre, 1))
    t9, t10, p = {c: [] for c, _ in rp.L9}, {c: [] for c, _ in rp.L10}, {"cell": [], "start9": [], "start10": []}
    for q in parents:
        p["cell"].append(q); p["start9"].append(len(t9["pos"])); p["start10"].append(len(t10["pos"]))
        k9 = np.sort(rng.choice(49, 30, replace=False)); k10 = np.sort(rng.choice(343, n10 // 7, replace=False))
        for c, typ in rp.L9:
            v = k9 if c == "pos" else rng.integers(0, 101, 30) if c.startswith(("reach", "s")) and c != "state" else rng.integers(0, 60, 30)
            if c == "tp": v = rng.integers(0, 256, 30)
            if c == "state": v = rng.choice([0, 0, 0, 1, 4], 30)
            t9[c] += v.tolist()
        for c, typ in rp.L10:
            v = k10 if c == "pos" else rng.integers(0, 200, len(k10))
            if c == "type": v = rng.integers(1, 8, len(k10)) | (rng.integers(0, 32, len(k10)) << 3)
            if c == "top": v = rng.integers(0, 8, len(k10))
            if c in ("depth_main", "exit_depth"): v = np.where(rng.random(len(k10)) < 0.1, 65535, rng.integers(0, 4000, len(k10)))
            t10[c] += v.tolist()
    rows9 = np.sort(rng.choice(len(t9["pos"]), 12, replace=False)); rows10 = np.sort(rng.choice(len(t10["pos"]), 25, replace=False))
    side = {c: (rows9 if c == "row" else rng.integers(0, 180 if c == "bearing" else 101, 12)) for c, _ in rp.SIDE9}
    axis = {"row": rows10, "bearing": rng.integers(0, 180, 25), "offset": rng.integers(-150, 151, 25)}
    return {"parents": p, "l9": t9, "l10": t10, "side9": side, "axis10": axis}


META = {"schema": "roadaccessibility-cells/1", "province": "BKK", "release": "TEST-ONLY", "note": "made-up values for tests, not real data"}


def test_round_trip_and_same_bytes():
    t = make_tables(); raw = rp.encode(META, t, rp.CELL_TABLES)
    assert raw == rp.encode(META, make_tables(), rp.CELL_TABLES)
    head, out = rp.decode(raw)
    assert head["province"] == "BKK" and set(out) == set(rp.CELL_TABLES)
    for name, cols in rp.CELL_TABLES.items():
        for c, _ in cols:
            assert (np.asarray(t[name][c]).astype(np.int64 if c != "cell" else np.uint64) == out[name][c].astype(np.int64 if c != "cell" else np.uint64)).all(), (name, c)
    for d in head["tables"].values():
        assert all(col["offset"] % 8 == 0 for col in d["columns"].values())


def test_out_of_range_values_are_refused():
    t = make_tables(); t["l9"]["reach1"][0] = 300
    try:
        rp.encode(META, t, rp.CELL_TABLES)
    except AssertionError as e:
        assert "out of range" in str(e)
    else:
        raise AssertionError("300 was accepted in a uint8 column")


def test_child_positions_match_h3():
    rng = np.random.default_rng(11)
    cells = [h3.latlng_to_cell(float(a), float(b), 10) for a, b in zip(rng.uniform(5.6, 20.4, 300), rng.uniform(97.4, 105.6, 300))]
    ints = np.array([h3.str_to_int(c) for c in cells], dtype=np.uint64)
    for child, parent in ((10, 7), (9, 7), (8, 5)):
        c = rc.h3_parent(ints, child) if child != 10 else ints
        names = [h3.int_to_str(int(x)) for x in c]
        pos = rp.child_pos(c, child, parent)
        assert pos.tolist() == [h3.cell_to_child_pos(n, parent) for n in names]
        assert (rp.child_from_pos(rc.h3_parent(c, parent), pos, parent, child) == c).all()


def test_fabric_table_matches_the_plan():
    plan = json.load(open(os.path.join(PIPE, "..", "docs", "access-plan", "plan.json"), encoding="utf-8"))
    seen = set()
    for r in plan["dataContracts"]["fabricTypes"]:
        for t in r["t_levels"].split(", "):
            for p in r["p_levels"].split(", "):
                assert rp.FABRIC[int(t[1])][int(p[1])] == int(r["fabric_type"][2]); seen.add((t, p))
    assert len(seen) == 16


def test_committed_fixture_is_current():
    raw = gzip.decompress(open(os.path.join(HERE, "fixtures", "cells-sample.bin.gz"), "rb").read())
    assert raw == rp.encode(META, make_tables(), rp.CELL_TABLES)


if __name__ == "__main__":       # python3 -I pipeline/tests/test_pack.py  -> rewrites the fixture
    t = make_tables()
    rp.write_gz(os.path.join(HERE, "fixtures", "cells-sample.bin.gz"), rp.encode(META, t, rp.CELL_TABLES))
    first = {"parents": [h3.int_to_str(int(c)) for c in t["parents"]["cell"]],
             "l10First": [{"cell": h3.int_to_str(int(rp.child_from_pos([t["parents"]["cell"][0]], [t["l10"]["pos"][i]], 7, 10)[0])), **{c: int(t["l10"][c][i]) for c, _ in rp.L10}} for i in range(3)],
             "l9First": [{"cell": h3.int_to_str(int(rp.child_from_pos([t["parents"]["cell"][0]], [t["l9"]["pos"][i]], 7, 9)[0])), **{c: int(t["l9"][c][i]) for c, _ in rp.L9}} for i in range(3)],
             "counts": {k: len(v[rp.CELL_TABLES[k][0][0]]) for k, v in t.items()}}
    json.dump(first, open(os.path.join(HERE, "fixtures", "cells-sample.expected.json"), "w", encoding="utf-8"), indent=1)
