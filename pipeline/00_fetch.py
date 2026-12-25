# -*- coding: utf-8 -*-
"""RA-02 step 0: choose and download one dated OpenStreetMap country file, and check it against the publisher's MD5.

usage: python3 -I pipeline/00_fetch.py choose [YYMMDD]        prints the file name to use
       python3 -I pipeline/00_fetch.py download <file name> <out path>

A dated file (never "latest") is used so that a run can be repeated on the same bytes.
"""
import sys, os, hashlib, datetime, time, urllib.request, urllib.error

BASE = "https://download.geofabrik.de/asia/"
UA = {"User-Agent": "citymeter-roadaccessibility-pipeline (github.com/montri-th/roadaccessibility)"}


def exists(name):
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE + name, method="HEAD", headers=UA), timeout=60) as r:
            return r.status == 200
    except urllib.error.HTTPError as e:
        if e.code in (403, 404):
            return False
        raise


def choose(date=""):
    if date:
        name = f"thailand-{date}.osm.pbf"
        if not exists(name):
            sys.exit(f"not on the server: {name}")
        return name
    today = datetime.datetime.now(datetime.timezone.utc).date()
    for back in range(0, 12):
        name = f"thailand-{(today - datetime.timedelta(days=back)).strftime('%y%m%d')}.osm.pbf"
        if exists(name):
            return name
        time.sleep(1)
    sys.exit("no dated file found in the last 12 days")


def download(name, out):
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with urllib.request.urlopen(urllib.request.Request(BASE + name + ".md5", headers=UA), timeout=60) as r:
        want = r.read().decode().split()[0]
    md5 = hashlib.md5()
    with urllib.request.urlopen(urllib.request.Request(BASE + name, headers=UA), timeout=300) as r, open(out + ".part", "wb") as f:
        for block in iter(lambda: r.read(1 << 20), b""):
            md5.update(block); f.write(block)
    if md5.hexdigest() != want:
        sys.exit(f"MD5 differs from the publisher's: {md5.hexdigest()} != {want}")
    os.replace(out + ".part", out)
    print(name, os.path.getsize(out), "bytes, MD5 matches the publisher's file")


if __name__ == "__main__":
    if sys.argv[1] == "choose":
        print(choose(sys.argv[2] if len(sys.argv) > 2 else ""))
    else:
        download(sys.argv[2], sys.argv[3])
