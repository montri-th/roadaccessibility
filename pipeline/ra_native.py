# -*- coding: utf-8 -*-
"""Python access to pipeline/native/ra_native.c. The library is compiled once per source version into a temporary folder."""
import ctypes, hashlib, os, subprocess, tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "native", "ra_native.c")
FLAGS = ["-O3", "-march=x86-64-v2", "-fopenmp", "-shared", "-fPIC"]
_lib = None


def lib():
    global _lib
    if _lib is None:
        tag = hashlib.sha256(open(SRC, "rb").read() + " ".join(FLAGS).encode()).hexdigest()[:16]
        so = os.path.join(tempfile.gettempdir(), f"ra_native_{tag}.so")
        if not os.path.exists(so):
            tmp = f"{so}.{os.getpid()}"
            subprocess.run(["gcc", *FLAGS, "-o", tmp, SRC, "-lm"], check=True); os.replace(tmp, so)
        _lib = ctypes.CDLL(so)
    return _lib


def _p(a):
    return a.ctypes.data_as(ctypes.c_void_p)


def csr(n, tail, head, *cols):
    """Arcs grouped by tail. Returns ptr, head and each column in that order."""
    order = np.argsort(tail, kind="stable")
    ptr = np.zeros(n + 1, dtype=np.int64); np.cumsum(np.bincount(tail, minlength=n), out=ptr[1:])
    return (ptr, head[order].astype(np.int32), *[c[order] for c in cols])


def nearest_source(n, u, v, w, sources, limit=np.inf):
    """Distance along undirected edges from every node to the nearest source (inf when none within limit)."""
    ptr, adj, ww = csr(n, np.concatenate([u, v]), np.concatenate([v, u]), np.concatenate([w, w]).astype(np.float64))
    src = np.unique(np.asarray(sources)).astype(np.int32); out = np.empty(n, dtype=np.float64)
    lib().nearest_source(ctypes.c_int64(n), _p(ptr), _p(adj), _p(ww), ctypes.c_int64(len(src)), _p(src), ctypes.c_double(limit), _p(out))
    return out


def bridges(n, u, v):
    """True for every edge whose removal splits its connected part."""
    m = len(u); e = np.arange(m, dtype=np.int32)
    ptr, adj, eid = csr(n, np.concatenate([u, v]), np.concatenate([v, u]), np.concatenate([e, e]))
    out = np.zeros(m, dtype=np.uint8)
    if lib().bridges(ctypes.c_int64(n), _p(ptr), _p(adj), _p(eid), _p(out)):
        raise MemoryError("bridges")
    return out.astype(bool)


def circuits(n, u, v, length, want, limit):
    """Length of the shortest round through each wanted edge that comes back by other edges; inf where none is within limit."""
    m = len(u); e = np.arange(m, dtype=np.int32); length = np.asarray(length, dtype=np.float64); u, v = np.asarray(u, dtype=np.int32), np.asarray(v, dtype=np.int32)
    ptr, adj, eid, w = csr(n, np.concatenate([u, v]), np.concatenate([v, u]), np.concatenate([e, e]), np.concatenate([length, length])); out = np.empty(m, dtype=np.float64); want = np.asarray(want, dtype=np.uint8)
    if lib().circuits(ctypes.c_int64(n), _p(ptr), _p(adj), _p(eid), _p(w), ctypes.c_int64(m), _p(u), _p(v), _p(length), _p(want), ctypes.c_double(limit), _p(out)):
        raise MemoryError("circuits")
    return out


def single_entrance(nc, a, b, blen, own, roots, limit):
    ptr, adj, bl = csr(nc, np.concatenate([a, b]), np.concatenate([b, a]), np.concatenate([blen, blen]).astype(np.float64))
    own = own.astype(np.float64); roots = np.asarray(roots, dtype=np.int32); out = np.empty(nc, dtype=np.float64)
    r = lib().single_entrance(ctypes.c_int64(nc), _p(ptr), _p(adj), _p(bl), _p(own), ctypes.c_int64(len(roots)), _p(roots), ctypes.c_double(limit), _p(out))
    if r:
        raise RuntimeError(f"single_entrance returned {r}")
    return out


def _xyz(lat, lon):
    return np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], axis=1).astype(np.float64).copy(order="C")


def reach(net, targets, jobs, radius_m, n_undirected, sector_radius, earth_r):
    """See ra_native.c. net: rptr, radj, rw, uptr, uadj, uw, node_target. targets: lat, lon (degrees). jobs: lat, lon, self, ptr, node.

    Returns a dict of counts: got, all (jobs x radii), got_any_direction, sector_got, sector_all, drive_m, straight_m.
    """
    lat, lon = np.radians(targets["lat"]), np.radians(targets["lon"]); nt = len(lat); jlat, jlon = np.radians(jobs["lat"]), np.radians(jobs["lon"]); nj = len(jlat)
    size = max(radius_m) / 2 / earth_r; lat0, lon0 = lat.min() - size, lon.min() - size
    iy, ix = np.floor((lat - lat0) / size).astype(np.int64), np.floor((lon - lon0) / size).astype(np.int64)
    nlat, nlon = int(iy.max()) + 1, int(ix.max()) + 1
    b = iy * nlon + ix; bcell = np.argsort(b, kind="stable").astype(np.int32)
    bptr = np.zeros(nlat * nlon + 1, dtype=np.int64); np.cumsum(np.bincount(b, minlength=nlat * nlon), out=bptr[1:])
    nr, nu = len(radius_m), n_undirected; out_n = np.zeros((nj, 2 * nr + nu + 12), dtype=np.int32); out_d = np.zeros((nj, 2), dtype=np.float64)
    rad = np.asarray(radius_m, dtype=np.float64); txyz, jxyz = _xyz(lat, lon), _xyz(jlat, jlon); js = jobs["self"].astype(np.int32); jp = jobs["ptr"].astype(np.int64); jn = jobs["node"].astype(np.int32)
    I, D, i4 = ctypes.c_int64, ctypes.c_double, ctypes.c_int32
    bad = lib().reach(I(len(net["rptr"]) - 1), _p(net["rptr"]), _p(net["radj"]), _p(net["rw"]), _p(net["uptr"]), _p(net["uadj"]), _p(net["uw"]), _p(net["node_target"]),
                      I(nt), _p(txyz), _p(lat), _p(lon), _p(bptr), _p(bcell), D(lat0), D(lon0), D(size), i4(nlat), i4(nlon),
                      I(nj), _p(jxyz), _p(jlat), _p(jlon), _p(js), _p(jp), _p(jn), i4(nr), i4(nu), i4(sector_radius), _p(rad), D(earth_r), _p(out_n), _p(out_d))
    if bad:
        raise MemoryError("reach")
    k = 2 * nr + nu
    return {"got": out_n[:, :nr], "all": out_n[:, nr:2 * nr], "got_any_direction": out_n[:, 2 * nr:k], "sector_got": out_n[:, k:k + 6], "sector_all": out_n[:, k + 6:k + 12], "drive_m": out_d[:, 0], "straight_m": out_d[:, 1]}


def bins(lat, lon, size):
    """Targets (radians) sorted into the cells of a lat/lon grid of `size` radians."""
    lat0, lon0 = lat.min() - size, lon.min() - size; iy, ix = np.floor((lat - lat0) / size).astype(np.int64), np.floor((lon - lon0) / size).astype(np.int64)
    ny, nx = int(iy.max()) + 1, int(ix.max()) + 1; b = iy * nx + ix; ptr = np.zeros(ny * nx + 1, dtype=np.int64); np.cumsum(np.bincount(b, minlength=ny * nx), out=ptr[1:])
    return lat0, lon0, ny, nx, ptr, np.argsort(b, kind="stable").astype(np.int32)


def catchment(net, targets, jobs, inner, outer, earth_r, outbound=True, mask_bytes=0, labels=0, far=150.0):
    """See ra_native.c. net: rptr, radj, rw, rname, fptr, fadj, fw, lat, lon (nodes, degrees), node_target. targets: lat, lon, people. jobs: lat, lon, self, front (the row of the name of the road in front, 0 none), ptr, node.

    Returns people (jobs x 7), n (targets in the inner circle), inbound and outbound bits, the names and directions people come in by, and how near
    to the edge of the inner circle the closest target lies, as a share of its radius.
    """
    lat, lon = np.radians(targets["lat"]), np.radians(targets["lon"]); jlat, jlon = np.radians(jobs["lat"]), np.radians(jobs["lon"]); nj = len(jlat); size = outer / 2 / earth_r
    lat0, lon0, ny, nx, bptr, bcell = bins(lat, lon, size); txyz, jxyz = _xyz(lat, lon), _xyz(jlat, jlon); w = targets["people"].astype(np.float64); near = ctypes.c_double(0)
    P = np.zeros((nj, 7)); n = np.zeros(nj, dtype=np.int32); bits = np.zeros((nj, 2, max(mask_bytes, 1)), dtype=np.uint8); lab = np.zeros((nj, max(labels, 1)), dtype=np.int32); labp = np.zeros((nj, max(labels, 1)))
    js, jf, jp, jn = jobs["self"].astype(np.int32), jobs["front"].astype(np.int32), jobs["ptr"].astype(np.int64), jobs["node"].astype(np.int32); la, lo = np.radians(net["lat"]), np.radians(net["lon"])
    I, D, i4 = ctypes.c_int64, ctypes.c_double, ctypes.c_int32
    bad = lib().catchment(I(len(net["rptr"]) - 1), _p(net["rptr"]), _p(net["radj"]), _p(net["rw"]), _p(net["rname"]), _p(net["fptr"]), _p(net["fadj"]), _p(net["fw"]), _p(la), _p(lo), _p(net["node_target"]),
                          I(len(lat)), _p(txyz), _p(lat), _p(lon), _p(w), _p(bptr), _p(bcell), D(lat0), D(lon0), D(size), i4(ny), i4(nx),
                          I(nj), _p(jxyz), _p(jlat), _p(jlon), _p(js), _p(jf), _p(jp), _p(jn), D(inner), D(outer), i4(int(outbound)), D(far), D(earth_r), i4(mask_bytes), i4(labels),
                          _p(P), _p(n), _p(bits), _p(lab), _p(labp), ctypes.byref(near))
    if bad:
        raise MemoryError(f"catchment returned {bad}")
    return {"people": P, "n": n, "bits_in": bits[:, 0], "bits_out": bits[:, 1], "label": lab, "label_people": labp, "tightest": near.value / 2}


def reach_sides(net, targets, jobs, a, b, radius, limit, earth_r):
    """jobs: lat, lon, self of the places on a divided road; a, b: start node of each side. Returns counts and distances from the other side, per side."""
    lat, lon = np.radians(targets["lat"]), np.radians(targets["lon"]); txyz = _xyz(lat, lon); jxyz = _xyz(np.radians(jobs["lat"]), np.radians(jobs["lon"])); nj = len(jxyz)
    js, a, b = (np.asarray(x, dtype=np.int32) for x in (jobs["self"], a, b)); out_n = np.zeros((nj, 2), dtype=np.int32); out_t = np.zeros((nj, 2), dtype=np.float64)
    I, D = ctypes.c_int64, ctypes.c_double
    bad = lib().reach_sides(I(len(net["rptr"]) - 1), _p(net["rptr"]), _p(net["radj"]), _p(net["rw"]), _p(net["node_target"]), I(len(lat)), _p(txyz),
                            I(nj), _p(jxyz), _p(js), _p(a), _p(b), D(radius), D(limit), D(earth_r), _p(out_n), _p(out_t))
    if bad:
        raise MemoryError("reach_sides")
    return out_n, out_t
