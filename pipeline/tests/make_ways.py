# -*- coding: utf-8 -*-
"""Build small road networks with known answers for the tests: ways given in metres around a point near Bangkok."""
import math
import numpy as np
from ra_common import CODE, F_ONEWAY, F_REVERSE, F_BRIDGE, F_LINK

LAT0, LON0 = 13.75, 100.50
M_LAT = math.pi * 6371008.8 / 180
M_LON = M_LAT * math.cos(math.radians(LAT0))


def ways(specs):
    """specs: list of (class, [(x, y), ...], options) with options among oneway, reverse, bridge, link."""
    ref = {}; out = {k: [] for k in ("way_id", "cls", "flags", "lon", "lat", "ref")}; off = [0]
    for i, s in enumerate(specs):
        cls, pts = s[0], s[1]; opt = s[2] if len(s) > 2 else ()
        f = (F_ONEWAY if "oneway" in opt or "reverse" in opt else 0) | (F_REVERSE if "reverse" in opt else 0) | (F_BRIDGE if "bridge" in opt else 0) | (F_LINK if "link" in opt else 0)
        out["way_id"].append(1000 + i); out["cls"].append(CODE[cls]); out["flags"].append(f)
        for x, y in pts:
            k = (round(x, 3), round(y, 3)); out["ref"].append(ref.setdefault(k, len(ref) + 1))
            out["lon"].append(LON0 + x / M_LON); out["lat"].append(LAT0 + y / M_LAT)
        off.append(len(out["ref"]))
    t = {"way_id": np.int64, "cls": np.uint8, "flags": np.uint8, "lon": np.float64, "lat": np.float64, "ref": np.int64}
    w = {k: np.array(v, dtype=t[k]) for k, v in out.items()}; w["offsets"] = np.array(off, dtype=np.int64)
    return w


def grid(n, step, cls="C6"):
    """n x n streets crossing every `step` metres, two-way."""
    s = (n - 1) * step / 2; line = [i * step - s for i in range(n)]
    return [(cls, [(x, y) for y in line]) for x in line] + [(cls, [(x, y) for x in line]) for y in line]


def node_at(net, x, y):
    d = (net["node_lat"] - (LAT0 + y / M_LAT)) ** 2 + (net["node_lon"] - (LON0 + x / M_LON)) ** 2
    i = int(np.argmin(d)); assert d[i] < 1e-10, (x, y, "no node here")
    return i
