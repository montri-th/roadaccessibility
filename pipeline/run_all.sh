#!/usr/bin/env bash
# Every national step in order: from the country file to a release in data/. Seconds and peak memory of each step go to work/steps.json.
# usage: pipeline/run_all.sh <country file.osm.pbf> <folder with district and subdistrict outlines> <data folder of the Road dataset> <folder with clones of the branch-point demos> <people grid of the Resident demo> <data folder of the Administrative Area demo> [timing]
set -euo pipefail
OSM="$1"; FRAMES="$2"; ROAD="$3"; PEERS="$4"; PEOPLE="$5"; CITIES="$6"; W=work/run; PM=pipeline/parameters.json
RELEASE=$(python3 -I -c "import json; print(json.load(open('pipeline/snapshot.json'))['release'])"); ACCESS_RELEASE=$(python3 -I -c "import json; print(json.load(open('pipeline/snapshot.json'))['accessRelease'])")
rm -rf data; mkdir -p "$W" receipts data/areas; : > work/steps.tsv
step() { local name="$1"; shift; echo "== $name"; /usr/bin/time -f "$name\t%e\t%M" -a -o work/steps.tsv "$@"
  python3 -I -c "import json; r=[l.rstrip('\n').split('\t') for l in open('work/steps.tsv') if l.count('\t')==2]; json.dump({a:{'seconds':float(b),'peakGB':round(int(c)*1024/1e9,2)} for a,b,c in r}, open('work/steps.json','w'), indent=1)"; }
step extract   python3 -I pipeline/01_extract.py "$OSM" pipeline/class_map.json "$W"
step land      python3 -I pipeline/ra_land.py "$FRAMES" pipeline/boundaries/provinces.geojson "$W"
step graph     python3 -I pipeline/10_graph.py "$W" pipeline/class_map.json receipts/graph-qa.json
step frontage  python3 -I pipeline/12_frontage.py "$W" "$PM"
step fabric    python3 -I pipeline/13_fabric.py "$W" "$PM"
step streets   python3 -I pipeline/18_streets.py "$W" "$PM" pipeline/streets.json
step cities    python3 -I pipeline/19_cities.py "$W" "$CITIES"
step reach     python3 -I pipeline/15_reach.py "$W" "$PM"
step index     python3 -I pipeline/11_index.py "$W"
step totals    python3 -I pipeline/16_coverage_rollup.py "$W" "$ROAD" "$PM" data/areas receipts/coverage.json
step pack      python3 -I pipeline/17_pack.py "$W" "$PM" data receipts/release.json "$RELEASE"
step firstlook python3 -I pipeline/first_look.py "$W" receipts/first-look.json
step calibrate python3 -I pipeline/14_calibrate.py data "$ROAD" "$PM" receipts/calibration.json
step backtest  python3 -I pipeline/31_backtest.py data "$PEERS" receipts/backtest.json
step yolkpack  python3 -I pipeline/30_yolk_pack.py data work/yolk-pack receipts/yolk-pack.json
step probes    python3 -I pipeline/32_probe_points.py data yolk/probe-points.source.json work/probe-points.json 20000 work/random-points.json
step context   python3 -I pipeline/20_context.py "$OSM" "$W"
step people    python3 -I pipeline/21_people.py "$PEOPLE" "$W"
step catchment python3 -I pipeline/22_catchment.py "$W" "$PM"
step accesspack python3 -I pipeline/23_access_pack.py "$W" pipeline/snapshot.json pipeline/streets.json data/access receipts/access.json "$ACCESS_RELEASE"
if [ "${7:-}" = timing ]; then step timing python3 -I pipeline/03_timing.py "$W" "$PM" receipts/timing.json work/steps.json; fi
cat work/steps.json
