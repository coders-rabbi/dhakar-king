// ঢাকা শহরের OSM ডেটা → গেমের ম্যাপ (মিটার; x পূর্ব, z উত্তর; কেন্দ্র মিরপুর-১০ গোলচত্বর)
// আগে Geofabrik-এর বাংলাদেশ ফাইল থেকে ঢাকা কাটা:  python scripts/extract-dhaka.py bangladesh-latest.osm.pbf dhaka.ndjson
// তারপর:  node --max-old-space-size=8192 scripts/fetch-osm.mjs dhaka.ndjson
// ফল (সব public/map/-এ, খেলা চলার সময় আনা হয়):
//   meta.json  = সীমানা, টাইলের তালিকা, রাস্তার নাম ও লেবেল, সিগন্যাল, মেট্রো
//   roads.bin  = সব রাস্তার অংশ (বাইনারি, map.ts পড়ে)
//   tiles/*.json = ২৫০ মি টাইলে বিল্ডিং
// ডেটা © OpenStreetMap contributors, ODbL
import { createReadStream, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const SOURCE = process.argv[2];
if (!SOURCE) throw new Error("ব্যবহার: node scripts/fetch-osm.mjs dhaka.ndjson");
const TILE = 250;
const BUFFER = 300; // ঢাকা মহানগরের সীমানার বাইরে এতটুকু পর্যন্ত টাইল রাখা
const SPLIT = 100; // এর চেয়ে লম্বা রাস্তার অংশ ভেঙে ছোট (টাইলে আঁকা ও খোঁজা সহজ)
const METRO_HALF = 1000; // মেট্রো ভায়াডাক্ট শুধু মিরপুর-১০ এর ২×২ কিমিতে (landmarks.ts)
const NEAR_LAT = 23.8069, NEAR_LON = 90.3687; // মিরপুর-১০
const WIDTH = { trunk: 12, primary: 11, primary_link: 8, secondary: 10, secondary_link: 7, tertiary: 9, tertiary_link: 6, unclassified: 6, residential: 6, living_street: 5, service: 4, pedestrian: 4, footway: 2.5, path: 2.5 };
const KINDS = Object.keys(WIDTH);
const started = Date.now();
const log = (...a) => console.log(`[${((Date.now() - started) / 1000).toFixed(1)}s]`, ...a);

async function* lines() {
  for await (const line of createInterface({ input: createReadStream(SOURCE, "utf8"), crlfDelay: Infinity })) if (line) yield JSON.parse(line);
}

// ১ম বার পড়া: সীমানা, আর মিরপুর-১০ এর সবচেয়ে কাছের গোলচত্বর (তার মাঝখানই 0, 0)
let boundaryLL = [], circle = null, circleGap = Infinity;
for await (const e of lines()) {
  if (e.type === "boundary") boundaryLL = e.rings;
  else if (e.type === "way" && e.tags.junction === "roundabout") {
    const d = Math.hypot(e.geometry[0].lat - NEAR_LAT, e.geometry[0].lon - NEAR_LON);
    if (d < circleGap) [circle, circleGap] = [e.geometry, d];
  }
}
const ring = circle.slice(0, -1);
const lat0 = ring.reduce((s, p) => s + p.lat, 0) / ring.length;
const lon0 = ring.reduce((s, p) => s + p.lon, 0) / ring.length;
const r1 = v => Math.round(v * 10) / 10;
const project = (lat, lon) => [r1((lon - lon0) * 111320 * Math.cos(lat0 * Math.PI / 180)), r1((lat - lat0) * 111320)];
const xz = p => project(p.lat, p.lon);
const boundary = boundaryLL.map(r => r.map(([lon, lat]) => project(lat, lon)));
log("কেন্দ্র", lat0.toFixed(6), lon0.toFixed(6), "· সীমানার রিং", boundary.length);

// কোন টাইল খেলার এলাকায়: মাঝবিন্দু সীমানার ভেতরে, বা সীমানা থেকে BUFFER-এর মধ্যে
function insidePoly(x, z) {
  let yes = false;
  for (const pts of boundary) for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) yes = !yes;
  }
  return yes;
}
function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
const edges = boundary.flatMap(pts => pts.slice(1).map((p, i) => [...pts[i], ...p]));
const all = boundary.flat();
const bx0 = Math.min(...all.map(p => p[0])), bx1 = Math.max(...all.map(p => p[0]));
const bz0 = Math.min(...all.map(p => p[1])), bz1 = Math.max(...all.map(p => p[1]));
const included = new Set();
for (let i = Math.floor((bx0 - BUFFER) / TILE); i <= Math.floor((bx1 + BUFFER) / TILE); i++)
  for (let j = Math.floor((bz0 - BUFFER) / TILE); j <= Math.floor((bz1 + BUFFER) / TILE); j++) {
    const cx = (i + 0.5) * TILE, cz = (j + 0.5) * TILE;
    if (insidePoly(cx, cz) || edges.some(e => distToSegment(cx, cz, ...e) < BUFFER + TILE * 0.71)) included.add(`${i}_${j}`);
  }
const tileOf = (x, z) => `${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`;
log("টাইল", included.size, `(${(included.size * TILE * TILE / 1e6).toFixed(0)} বর্গকিমি)`);

// রেখাংশকে মিরপুর-১০ এর বর্গের ভেতরে ছাঁটা (Liang–Barsky), শুধু মেট্রোর জন্য
function clip(a, b, half) {
  let t0 = 0, t1 = 1;
  const d = [b[0] - a[0], b[1] - a[1]];
  for (const i of [0, 1]) for (const [p, q] of [[-d[i], a[i] + half], [d[i], half - a[i]]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  if (t0 >= t1) return null;
  const at = t => [r1(a[0] + d[0] * t), r1(a[1] + d[1] * t)];
  return [at(t0), at(t1)];
}

// ২য় বার পড়া: রাস্তা, নামওয়ালা রাস্তা, মেট্রো, সিগন্যাল; বিল্ডিং পরে যাচাইয়ের জন্য জমা
const segments = []; // [x1, z1, x2, z2, প্রস্থ, ধরন, সংযুক্ত, একমুখী]
const streetNames = [], nameIds = new Map(), segmentName = [];
const named = [], subways = [], signalsAll = [], rawBuildings = [];
for await (const e of lines()) {
  if (e.type === "node") { signalsAll.push(xz(e)); continue; }
  if (e.type !== "way") continue;
  const t = e.tags;
  if (t.railway === "subway") { subways.push(e.geometry.map(xz)); continue; }
  if (t.building) {
    const pts = e.geometry.map(xz).slice(0, -1);
    if (pts.length >= 3) rawBuildings.push([e.id, t, pts]);
    continue;
  }
  const kind = t.highway;
  if (!WIDTH[kind] || t.bridge) continue;
  const label = t["name:bn"] || t.name;
  if (label && !nameIds.has(label)) nameIds.set(label, streetNames.push(label) - 1);
  const nameIndex = label ? nameIds.get(label) : -1;
  // একমুখী রাস্তায় বিন্দুগুলোর ক্রমই চলার দিক
  const oneway = t.junction === "roundabout" || ["yes", "1", "-1"].includes(t.oneway) ? 1 : 0;
  const pts = e.geometry.map(xz);
  if (t.oneway === "-1") pts.reverse();
  const parts = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) continue;
    const n = Math.ceil(len / SPLIT);
    for (let k = 0; k < n; k++) {
      const a = k ? [r1(ax + (bx - ax) * k / n), r1(az + (bz - az) * k / n)] : [ax, az];
      const b = k + 1 < n ? [r1(ax + (bx - ax) * (k + 1) / n), r1(az + (bz - az) * (k + 1) / n)] : [bx, bz];
      if (!included.has(tileOf((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))) continue;
      segments.push([...a, ...b, WIDTH[kind], kind, 0, oneway]);
      segmentName.push(nameIndex);
      parts.push([a, b, Math.hypot(b[0] - a[0], b[1] - a[1])]);
    }
  }
  if (label && kind !== "footway" && kind !== "path" && parts.length) named.push({ name: label, parts, length: parts.reduce((s, p) => s + p[2], 0) });
}
log("রাস্তার অংশ", segments.length, "· বিল্ডিং (যাচাইয়ের আগে)", rawBuildings.length);

// সবচেয়ে বড় সংযুক্ত রাস্তার জাল: যাত্রী, ট্রাফিক, পুলিশ শুধু এখানে
const parent = new Map();
const find = k => {
  if (!parent.has(k)) parent.set(k, k);
  let root = k;
  while (parent.get(root) !== root) root = parent.get(root);
  while (parent.get(k) !== root) { const next = parent.get(k); parent.set(k, root); k = next; } // পথ ছোট করা
  return root;
};
const walkOnly = k => k === "footway" || k === "path";
for (const s of segments) if (!walkOnly(s[5])) parent.set(find(s[0] + "," + s[1]), find(s[2] + "," + s[3]));
const size = new Map();
for (const s of segments) if (!walkOnly(s[5])) { const r = find(s[0] + "," + s[1]); size.set(r, (size.get(r) || 0) + 1); }
const biggest = [...size].sort((a, b) => b[1] - a[1])[0][0];
for (const s of segments) s[6] = !walkOnly(s[5]) && find(s[0] + "," + s[1]) === biggest ? 1 : 0;
log("সংযুক্ত", segments.filter(s => s[6]).length);

// বিল্ডিং রাস্তায় ঢুকে আছে কিনা দেখতে রাস্তার খোপ (৫০ মি)
const CELL = 50, grid = new Map();
const cell = (i, j) => i + "," + j;
segments.forEach((s, n) => {
  if (!s[6]) return;
  for (let i = Math.floor(Math.min(s[0], s[2]) / CELL); i <= Math.floor(Math.max(s[0], s[2]) / CELL); i++)
    for (let j = Math.floor(Math.min(s[1], s[3]) / CELL); j <= Math.floor(Math.max(s[1], s[3]) / CELL); j++) {
      const k = cell(i, j);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(n);
    }
});
let nearby = [];
function setNearby(pts) {
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
  const seen = new Set();
  for (let i = Math.floor((Math.min(...xs) - 10) / CELL); i <= Math.floor((Math.max(...xs) + 10) / CELL); i++)
    for (let j = Math.floor((Math.min(...zs) - 10) / CELL); j <= Math.floor((Math.max(...zs) + 10) / CELL); j++)
      for (const n of grid.get(cell(i, j)) ?? []) seen.add(n);
  nearby = [...seen].map(n => segments[n]);
}

// যে বিল্ডিং রাস্তার চলার অংশে ঢুকে আছে সেটা বাদ, নইলে রাস্তা বন্ধ হয়ে যায়
function blocksRoad(pts) {
  if (!nearby.length) return false;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
    for (let k = 0; k < n; k++) {
      const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n;
      if (nearby.some(s => distToSegment(x, z, s[0], s[1], s[2], s[3]) < (s[5].startsWith("primary") ? s[4] / 2 : Math.min(1.8, s[4] / 2)))) return true;
    }
  }
  return false;
}

// বিল্ডিংয়ের ধরন (রং ঠিক করতে): OSM ট্যাগ, না থাকলে নাম দেখে
function kindOf(tags, name) {
  const a = tags.amenity || "";
  if (tags.religion === "muslim" || /mosque|masjid|mosjid|মসজিদ/i.test(name)) return "mosque";
  if (tags.religion === "christian" || /church|চার্চ|গির্জা/i.test(name)) return "church";
  if (/school|college|kindergarten|university/.test(a) || /school|college|coaching|স্কুল|কলেজ|মাদ্রাসা/i.test(name)) return "school";
  if (/hospital|clinic|doctors|dentist|pharmacy/.test(a) || /hospital|diagnostic|dental|health|clinic|হাসপাতাল/i.test(name)) return "health";
  if (tags.shop || a === "bank" || /^(retail|commercial)$/.test(tags.building) || /market|bank|মার্কেট|ব্যাংক/i.test(name)) return "market";
  return "";
}

// নামওয়ালা বিল্ডিং বাদ না দিয়ে মাঝের দিকে ছোট করে রাস্তা থেকে সরানোর চেষ্টা
function shrinkOffRoad(pts) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  for (const k of [0.85, 0.7, 0.55, 0.4]) {
    const small = pts.map(([x, z]) => [r1(cx + (x - cx) * k), r1(cz + (z - cz) * k)]);
    if (!blocksRoad(small)) return small;
  }
  return null;
}

// বিল্ডিংয়ের মাঝবিন্দু যে টাইলে, সেটা সেই টাইলের
const tiles = {};
let dropped = 0, kept = 0, named_ = 0;
for (let n = 0; n < rawBuildings.length; n++) {
  const [id, tags, original] = rawBuildings[n];
  rawBuildings[n] = null; // মেমরি ছাড়া
  let pts = original;
  const key = tileOf(pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length);
  if (!included.has(key)) continue;
  setNearby(pts);
  if (blocksRoad(pts)) {
    // মেট্রো স্টেশন রাস্তার ওপরে ঝুলন্ত, মাটিতে বিল্ডিং নয়
    pts = tags.name && !/মেট্রো|metro/i.test(tags.name) ? shrinkOffRoad(pts) : null;
    if (!pts) { dropped++; continue; }
  }
  // OSM-এ উচ্চতা না থাকলে আন্দাজি
  const guess = 7 + ((id * 7919) % 1000) / 1000 * 14; // OSM id থেকে, তাই প্রতিবার একই
  const h = r1(parseFloat(tags.height) || parseFloat(tags["building:levels"]) * 3.2 || guess);
  const name = tags["name:bn"] || tags.name || "";
  const kind = kindOf(tags, `${tags.name || ""} ${name}`);
  if (name) named_++;
  (tiles[key] ??= []).push(name || kind ? [h, pts, name, kind] : [h, pts]);
  kept++;
  if (kept % 100000 === 0) log("বিল্ডিং", kept);
}

// রাস্তার নাম বড় ম্যাপে লেখার জন্য: [নামের নম্বর, x, z, কোণ]; লম্বা রাস্তায় প্রতি ~২৫০ মি-তে একটা
const streets = [], marked = new Map();
named.sort((a, b) => b.length - a.length);
for (const w of named) {
  if (w.length <= 40) continue;
  const marks = w.length < 300 ? [w.length / 2] : [];
  for (let d = 150; d < w.length - 60; d += 250) if (w.length >= 300) marks.push(d);
  const near = marked.get(w.name) ?? [];
  marked.set(w.name, near);
  for (const want of marks) {
    let walked = 0;
    for (const [a, b, len] of w.parts) {
      if (walked + len < want) { walked += len; continue; }
      const t = (want - walked) / (len || 1), x = r1(a[0] + (b[0] - a[0]) * t), z = r1(a[1] + (b[1] - a[1]) * t);
      if (!near.some(([qx, qz]) => Math.hypot(qx - x, qz - z) < 200)) {
        let angle = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); // ক্যানভাসে z নিচের দিকে উল্টো
        if (angle > Math.PI / 2) angle -= Math.PI; else if (angle <= -Math.PI / 2) angle += Math.PI; // লেখা উল্টো না হয়
        near.push([x, z]);
        streets.push([nameIds.get(w.name), x, z, Math.round(angle * 100) / 100]);
      }
      break;
    }
  }
}

const signals = signalsAll.filter(([x, z]) => included.has(tileOf(x, z)));

// মেট্রো ভায়াডাক্টের মাঝরেখা: দুই লাইনের মাঝামাঝি, মিরপুর-১০ এর বর্গে ছাঁটা
// শহরে লাইনটা অনেক টুকরোয়; বর্গের ভেতরে সবচেয়ে বেশি অংশ যে দুটোর (দুই দিকের লাইন), সেগুলো
const insideLength = pts => pts.slice(1).reduce((s, p, i) => {
  const c = clip(pts[i], p, METRO_HALF);
  return s + (c ? Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) : 0);
}, 0);
const [up, down] = subways.map(pts => [pts, insideLength(pts)]).filter(([, l]) => l > 0).sort((a, b) => b[1] - a[1]).map(([pts]) => pts);
const middle = ([x, z]) => {
  if (!down) return [x, z];
  let best, bestD = Infinity;
  for (let i = 1; i < down.length; i++) {
    const [ax, az] = down[i - 1], dx = down[i][0] - ax, dz = down[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const q = [ax + dx * t, az + dz * t], d = Math.hypot(x - q[0], z - q[1]);
    if (d < bestD) { best = q; bestD = d; }
  }
  return [r1((x + best[0]) / 2), r1((z + best[1]) / 2)];
};
const metro = [];
for (let i = 1; i < (up?.length ?? 0); i++) {
  const c = clip(up[i - 1], up[i], METRO_HALF);
  if (!c) continue;
  for (const p of c.map(middle)) if (String(p) !== String(metro.at(-1))) metro.push(p);
}

// সীমানা বড় ম্যাপে আঁকার জন্য, ২০ মি-এর কম ফাঁকের বিন্দু বাদ
const outline = boundary.map(pts => pts.filter((p, i) => i === 0 || i === pts.length - 1 ||
  Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 20));

// রাস্তা বাইনারিতে: [x1 z1 x2 z2]×n Float32, নামের নম্বর×n Int32, ধরন×n Uint8, চিহ্ন×n Uint8 (১ = সংযুক্ত, ২ = একমুখী)
const n = segments.length;
const buf = Buffer.alloc(n * 16 + n * 4 + n * 2);
const coords = new Float32Array(buf.buffer, buf.byteOffset, n * 4);
const names = new Int32Array(buf.buffer, buf.byteOffset + n * 16, n);
segments.forEach((s, i) => {
  coords.set(s.slice(0, 4), i * 4);
  names[i] = segmentName[i];
  buf[n * 20 + i] = KINDS.indexOf(s[5]);
  buf[n * 21 + i] = s[6] | (s[7] << 1);
});

rmSync("public/map/tiles", { recursive: true, force: true });
mkdirSync("public/map/tiles", { recursive: true });
for (const [key, list] of Object.entries(tiles)) writeFileSync(`public/map/tiles/${key}.json`, JSON.stringify(list));
writeFileSync("public/map/roads.bin", buf);
const xs = [...included].map(k => +k.split("_")[0]), zs = [...included].map(k => +k.split("_")[1]);
writeFileSync("public/map/meta.json", JSON.stringify({
  tile: TILE, count: n, kinds: KINDS, widths: WIDTH,
  bounds: { x0: Math.min(...xs) * TILE, z0: Math.min(...zs) * TILE, x1: (Math.max(...xs) + 1) * TILE, z1: (Math.max(...zs) + 1) * TILE },
  tiles: [...included], buildingTiles: Object.keys(tiles), boundary: outline,
  signals, metro, streets, streetNames,
}));
log({ tiles: included.size, buildingTiles: Object.keys(tiles).length, segments: n, connected: segments.filter(s => s[6]).length,
  buildings: kept, named: named_, dropped, streets: streets.length, signals: signals.length, metro: metro.length });
