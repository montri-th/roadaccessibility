#!/usr/bin/env bash
# Every national step in order: from the country file to a release in data/. Seconds and peak memory of each step go to work/steps.json.
# usage: pipeline/run_all.sh <country file.osm.pbf> <folder with district and subdistrict outlines> <data folder of the Road dataset> [timing]
set -euo pipefail
OSM="$1"; FRAMES="$2"; ROAD="$3"; W=work/run; PV=pipeline/boundaries/provinces.geojson; PM=pipeline/parameters.json
RELEASE=$(python3 -I -c "import json; print(json.load(open('pipeline/snapshot.json'))['release'])")
rm -rf data; mkdir -p "$W" receipts data/areas; : > work/steps.tsv
step() { local name="$1"; shift; echo "== $name"; /usr/bin/time -f "$name\t%e\t%M" -a -o work/steps.tsv "$@"
  python3 -I -c "import json; r=[l.rstrip('\n').split('\t') for l in open('work/steps.tsv') if l.count('\t')==2]; json.dump({a:{'seconds':float(b),'peakGB':round(int(c)/1e6,2)} for a,b,c in r}, open('work/steps.json','w'), indent=1)"; }
step extract   python3 -I pipeline/01_extract.py "$OSM" pipeline/class_map.json "$W"
step graph     python3 -I pipeline/10_graph.py "$W" "$PV" pipeline/class_map.json receipts/graph-qa.json
step frontage  python3 -I pipeline/12_frontage.py "$W" "$PM"
step fabric    python3 -I pipeline/13_fabric.py "$W" "$PV" "$PM"
step reach     python3 -I pipeline/15_reach.py "$W" "$PM"
step index     python3 -I pipeline/11_index.py "$W" "$PV"
step totals    python3 -I pipeline/16_coverage_rollup.py "$W" "$PV" "$FRAMES" "$ROAD" "$PM" data/areas receipts/coverage.json
step pack      python3 -I pipeline/17_pack.py "$W" "$PM" data receipts/release.json "$RELEASE"
step firstlook python3 -I pipeline/first_look.py "$W" "$PV" receipts/first-look.json
if [ "${4:-}" = timing ]; then step timing python3 -I pipeline/03_timing.py "$W" "$PV" "$PM" receipts/timing.json work/steps.json; fi
cat work/steps.json
