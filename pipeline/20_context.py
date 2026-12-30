# -*- coding: utf-8 -*-
"""RA-50: what the reach of a place is told with — the names of the roads, and what can lie between two places.

usage: python3 -I pipeline/20_context.py <input.osm.pbf|.osm> <work_dir with ways.npz>

Reads the same country file as 01_extract.py. A road keeps its Thai and English name, or its number when it has no name.
Between two places can lie: a river, a named canal, a railway on the ground, a motorway on the ground, the coast, or a large
area with no way through that everyone may use (a lake, an airfield, military land, a campus, a park or a golf course).
Lines and outlines are kept as they are drawn, simplified by TOLERANCE_M; nothing here says that a line stops anybody.
Writes work_dir/context.npz and work_dir/names.json.
"""
import sys, os, json, re

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import osmium
import shapely
from ra_common import EARTH_R_M

RIVER, CANAL, RAIL, MOTORWAY, COAST, WATER, AIRFIELD, MILITARY, CAMPUS, PARK = range(1, 11)
KINDS = {RIVER: "river", CANAL: "canal", RAIL: "rail", MOTORWAY: "motorway", COAST: "coast", WATER: "water", AIRFIELD: "airfield", MILITARY: "military", CAMPUS: "campus", PARK: "park"}
LEAST_KM2 = {WATER: 0.15, AIRFIELD: 0.3, MILITARY: 0.2, CAMPUS: 0.2, PARK: 0.2}
TOLERANCE_M = 12.0
KEYS = ("highway", "waterway", "railway", "natural", "aeroway", "landuse", "leisure", "amenity", "military")
THAI = re.compile("[\u0e00-\u0e7f]")


def names_of(tags):
    """(Thai, English) as the source writes them; a road with a number only is called by it."""
    name, th, en = (tags.get(k) or "" for k in ("name", "name:th", "name:en"))
    th = th or (name if THAI.search(name) else ""); en = en or ("" if THAI.search(name) else name)
    return " ".join(th.split()), " ".join(en.split())


def road_name(tags):
    th, en = names_of(tags); ref = " ".join((tags.get("ref") or "").replace(";", " ").split()[:1])
    if not th and not en and ref:
        return f"ทางหลวงหมายเลข {ref}" if ref.isdigit() else ref, f"Highway {ref}" if ref.isdigit() else ref
    return th, en


def on_ground(tags):
    return tags.get("bridge") in (None, "no") and tags.get("tunnel") in (None, "no")


def line_kind(tags):
    w = tags.get("waterway")
    if w == "river" and tags.get("tunnel") in (None, "no"): return RIVER
    if w == "canal" and tags.get("tunnel") in (None, "no") and any(names_of(tags)): return CANAL
    if tags.get("railway") == "rail" and on_ground(tags) and tags.get("service") is None: return RAIL
    if tags.get("highway") == "motorway" and on_ground(tags): return MOTORWAY
    if tags.get("natural") == "coastline": return COAST
    return 0


def area_kind(tags):
    if tags.get("natural") == "water" and tags.get("water") not in ("river", "stream", "canal"): return WATER
    if tags.get("aeroway") == "aerodrome": return AIRFIELD
    if tags.get("landuse") == "military" or tags.get("military") in ("base", "barracks", "training_area"): return MILITARY
    if tags.get("amenity") == "university": return CAMPUS
    if tags.get("leisure") in ("park", "golf_course"): return PARK
    return 0


class Table:
    """Pairs of names, each stored once; 0 is no name."""
    def __init__(self): self.rows, self.at = [["", ""]], {("", ""): 0}
    def put(self, pair):
        if pair not in self.at: self.at[pair] = len(self.rows); self.rows.append(list(pair))
        return self.at[pair]


def simplify(lon, lat):
    """The points that stay when the line may move by TOLERANCE_M."""
    k = np.radians(1) * EARTH_R_M; x, y = np.asarray(lon) * k * np.cos(np.radians(np.mean(lat))), np.asarray(lat) * k; s = shapely.simplify(shapely.linestrings(np.column_stack([x, y])), TOLERANCE_M, preserve_topology=False)
    keep = {tuple(p) for p in shapely.get_coordinates(s)}; k = np.array([tuple(p) in keep for p in np.column_stack([x, y])]); k[0] = k[-1] = True
    return np.asarray(lon)[k], np.asarray(lat)[k]


def km2(rings):
    """Area inside the outer lines of one object; 0 when they do not close."""
    lat0 = float(np.mean(rings[0][1])); k = np.radians(1) * EARTH_R_M / 1000
    lines = [shapely.linestrings(np.column_stack([np.asarray(lo) * k * np.cos(np.radians(lat0)), np.asarray(la) * k])) for lo, la in rings if len(lo) > 1]
    return float(shapely.area(shapely.polygonize(lines))) if lines else 0.0


def turns(path):
    """Turns that are not allowed all day: (from way, via node, to way, 1 when it is the only turn allowed). Others are counted, not used."""
    rows, out = [], {"via_way": 0, "sometimes_only": 0, "not_for_cars": 0, "incomplete": 0}
    for r in osmium.FileProcessor(path, osmium.osm.RELATION).with_filter(osmium.filter.TagFilter(("type", "restriction"))):
        what = r.tags.get("restriction") or r.tags.get("restriction:motorcar") or ""
        if not what.startswith(("no_", "only_")): out["sometimes_only" if r.tags.get("restriction:conditional") else "not_for_cars"] += 1; continue
        if set((r.tags.get("except") or "").replace(" ", "").split(";")) & {"motorcar", "motor_vehicle", "vehicle"}: out["not_for_cars"] += 1; continue
        m = {k: [(x.type, x.ref) for x in r.members if x.role == k] for k in ("from", "via", "to")}
        if any(t == "w" for t, _ in m["via"]): out["via_way"] += 1; continue
        if len(m["via"]) != 1 or not m["from"] or not m["to"] or any(t != "w" for t, _ in m["from"] + m["to"]): out["incomplete"] += 1; continue
        rows += [(f, m["via"][0][1], t, int(what.startswith("only_"))) for _, f in m["from"] for _, t in m["to"]]
    return np.array(sorted(set(rows)), dtype=np.int64).reshape(-1, 4), out


def context(path, way_id):
    """Name of every kept way (row of the table) and the lines that can lie between places."""
    table = Table(); ids, rows = [], []; lines = []; objects = []                                    # objects: (kind, name row, [(lon, lat), …])
    members, relations = {}, []
    for r in osmium.FileProcessor(path, osmium.osm.RELATION).with_filter(osmium.filter.KeyFilter(*KEYS)):
        if r.tags.get("type") not in ("multipolygon", "boundary"): continue
        k = area_kind(r.tags)
        if not k: continue
        relations.append([k, table.put(names_of(r.tags)), []])
        for m in r.members:
            if m.type == "w" and m.role in ("outer", ""): members.setdefault(m.ref, []).append(len(relations) - 1)
    fp = (osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY).with_locations()
          .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter(*KEYS)))
    for o in fp:
        tags = o.tags
        if tags.get("highway"):
            pair = road_name(tags)
            if any(pair): ids.append(o.id); rows.append(table.put(pair))
        k = line_kind(tags); a = 0 if k else area_kind(tags)
        if not k and not a: continue
        p = [(n.lon, n.lat) for n in o.nodes if n.location.valid()]
        if len(p) < 2: continue
        if k: lines.append((k, table.put(road_name(tags) if k == MOTORWAY else names_of(tags)), *zip(*p)))
        elif o.is_closed() and len(p) > 3: objects.append([a, table.put(names_of(tags)), [tuple(zip(*p))]])
    if members:                                                                                        # outer lines of the relations, tagged or not
        fp = (osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY).with_locations()
              .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.IdFilter(members)))
        for o in fp:
            p = [(n.lon, n.lat) for n in o.nodes if n.location.valid()]
            if len(p) > 1:
                for i in members[o.id]: relations[i][2].append(tuple(zip(*p)))
    for k, name, rings in [*objects, *relations]:
        if rings and km2(rings) >= LEAST_KM2[k]: lines += [(k, name, lo, la) for lo, la in rings]
    lines.sort(key=lambda x: (x[0], x[1], x[2][0], x[3][0], len(x[2])))
    out, seen = [], set()
    for k, name, lo, la in lines:                                                                      # one outline drawn as a way and as a relation counts once
        lo, la = simplify(lo, la); key = (k, tuple(np.round(lo, 6)), tuple(np.round(la, 6)))
        if key not in seen: seen.add(key); out.append((k, name, lo, la))
    ids, rows = np.array(ids, dtype=np.int64), np.array(rows, dtype=np.int64); o = np.argsort(ids, kind="stable"); ids, rows = ids[o], rows[o]
    i = np.minimum(np.searchsorted(ids, way_id), max(len(ids) - 1, 0)); name = np.where(ids[i] == way_id, rows[i], 0) if len(ids) else np.zeros(len(way_id), dtype=np.int64)
    # the table in one order that does not depend on the reading order
    order = sorted(range(1, len(table.rows)), key=lambda r: table.rows[r]); new = np.zeros(len(table.rows), dtype=np.int32); new[order] = np.arange(1, len(order) + 1)
    n = np.array([len(x[2]) for x in out], dtype=np.int64)
    return {"way_name": new[name], "kind": np.array([x[0] for x in out], dtype=np.uint8), "name": new[np.array([x[1] for x in out], dtype=np.int64)] if out else np.zeros(0, np.int32),
            "offsets": np.concatenate([[0], np.cumsum(n)]), "lon": np.concatenate([x[2] for x in out]) if out else np.zeros(0), "lat": np.concatenate([x[3] for x in out]) if out else np.zeros(0)}, [table.rows[0]] + [table.rows[r] for r in order]


if __name__ == "__main__":
    src, work = sys.argv[1], sys.argv[2]; w = np.load(os.path.join(work, "ways.npz")); way_id, cls = w["way_id"], w["cls"]
    c, table = context(src, way_id); c["turns"], left_out = turns(src); np.savez(os.path.join(work, "context.npz"), **c)
    with open(os.path.join(work, "names.json"), "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(table, ensure_ascii=False))
    print(json.dumps({"turns": len(c["turns"]), "onlyTurns": int(c["turns"][:, 3].sum()), "turnsLeftOut": left_out, "names": len(table) - 1, "namedWays": {f"class{k}": [int((c["way_name"][cls == k] > 0).sum()), int((cls == k).sum())] for k in range(8)},
                      "lines": {KINDS[k]: [int((c["kind"] == k).sum()), int(np.diff(c["offsets"])[c["kind"] == k].sum())] for k in KINDS}}, ensure_ascii=False))
