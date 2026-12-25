# -*- coding: utf-8 -*-
"""RA-03: how long the reach search takes in a dense, a middle and a sparse province, with SciPy and with the native helper.

usage: python3 -I pipeline/03_timing.py <work_dir> <provinces.geojson> <parameters.json> <out timing.json> [<steps.json with the seconds and memory of the national steps>]
"""
import sys, os, json, time, resource, importlib.util

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
import ra_native as nat
from ra_common import EARTH_R_M, h3_parent


def mod(name):
    s = importlib.util.spec_from_file_location("m_" + name[:2], os.path.join(HERE, name)); x = importlib.util.module_from_spec(s); s.loader.exec_module(x); return x


if __name__ == "__main__":
    work, boundary, P, out = sys.argv[1], sys.argv[2], json.load(open(sys.argv[3], encoding="utf-8")), sys.argv[4]
    F, G, R = mod("12_frontage.py"), mod("10_graph.py"), mod("15_reach.py"); net, sm = F.load(work)
    z = np.load(os.path.join(work, "passes.npz")); ps = {k: z[k] for k in z.files}; codes, p8, pc = G.province_lookup(boundary)
    p9 = R.places(net, sm, ps, 9); g, ptr, nd, a, b = R.network(net, sm, G.contract, p9, p9); N = len(g["rptr"]) - 1; T = p9
    cells = p9["cells"][p9["row"]]; pr = G.province_of(cells, p8, pc); rng = np.random.default_rng(3); res = {}
    tail = np.repeat(np.arange(N, dtype=np.int64), np.diff(g["rptr"])); o = np.lexsort((g["rw"], g["radj"], tail)); t, h, w = tail[o], g["radj"][o].astype(np.int64), g["rw"][o]
    f = np.concatenate([[True], (t[1:] != t[:-1]) | (h[1:] != h[:-1])]); A = coo_matrix((w[f].astype(np.float64), (t[f], h[f])), shape=(N, N)).tocsr()
    for name, code in (("dense", "BKK"), ("middle", "KKN"), ("sparse", "MSN")):
        here = np.nonzero(pr == codes.index(code))[0]; job = np.sort(rng.choice(here, min(2000, len(here)), replace=False)); cnt = np.diff(ptr)[job]; jp = np.concatenate([[0], np.cumsum(cnt)])
        jn = nd[np.repeat(ptr[job] - jp[:-1], cnt) + np.arange(jp[-1])]; J = {"lat": p9["lat"][job], "lon": p9["lon"][job], "self": job, "ptr": jp, "node": jn}
        t0 = time.perf_counter(); nat.reach(g, T, J, P["reachRadiiM"][1:], 0, 0, EARTH_R_M); t1 = time.perf_counter()
        few = job[:40]; src = nd[ptr[few]]; t2 = time.perf_counter(); dijkstra(A, indices=src, limit=P["reachRadiiM"][2]); t3 = time.perf_counter()
        res[code] = {"kind": name, "cellsWithStartPoint": int(len(here)), "nativeCellsPerSecond": round(len(job) / (t1 - t0), 1), "scipyCellsPerSecond": round(len(few) / (t3 - t2), 1)}
    doc = {"schema": "roadaccessibility-timing/1", "machine": {"cpus": os.cpu_count()}, "graph": {"nodes": N, "arcs": int(len(g["radj"]))}, "placesLevel9": int(len(cells)),
           "directedSearch5km": res, "nationalSteps": json.load(open(sys.argv[5], encoding="utf-8")) if len(sys.argv) > 5 else None,
           "note": "native uses all CPUs of the machine; SciPy runs on one CPU over the national graph and returns one row of the whole graph per place"}
    with open(out, "w", encoding="utf-8", newline="\n") as fo: fo.write(json.dumps(doc, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    print(json.dumps(doc["directedSearch5km"]))
