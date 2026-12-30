/* Graph searches of the roadaccessibility pipeline: nearest-source distances, bridges, single-entrance groups
 * and the bounded "who can drive here" searches. Compiled on demand by ra_native.py; checked against SciPy in the tests.
 * Every search is independent of the others, so the result does not depend on the number of threads. */
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#ifdef _OPENMP
#include <omp.h>
#endif

typedef struct { double d; int32_t v; } item;
typedef struct { item *a; int64_t n, cap; } heap;

static void push(heap *h, double d, int32_t v) {
  if (h->n == h->cap) { h->cap = h->cap ? h->cap * 2 : 1024; h->a = (item *)realloc(h->a, h->cap * sizeof(item)); }
  int64_t i = h->n++;
  while (i > 0) { int64_t p = (i - 1) >> 2; if (h->a[p].d <= d) break; h->a[i] = h->a[p]; i = p; }
  h->a[i].d = d; h->a[i].v = v;
}
static item pop(heap *h) {
  item top = h->a[0], last = h->a[--h->n]; int64_t i = 0, n = h->n;
  for (;;) {
    int64_t c = 4 * i + 1, m = c; if (c >= n) break;
    for (int64_t k = c + 1; k < c + 4 && k < n; k++) if (h->a[k].d < h->a[m].d) m = k;
    if (h->a[m].d >= last.d) break;
    h->a[i] = h->a[m]; i = m;
  }
  if (n > 0) h->a[i] = last;
  return top;
}

/* distance from every node to the nearest source, along the stored arcs */
int nearest_source(int64_t n, const int64_t *ptr, const int32_t *adj, const double *w, int64_t ns, const int32_t *src, double limit, double *dist) {
  heap h = {0};
  for (int64_t i = 0; i < n; i++) dist[i] = INFINITY;
  for (int64_t i = 0; i < ns; i++) if (dist[src[i]] > 0) { dist[src[i]] = 0; push(&h, 0, src[i]); }
  while (h.n) {
    item t = pop(&h); if (t.d > dist[t.v]) continue;
    for (int64_t k = ptr[t.v]; k < ptr[t.v + 1]; k++) {
      double nd = t.d + w[k];
      if (nd <= limit && nd < dist[adj[k]]) { dist[adj[k]] = nd; push(&h, nd, adj[k]); }
    }
  }
  free(h.a); return 0;
}

/* bridges of an undirected multigraph: arcs are stored in both directions, eid is the edge each arc belongs to */
int bridges(int64_t n, const int64_t *ptr, const int32_t *adj, const int32_t *eid, uint8_t *is_bridge) {
  int32_t *disc = malloc(n * 4), *low = malloc(n * 4), *pe = malloc(n * 4), *st = malloc(n * 4); int64_t *it = malloc(n * 8);
  if (!disc || !low || !pe || !st || !it) return 1;
  memset(disc, 0xff, n * 4); int32_t time = 0;
  for (int64_t s = 0; s < n; s++) {
    if (disc[s] >= 0) continue;
    int64_t sp = 0; st[sp++] = (int32_t)s; disc[s] = low[s] = time++; pe[s] = -1; it[s] = ptr[s];
    while (sp) {
      int32_t v = st[sp - 1];
      if (it[v] < ptr[v + 1]) {
        int64_t i = it[v]++; int32_t x = adj[i], e = eid[i];
        if (e == pe[v]) continue;
        if (disc[x] < 0) { disc[x] = low[x] = time++; pe[x] = e; it[x] = ptr[x]; st[sp++] = x; }
        else if (disc[x] < low[v]) low[v] = disc[x];
      } else {
        sp--;
        if (sp) { int32_t p = st[sp - 1]; if (low[v] < low[p]) low[p] = low[v]; if (low[v] > disc[p]) is_bridge[pe[v]] = 1; }
      }
    }
  }
  free(disc); free(low); free(pe); free(st); free(it); return 0;
}

/* forest of two-edge-connected parts joined by bridges. own = road length inside each part, blen = length of the bridge of each arc.
 * out[c] = road length of the largest group that holds part c, hangs on the network by one bridge and is no longer than limit; 0 when none */
int single_entrance(int64_t nc, const int64_t *ptr, const int32_t *adj, const double *blen, const double *own, int64_t nroot, const int32_t *root, double limit, double *out) {
  int32_t *order = malloc(nc * 4), *par = malloc(nc * 4); double *pl = calloc(nc, 8), *sum = malloc(nc * 8); int64_t n = 0;
  if (!order || !par || !pl || !sum) return 1;
  for (int64_t i = 0; i < nc; i++) { par[i] = -2; sum[i] = own[i]; out[i] = 0; }
  for (int64_t r = 0; r < nroot; r++) { if (par[root[r]] != -2) continue; par[root[r]] = -1; order[n++] = root[r]; }
  for (int64_t i = 0; i < n; i++) {
    int32_t v = order[i];
    for (int64_t k = ptr[v]; k < ptr[v + 1]; k++) { int32_t x = adj[k]; if (par[x] == -2) { par[x] = v; pl[x] = blen[k]; order[n++] = x; } }
  }
  for (int64_t i = n - 1; i >= 0; i--) { int32_t v = order[i]; if (par[v] >= 0) sum[par[v]] += sum[v] + pl[v]; }
  for (int64_t i = 0; i < n; i++) {
    int32_t v = order[i], p = par[v]; if (p < 0) continue;
    double behind = sum[v] + pl[v];
    out[v] = out[p] > 0 ? out[p] : (behind <= limit ? behind : 0);
  }
  free(order); free(par); free(pl); free(sum); return n == nc ? 0 : 2;
}

/* one bounded search from a set of start nodes; settled nodes are appended to list */
typedef struct { double *dist; int32_t *stamp; int32_t now; int32_t *list; int64_t nlist, cap; heap h; } scratch;
static void search(scratch *s, const int64_t *ptr, const int32_t *adj, const float *w, int64_t ns, const int32_t *src, double limit) {
  s->now++; s->nlist = 0; s->h.n = 0;
  for (int64_t i = 0; i < ns; i++) if (s->stamp[src[i]] != s->now) { s->stamp[src[i]] = s->now; s->dist[src[i]] = 0; push(&s->h, 0, src[i]); }
  while (s->h.n) {
    item t = pop(&s->h); if (t.d > s->dist[t.v]) continue;
    if (s->nlist == s->cap) { s->cap = s->cap ? s->cap * 2 : 4096; s->list = realloc(s->list, s->cap * 4); }
    s->list[s->nlist++] = t.v;
    for (int64_t k = ptr[t.v]; k < ptr[t.v + 1]; k++) {
      double nd = t.d + w[k]; int32_t x = adj[k];
      if (nd > limit) continue;
      if (s->stamp[x] != s->now || nd < s->dist[x]) { s->stamp[x] = s->now; s->dist[x] = nd; push(&s->h, nd, x); }
    }
  }
}

/* For each place (job): which target cells inside the straight-line circle can drive to it within the same distance.
 * rptr/radj/rw = arcs reversed (search inbound), uptr/uadj/uw = undirected arcs. node_target[v] = target cell whose start point is node v, or -1.
 * Targets: unit vectors txyz, lat/lon in radians, sorted into bins (bptr, bcell) of a lat/lon grid of `bin` radians from (lat0, lon0).
 * Jobs: unit vectors jxyz, lat/lon, own target to leave out (jself, -1 none), start nodes in jptr/jnode.
 * radius: nr radii, ascending; the first nu are also searched without directions; sectors are counted at radius[sr] when sr >= 0.
 * out_n per job: nr directed counts, nr denominators, nu undirected counts, then 6 sector counts and 6 sector denominators;
 * out_d per job: driving and straight-line distance summed over the targets reached at radius[sr]. */
int reach(int64_t nn, const int64_t *rptr, const int32_t *radj, const float *rw, const int64_t *uptr, const int32_t *uadj, const float *uw, const int32_t *node_target,
          int64_t nt, const double *txyz, const double *tlat, const double *tlon, const int64_t *bptr, const int32_t *bcell, double lat0, double lon0, double bin, int32_t nlat, int32_t nlon,
          int64_t njob, const double *jxyz, const double *jlat, const double *jlon, const int32_t *jself, const int64_t *jptr, const int32_t *jnode,
          int32_t nr, int32_t nu, int32_t sr, const double *radius, double R, int32_t *out_n, double *out_d) {
  double lim2[4]; if (nr > 4) return 2;
  for (int k = 0; k < nr; k++) { double q = 2 * sin(radius[k] / (2 * R)); lim2[k] = q * q; }
  double span = radius[nr - 1] / R; int bad = 0; const int width = 2 * nr + nu + 12, sec = 2 * nr + nu;
#pragma omp parallel
  {
    scratch s; memset(&s, 0, sizeof s); s.dist = malloc(nn * 8); s.stamp = calloc(nn, 4);
    int32_t *seen = malloc(nt * 4); if (!s.dist || !s.stamp || !seen) bad = 1; else memset(seen, 0xff, nt * 4);
#pragma omp for schedule(dynamic, 64)
    for (int64_t j = 0; j < njob; j++) {
      if (bad) continue;
      int32_t self = jself[j]; int32_t *o = out_n + j * width; double *od = out_d + j * 2; memset(o, 0, width * 4); od[0] = od[1] = 0;
      const double *c = jxyz + 3 * j; double cl = cos(jlat[j]), sl = span / (cl > 0.2 ? cl : 0.2);
      int32_t y0 = (int32_t)floor((jlat[j] - span - lat0) / bin), y1 = (int32_t)floor((jlat[j] + span - lat0) / bin);
      int32_t x0 = (int32_t)floor((jlon[j] - sl - lon0) / bin), x1 = (int32_t)floor((jlon[j] + sl - lon0) / bin);
      y0 = y0 < 0 ? 0 : y0; x0 = x0 < 0 ? 0 : x0; y1 = y1 >= nlat ? nlat - 1 : y1; x1 = x1 >= nlon ? nlon - 1 : x1;
      if (x0 <= x1) for (int32_t y = y0; y <= y1; y++) for (int64_t k = bptr[(int64_t)y * nlon + x0]; k < bptr[(int64_t)y * nlon + x1 + 1]; k++) {
        int32_t t = bcell[k]; if (t == self) continue;
        double dx = txyz[3*t] - c[0], dy = txyz[3*t+1] - c[1], dz = txyz[3*t+2] - c[2], q = dx*dx + dy*dy + dz*dz;
        for (int r = 0; r < nr; r++) if (q <= lim2[r]) o[nr + r]++;
        if (sr >= 0 && q <= lim2[sr]) { double b = atan2((tlon[t] - jlon[j]) * cl, tlat[t] - jlat[j]) * 57.29577951308232 + 390.0; o[sec + 6 + ((int)(b / 60.0)) % 6]++; }
      }
      for (int pass = 0; pass < (nu > 0 ? 2 : 1); pass++) {
        if (pass == 0) search(&s, rptr, radj, rw, jptr[j + 1] - jptr[j], jnode + jptr[j], radius[nr - 1]);
        else search(&s, uptr, uadj, uw, jptr[j + 1] - jptr[j], jnode + jptr[j], radius[nu - 1]);
        int32_t mark = (int32_t)(2 * j + pass);
        for (int64_t i = 0; i < s.nlist; i++) {            /* settled in order of distance: the first start point of a target is its nearest */
          int32_t v = s.list[i], t = node_target[v]; if (t < 0 || t == self || seen[t] == mark) continue; seen[t] = mark;
          double d = s.dist[v];
          double dx = txyz[3*t] - c[0], dy = txyz[3*t+1] - c[1], dz = txyz[3*t+2] - c[2], q = dx*dx + dy*dy + dz*dz;
          if (pass == 0) {
            for (int r = 0; r < nr; r++) if (q <= lim2[r] && d <= radius[r]) o[r]++;
            if (sr >= 0 && q <= lim2[sr] && d <= radius[sr]) {
              double b = atan2((tlon[t] - jlon[j]) * cl, tlat[t] - jlat[j]) * 57.29577951308232 + 390.0; o[sec + ((int)(b / 60.0)) % 6]++;
              od[0] += d; od[1] += 2 * R * asin(sqrt(q) / 2);
            }
          } else for (int r = 0; r < nu; r++) if (q <= lim2[r] && d <= radius[r]) o[2 * nr + r]++;
        }
      }
    }
    free(s.dist); free(s.stamp); free(s.list); free(s.h.a); free(seen);
  }
  return bad;
}

/* The two sides of a divided road. For each job: one start node per side; out_n = targets inside `radius` that can reach side A and side B,
 * out_t = driving distance from the other side to A and to B (infinite beyond `limit`) */
int reach_sides(int64_t nn, const int64_t *rptr, const int32_t *radj, const float *rw, const int32_t *node_target, int64_t nt, const double *txyz,
                int64_t njob, const double *jxyz, const int32_t *jself, const int32_t *a, const int32_t *b, double radius, double limit, double R, int32_t *out_n, double *out_t) {
  double q0 = 2 * sin(radius / (2 * R)), lim2 = q0 * q0; int bad = 0;
#pragma omp parallel
  {
    scratch s; memset(&s, 0, sizeof s); s.dist = malloc(nn * 8); s.stamp = calloc(nn, 4);
    int32_t *seen = malloc(nt * 4); if (!s.dist || !s.stamp || !seen) bad = 1; else memset(seen, 0xff, nt * 4);
#pragma omp for schedule(dynamic, 64)
    for (int64_t j = 0; j < njob; j++) {
      if (bad) continue;
      const double *c = jxyz + 3 * j; int32_t *o = out_n + j * 2; o[0] = o[1] = 0;
      for (int side = 0; side < 2; side++) {
        int32_t here = side ? b[j] : a[j], other = side ? a[j] : b[j], mark = (int32_t)(2 * j + side);
        search(&s, rptr, radj, rw, 1, &here, limit);
        out_t[2 * j + side] = s.stamp[other] == s.now ? s.dist[other] : INFINITY;
        for (int64_t i = 0; i < s.nlist; i++) {
          int32_t v = s.list[i], t = node_target[v]; if (t < 0 || t == jself[j] || seen[t] == mark) continue; seen[t] = mark;
          double dx = txyz[3*t] - c[0], dy = txyz[3*t+1] - c[1], dz = txyz[3*t+2] - c[2], q = dx*dx + dy*dy + dz*dz;
          if (q <= lim2 && s.dist[v] <= radius) o[side]++;
        }
      }
    }
    free(s.dist); free(s.stamp); free(s.list); free(s.h.a); free(seen);
  }
  return bad;
}

/* Who can drive to a place, counted in people. Targets carry a weight; a target without a road has no node and is never reached.
 * For each job: people inside the circles of radius rm and ro, those that can drive in within the same distance, those of the inner circle that
 * can drive in within ro, those of the inner circle that can be driven to within rm (outbound); which targets of the inner circle are reached
 * (one bit each, in the order of the targets, inbound and outbound); and the road they come in by: the last named main road of the shortest way
 * in other than the one in front of the place (jfront: the row of its name), with the direction they come from along it (eight directions from
 * north, read `far` metres back). Those who use no other come by the road in front, or by no named main road at all. A main road used for less
 * than CROSS metres before the next one is only crossed and does not count.
 * r*: arcs reversed, with the row of the name of each arc (0 none); f*: arcs as driven. nlat/nlon: nodes in radians.
 * out_p per job: all_m, in_m, in_m_within_o, out_m, all_o, in_o, people who come in without any named main road; out_n: targets in the inner circle;
 * bits: 2 * mb bytes per job; lab per job: nl pairs of (name row * 8 + direction), labp the people of each, largest first. */
typedef struct { double *dist; int32_t *stamp; int32_t now; int32_t *prev, *arc, *lab, *anc; int8_t *dir, *on; int32_t *list; int64_t nlist, cap; heap h; } tree;
typedef struct { int32_t t; double q, b; } inside;
#define CROSS 60.0
static int by_target(const void *a, const void *b) { int32_t x = ((const inside *)a)->t, y = ((const inside *)b)->t; return (x > y) - (x < y); }
static int eighth(double lat1, double lon1, double lat2, double lon2) {
  double b = atan2((lon2 - lon1) * cos((lat1 + lat2) / 2), lat2 - lat1) * 57.29577951308232 + 382.5; return ((int)(b / 45.0)) & 7;
}
static void grow(tree *s, const int64_t *ptr, const int32_t *adj, const float *w, const int32_t *name, int64_t ns, const int32_t *src, double limit) {
  s->now++; s->nlist = 0; s->h.n = 0;
  for (int64_t i = 0; i < ns; i++) if (s->stamp[src[i]] != s->now) { s->stamp[src[i]] = s->now; s->dist[src[i]] = 0; s->prev[src[i]] = -1; s->arc[src[i]] = 0; push(&s->h, 0, src[i]); }
  while (s->h.n) {
    item t = pop(&s->h); if (t.d > s->dist[t.v]) continue;
    if (s->nlist == s->cap) { s->cap = s->cap ? s->cap * 2 : 4096; s->list = realloc(s->list, s->cap * 4); }
    s->list[s->nlist++] = t.v;
    for (int64_t k = ptr[t.v]; k < ptr[t.v + 1]; k++) {
      double nd = t.d + w[k]; int32_t x = adj[k];
      if (nd > limit) continue;
      if (s->stamp[x] != s->now || nd < s->dist[x]) { s->stamp[x] = s->now; s->dist[x] = nd; s->prev[x] = t.v; s->arc[x] = name ? name[k] : 0; push(&s->h, nd, x); }
    }
  }
}
int catchment(int64_t nn, const int64_t *rptr, const int32_t *radj, const float *rw, const int32_t *rname, const int64_t *fptr, const int32_t *fadj, const float *fw,
              const double *nlat, const double *nlon, const int32_t *node_target,
              int64_t nt, const double *txyz, const double *tlat, const double *tlon, const double *tw, const int64_t *bptr, const int32_t *bcell, double lat0, double lon0, double bin, int32_t nby, int32_t nbx,
              int64_t njob, const double *jxyz, const double *jlat, const double *jlon, const int32_t *jself, const int32_t *jfront, const int64_t *jptr, const int32_t *jnode,
              double rm, double ro, int32_t outbound, double far, double R, int32_t mb, int32_t nl, double *out_p, int32_t *out_n, uint8_t *bits, int32_t *lab, double *labp, double *tightest) {
  double a = 2 * sin(rm / (2 * R)), b2 = 2 * sin(ro / (2 * R)); const double lm = a * a, lo = b2 * b2, span = ro / R; int bad = 0; double closest = 1;
#pragma omp parallel reduction(min : closest)
  {
    tree s; memset(&s, 0, sizeof s); s.dist = malloc(nn * 8); s.stamp = calloc(nn, 4); s.prev = malloc(nn * 4); s.arc = malloc(nn * 4); s.lab = malloc(nn * 4); s.anc = malloc(nn * 4); s.dir = malloc(nn); s.on = malloc(nn);
    int32_t *seen = malloc(nt * 4), *slot = malloc(nt * 4); int64_t cap = 4096, ncode = 0, ccap = 256; inside *in = malloc(cap * sizeof(inside)); int32_t *code = malloc(ccap * 4); double *cp = malloc(ccap * 8);
    if (!s.dist || !s.stamp || !s.prev || !s.arc || !s.lab || !s.anc || !s.dir || !s.on || !seen || !slot || !in || !code || !cp) bad = 1; else { memset(seen, 0xff, nt * 4); memset(slot, 0xff, nt * 4); }
#pragma omp for schedule(dynamic, 64)
    for (int64_t j = 0; j < njob; j++) {
      if (bad) continue;
      double *o = out_p + 7 * j; memset(o, 0, 7 * 8); int64_t m = 0; ncode = 0; int32_t self = jself[j];
      const double *c = jxyz + 3 * j; double cl = cos(jlat[j]), sl = span / (cl > 0.2 ? cl : 0.2);
      int32_t y0 = (int32_t)floor((jlat[j] - span - lat0) / bin), y1 = (int32_t)floor((jlat[j] + span - lat0) / bin);
      int32_t x0 = (int32_t)floor((jlon[j] - sl - lon0) / bin), x1 = (int32_t)floor((jlon[j] + sl - lon0) / bin);
      y0 = y0 < 0 ? 0 : y0; x0 = x0 < 0 ? 0 : x0; y1 = y1 >= nby ? nby - 1 : y1; x1 = x1 >= nbx ? nbx - 1 : x1;
      if (x0 <= x1) for (int32_t y = y0; y <= y1; y++) for (int64_t k = bptr[(int64_t)y * nbx + x0]; k < bptr[(int64_t)y * nbx + x1 + 1]; k++) {
        int32_t t = bcell[k]; double dx = txyz[3*t] - c[0], dy = txyz[3*t+1] - c[1], dz = txyz[3*t+2] - c[2], q = dx*dx + dy*dy + dz*dz;
        if (q <= lo) o[4] += tw[t];
        double e = fabs(q / lm - 1); if (e < closest) closest = e;
        if (q > lm) continue;
        o[0] += tw[t]; if (m == cap) { cap *= 2; in = realloc(in, cap * sizeof(inside)); } in[m].t = t; in[m].q = q; m++;
      }
      out_n[j] = (int32_t)m; if (mb && m > 8 * (int64_t)mb) { bad = 2; continue; }
      if (mb) { qsort(in, m, sizeof(inside), by_target); for (int64_t i = 0; i < m; i++) slot[in[i].t] = (int32_t)i; }
      for (int pass = 0; pass < (outbound ? 2 : 1); pass++) {
        if (pass == 0) grow(&s, rptr, radj, rw, rname, jptr[j + 1] - jptr[j], jnode + jptr[j], ro); else grow(&s, fptr, fadj, fw, 0, jptr[j + 1] - jptr[j], jnode + jptr[j], rm);
        int32_t mark = (int32_t)(2 * j + pass); uint8_t *bit = bits + (2 * j + pass) * (int64_t)mb;
        for (int64_t i = 0; i < s.nlist; i++) {
          int32_t v = s.list[i], p = s.prev[v]; double d = s.dist[v];
          if (pass == 0 && nl) {                                      /* parents are settled first, so the label of the road is ready */
            int32_t f = jfront[j], q = p, name = s.arc[v];
            if (p >= 0 && s.lab[p] && s.lab[p] != f && s.on[p] && name != s.lab[p] && s.dist[p] - s.dist[s.anc[p]] < CROSS) q = s.anc[p];   /* only crossed: read on as if from where it was met */
            if (p < 0) { s.lab[v] = 0; s.on[v] = 0; }
            else if (s.lab[q] && s.lab[q] != f) { s.on[v] = (int8_t)(q == p && s.on[p] && name == s.lab[p]); s.lab[v] = s.lab[q]; s.anc[v] = s.anc[q]; s.dir[v] = s.dir[q]; }
            else if (name && name != f) { s.lab[v] = name; s.anc[v] = p; s.dir[v] = -1; s.on[v] = 1; }
            else if (s.lab[q]) { s.lab[v] = s.lab[q]; s.anc[v] = s.anc[q]; s.dir[v] = s.dir[q]; s.on[v] = 0; }                              /* still by the road in front */
            else { s.lab[v] = name; s.anc[v] = p; s.dir[v] = -1; s.on[v] = 0; }
            if (s.lab[v] && s.dir[v] < 0 && d - s.dist[s.anc[v]] >= far) s.dir[v] = (int8_t)eighth(nlat[s.anc[v]], nlon[s.anc[v]], nlat[v], nlon[v]);
          }
          int32_t t = node_target[v]; if (t < 0 || seen[t] == mark) continue; seen[t] = mark;
          double dx = txyz[3*t] - c[0], dy = txyz[3*t+1] - c[1], dz = txyz[3*t+2] - c[2], q = dx*dx + dy*dy + dz*dz;
          if (pass == 1) { if (q <= lm && d <= rm) { o[3] += tw[t]; if (mb) bit[slot[t] >> 3] |= (uint8_t)(1 << (slot[t] & 7)); } continue; }
          if (q <= lo && d <= ro) o[5] += tw[t];
          if (q > lm) continue;
          if (d <= ro) o[2] += tw[t];
          if (d > rm) continue;
          o[1] += tw[t]; if (mb) bit[slot[t] >> 3] |= (uint8_t)(1 << (slot[t] & 7));
          if (!nl || tw[t] <= 0) continue;
          if (t == self || !s.lab[v]) { o[6] += tw[t]; continue; }
          int32_t dir = s.dir[v] >= 0 ? s.dir[v] : eighth(nlat[s.anc[v]], nlon[s.anc[v]], nlat[v], nlon[v]), key = s.lab[v] * 8 + dir; int64_t k = 0;
          while (k < ncode && code[k] != key) k++;
          if (k == ncode) { if (ncode == ccap) { ccap *= 2; code = realloc(code, ccap * 4); cp = realloc(cp, ccap * 8); } code[ncode] = key; cp[ncode++] = 0; }
          cp[k] += tw[t];
        }
      }
      for (int32_t r = 0; r < nl; r++) {                              /* the largest first; equal shares in the order of the names */
        int64_t top = -1; for (int64_t k = 0; k < ncode; k++) if (cp[k] > 0 && (top < 0 || cp[k] > cp[top] || (cp[k] == cp[top] && code[k] < code[top]))) top = k;
        lab[nl * j + r] = top < 0 ? 0 : code[top]; labp[nl * j + r] = top < 0 ? 0 : cp[top]; if (top >= 0) cp[top] = 0;
      }
    }
    free(s.dist); free(s.stamp); free(s.prev); free(s.arc); free(s.lab); free(s.anc); free(s.dir); free(s.on); free(s.list); free(s.h.a); free(seen); free(slot); free(in); free(code); free(cp);
  }
  *tightest = closest; return bad;
}

/* for every wanted edge of an undirected multigraph: the length of the shortest round that uses it once and comes back by other edges (infinite beyond limit) */
int circuits(int64_t n, const int64_t *ptr, const int32_t *adj, const int32_t *eid, const double *w, int64_t m, const int32_t *u, const int32_t *v, const double *len, const uint8_t *want, double limit, double *out) {
  int bad = 0;
#pragma omp parallel
  {
    double *dist = malloc(n * 8); int32_t *stamp = calloc(n, 4), now = 0; heap h = {0}; if (!dist || !stamp) bad = 1;
#pragma omp for schedule(dynamic, 256)
    for (int64_t e = 0; e < m; e++) {
      out[e] = INFINITY; if (bad || !want[e]) continue;
      if (u[e] == v[e]) { if (len[e] <= limit) out[e] = len[e]; continue; }
      double lim = limit - len[e]; if (lim < 0) continue;
      now++; h.n = 0; dist[u[e]] = 0; stamp[u[e]] = now; push(&h, 0, u[e]);
      while (h.n) {
        item t = pop(&h); if (t.d > dist[t.v]) continue; if (t.v == v[e]) { out[e] = t.d + len[e]; break; }
        for (int64_t k = ptr[t.v]; k < ptr[t.v + 1]; k++) {
          if (eid[k] == e) continue; double d = t.d + w[k]; int32_t x = adj[k]; if (d > lim) continue;
          if (stamp[x] != now || d < dist[x]) { stamp[x] = now; dist[x] = d; push(&h, d, x); }
        }
      }
    }
    free(dist); free(stamp); free(h.a);
  }
  return bad;
}
