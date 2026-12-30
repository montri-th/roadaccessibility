# -*- coding: utf-8 -*-
"""RA-52: how many of the people who live round a place can drive in to it, from which side and by which road.

usage: python3 -I pipeline/22_catchment.py <work_dir> <parameters.json>

Same start points and same searches as 15_reach.py, but what is counted is people (21_people.py), not road cells. A cell
whose people have no road that starts in it joins the nearest cell that has one, up to about a kilometre away; people with
none that near stay in the circles and are never reached. For every place, by driving distance on the road network with
one-way streets followed:
  all3, in3    people within 3 km as the crow flies, and those of them who can drive in within 3 km
  near3        those of them who can drive in within 5 km, so with a way round
  out3         those of them the place can drive out to within 3 km
  all5, in5    the same for 5 km; all1, in1 for 1 km, counted on cells of level 10
  bits         which cells of the 3 km circle are reached, inbound and outbound
  label        the last named main road of the shortest way in, other than the road in front of the place, with the direction
               people come from along it; the road in front itself for those who use no other
  start        where the place is entered: metres east and north of the middle of its cell
  side_road    the name of the divided road; side_own whether the place itself is entered from it, from both sides together (else its
               nearest road is another one, and the divided road only passes through the cell)
Turns the source says are barred all day are not taken (ra_turns.py). After the places come the two sides of every divided main
road, each entered from its own carriageway only. This is a model of the network: not travel time, not a number of customers.
Writes work_dir/catchment.npz.
"""
import sys, os, json, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from h3.api.basic_int import cell_to_latlng, grid_ring
import ra_native as nat
import ra_turns
from ra_common import CODE, EARTH_R_M, F_LINK, haversine_m

MASK_BYTES, LABELS, INNER_M, OUTER_M, FAR_M = 40, 4, 3000, 5000, 150
RINGS = {9: 3, 10: 8}


def attach(cells, tenths, places, rings):
    """People per place, and the cells whose people have no place within `rings` cells."""
    i = np.minimum(np.searchsorted(places, cells), len(places) - 1); hit = places[i] == cells; w = np.bincount(i[hit], weights=tenths[hit], minlength=len(places)).astype(np.int64)
    known = set(places.tolist()); left, moved = [], 0
    for c, t in zip(cells[~hit].tolist(), tenths[~hit].tolist()):
        for k in range(1, rings + 1):
            near = [x for x in grid_ring(c, k) if x in known]
            if near: break
        else: left.append((c, t)); continue
        if len(near) > 1:
            a = cell_to_latlng(c); q = np.array([cell_to_latlng(x) for x in near]); d = haversine_m(a[0], a[1], q[:, 0], q[:, 1]); near = [x for _, x in sorted(zip(np.round(d, 3).tolist(), near))]
        w[np.searchsorted(places, np.uint64(near[0]))] += t; moved += t
    return w, np.array([x[0] for x in left], dtype=np.uint64), np.array([x[1] for x in left], dtype=np.int64), moved


def ground(p, people, level):
    """Every cell that counts in a circle: the places (with their people) and the cells of people without a road. Sorted by cell."""
    cells = p["cells"][p["row"]]; w, lone, lone_t, moved = attach(people[f"cell{level}"], people[f"tenths{level}"], cells, RINGS[level])
    c = np.concatenate([cells, lone]); o = np.argsort(c, kind="stable"); at = np.empty(len(c), dtype=np.int64); at[o] = np.arange(len(o)); mid = np.array([cell_to_latlng(int(x)) for x in lone]).reshape(-1, 2)
    return {"cell": c[o], "tenths": np.concatenate([w, lone_t])[o], "lat": np.concatenate([p["lat"], mid[:, 0]])[o], "lon": np.concatenate([p["lon"], mid[:, 1]])[o], "place": at[:len(cells)], "movedTenths": moved, "loneTenths": int(lone_t.sum())}


def chain_names(chain, k, name, length, total):
    """Name of each joined edge: the one that holds most of its length, when that is at least half of it."""
    q = name > 0; out = np.zeros(k, dtype=np.int32)
    if not q.any(): return out
    key = chain[q].astype(np.int64) * (int(name.max()) + 1) + name[q]; u, i = np.unique(key, return_inverse=True); s = np.bincount(i, weights=length[q]); c, nm = u // (int(name.max()) + 1), u % (int(name.max()) + 1)
    o = np.lexsort((nm, -s, c)); first = np.concatenate([[True], c[o][1:] != c[o][:-1]]); c, nm, s = c[o][first], nm[o][first], s[o][first]; big = s >= total[c] / 2; out[c[big]] = nm[big]
    return out


def network(R, net, sm, contract, way_name, target, jobs, of_target, allowed):
    """Contracted graph with the start points of the targets and the jobs, both ways, with the names of the main roads and without the barred turns."""
    barred = np.zeros(len(net["node_lat"]), dtype=bool); barred[[net["v" if end else "u"][e] for e, end in allowed]] = True
    picks = np.concatenate([x[k][x[k] >= 0] for x in (target, jobs) for k in ("first", "second")] + [jobs["side"]["a"], jobs["side"]["b"]]); n, u, v, l, d, node_of, src, lat, lon = R.split_edges(net, sm, picks, full=True, off=barred)
    n, u, v, l, d, src, lat, lon = ra_turns.split(n, u, v, l, d, src, lat, lon, allowed); keep = np.zeros(n, dtype=bool); keep[node_of[picks]] = True; cu, cv, cl, cd, chain = contract(n, u, v, l, d, keep, chains=True)
    main = (net["cls"] >= CODE["C2"]) & (net["cls"] <= CODE["C5"]) & (net["flags"] & F_LINK == 0); nm = chain_names(chain, len(cl), np.where(main, way_name[net["way"]], 0)[src], l, cl)
    used = keep.copy(); used[cu] = True; used[cv] = True; new = np.cumsum(used) - 1; cu, cv, m = new[cu], new[cv], int(used.sum()); f, b = cd >= 0, cd <= 0; w = np.concatenate([cl[f], cl[b]]).astype(np.float32)
    rptr, radj, rw, rname = nat.csr(m, np.concatenate([cv[f], cu[b]]), np.concatenate([cu[f], cv[b]]), w, np.concatenate([nm[f], nm[b]])); fptr, fadj, fw = nat.csr(m, np.concatenate([cu[f], cv[b]]), np.concatenate([cv[f], cu[b]]), w)
    node = lambda k: np.where(k >= 0, new[node_of[np.maximum(k, 0)]], -1); t1, t2 = node(target["first"]), node(target["second"]); nt = np.full(m, -1, dtype=np.int32); k = np.nonzero(t2 >= 0)[0]
    nt[t2[k][::-1]] = of_target[k[::-1]]; nt[t1[::-1]] = of_target[::-1]
    j1, j2 = np.concatenate([node(jobs["first"]), node(jobs["side"]["a"]), node(jobs["side"]["b"])]), node(jobs["second"]); j2 = np.concatenate([j2, np.full(len(j1) - len(j2), -1)]); ptr = np.zeros(len(j1) + 1, dtype=np.int64); np.cumsum(1 + (j2 >= 0), out=ptr[1:]); nd = np.empty(ptr[-1], dtype=np.int32); nd[ptr[:-1]] = j1; nd[ptr[1:][j2 >= 0] - 1] = j2[j2 >= 0]
    return {"rptr": rptr, "radj": radj, "rw": rw, "rname": rname, "fptr": fptr, "fadj": fadj, "fw": fw, "lat": lat[used], "lon": lon[used], "node_target": nt}, ptr, nd


def solve(R, net, sm, ps, contract, way_name, people, allowed=None, log=None):
    log = {} if log is None else log; allowed = allowed or {}; clock = time.time; t = clock(); p9 = R.places(net, sm, ps, 9); g9 = ground(p9, people, 9); log["ground9"] = clock() - t; log["moved"] = g9["movedTenths"] / 10; log["withoutRoad"] = g9["loneTenths"] / 10
    t = clock(); g, ptr, nd = network(R, net, sm, contract, way_name, p9, p9, g9["place"], allowed); log["graph9"] = clock() - t; T = {"lat": g9["lat"], "lon": g9["lon"], "people": g9["tenths"]}                       # summed in whole tenths, so a sum is exact
    who = np.concatenate([np.arange(len(p9["row"])), p9["side"]["job"], p9["side"]["job"]])                       # every place, then side A and side B of the divided roads
    pick = np.concatenate([p9["first"], p9["side"]["a"], p9["side"]["b"]]); edge = sm["edge"][pick]; front = way_name[net["way"][edge]]; count = len(p9["row"])     # the road each job is entered from
    J = {"lat": p9["lat"][who], "lon": p9["lon"][who], "self": g9["place"][who], "front": front, "ptr": ptr, "node": nd}
    start = np.stack([np.radians(sm["lon"][pick] - J["lon"]) * np.cos(np.radians(J["lat"])), np.radians(sm["lat"][pick] - J["lat"])], axis=1) * EARTH_R_M
    t = clock(); c = nat.catchment(g, T, J, INNER_M, OUTER_M, EARTH_R_M, True, MASK_BYTES, LABELS, FAR_M); log["search9"] = clock() - t; log["tightest"] = c["tightest"]; assert c["tightest"] > 1e-11, "a cell lies on the edge of a circle"
    P = c["people"] / 10; out = {"ground_cell": g9["cell"], "ground_tenths": g9["tenths"], "place": g9["place"], "side_place": p9["side"]["job"], "side_bearing": p9["side"]["bearing"], "all3": P[:, 0], "in3": P[:, 1], "near3": P[:, 2], "out3": P[:, 3], "all5": P[:, 4], "in5": P[:, 5], "side_streets": P[:, 6],
                             "n3": c["n"], "bits_in": c["bits_in"], "bits_out": c["bits_out"], "label": c["label"], "label_people": c["label_people"] / 10, "front": front[:count], "front_class": net["cls"][edge[:count]], "start": start,
                             "side_road": front[count:count + len(p9["side"]["job"])], "side_own": p9["second"][p9["side"]["job"]] >= 0}
    del g, c; t = clock(); p10 = R.places(net, sm, ps, 10); g10 = ground(p10, people, 10); log["ground10"] = clock() - t
    t = clock(); g, ptr, nd = network(R, net, sm, contract, way_name, p10, p9, g10["place"], allowed); log["graph10"] = clock() - t
    t = clock(); c = nat.catchment(g, {"lat": g10["lat"], "lon": g10["lon"], "people": g10["tenths"]}, {**J, "self": np.full(len(who), -1), "ptr": ptr, "node": nd}, 1000, 1000, EARTH_R_M, False); log["search10"] = clock() - t
    out["all1"], out["in1"] = c["people"][:, 0] / 10, c["people"][:, 1] / 10
    return out


if __name__ == "__main__":
    import importlib.util, resource
    here = os.path.dirname(os.path.abspath(__file__))
    def mod(name):
        s = importlib.util.spec_from_file_location("m_" + name[:2], os.path.join(here, name)); x = importlib.util.module_from_spec(s); s.loader.exec_module(x); return x
    work = sys.argv[1]; net, sm = mod("12_frontage.py").load(work); read = lambda f: (lambda z: {k: z[k] for k in z.files})(np.load(os.path.join(work, f))); log = {}
    c = read("context.npz"); w = np.load(os.path.join(work, "ways.npz")); ref, way_id = w["ref"], w["way_id"]; allowed, lost = ra_turns.find(net, ref[net["c0"]], ref[net["c1"]], way_id, c["turns"]); del ref; log["barredTurnsAt"] = len(allowed); log["barsNotPlaced"] = lost
    r = solve(mod("15_reach.py"), net, sm, read("passes.npz"), mod("10_graph.py").contract, c["way_name"], read("people.npz"), allowed, log); np.savez(os.path.join(work, "catchment.npz"), **r)
    n = len(r["place"]); some = r["all3"][:n] >= 1000; print(json.dumps({"places": n, "divided": len(r["side_place"]), "withPeople": int(some.sum()), "medianShare3km": round(float(np.median(r["in3"][:n][some] / r["all3"][:n][some])), 4) if some.any() else None,
                      "log": {k: float(f"{v:.4g}") for k, v in log.items()}, "peakGB": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024 / 1e9, 2)}))
