# -*- coding: utf-8 -*-
"""Print a short Markdown summary of receipts/census.json for the workflow run page."""
import sys, json

c = json.load(open(sys.argv[1], encoding="utf-8")); t = c["touchedInsideBoundary"]; b = c["cellsInBoundary"]
print("## Census of road-touched H3 cells\n")
print(f"Source: OpenStreetMap contributors (ODbL 1.0) via Geofabrik · file `{c['input']['file']}` · data up to {c['input']['osmReplicationTimestamp'] or 'not stated'} · Thailand\n")
print("| H3 level | cells in the boundary | C1–C5 | C1–C6 | incl. service and track | service or track only | no road in the source |\n|---|---|---|---|---|---|---|")
for r in ("5", "6", "7", "8", "9", "10"):
    n = b.get(r) or b["10_estimated_as_res9_x7"]; x = t[r]
    f = lambda v: f"{v:,} ({100 * v / n:.1f}%)"
    print(f"| {r} | {'about ' if r == '10' else ''}{n:,} | {f(x['backbone_c1_c5'])} | {f(x['road_c1_c6'])} | {f(x['any_incl_service_track'])} | {f(x['service_or_track_only'])} | {f(x['no_road_in_source'])} |")
print("\n| class | ways | km |\n|---|---|---|")
for k, v in c["ways"].items():
    print(f"| {k} | {v['ways']:,} | {v['km']:,.0f} |")
