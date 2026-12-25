// The command line of read.mjs, for the files of the Yolk import pack in a folder.
// usage: node yolk/lookup.mjs <pack dir> <lat> <lon>          one point
//        node yolk/lookup.mjs <pack dir> --fixtures <file>    check every point of a fixture file
import { readFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";
import { lookupAsync } from "./read.mjs";

const [dir, a, b] = process.argv.slice(2), split = new Set(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")).split);
let asked = 0; const fetchBytes = async (n) => { asked++; return existsSync(join(dir, n)) ? gunzipSync(readFileSync(join(dir, n))) : null; };
if (a === "--fixtures") {
  const f = JSON.parse(readFileSync(b, "utf8")), reads = {}; let bad = 0;
  for (const p of f.points) {
    asked = 0; const got = JSON.stringify(await lookupAsync(p.lat, p.lon, fetchBytes, split)), same = got === JSON.stringify(p.expected); reads[asked] = (reads[asked] || 0) + 1;
    if (!same) { bad++; console.log("DIFFERENT", p.id, got); }
  }
  console.log(`files asked for per point: ${Object.entries(reads).map(([n, k]) => `${n} at ${k} points`).join(", ")}`);
  console.log(`${f.points.length - bad} / ${f.points.length} points equal`); process.exit(bad ? 1 : 0);
}
console.log(JSON.stringify(await lookupAsync(Number(a), Number(b), fetchBytes, split), null, 1));
