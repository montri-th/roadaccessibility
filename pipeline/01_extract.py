# -*- coding: utf-8 -*-
"""RA-02 step 1: read an OpenStreetMap file once and keep only the ways that are roads.

usage: python3 -I pipeline/01_extract.py <input.osm.pbf|.osm> <class_map.json> <out_dir>

Writes <out_dir>/ways.npz (class, flags, node references and coordinates of every kept way, in file order)
and <out_dir>/extract_meta.json (what was read, what was kept, what was left out and why).
Nothing is written into the repository; the national file is never committed.
"""
import sys, os, json, hashlib
from array import array

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import osmium
from ra_common import CODE, CLASSES, F_ONEWAY, F_REVERSE, F_BRIDGE, F_TUNNEL, F_PRIVATE, F_LINK, F_ROUNDABOUT, haversine_m


def file_sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def extract(path, cm, out_dir):
    hw, excluded = cm["highway"], set(cm["excludedHighway"])
    ex_when, priv_when = cm["excludedWhen"], cm["privateWhen"]
    fwd, rev = set(cm["onewayForward"]), set(cm["onewayReverse"])
    way_id, cls, flags = array("q"), array("B"), array("B")
    offsets, lon, lat, ref = array("q", [0]), array("d"), array("d"), array("q")
    skipped = {"excluded_highway": 0, "excluded_by_access_or_area": 0, "unknown_highway_value": 0, "fewer_than_two_located_nodes": 0}
    unknown = {}
    # nodes are read only to locate the ways; python sees ways that carry a highway tag and nothing else
    fp = (osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY).with_locations()
          .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter("highway")))
    for o in fp:
        tags = o.tags
        h = tags.get("highway")
        if h in excluded:
            skipped["excluded_highway"] += 1
            continue
        c = hw.get(h)
        if c is None:
            skipped["unknown_highway_value"] += 1
            unknown[h] = unknown.get(h, 0) + 1
            continue
        if any(tags.get(k) in v for k, v in ex_when.items()):
            skipped["excluded_by_access_or_area"] += 1
            continue
        n0 = len(lon)
        for n in o.nodes:
            if n.location.valid():
                lon.append(n.lon); lat.append(n.lat); ref.append(n.ref)
        if len(lon) - n0 < 2:
            del lon[n0:], lat[n0:], ref[n0:]
            skipped["fewer_than_two_located_nodes"] += 1
            continue
        f = 0
        ow = tags.get("oneway")
        roundabout = tags.get("junction") in ("roundabout", "circular")
        if ow in fwd or (roundabout and cm["roundaboutImpliesOneway"] and ow not in rev and ow != "no"):
            f |= F_ONEWAY
        elif ow in rev:
            f |= F_ONEWAY | F_REVERSE
        elif h == "motorway" and ow != "no":
            f |= F_ONEWAY                      # OSM convention: motorways are one-way unless tagged otherwise
        if roundabout: f |= F_ROUNDABOUT
        if tags.get("bridge") not in (None, "no"): f |= F_BRIDGE
        if tags.get("tunnel") not in (None, "no"): f |= F_TUNNEL
        if any(tags.get(k) in v for k, v in priv_when.items()): f |= F_PRIVATE
        if h.endswith("_link"): f |= F_LINK
        way_id.append(o.id); cls.append(CODE[c]); flags.append(f); offsets.append(len(lon))
    a = lambda arr, dt: np.frombuffer(arr, dtype=dt).copy() if len(arr) else np.zeros(0, dtype=dt)
    out = {"way_id": a(way_id, np.int64), "cls": a(cls, np.uint8), "flags": a(flags, np.uint8), "offsets": a(offsets, np.int64),
           "lon": a(lon, np.float64), "lat": a(lat, np.float64), "ref": a(ref, np.int64)}
    os.makedirs(out_dir, exist_ok=True)
    np.savez(os.path.join(out_dir, "ways.npz"), **out)
    # length per class
    off = out["offsets"]; n = len(out["lat"])
    seg_len = np.zeros(max(n - 1, 0)); seg_way = np.zeros(max(n - 1, 0), dtype=np.int64)
    if n > 1:
        seg_len = haversine_m(out["lat"][:-1], out["lon"][:-1], out["lat"][1:], out["lon"][1:])
        way_of_node = np.repeat(np.arange(len(off) - 1), np.diff(off))
        inner = way_of_node[:-1] == way_of_node[1:]
        seg_len, seg_way = seg_len[inner], way_of_node[:-1][inner]
    km = np.bincount(out["cls"][seg_way], weights=seg_len, minlength=len(CLASSES)) / 1000.0 if len(seg_way) else np.zeros(len(CLASSES))
    ways = np.bincount(out["cls"], minlength=len(CLASSES))
    header = osmium.io.Reader(path).header()
    meta = {
        "schema": "roadaccessibility-extract/1",
        "input": {"file": os.path.basename(path), "bytes": os.path.getsize(path), "sha256": file_sha256(path),
                  "osmReplicationTimestamp": header.get("osmosis_replication_timestamp") or "", "generator": header.get("generator") or ""},
        "classMapVersion": cm["version"],
        "kept": {"ways": int(len(out["way_id"])), "nodesOnWays": int(n)},
        "byClass": {c: {"ways": int(ways[i]), "km": round(float(km[i]), 1)} for i, c in enumerate(CLASSES)},
        "flags": {"oneway": int((out["flags"] & F_ONEWAY > 0).sum()), "private": int((out["flags"] & F_PRIVATE > 0).sum()),
                  "bridge": int((out["flags"] & F_BRIDGE > 0).sum()), "tunnel": int((out["flags"] & F_TUNNEL > 0).sum()),
                  "roundabout": int((out["flags"] & F_ROUNDABOUT > 0).sum())},
        "skipped": skipped,
        "unknownHighwayValues": dict(sorted(unknown.items(), key=lambda kv: (-kv[1], kv[0]))[:40]),
    }
    with open(os.path.join(out_dir, "extract_meta.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(meta, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    return meta


if __name__ == "__main__":
    src, cm_path, out_dir = sys.argv[1], sys.argv[2], sys.argv[3]
    m = extract(src, json.load(open(cm_path, encoding="utf-8")), out_dir)
    print(json.dumps({"kept": m["kept"], "byClass": m["byClass"], "skipped": m["skipped"]}, ensure_ascii=False))
