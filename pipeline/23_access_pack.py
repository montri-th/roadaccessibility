# -*- coding: utf-8 -*-
"""RA-53, RA-61: how every place is reached, as files the page reads: one per province, a country view and totals by area.

usage: python3 -I pipeline/23_access_pack.py <work_dir> <snapshot.json> <streets.json> <out_dir = data/access> <receipts/access.json> <release>

A province file is three gzip parts one after the other, so the page can answer from the first while the others still arrive:
  0  the streets round every cell with a road (18_streets.py): the pattern, the five shares, the blocks, the round, the ways out
  1  parents, ground (every cell that counts in a circle of the province, with its people) and places (the totals the map shows)
  2  the rest of the totals, the two sides of divided roads, the roads people come in by, where the place is entered (`sx` east and
     `sy` north of the middle of its cell, in steps of 2 m), which cells are reached, and the lines that can lie between two places
areas.json has the totals of the country, the provinces and the cities (19_cities.py), units.json those of districts and subdistricts. The
country view TH.bin has a part of the streets and one of the people. All parts are RAC1 (ra_pack.py). See docs/data-contract.md,
`roadaccessibility-access/1` (the folder), `roadaccessibility-streets/1` and `roadaccessibility-catchment/1` (the parts).
"""
import sys, os, json, gzip, hashlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy.spatial import cKDTree
from h3.api.basic_int import cell_to_latlng, grid_disk, latlng_to_cell
import ra_land
from ra_common import EARTH_R_M, h3_parent, haversine_m
from ra_pack import child_pos, encode

FOLDER, STREETS, SCHEMA, LEAST_PEOPLE, INNER_M, NONE16 = "roadaccessibility-access/1", "roadaccessibility-streets/1", "roadaccessibility-catchment/1", 1000, 3000, 65535
KINDS, SHARES, NO_STREET = ["", "grid", "blocks", "mixed", "deadends", "gated", "few"], ["small", "large", "wide", "stub", "group"], 8      # 8: added to the kind of a cell that has no ordinary road of its own
PART0 = {"parents": [("cell", "uint64"), ("start", "uint32")], "cells": [("pos", "uint8"), ("kind", "uint8")] + [(k, "uint8") for k in (*SHARES, "blocks", "loop", "square", "ways", "length")]}
WIDE = {"parents": [("cell", "uint64"), ("start", "uint32")], "cells": [("pos", "uint8"), ("kind", "uint8"), ("share", "uint8")]}
PART1 = {"parents": [("cell", "uint64"), ("start", "uint32")], "ground": [("pos", "uint8"), ("tenths", "uint16"), ("unit", "uint16"), ("place", "uint8")],
         "places": [("all3", "uint32"), ("in3", "uint32"), ("front", "uint16"), ("cls", "uint8")]}
JOBS = [(k, "uint32") for k in ("in3", "near3", "out3", "all5", "in5", "all1", "in1")] + [("n3", "uint16"), ("dirs", "uint16")] + [(f"road{i}", "uint16") for i in range(4)] + [(f"part{i}", "uint8") for i in range(5)] + [("sx", "int8"), ("sy", "int8")]
PART2 = {"jobs": JOBS, "sides": [("place", "uint32"), ("bearing", "uint8"), ("road", "uint16"), ("own", "uint8")], "bits": [("into", "uint8"), ("out", "uint8")], "lines": [("kind", "uint8"), ("name", "uint16"), ("x0", "uint32"), ("y0", "uint32"), ("start", "uint32")], "steps": [("dx", "int16"), ("dy", "int16")]}
OVER = {"parents": [("cell", "uint64"), ("start", "uint32")], "cells": [("pos", "uint8"), ("in3", "uint32"), ("all3", "uint32"), ("share", "uint8"), ("places", "uint16")]}
half_up = lambda x: np.floor(np.asarray(x, dtype=np.float64) + 0.5).astype(np.int64)


def printed(x):
    """People as the page prints them: three figures, tens below a thousand. The country view needs no more, and packs smaller."""
    x = np.asarray(x, dtype=np.int64); step = 10 ** np.maximum(np.floor(np.log10(np.maximum(x, 1)) + 1e-12).astype(np.int64) - 2, 1); return (x + step // 2) // step * step


def quartiles(group, value, n):
    """25th, 50th and 75th percentile (nearest rank) and the count per group."""
    o = np.lexsort((value, group)); g, v = group[o], value[o]; cnt = np.bincount(g, minlength=n); st = np.cumsum(cnt) - cnt
    at = lambda p: v[np.minimum(st + np.maximum(np.ceil(cnt * p).astype(np.int64) - 1, 0), max(len(v) - 1, 0))] if len(v) else np.zeros(n, dtype=np.int64)
    return cnt, np.stack([at(0.25), at(0.5), at(0.75)], axis=1)


def totals(group, n, all3, in3, near3, out3):
    """Middle values of the places of each area. Only places with LEAST_PEOPLE in their circle count, so that empty land does not speak for an area."""
    known = group >= 0; places = np.bincount(group[known], minlength=n); k = known & (all3 >= LEAST_PEOPLE); g = group[k]; share = lambda a, b: half_up(100 * a / np.maximum(b, 1)); q = lambda v: quartiles(g, v, n)
    m, a = q(half_up(all3[k])); _, i = q(half_up(in3[k])); _, s = q(share(in3[k], all3[k])); _, w = q(share(near3[k], all3[k])); _, o = q(share(out3[k], in3[k]))
    return [{"n": int(places[u]), "m": int(m[u]), **({"all3": a[u].tolist(), "in3": i[u].tolist(), "share": s[u].tolist(), "near": int(w[u][1]), "out": int(o[u][1])} if m[u] else {})} for u in range(n)]


def apart(rows, value, lat, lon, metres, most):
    """The largest places, none nearer to another than `metres`."""
    out = []
    for r in rows[np.lexsort((rows, -value[rows]))].tolist():
        if all(haversine_m(lat[r], lon[r], lat[x], lon[x]) >= metres for x in out): out.append(r)
        if len(out) == most: break
    return out


def pieces(c, most=60):
    """The lines cut into pieces of at most `most` points and 0.3 degrees a step, with the level-6 cells each passes."""
    out = []
    for k, name, a, b in zip(c["kind"].tolist(), c["name"].tolist(), c["offsets"][:-1].tolist(), c["offsets"][1:].tolist()):
        x, y = np.floor(c["lon"][a:b] * 1e5 + 0.5).astype(np.int64), np.floor(c["lat"][a:b] * 1e5 + 0.5).astype(np.int64)
        step = np.maximum(np.abs(np.diff(x)), np.abs(np.diff(y))); m = np.maximum(np.ceil(step / 1000).astype(np.int64), 1)       # about 1.1 km between points
        rep = np.repeat(np.arange(len(m)), m); t = (np.arange(len(rep)) - np.repeat(np.cumsum(m) - m, m)) / m[rep]; px, py = np.append(x[rep] + (x[rep + 1] - x[rep]) * t, x[-1]) / 1e5, np.append(y[rep] + (y[rep + 1] - y[rep]) * t, y[-1]) / 1e5
        at = np.append(rep, len(m)); six = np.array([latlng_to_cell(q, p, 6) for p, q in zip(px.tolist(), py.tolist())], dtype=np.uint64); assert step.size == 0 or step.max() <= 32000
        for s in range(0, len(x) - 1, most - 1):
            e = min(s + most, len(x)); out.append((k, name, x[s:e], y[s:e], np.unique(six[(at >= s) & (at <= e - 1)])))
    return out


def gz(raw): return gzip.compress(raw, compresslevel=9, mtime=0)


def street_part(s, rows, head):
    """Part 0: the cells of a province (rows of the national arrays, ascending). `loop` in steps of 20 m, `length` in steps of 100 m."""
    par, start = np.unique(h3_parent(s["cell"][rows], 7), return_index=True); cap = lambda x: np.minimum(half_up(x), 255); none = ~s["road"][rows] | (s["kind"][rows] == 0)
    return gz(encode({"schema": STREETS, **head, "kinds": KINDS}, {"parents": {"cell": par, "start": start}, "cells": {"pos": child_pos(s["cell"][rows], 9, 7), "kind": s["kind"][rows] + NO_STREET * none, **{k: s[k][rows] for k in SHARES}, "blocks": cap(s["blocks"][rows]),
                     "loop": cap(s["loop_m"][rows] / 20), "square": s["square"][rows], "ways": cap(s["ways"][rows]), "length": cap(s["window_m"][rows] / 100)}}, PART0))


def street_totals(group, n, s):
    """Street length of each area, in hundreds of metres: by the pattern round the cell it lies in (`k`), by what the street itself is (`p`), and of divided roads (`d`)."""
    ok = group >= 0; g = group[ok]; own = s["own_m"][ok]; two = s["own_two_m"][ok]; m = own.sum(axis=1) + two; per = np.bincount(g * 7 + s["kind"][ok], weights=m, minlength=7 * n).reshape(n, 7); part = np.stack([np.bincount(g, weights=own[:, i], minlength=n) for i in range(5)], axis=1); d = np.bincount(g, weights=two, minlength=n)
    return [{"k": half_up(per[i, 1:] / 100).tolist(), "p": half_up(part[i] / 100).tolist(), "d": int(half_up(d[i] / 100))} for i in range(n)]


def street_view(s, home):
    """The country view of the streets: how the towns and villages of every wide cell join up. The pattern most of the street length lies in, among the areas of the
    wide cell with enough streets, and its share of that length; `few` with all of it where a wide cell has no such area. Counted over all of the streets instead,
    the lanes between the villages would name nine of ten wide cells `few`, whatever the villages are."""
    out = {}
    for level in (6, 7):
        cells, g = np.unique(h3_parent(s["cell"][home], level), return_inverse=True); m = s["own_m"][home].sum(axis=1) + s["own_two_m"][home]; per = np.bincount(g * 7 + s["kind"][home], weights=m, minlength=7 * len(cells)).reshape(-1, 7)[:, 1:]; k = per.sum(axis=1) > 0; cells, per = cells[k], per[k]; few = KINDS.index("few"); town = per[:, :few - 1]; held = town.sum(axis=1); some = held > 0
        par, start = np.unique(h3_parent(cells, 5), return_index=True); out[f"parents{level}"] = {"cell": par, "start": start}; out[f"cells{level}"] = {"pos": child_pos(cells, level, 5), "kind": np.where(some, town.argmax(axis=1) + 1, few), "share": np.where(some, half_up(100 * town.max(axis=1) / np.where(some, held, 1)), 100)}
    return out


def digest(b): return hashlib.sha256(b).hexdigest()


def province(code, r, own, unit, unit_names, table, lines, codes_at, release):
    """The two parts of one province. own: rows of the national places; r: national arrays."""
    G, n, ns = r["ground_cell"], len(r["place"]), len(r["side_place"]); mine = r["place"][own]; tree = cKDTree(r["xyz"][mine]); chord = 2 * np.sin(INNER_M / (2 * EARTH_R_M)) * (1 + 1e-9)
    lo, hi = r["xyz"][mine].min(axis=0) - chord, r["xyz"][mine].max(axis=0) + chord; near = np.nonzero(((r["xyz"] >= lo) & (r["xyz"] <= hi)).all(axis=1))[0]
    ground = near[np.isfinite(tree.query(r["xyz"][near], distance_upper_bound=chord, workers=-1)[0])]; ground = np.union1d(ground, mine)
    kind = np.zeros(len(ground), dtype=np.int64); kind[np.isin(ground, r["place"])] = 1; kind[np.searchsorted(ground, mine)] = 2                # 1 a place of another province, 2 a place of this one
    parent = h3_parent(G[ground], 7); par, start = np.unique(parent, return_index=True); used, u = np.unique(unit[ground], return_inverse=True); u = np.where(used[u] < 0, NONE16, u - int((used < 0).any()))
    side = np.nonzero(np.isin(r["side_place"], own))[0]; job = np.concatenate([own, n + side, n + ns + side]); in3 = r["in3"][job]; lab, share = r["label"][job], np.where(in3[:, None] > 0, half_up(100 * r["label_people"][job] / np.maximum(in3, 1e-9)[:, None]), 0)
    six = {int(x) for c in np.unique(h3_parent(G[mine], 6)).tolist() for x in grid_disk(c, 1)}; keep = [x for x in lines if any(int(c) in six for c in x[4])]
    names = np.unique(np.concatenate([r["front"][own], r["side_road"][side], (lab >> 3).ravel(), np.array([x[1] for x in keep], dtype=np.int64), [0]])); local = lambda a: np.searchsorted(names, a)
    head = {"schema": SCHEMA, "release": release, "province": code}; first = {**head, "part": 1, "units": [unit_names[i] for i in used if i >= 0], "names": [table[i] for i in names]}
    p1 = encode(first, {"parents": {"cell": par, "start": start}, "ground": {"pos": child_pos(G[ground], 9, 7), "tenths": r["ground_tenths"][ground], "unit": u, "place": kind},
                        "places": {"all3": half_up(r["all3"][own]), "in3": half_up(r["in3"][own]), "front": local(r["front"][own]), "cls": r["front_class"][own]}}, PART1)
    mb = int(-(-int(r["n3"][job].max()) // 8)); bi, bo = r["bits_in"][job][:, :mb], r["bits_out"][job][:, :mb]; J = {k: half_up(r[k][job]) for k in ("in3", "near3", "out3", "all5", "in5", "all1", "in1")}
    J.update({"n3": r["n3"][job], "dirs": sum((lab[:, i] & 7).astype(np.int64) << (3 * i) for i in range(4)), **{f"road{i}": local(lab[:, i] >> 3) for i in range(4)}, **{f"part{i}": share[:, i] for i in range(4)}, "part4": np.where(in3 > 0, half_up(100 * r["side_streets"][job] / np.maximum(in3, 1e-9)), 0)})
    s = half_up(r["start"][job] / 2); assert np.abs(s).max() <= 127, "a place is entered outside its cell"; J.update({"sx": s[:, 0], "sy": s[:, 1]})
    cnt = np.array([len(x[2]) - 1 for x in keep], dtype=np.int64); at = np.concatenate([[0], np.cumsum(cnt)]); join = lambda i: np.concatenate([np.diff(x[i]) for x in keep]) if keep else np.zeros(0, np.int64)
    p2 = encode({**head, "part": 2, "maskBytes": mb, "places": len(own)}, {"jobs": J, "sides": {"place": np.searchsorted(own, r["side_place"][side]), "bearing": half_up(r["side_bearing"][side]) % 180, "road": local(r["side_road"][side]), "own": r["side_own"][side]}, "bits": {"into": bi.ravel(), "out": (bi ^ bo).ravel()},
                 "lines": {"kind": np.array([x[0] for x in keep]), "name": local(np.array([x[1] for x in keep], dtype=np.int64)), "x0": np.array([x[2][0] for x in keep], dtype=np.int64), "y0": np.array([x[3][0] for x in keep], dtype=np.int64), "start": at[:-1]}, "steps": {"dx": join(2), "dy": join(3)}}, PART2)
    return gz(p1), gz(p2), {"places": len(own), "sides": len(side), "ground": len(ground), "lines": len(keep)}


def samples(r, rows, codes, own_code, table):
    """A few places read straight from the national arrays: the page's reader must give the same figures, six directions and roads (tests/data.test.js)."""
    out = []; lat, lon, w = r["lat"], r["lon"], r["ground_tenths"]; n, ns = len(r["place"]), len(r["side_place"]); side = {int(p): k for k, p in enumerate(r["side_place"].tolist())}
    roads = lambda j: [[table[int(l) >> 3][0], int(l) & 7, int(half_up(100 * p / r["in3"][j]))] for l, p in zip(r["label"][j].tolist(), r["label_people"][j].tolist()) if l >> 3 and p > 0 and half_up(100 * p / r["in3"][j]) > 0]
    for i in rows.tolist():
        a = r["place"][i]; k = np.nonzero(haversine_m(lat[a], lon[a], lat, lon) <= INNER_M)[0]; assert len(k) == r["n3"][i]
        s = ((np.degrees(np.arctan2((lon[k] - lon[a]) * np.cos(np.radians(lat[a])), lat[k] - lat[a])) + 390) % 360 // 60).astype(np.int64); bits = lambda b: np.unpackbits(b[i], bitorder="little")[:len(k)] == 1; per = lambda m: np.bincount(s[m], weights=w[k][m], minlength=6).astype(np.int64).tolist()
        out.append({"cell": f"{int(r['ground_cell'][a]):x}", "province": codes[own_code[i]], "all3": int(half_up(r["all3"][i])), "in3": int(half_up(r["in3"][i])), "near3": int(half_up(r["near3"][i])), "out3": int(half_up(r["out3"][i])), "all": per(np.ones(len(k), bool)), "in": per(bits(r["bits_in"])), "out": per(bits(r["bits_out"])), "roads": roads(i), "start": [int(x) * 2 for x in half_up(r["start"][i] / 2)],
                    "divided": None if i not in side else {"road": table[r["side_road"][side[i]]][0], "own": bool(r["side_own"][side[i]]), "in3": [int(half_up(r["in3"][n + d * ns + side[i]])) for d in (0, 1)]}})
    return out


def run(work, snapshot, limits, out, receipt, release):
    load = lambda f: (lambda z: {k: z[k] for k in z.files})(np.load(os.path.join(work, f))); r, c, L, S, l9 = load("catchment.npz"), load("context.npz"), ra_land.load(work), load("streets.npz"), load("l9.npz"); assert np.array_equal(S["cell"], l9["cell"]); S["road"] = l9["road"].astype(bool)
    table = json.load(open(os.path.join(work, "names.json"), encoding="utf-8")); meta = json.load(open(os.path.join(work, "extract_meta.json"), encoding="utf-8"))
    codes = [str(x) for x in L["codes"]]; G = r["ground_cell"]; mid = np.array([cell_to_latlng(int(x)) for x in G]); r["lat"], r["lon"] = mid[:, 0], mid[:, 1]; a, b = np.radians(mid[:, 0]), np.radians(mid[:, 1]); r["xyz"] = np.stack([np.cos(a) * np.cos(b), np.cos(a) * np.sin(b), np.sin(a)], axis=1)
    names = [f"{codes[p]}/S/{u}" for p, u in zip(L["unit_province"], L["unit_id"])]; _, p8, p8_code = ra_land.lookup8(L)
    def where(cells):                                                            # the subdistrict (-1 none) and the province (-1 outside the country) of level-9 cells
        i = np.minimum(np.searchsorted(L["c9"], cells), len(L["c9"]) - 1); unit = np.where(L["c9"][i] == cells, L["u9"][i].astype(np.int64), -1); e = h3_parent(cells, 8); j = np.minimum(np.searchsorted(p8, e), len(p8) - 1)
        return unit, np.where(unit >= 0, L["unit_province"][unit].astype(np.int64), np.where(p8[j] == e, p8_code[j].astype(np.int64), -1))
    (unit, prov), (s_unit, s_prov) = where(G), where(S["cell"]); own_code = prov[r["place"]];
    os.makedirs(out, exist_ok=True); files, counts = {}, {}; lines = pieces(c)
    def put(name, parts):
        blob = b"".join(parts); open(os.path.join(out, name), "wb").write(blob); files[name] = {"bytes": len(blob), "sha256": digest(blob), **({"parts": [{"bytes": len(p), "sha256": digest(p)} for p in parts]} if len(parts) > 1 else {})}
    for k, code in enumerate(codes):
        own, rows = np.nonzero(own_code == k)[0], np.nonzero(s_prov == k)[0]
        if len(own): p1, p2, counts[code] = province(code, r, own, unit, names, table, lines, codes, release); counts[code]["streets"] = len(rows); put(code + ".bin", [street_part(S, rows, {"part": 0, "release": release, "province": code}), p1, p2])
    # the country view: the middle place of each wide cell. Roads run on past the border: a place outside the country is in no figure of it
    n = len(r["place"]); all3, in3, near3, out3 = (r[k][:n] for k in ("all3", "in3", "near3", "out3")); home = own_code >= 0; over = {}
    for level in (6, 7):
        cells, g = np.unique(h3_parent(G[r["place"][home]], level), return_inverse=True); a3, i3 = all3[home], in3[home]; cnt, qi = quartiles(g, half_up(i3), len(cells)); _, qa = quartiles(g, half_up(a3), len(cells)); m = a3 >= LEAST_PEOPLE; some, qs = quartiles(g[m], half_up(100 * i3[m] / np.maximum(a3[m], 1)), len(cells))
        par, start = np.unique(h3_parent(cells, 5), return_index=True); over[f"parents{level}"] = {"cell": par, "start": start}
        over[f"cells{level}"] = {"pos": child_pos(cells, level, 5), "in3": printed(qi[:, 1]), "all3": printed(qa[:, 1]), "share": np.where(some > 0, qs[:, 1] if len(qs) else 255, 255), "places": cnt}
    put("TH.bin", [gz(encode({"schema": STREETS, "release": release, "kinds": KINDS}, street_view(S, s_prov >= 0), {f"{k}{level}": v for level in (6, 7) for k, v in WIDE.items()})), gz(encode({"schema": SCHEMA, "release": release, "least": LEAST_PEOPLE}, over, {f"{k}{level}": v for level in (6, 7) for k, v in OVER.items()}))])
    # totals by area
    ids = [(codes[p], str(d), str(u)) for p, d, u in zip(L["unit_province"], L["unit_district"], L["unit_id"])]; dk = sorted({(p, d) for p, d, _ in ids}); of_d = {x: q for q, x in enumerate(dk)}; ug = unit[r["place"]]; d_of = np.array([of_d[(p, d)] for p, d, _ in ids]); pick = lambda u: np.where(u >= 0, d_of[u], -1)
    T = lambda g, h, size: [{**a, "streets": b} for a, b in zip(totals(g, size, all3, in3, near3, out3), street_totals(h, size, S))]
    nation = T(np.where(home, 0, -1), np.where(s_prov >= 0, 0, -1), 1)[0]; per = T(own_code, s_prov, len(codes)); ds = T(pick(ug), pick(s_unit), len(dk)); us = T(ug, s_unit, len(ids))
    lat, lon = r["lat"][r["place"]], r["lon"][r["place"]]; big = np.argsort(-in3, kind="stable")[:200000]; spot = lambda q: {"cell": f"{int(G[r['place'][q]]):x}", "in3": int(half_up(in3[q])), "all3": int(half_up(all3[q])), "at": names[ug[q]] if ug[q] >= 0 else codes[own_code[q]], "road": table[r["front"][q]]}
    nation["top"] = [spot(q) for q in apart(big[own_code[big] >= 0], in3, lat, lon, 5000, 10)]
    for k in range(len(codes)):
        rows = np.nonzero(own_code == k)[0]
        if len(rows): per[k]["top"] = [spot(q) for q in apart(rows, in3, lat, lon, 1000, 1)]
    P = snapshot["people"]; head = {"schema": FOLDER, "release": release, "asOf": {"roads": meta["input"]["osmReplicationTimestamp"], "people": P["asOf"]}, "least": LEAST_PEOPLE}; text = lambda doc: (json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    put("areas.json", [text({**head, "national": nation, "provinces": [{"code": x, **y} for x, y in zip(codes, per)], "cities": json.load(open(os.path.join(work, "cities.json"), encoding="utf-8"))})]); put("units.json", [text({**head, "districts": {f"{p}/D/{d}": x for (p, d), x in zip(dk, ds)}, "subdistricts": {f"{p}/S/{u}": x for (p, _, u), x in zip(ids, us)}})])
    index = {**head, "source": ["© OpenStreetMap contributors (ODbL 1.0)", "registered people placed in homes: CityMETER · Resident (ODbL 1.0)"], "inputs": {"roads": meta["input"], "people": P, "cities": snapshot["cityOutlines"]}, "streets": {"kinds": KINDS, "shares": SHARES, "limits": {k: v for k, v in limits.items() if k not in ("schema", "status")}}, "innerM": INNER_M, "outerM": 5000, "nearM": 1000, "lines": ["", "river", "canal", "rail", "motorway", "coast", "water", "airfield", "military", "campus", "park"],
             "directions": ["N", "NE", "E", "SE", "S", "SW", "W", "NW"], "provinces": counts, "files": dict(sorted(files.items()))}
    open(os.path.join(out, "index.json"), "wb").write(text(index)); m = home & (all3 >= LEAST_PEOPLE); side = np.nonzero(home[r["side_place"]])[0]; q = lambda v: [round(float(x), 4) for x in np.percentile(v, [5, 25, 50, 75, 95])] if len(v) else []; rng = np.random.default_rng(2026); some = np.nonzero(m)[0]
    w = np.nonzero((s_prov >= 0) & (S["kind"] > 0))[0]; pickw = np.sort(rng.choice(w, min(160, len(w)), replace=False))
    qa = {"schema": "roadaccessibility-access-qa/1", "release": release, "inputs": index["inputs"], "streets": {"cells": int((s_prov >= 0).sum()), "withStreets": len(w), "cellsByKind": dict(zip(KINDS[1:], np.bincount(S["kind"][w], minlength=7)[1:].tolist())), **{k: nation["streets"][k] for k in ("k", "p", "d")}, "blocksOver255": int((S["blocks"][w] > 255).sum()),
            "samples": [{"cell": f"{int(S['cell'][i]):x}", "province": codes[s_prov[i]], "kind": int(S["kind"][i]), "own": bool(S["road"][i]), **{k: int(S[k][i]) for k in (*SHARES, "blocks", "loop_m", "square", "ways")}, "length": int(half_up(S["window_m"][i] / 100))} for i in pickw.tolist()]},
           "peoplePlaced": int(r["ground_tenths"].sum()) / 10, "peopleOfPlacesWithoutRoad": int(np.delete(r["ground_tenths"], r["place"]).sum()) / 10, "places": int(home.sum()), "placesWithPeople": int(m.sum()), "divided": len(side), "dividedEnteredFromIt": int(r["side_own"][side].sum()), "placesOutsideTheCountry": int((~home).sum()), "placesOutsideSubdistricts": int((home & (ug < 0)).sum()),
          "share3": q(in3[m] / all3[m]), "near3": q(near3[m] / all3[m]), "outToIn": q(out3[m] / np.maximum(in3[m], 1)), "all3": q(all3[m]), "in3": q(in3[m]), "bytes": sum(f["bytes"] for f in files.values()), "streetParts": sum(f["parts"][0]["bytes"] for f in files.values() if "parts" in f), "firstParts": sum(f["parts"][-2]["bytes"] for f in files.values() if "parts" in f), "files": len(files) + 1, "samples": samples(r, np.sort(rng.choice(some, min(160, len(some)), replace=False)), codes, own_code, table)}
    if len(side):
        x, y = r["in3"][n + side], r["in3"][n + len(r["side_place"]) + side]; k = np.maximum(x, y) >= LEAST_PEOPLE; qa["weakerSide"] = q(np.minimum(x, y)[k] / np.maximum(x, y)[k])
    open(receipt, "w", encoding="utf-8", newline="\n").write(json.dumps(qa, ensure_ascii=False, indent=1, sort_keys=True) + "\n"); return qa


if __name__ == "__main__":
    qa = run(sys.argv[1], *(json.load(open(f, encoding="utf-8")) for f in sys.argv[2:4]), *sys.argv[4:7]); print(json.dumps({k: v for k, v in qa.items() if k not in ("samples", "inputs", "streets")} | {"streets": {k: v for k, v in qa["streets"].items() if k != "samples"}}, ensure_ascii=False))
