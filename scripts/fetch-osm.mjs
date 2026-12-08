// OpenStreetMap ডেটা → src/data/mirpur10.json (মিটার; x পূর্ব, z উত্তর; কেন্দ্র মিরপুর-১০ গোলচত্বর)
// রাস্তা যায় src/data/-তে (গেমের সাথে বান্ডেল), বিল্ডিং যায় public/map/tiles/-এ টাইল ভাগে
// চালান: node scripts/fetch-osm.mjs [আগে নামানো Overpass JSON]
// ডেটা © OpenStreetMap contributors, ODbL
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const HALF = 1000; // কেন্দ্র থেকে চার দিকে মিটার (মোট ২×২ কিমি)
const TILE = 250;
const NEAR_LAT = 23.8069, NEAR_LON = 90.3687; // মিরপুর-১০
const dLat = (HALF + 50) / 111320, dLon = dLat / Math.cos(NEAR_LAT * Math.PI / 180);
const BBOX = [NEAR_LAT - dLat, NEAR_LON - dLon, NEAR_LAT + dLat, NEAR_LON + dLon].map(v => v.toFixed(5)).join();
const WIDTH = { trunk: 12, primary: 11, primary_link: 8, secondary: 10, secondary_link: 7, tertiary: 9, tertiary_link: 6, unclassified: 6, residential: 6, living_street: 5, service: 4, pedestrian: 4, footway: 2.5, path: 2.5 };

async function download() {
  const q = `[out:json][timeout:120];(way["highway"](${BBOX});way["building"](${BBOX});way["railway"="subway"]["bridge"](${BBOX});node["highway"="traffic_signals"](${BBOX}););out body geom;`;
  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST", body: new URLSearchParams({ data: q }), headers: { "User-Agent": "map-fetch-script/1.0" },
  });
  if (!res.ok) throw new Error("Overpass " + res.status);
  return res.json();
}

const raw = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], "utf8")) : await download();
const ways = raw.elements.filter(e => e.type === "way");

// এলাকায় একাধিক গোলচত্বর থাকতে পারে: মিরপুর-১০ এর সবচেয়ে কাছেরটা
const away = w => Math.hypot(w.geometry[0].lat - NEAR_LAT, w.geometry[0].lon - NEAR_LON);
const circle = ways.filter(w => w.tags.junction === "roundabout").sort((a, b) => away(a) - away(b))[0].geometry;
const ring = circle.slice(0, -1);
const lat0 = ring.reduce((s, p) => s + p.lat, 0) / ring.length;
const lon0 = ring.reduce((s, p) => s + p.lon, 0) / ring.length;
const r1 = v => Math.round(v * 10) / 10;
const xz = p => [r1((p.lon - lon0) * 111320 * Math.cos(lat0 * Math.PI / 180)), r1((p.lat - lat0) * 111320)];

// রেখাংশকে খেলার সীমানার ভেতরে ছাঁটা (Liang–Barsky)
function clip(a, b) {
  let t0 = 0, t1 = 1;
  const d = [b[0] - a[0], b[1] - a[1]];
  for (const i of [0, 1]) for (const [p, q] of [[-d[i], a[i] + HALF], [d[i], HALF - a[i]]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  if (t0 >= t1) return null;
  const at = t => [r1(a[0] + d[0] * t), r1(a[1] + d[1] * t)];
  return [at(t0), at(t1)];
}

const segments = []; // [x1, z1, x2, z2, প্রস্থ, ধরন, সংযুক্ত, একমুখী]
const streetNames = [], segmentName = []; // segmentName[i] = segments[i]-এর রাস্তার নাম streetNames-এ কত নম্বরে (-1 = নাম নেই)
for (const w of ways) {
  const kind = w.tags.highway;
  if (!WIDTH[kind] || w.tags.bridge) continue;
  const label = w.tags["name:bn"] || w.tags.name;
  if (label && !streetNames.includes(label)) streetNames.push(label);
  const nameIndex = label ? streetNames.indexOf(label) : -1;
  // একমুখী রাস্তায় বিন্দুগুলোর ক্রমই চলার দিক
  const oneway = w.tags.junction === "roundabout" || ["yes", "1", "-1"].includes(w.tags.oneway) ? 1 : 0;
  const pts = w.geometry.map(xz);
  if (w.tags.oneway === "-1") pts.reverse();
  for (let i = 1; i < pts.length; i++) {
    const c = clip(pts[i - 1], pts[i]);
    if (c) {
      segments.push([...c[0], ...c[1], WIDTH[kind], kind, 0, oneway]);
      segmentName.push(nameIndex);
    }
  }
}

// সবচেয়ে বড় সংযুক্ত রাস্তার জাল: যাত্রী শুধু এখানেই দাঁড়াবে
const parent = new Map();
const find = k => { if (!parent.has(k)) parent.set(k, k); while (parent.get(k) !== k) k = parent.get(k); return k; };
const walkOnly = k => k === "footway" || k === "path";
for (const s of segments) if (!walkOnly(s[5])) parent.set(find(s[0] + "," + s[1]), find(s[2] + "," + s[3]));
const size = {};
for (const s of segments) if (!walkOnly(s[5])) { const r = find(s[0] + "," + s[1]); size[r] = (size[r] || 0) + 1; }
const main = Object.keys(size).sort((a, b) => size[b] - size[a])[0];
for (const s of segments) s[6] = !walkOnly(s[5]) && find(s[0] + "," + s[1]) === main ? 1 : 0;

function distToSegment(px, pz, [ax, az, bx, bz]) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

let nearby = segments; // যাচাই চলা বিল্ডিংয়ের আশপাশের রাস্তা
function setNearby(pts) {
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
  const x0 = Math.min(...xs) - 10, x1 = Math.max(...xs) + 10, z0 = Math.min(...zs) - 10, z1 = Math.max(...zs) + 10;
  nearby = segments.filter(s => Math.max(s[0], s[2]) > x0 && Math.min(s[0], s[2]) < x1 && Math.max(s[1], s[3]) > z0 && Math.min(s[1], s[3]) < z1);
}

// যে বিল্ডিং রাস্তার চলার অংশে ঢুকে আছে সেটা বাদ, নইলে রাস্তা বন্ধ হয়ে যায়
function blocksRoad(pts) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
    for (let k = 0; k < n; k++) {
      const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n;
      if (nearby.some(s => s[6] && distToSegment(x, z, s) < (s[5].startsWith("primary") ? s[4] / 2 : Math.min(1.8, s[4] / 2)))) return true;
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

const buildings = [];
let dropped = 0;
for (const w of ways) {
  if (!w.tags.building) continue;
  let pts = w.geometry.map(xz).slice(0, -1);
  if (pts.length < 3 || pts.some(p => Math.abs(p[0]) > HALF || Math.abs(p[1]) > HALF)) continue;
  setNearby(pts);
  if (blocksRoad(pts)) {
    // মেট্রো স্টেশন রাস্তার ওপরে ঝুলন্ত, মাটিতে বিল্ডিং নয়
    pts = w.tags.name && !/মেট্রো|metro/i.test(w.tags.name) ? shrinkOffRoad(pts) : null;
    if (!pts) { dropped++; continue; }
  }
  // OSM-এ উচ্চতা না থাকলে আন্দাজি
  const guess = 7 + ((w.id * 7919) % 1000) / 1000 * 14; // OSM id থেকে, তাই প্রতিবার একই
  const h = r1(parseFloat(w.tags.height) || parseFloat(w.tags["building:levels"]) * 3.2 || guess);
  const name = w.tags["name:bn"] || w.tags.name || "";
  const kind = kindOf(w.tags, `${w.tags.name || ""} ${name}`);
  buildings.push(name || kind ? [h, pts, name, kind] : [h, pts]);
}

// রাস্তার নাম বড় ম্যাপে লেখার জন্য: [নাম, x, z, কোণ]; লম্বা রাস্তায় প্রতি ~২৫০ মি-তে একটা
const streets = [];
const named = ways.filter(w => WIDTH[w.tags.highway] && !walkOnly(w.tags.highway) && (w.tags["name:bn"] || w.tags.name))
  .map(w => {
    const pts = w.geometry.map(xz), parts = [];
    for (let i = 1; i < pts.length; i++) {
      const c = clip(pts[i - 1], pts[i]);
      if (c) parts.push([...c, Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1])]);
    }
    return { name: w.tags["name:bn"] || w.tags.name, parts, length: parts.reduce((s, p) => s + p[2], 0) };
  })
  .filter(w => w.length > 40)
  .sort((a, b) => b.length - a.length);
for (const w of named) {
  const marks = w.length < 300 ? [w.length / 2] : [];
  for (let d = 150; d < w.length - 60; d += 250) if (w.length >= 300) marks.push(d);
  for (const want of marks) {
    let walked = 0;
    for (const [a, b, len] of w.parts) {
      if (walked + len < want) { walked += len; continue; }
      const t = (want - walked) / (len || 1), x = r1(a[0] + (b[0] - a[0]) * t), z = r1(a[1] + (b[1] - a[1]) * t);
      if (!streets.some(s => s[0] === w.name && Math.hypot(s[1] - x, s[2] - z) < 200)) {
        let angle = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); // ক্যানভাসে z নিচের দিকে উল্টো
        if (angle > Math.PI / 2) angle -= Math.PI; else if (angle <= -Math.PI / 2) angle += Math.PI; // লেখা উল্টো না হয়
        streets.push([w.name, x, z, Math.round(angle * 100) / 100]);
      }
      break;
    }
  }
}

const signals = raw.elements.filter(e => e.type === "node").map(xz);

// মেট্রো ভায়াডাক্টের মাঝরেখা: দুই লাইনের মাঝামাঝি, খেলার সীমানায় ছাঁটা
const [up, down] = ways.filter(w => w.tags.railway === "subway")
  .sort((a, b) => b.geometry.length - a.geometry.length).map(w => w.geometry.map(xz));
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
  const c = clip(up[i - 1], up[i]);
  if (!c) continue;
  for (const p of c.map(middle)) if (String(p) !== String(metro.at(-1))) metro.push(p);
}

// বিল্ডিংয়ের মাঝবিন্দু যে টাইলে, সেটা সেই টাইলের
const tiles = {};
for (const b of buildings) {
  const [x, z] = [0, 1].map(i => b[1].reduce((s, p) => s + p[i], 0) / b[1].length);
  (tiles[`${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`] ??= []).push(b);
}
rmSync("public/map/tiles", { recursive: true, force: true });
mkdirSync("public/map/tiles", { recursive: true });
for (const [key, list] of Object.entries(tiles)) writeFileSync(`public/map/tiles/${key}.json`, JSON.stringify(list));

writeFileSync("src/data/mirpur10.json", JSON.stringify({ half: HALF, tile: TILE, segments, signals: signals.filter(([x, z]) => Math.abs(x) < HALF && Math.abs(z) < HALF), metro, streets, streetNames, segmentName }));
console.log({ tiles: Object.keys(tiles).length, streets: streets.length, named: buildings.filter(b => b[2]).length,
   segments: segments.length, connected: segments.filter(s => s[6]).length, buildings: buildings.length, dropped, signals });
