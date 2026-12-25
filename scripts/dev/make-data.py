#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Made-up data in the shape of a release, for developing the page before (or without) a real one. Never a source of figures.

usage: python3 -I scripts/dev/make-data.py --outlines <provinces.geojson> --places <area-index.json> --frames <dir> [--out .cache/data]
                                           [--provinces BKK,NBI,PTE,SPK,KBI,KKN] [--road <road.json of the Road demo>]

Straight "roads" run between the label points of districts (main) and subdistricts (collector); streets are strewn around them
by a formula with a fixed seed. The file shapes are docs/data-contract.md, written with the release's own encoder
(pipeline/ra_pack.py). Only the provinces named get cell files, so the page's "file not here" state can be seen too.
The output folder is ignored by git; the release number says DEV and the source says that the data is made up.
"""
import argparse, hashlib, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))
import numpy as np
from scipy.spatial import Delaunay, cKDTree
import h3.api.numpy_int as h3n
from h3.api.basic_int import cell_to_latlng, grid_disk, latlng_to_cell
from ra_pack import CELL_TABLES, FABRIC, INDEX_TABLES, LINK_TABLES, OVERVIEW_TABLES, child_from_pos, child_pos, encode, write_gz

KX, KY = 111.32 * np.cos(np.radians(13.5)), 110.57                                    # km per degree, near enough for made-up roads
CLASSES = ["C1", "C2", "C3", "C4", "C5", "C6", "S", "U"]
HEAD = {"release": "DEV-1", "asOf": "2026-01-01T00:00:00Z", "source": "made-up development data, not OpenStreetMap", "license": "none"}


def parent(cells, res):
    c = np.asarray(cells, dtype=np.uint64); have = int((c[0] >> np.uint64(52)) & np.uint64(15)) if len(c) else res
    for r in range(res + 1, have + 1): c = c | (np.uint64(7) << np.uint64(3 * (15 - r)))
    return (c & ~(np.uint64(15) << np.uint64(52))) | (np.uint64(res) << np.uint64(52))


def km(lng, lat): return np.stack([np.asarray(lng) * KX, np.asarray(lat) * KY], axis=1)
def centres(cells):
    a = np.array([cell_to_latlng(int(c)) for c in cells], dtype=float).reshape(-1, 2); return a[:, 1], a[:, 0]
def cells_at(p, res): return np.fromiter((latlng_to_cell(y / KY, x / KX, res) for x, y in p.tolist()), dtype=np.uint64, count=len(p))
def smooth(p, size, seed):
    """A smooth field in 0..1 over the plane, about `size` km from hill to hollow."""
    r = np.random.default_rng(seed); w = r.normal(size=(10, 2)) / size; f = r.uniform(0, 2 * np.pi, 10); return 0.5 + 0.5 * np.tanh(np.cos(p @ w.T + f).sum(axis=1) / 2.2)


def lines(points, longest, step):
    """Relative-neighbour edges of points as samples every `step` km: positions, bearing, edge number, distance along."""
    e = np.unique(np.sort(np.concatenate([Delaunay(points).simplices[:, k] for k in ([0, 1], [1, 2], [0, 2])]), axis=1), axis=0)
    a, b = points[e[:, 0]], points[e[:, 1]]; d = np.hypot(*(b - a).T); tree = cKDTree(points)
    near = np.array([len(tree.query_ball_point((p + q) / 2, r * 0.45)) for p, q, r in zip(a, b, d)]); keep = (d < longest) & (near == 0); a, b, d = a[keep], b[keep], d[keep]
    n = np.maximum((d / step).astype(int), 1); k = np.repeat(np.arange(len(d)), n + 1); t = np.concatenate([np.linspace(0, 1, m + 1) for m in n])
    bend = np.sin(t * np.pi * 3 + k) * np.minimum(d[k] * 0.03, 0.9); u = (b - a) / d[:, None]
    p = a[k] + (b - a)[k] * t[:, None] + np.stack([-u[k][:, 1], u[k][:, 0]], axis=1) * bend[:, None]
    return p, np.degrees(np.arctan2(u[k][:, 0], u[k][:, 1])) % 360, k, t * d[k]


def main():
    q = argparse.ArgumentParser(); [q.add_argument("--" + a, required=a in ("outlines", "places", "frames")) for a in ("outlines", "places", "frames", "out", "provinces", "road")]; o = q.parse_args()
    out = o.out or os.path.join(ROOT, ".cache", "data"); detail = (o.provinces or "BKK,NBI,PTE,SPK,KBI,KKN").split(","); os.makedirs(os.path.join(out, "cells"), exist_ok=True); os.makedirs(os.path.join(out, "areas"), exist_ok=True)
    feats = sorted(json.load(open(o.outlines, encoding="utf-8"))["features"], key=lambda f: f["properties"]["id"]); codes = [f["properties"]["id"] for f in feats]; digits = {f["properties"]["code"]: f["properties"]["id"] for f in feats}
    places = json.load(open(o.places, encoding="utf-8")); town, village = (km(*np.array(places[k]["label"], dtype=float).T) for k in ("districts", "areas"))
    rng = np.random.default_rng(20260101); city = km([100.53], [13.75])
    mp, mb, me, ms = lines(town, 75, 0.1); cp, cb, ce, cs = lines(village, 16, 0.1)
    p8 = [h3n.geo_to_cells(f["geometry"], 8) for f in feats]; cells8 = np.concatenate(p8).astype(np.uint64); prov = np.repeat(np.arange(len(p8)), [len(x) for x in p8]); i = np.argsort(cells8); cells8, prov = cells8[i], prov[i]
    keep = np.concatenate([[True], cells8[1:] != cells8[:-1]]); cells8, prov = cells8[keep], prov[keep]
    at = km(*centres(cells8)); tree_v, tree_t = cKDTree(village), cKDTree(town)
    def urban(p): return np.maximum.reduce([np.exp(-tree_v.query(p)[0] / 1.9), 0.95 * np.exp(-tree_t.query(p)[0] / 4), 1.1 * np.exp(-np.hypot(*(p - city).T) / 26)])
    def connect(p): return np.clip(0.55 * smooth(p, 5, 3) + 0.35 * smooth(p, 1.4, 4) + 0.25 * np.exp(-tree_t.query(p)[0] / 2.5), 0, 1)
    u8, wild = urban(at), smooth(at, 35, 7)
    on = lambda p: np.unique(cells_at(p[::4], 8))
    main8, coll8 = np.isin(cells8, on(mp)), np.isin(cells8, on(cp)); moto = np.unique(cells_at(mp[(np.hypot(*(mp - city).T) < 90) & (me % 7 == 0)][::4], 8))
    local8 = u8 * 1.5 + rng.random(len(cells8)) * 0.6 > 0.55 + 0.35 * wild; track8 = rng.random(len(cells8)) < 0.75 - 0.6 * wild
    top8 = np.where(np.isin(cells8, moto), 0, np.where(main8, 1 + (cells8 >> np.uint64(24)).astype(np.int64) % 3, np.where(coll8, 4, np.where(local8, 5, np.where(track8, 7, 255)))))
    names = {f["properties"]["id"]: f["properties"]["name"] for f in feats}

    def fabric_of(t, share_dead, four, dens, j):
        p = np.full(len(t), 2); p[(share_dead < 0.25) & (four >= 0.1) & (dens >= 28.5)] = 3; p[share_dead >= 0.5] = 1; p[j < 3] = 0; return p, np.array(FABRIC)[t, p]
    files, bounds, detailed = {}, {}, {}
    def save(name, raw):
        path = os.path.join(out, name)
        if isinstance(raw, bytes): write_gz(path, raw)
        else: open(path, "w", encoding="utf-8", newline="\n").write(json.dumps(raw, ensure_ascii=False, separators=(",", ":")) + "\n")
        b = open(path, "rb").read(); files[name] = {"bytes": len(b), "sha256": hashlib.sha256(b).hexdigest()}

    ramps = mp[rng.choice(len(mp), 160, replace=False)]; link_cells, link_ids = [], []
    for code in detail:
        mine = cells8[prov == codes.index(code)]; kids = child_from_pos(np.repeat(mine, 49), np.tile(np.arange(49), len(mine)), 8, 10); p = km(*centres(kids)); u, c = urban(p), connect(p)
        box = [p.min(0) - 1, p.max(0) + 1]; inside = lambda x: ((x >= box[0]) & (x <= box[1])).all(axis=1)
        m, k = inside(mp), inside(cp); mc, kc = cells_at(mp[m], 10), cells_at(cp[k], 10)
        is_m, is_k = np.isin(kids, mc), np.isin(kids, kc); is_l = rng.random(len(kids)) < np.clip(u * 1.35 - 0.22 * smooth(p, 9, 11), 0.02, 0.93); is_t = rng.random(len(kids)) < 0.22
        road = is_m | is_k | is_l | is_t; kids, p, u, c, is_m, is_k, is_l = (x[road] for x in (kids, p, u, c, is_m, is_k, is_l)); s = np.argsort(kids); kids, p, u, c, is_m, is_k, is_l = (x[s] for x in (kids, p, u, c, is_m, is_k, is_l))
        first = np.unique(mc, return_index=True); ref = dict(zip(first[0].tolist(), first[1].tolist())); row = np.array([ref.get(int(x), -1) for x in kids]); edge = np.where(row >= 0, me[m][row], -1)
        divided = is_m & (edge % 3 != 1); dead = is_l & ~is_m & ~is_k & (c < 0.42 + 0.2 * rng.random(len(c)))
        kind = np.where(is_m, np.where(divided, 2, 3), np.where(is_k, 4, np.where(is_l, np.where(dead, 6, 5), 7))); c1 = is_m & (edge % 7 == 0) & (np.hypot(*(p - city).T) < 90) & (rng.random(len(p)) < 0.35)
        kind = np.where(c1 & ~is_l & ~is_k, 1, kind); top = np.where(c1, 0, np.where(is_m, 1 + edge % 3, np.where(is_k, 4, np.where(is_l, 5, np.where(rng.random(len(p)) < 0.5, 6, 7)))))
        near_main = cKDTree(mp[m]).query(p)[0] * 1300; near_main = np.where(is_m, 0, np.maximum(near_main, 40)); lost = (kind >= 5) & (rng.random(len(p)) < 0.01)
        mask = (1 << (kind - 1)) | np.where(is_m & (kind != 2) & divided, 2, 0) | np.where(is_k, 8, 0) | np.where(is_l & ~dead, 16, 0) | np.where(dead, 32, 0)
        t10 = {"pos": child_pos(kids, 10, 7), "type": kind | np.where(dead, 8, 0) | np.where(divided, 16, 0) | np.where(divided & (edge % 5 != 0), 32, 0) | np.where(is_m & (edge % 4 == 0), 64, 0) | np.where(lost, 128, 0),
               "mask": mask, "top": top, "depth_main": np.where(lost | (kind == 1), 65535, np.minimum(near_main, 60000)).astype(np.int64), "exit_depth": np.where(kind == 1, 65535, np.where(dead, 40 + rng.random(len(p)) * 380, 0)).astype(np.int64),
               "enclave": np.where(dead, 1 + (rng.random(len(p)) ** 3 * 80), 0).astype(np.int64), "junction": np.where(is_m, np.minimum((ms[m][row] * 1000 % 2300) / 20, 254), 255).astype(np.int64),
               "interchange": np.where(kind == 1, 255, np.minimum(cKDTree(ramps).query(p)[0] * 1.3 / 0.2, 254)).astype(np.int64)}
        # the streets round each place: seven cells of level 9
        nine = parent(kids, 9); c9, first9, back = np.unique(nine, return_index=True, return_inverse=True); q9 = km(*centres(c9)); n9 = len(c9); cc = connect(q9)
        disk = np.array([[int(x) for x in grid_disk(int(z), 1)] for z in c9], dtype=np.uint64); j9 = np.searchsorted(c9, disk); j9[j9 >= n9] = 0; hit = c9[j9] == disk
        win = lambda x: (np.bincount(back, weights=x, minlength=n9)[j9] * hit).sum(1)
        wm, wk, wl = win(is_m), win(is_k), win(is_l); lengths = wm * 0.17 * (1 + (divided.mean() > 0)) + wk * 0.16 + wl * 0.24; w2 = win(is_m & (top == 1)); junctions = np.floor(wl * 0.95 * (0.35 + 0.8 * cc) + wk * 0.5 + wm * 0.4); deads = np.floor(wl * 1.05 * (1 - cc)); four = np.floor(junctions * (0.02 + 0.25 * cc))
        t = np.where(w2 > 0, 3, np.where(wm > 0, 2, np.where(wk > 0, 1, 0))); area = 0.86; pp, ft = fabric_of(t, deads / np.maximum(deads + junctions, 1), four / np.maximum(junctions, 1), junctions / area, junctions)
        only = np.bincount(back, weights=is_m | is_k | is_l, minlength=n9) == 0; base = np.clip(66 * (0.18 + 0.86 * smooth(q9, 4, 21)) * (0.72 + 0.3 * cc), 3, 64); turn = np.radians(360 * smooth(q9, 6, 31)); cut = 0.9 * smooth(q9, 3, 33)
        sec = np.stack([np.clip(base * (1 - cut * np.maximum(np.cos(np.radians(60 * s) - turn), 0)), 0, 78) for s in range(6)], axis=1).astype(np.int64); r3 = sec.mean(1).astype(np.int64)
        few = wl + wk + wm < 3; state = np.where(few, 2, np.where(rng.random(n9) < 0.004, 3, 0)); none = few | only; hide = lambda x, v=255: np.where(none, v, x).astype(np.int64); state = np.where(only, 4, state)
        t9 = {"pos": child_pos(c9, 9, 7), "tp": t | pp << 2 | (rng.random(n9) < 0.3 * (wm > 0)).astype(int) << 4 | (np.bincount(back, weights=c1, minlength=n9) > 0).astype(int) << 5 | (~hit.all(1) & (rng.random(n9) < 0.02)).astype(int) << 6 | (rng.random(n9) < 0.01).astype(int) << 7,
              "state": only.astype(int) | state << 1, "junctions": junctions, "four_way": four, "dead_ends": deads, "exits": np.minimum(wm * 0.3 + wk * 0.35, 12).astype(int), "density": np.where(only, 0, lengths / area * 10).astype(int),
              "reach1": hide(np.clip(r3 * 1.12 + 4, 0, 90)), "reach3": hide(np.where(state == 3, 0, r3)), "reach5": hide(np.clip(r3 * 0.95 + 5, 0, 80)), **{f"s{k}": hide(sec[:, k]) for k in range(6)},
              "oneway1": hide(np.where(wm > 0, 6 * cc, 0)), "oneway3": hide(np.where(wm > 0, 4 * cc, 1)), "detour3": hide((0.25 + (64 - np.minimum(r3, 64)) / 90) * 50)}
        side_rows = np.unique(back[divided & (edge % 5 != 0)]); lead = {}
        for a, b in zip(back[divided], np.nonzero(divided)[0]): lead.setdefault(int(a), int(b))
        bearing = lambda b: int(mb[m][row[b]]) % 180
        dv = np.nonzero(divided)[0]; axes = np.array([bearing(b) for b in dv]); par9, par10 = parent(c9, 7), parent(kids, 7); par = np.unique(par9)
        a0 = mp[m][row[dv]] - p[dv]; right = (a0[:, 0] * np.cos(np.radians(axes)) - a0[:, 1] * np.sin(np.radians(axes))) * 1000
        T = {"parents": {"cell": par, "start9": np.searchsorted(par9, par), "start10": np.searchsorted(par10, par)}, "l9": t9, "l10": t10,
             "side9": {"row": side_rows, "bearing": [bearing(lead[int(r)]) for r in side_rows], "reach1a": np.clip(r3[side_rows] * 0.9, 0, 90).astype(int), "reach1b": np.clip(r3[side_rows] * 1.05, 0, 90).astype(int), "reach3a": np.clip(r3[side_rows] * 0.96, 0, 90).astype(int), "reach3b": np.clip(r3[side_rows] * 0.8, 0, 90).astype(int),
                       "turn_ab": (500 + 2600 * cc[side_rows]).astype(int), "turn_ba": np.where(cc[side_rows] > 0.8, 65535, 700 + 1900 * (1 - cc[side_rows])).astype(int)},
             "axis10": {"row": dv, "bearing": axes, "offset": np.clip(right, -300, 300).astype(int)}}
        save(f"cells/{code}.bin.gz", encode({"schema": "roadaccessibility-cells/1", **HEAD, "province": code, "parentRes": 7}, T, CELL_TABLES))
        x, y = centres(par); bounds[code] = [round(float(v), 3) for v in (x.min() - .03, y.min() - .03, x.max() + .03, y.max() + .03)]
        counted = kids[(t10["type"] & 64) > 0]; link_cells.append(counted)
        # totals of its subdistricts
        frame = json.load(open(os.path.join(o.frames, code + ".json"), encoding="utf-8")); own = {}
        for f in frame["areas"]["features"]:
            for z in h3n.geo_to_cells(f["geometry"], 9).tolist(): own[z] = f["properties"]["id"]
        sub9 = np.array([own.get(int(z), "") for z in c9]); size = {}
        for v in own.values(): size[v] = size.get(v, 0) + 1
        for f in frame["areas"]["features"]:
            i = f["properties"]["id"]; s9 = sub9 == i; s10 = s9[back]; r = r3[s9 & ~none]; n_road, n_only = int((s9 & ~only).sum()), int((s9 & only).sum())
            detailed[f"{code}/S/{i}"] = {"road": n_road, "only": n_only, "none": max(size.get(i, 0) - n_road - n_only, 0), "km": np.bincount(top[s10], weights=np.full(int(s10.sum()), .21), minlength=8), "ft": np.bincount(ft[s9 & ~only], minlength=9)[1:], "f": np.bincount(kind[s10], minlength=8)[1:], "r": r}
        print(code, len(c9), len(kids), files[f"cells/{code}.bin.gz"]["bytes"])

    # the 1 km index and the country view
    known = np.concatenate([[0], np.sort(cells8)]); roads = at[top8 <= 5]; mains = at[(top8 >= 1) & (top8 <= 3)]
    far = lambda have, src: np.where(have, 0, np.clip(np.floor(cKDTree(src).query(at)[0] + .5), 1, 254)).astype(int)
    par, first = np.unique(parent(cells8, 5), return_index=True); state8 = np.where(top8 <= 5, 0, np.where(top8 <= 7, 1, 2))
    save("occupancy.bin.gz", encode({"schema": "roadaccessibility-occupancy/1", **HEAD, "parentRes": 5, "childRes": 8, "provinces": codes, "borderCells": 0}, {"parents": {"cell": par, "start": first},
         "cells8": {"pos": child_pos(cells8, 8, 5), "state": state8, "top": top8, "dist_any": far(top8 <= 5, roads), "dist_main": far((top8 >= 1) & (top8 <= 3), mains), "province": prov}}, INDEX_TABLES))
    over = {}
    for res in (6, 7):
        g, inv = np.unique(parent(cells8, res), return_inverse=True); n = np.bincount(inv); t = np.full(len(g), 255); np.minimum.at(t, inv, top8); x = km(*centres(g)); uu, cc = urban(x), connect(x); road = np.bincount(inv, weights=top8 <= 5)
        dens = np.where(road > 0, 0.4 + 26 * uu ** 1.6 * (0.6 + 0.6 * cc) + 1.2 * (t <= 3), 0); tt = np.where(t <= 1, 3, np.where(t <= 3, 2, np.where(t == 4, 1, 0))); tt = np.where(rng.random(len(g)) < 0.45, 0, tt)
        pp = np.where(uu < 0.33, 0, np.where(cc < 0.47, 1, np.where((cc > 0.72) & (uu > 0.5), 3, 2))); ft = np.array(FABRIC)[tt, pp]; keep = t <= 5
        over[f"cells{res}"] = {"cell": g[keep], "top": t[keep], "fabric": ft[keep], "share": np.clip(100 * road / n, 1, 100)[keep].astype(int), "density": (dens * 10)[keep].astype(int)}
    save("overview.bin.gz", encode({"schema": "roadaccessibility-overview/1", **HEAD}, over, OVERVIEW_TABLES))
    links = np.unique(np.concatenate(link_cells)); ids = [r[0] for r in json.load(open(o.road, encoding="utf-8"))["sections"]["rows"][:400]] if o.road else [f"DEV:{k}" for k in range(400)]
    lp, ls = np.unique(parent(links, 7), return_index=True); save("road-links.bin.gz", encode({"schema": "roadaccessibility-road-links/1", "release": HEAD["release"], "parentRes": 7, "childRes": 10, "dataset": "road", "sections": ids}, {"parents": {"cell": lp, "start": ls}, "links10": {"pos": child_pos(links, 10, 7), "section": (links >> np.uint64(20)).astype(np.int64) % len(ids)}}, LINK_TABLES))

    # areas: the detailed provinces add up their own cells; the others get a made-up mix by formula
    def entry(rows):
        r = np.concatenate([x["r"] for x in rows]) if rows else np.zeros(0); q = (lambda f: int(np.sort(r)[max(int(np.ceil(len(r) * f)) - 1, 0)]) if len(r) else None); add = lambda k: np.sum([x[k] for x in rows], axis=0)
        return {"cells9": {"road": int(add("road")), "service_or_track_only": int(add("only")), "no_road_in_source": int(add("none"))}, "km": dict(zip(CLASSES, np.round(add("km"), 1).tolist())), "fabric": {f"FT{i + 1}": int(v) for i, v in enumerate(add("ft"))}, "frontage10": {f"F{i + 1}": int(v) for i, v in enumerate(add("f"))}, "reach3": {"p25": q(.25), "p50": q(.5), "p75": q(.75), "n": len(r)}}
    subs, dists, provs = {}, {}, {}
    for i, (sid, where, sqm) in enumerate(zip(places["areas"]["id"], places["areas"]["label"], places["areas"]["areaSqm"])):
        code = digits[str(sid)[:2]]; key = f"{code}/S/{sid}"
        if key not in detailed:
            x = km([where[0]], [where[1]]); uu, cc = float(urban(x)[0]), float(connect(x)[0]); near = float(np.exp(-np.hypot(*(x - city)[0]) / 40)); n = max(int(sqm / 1e6 / 0.122), 3); road = int(n * np.clip(0.3 + 0.7 * near + 25 / (n + 40), 0.1, 1)); only_ = int((n - road) * 0.45)
            w = np.array([.5, .45 * (1 - cc), .5 * cc + .3 * near, .8, .35 * cc + .5 * near, 1.1 * cc, .9 * (1 - cc) + .6 * near, 3.2 * (1 - near)]) * rng.uniform(.7, 1.3, 8); f = np.array([.02 * near, .5 * near + .2, .3, .9, 2.4 * cc + near, 1.6 * (1 - cc), 1.5 * (1 - near)]) * rng.uniform(.7, 1.3, 7)
            detailed[key] = {"road": road, "only": only_, "none": n - road - only_, "km": np.array([.01 * near, .05, .05, .07, .2, .9, .2, .3]) * road * .6, "ft": np.floor(road * w / w.sum()), "f": np.floor(road * 3.4 * f / f.sum()), "r": np.clip(rng.normal(20 + 26 * cc, 12, min(road, 120)), 0, 72).astype(int)}
            detailed[key]["road"] = int(detailed[key]["ft"].sum())
        subs[key] = detailed[key]; dists.setdefault(f"{code}/D/{str(sid)[:4]}", []).append(detailed[key]); provs.setdefault(code, []).append(detailed[key])
    head = {"schema": "roadaccessibility-areas/1", "asOf": HEAD["asOf"], "source": HEAD["source"], "unitRule": "made up"}; nation = entry(list(subs.values()))
    save("areas/provinces.json", {**head, "national": nation, "provinces": [{"code": c, "name": names[c], **entry(provs[c])} for c in codes]})
    save("areas/units.json", {**head, "districts": {k: entry(v) for k, v in sorted(dists.items())}, "subdistricts": {k: entry([v]) for k, v in sorted(subs.items())}})
    count = lambda s: int((state8 == s).sum())
    json.dump({"schema": "roadaccessibility-index/1", **HEAD, "attributionUrl": "", "input": {"note": "made up"}, "parameters": {}, "classes": CLASSES, "fabricGrid": FABRIC, "country": {"cells8": {"all": len(cells8), "road": count(0), "service_or_track_only": count(1), "no_road_in_source": count(2)}, "areas": nation},
               "packed": {}, "provinces": {c: {"cells9": 0, "cells10": 0, "bounds": bounds[c]} for c in detail}, "files": files}, open(os.path.join(out, "index.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print(len(cells8), {k: v["bytes"] for k, v in files.items() if "/" not in k or k.startswith("areas")})


if __name__ == "__main__": main()
