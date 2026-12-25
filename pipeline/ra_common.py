# -*- coding: utf-8 -*-
"""Shared helpers of the roadaccessibility pipeline: class codes, flags, H3 bit helpers and line sampling."""
import numpy as np

CLASSES = ["C1", "C2", "C3", "C4", "C5", "C6", "S", "U"]
CODE = {c: i for i, c in enumerate(CLASSES)}

F_ONEWAY, F_REVERSE, F_BRIDGE, F_TUNNEL, F_PRIVATE, F_LINK, F_ROUNDABOUT = 1, 2, 4, 8, 16, 32, 64

EARTH_R_M = 6371008.8  # mean Earth radius used by Yolk for straight-line distance


def haversine_m(lat1, lon1, lat2, lon2):
    """Great-circle distance in metres (numpy arrays or scalars, degrees)."""
    p1, p2 = np.radians(lat1), np.radians(lat2)
    dphi, dlmb = p2 - p1, np.radians(lon2) - np.radians(lon1)
    a = np.sin(dphi / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dlmb / 2) ** 2
    return 2 * EARTH_R_M * np.arcsin(np.sqrt(a))


def h3_parent(cells, res):
    """Parent cells at a coarser resolution, by bit operations on the 64-bit H3 index.

    Resolution lives in bits 52-55; the digit of resolution r lives in 3 bits at offset 3 * (15 - r).
    A parent keeps the digits up to its resolution and has every finer digit set to 7.
    """
    c = np.asarray(cells, dtype=np.uint64)
    c = (c & ~np.uint64(0xF << 52)) | np.uint64(res << 52)
    return c | np.uint64((1 << (3 * (15 - res))) - 1)


def sample_points(lat, lon, offsets, step_m):
    """Points along many polylines at most step_m apart (vertices always included).

    lat, lon: coordinates of all ways, concatenated. offsets: start index of each way, plus the total at the end.
    Returns (sample_lat, sample_lon, way_index_of_each_sample).
    """
    n_ways = len(offsets) - 1
    counts = np.diff(offsets)
    way_of_node = np.repeat(np.arange(n_ways), counts)
    last = np.zeros(len(lat), dtype=bool)
    last[offsets[1:][counts > 0] - 1] = True          # last node of each way has no segment after it
    seg = np.nonzero(~last)[0]
    la1, lo1, la2, lo2 = lat[seg], lon[seg], lat[seg + 1], lon[seg + 1]
    pieces = np.maximum(1, np.ceil(haversine_m(la1, lo1, la2, lo2) / step_m)).astype(np.int64)
    rep = np.repeat(np.arange(len(seg)), pieces)
    k = np.arange(len(rep)) - np.repeat(np.cumsum(pieces) - pieces, pieces)
    t = k / pieces[rep]
    s_lat = np.concatenate([la1[rep] + (la2[rep] - la1[rep]) * t, lat[last]])
    s_lon = np.concatenate([lo1[rep] + (lo2[rep] - lo1[rep]) * t, lon[last]])
    s_way = np.concatenate([way_of_node[seg][rep], way_of_node[last]])
    return s_lat, s_lon, s_way


def side_of_point(lat, lon, cell_lat, cell_lon, bearing, offset):
    """Side of a divided road a point stands on, and the direction (degrees) of the traffic that reaches that side.

    bearing and offset are the axis10 values of the point's level-10 cell. Traffic drives on the left.
    """
    k = np.radians(1) * EARTH_R_M; a = np.radians(bearing)
    x, y = (lon - cell_lon) * k * np.cos(np.radians(cell_lat)), (lat - cell_lat) * k
    right_of_axis = x * np.cos(a) - y * np.sin(a) - offset
    return ("B", (bearing + 180) % 360) if right_of_axis > 0 else ("A", bearing % 360)
