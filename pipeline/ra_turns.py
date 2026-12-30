# -*- coding: utf-8 -*-
"""Turns the source says are not allowed, taken out of the road graph before a search.

A driver who arrives at a junction by a road from which some turns are barred arrives at a copy of that junction, from which
only the allowed roads leave. Every other driver still meets the junction itself, so nothing else changes. A turn back at the
next junction stays possible, as on the street. Bars that go through a whole road between two junctions are not handled.
"""
import numpy as np


def find(net, ref_u, ref_v, way_id, turns):
    """{(edge, end by which it arrives): the edges and ends that may leave}. Ends: 0 the edge's u, 1 its v. Also the bars that could not be placed."""
    way = way_id[net["way"]]; of_way, at_node, lost = {}, {}, 0; drive = net["cls"] != 7
    for e in np.nonzero(np.isin(way, np.unique(turns[:, [0, 2]])) & drive)[0].tolist(): of_way.setdefault(int(way[e]), []).append(e)
    via = np.unique(turns[:, 1])
    for end, ref in ((0, ref_u), (1, ref_v)):
        for e in np.nonzero(np.isin(ref, via) & drive)[0].tolist(): at_node.setdefault(int(ref[e]), []).append((e, end))
    d = net["dir"]; arrives = lambda e, end: d[e] == 0 or (d[e] > 0) == (end == 1); leaves = lambda e, end: d[e] == 0 or (d[e] > 0) == (end == 0); no, only = {}, {}
    for f, v, t, one in turns.tolist():
        here = at_node.get(v, []); a = [(e, end) for e, end in here if e in of_way.get(f, ()) and arrives(e, end)]; b = [(e, end) for e, end in here if e in of_way.get(t, ()) and leaves(e, end)]
        if len(a) != 1 or not b or (f != t and len(b) != 1): lost += 1; continue                            # the road goes through the junction, or the turn is against its direction
        if f == t: b = [a[0]] if leaves(*a[0]) else []                                                       # a turn back on the same road
        if b: (only if one else no).setdefault((a[0], v), set()).update(b)
    out = {}
    for (a, v) in {**no, **only}:
        go = only.get((a, v)) or {x for x in at_node[v] if leaves(*x)} - no.get((a, v), set()); out[a] = sorted(go - {a})
    return out, lost


def split(n, u, v, l, d, src, lat, lon, allowed):
    """The edges after split_edges, with a copy of the junction for every road some turns are barred from."""
    if not allowed: return n, u, v, l, d, src, lat, lon
    u, v, d = u.copy(), v.copy(), d.copy(); edges = np.array(sorted({e for a, go in allowed.items() for e, _ in (a, *go)})); rows = np.nonzero(np.isin(src, edges))[0]
    first, last = {}, {}                                                                                      # pieces of an edge stand in order from its u to its v
    for r in rows.tolist(): first.setdefault(int(src[r]), r); last[int(src[r])] = r
    piece = lambda e, end: last[e] if end else first[e]; node = lambda e, end: int(v[piece(e, 1)] if end else u[piece(e, 0)]); add, at = [], []; place = {a: node(*a) for a in allowed}; heads = {x: (int(u[piece(*x)]) if x[1] else int(v[piece(*x)])) for go in allowed.values() for x in go}
    for (e, end), go in sorted(allowed.items()):
        p, new = piece(e, end), n + len(at); at.append(place[(e, end)]); far = int(u[p]) if end else int(v[p])
        if d[p] == 0: add.append((far, new, l[p], src[p])); d[p] = -1 if end else 1                          # arriving goes to the copy, leaving stays where it was
        elif end: v[p] = new
        else: u[p] = new
        for x in go: q = piece(*x); add.append((new, heads[x], l[q], src[q]))
    a = np.array([(x[0], x[1], x[3]) for x in add], dtype=np.int64).reshape(-1, 3); w = np.array([x[2] for x in add])
    return n + len(at), np.concatenate([u, a[:, 0]]), np.concatenate([v, a[:, 1]]), np.concatenate([l, w]), np.concatenate([d, np.ones(len(a), dtype=d.dtype)]), np.concatenate([src, a[:, 2]]), np.concatenate([lat, lat[at]]), np.concatenate([lon, lon[at]])
