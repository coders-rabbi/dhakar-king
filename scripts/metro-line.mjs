// মেট্রো রেলের পুরো লাইনের মাঝরেখা (দুই দিকের লাইনের মাঝামাঝি), ভায়াডাক্ট ও পিলারের জন্য (src/metro.ts)
// fetch-osm.mjs এটা ব্যবহার করে। আলাদা চালালে শুধু public/map/meta.json-এর metro বদলায় (পুরো ম্যাপ আবার বানাতে হয় না):
//   node scripts/metro-line.mjs dhaka.ndjson
// ডেটা © OpenStreetMap contributors, ODbL

const r1 = v => Math.round(v * 10) / 10;
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const key = p => `${Math.round(p[0])},${Math.round(p[1])}`;

// ছোট ছোট টুকরো জুড়ে একটা লম্বা লাইন: start থেকে শুরু করে প্রতিটা জোড়ায় সবচেয়ে সোজা পরের টুকরো
function chain(ways, start) {
  const used = new Set([start]);
  let line = [...start];
  for (;;) {
    const end = line.at(-1), prev = line.at(-2);
    const dir = [end[0] - prev[0], end[1] - prev[1]], dl = Math.hypot(...dir) || 1;
    let best = null, bestCos = 0.5;
    for (const w of ways) {
      if (used.has(w)) continue;
      for (const pts of [w, [...w].reverse()]) {
        if (key(pts[0]) !== key(end)) continue;
        const d = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]];
        const cos = (d[0] * dir[0] + d[1] * dir[1]) / ((Math.hypot(...d) || 1) * dl);
        if (cos > bestCos) { best = { w, pts }; bestCos = cos; }
      }
    }
    if (!best) return line;
    used.add(best.w);
    line = line.concat(best.pts.slice(1));
  }
}

// কম দরকারি বিন্দু বাদ (Douglas-Peucker)
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)], len = dist(a, b) || 1;
  let far = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / len;
    if (d > far) { far = d; at = i; }
  }
  return far < tol ? [a, b] : [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
}

// subways: প্রতিটা OSM subway way-এর বিন্দু [x, z] মিটারে। ফল: মাঝরেখার বিন্দু
export function metroLine(subways) {
  const ways = subways.filter(w => w.length > 1);
  if (!ways.length) return [];
  // লাইনের মাথা: যে প্রান্তে আর কোনো টুকরো লাগানো নেই; সবচেয়ে দূরের দুই মাথার এক দিক থেকে দুই লাইন ধরা
  const count = new Map();
  for (const w of ways) for (const p of [w[0], w.at(-1)]) count.set(key(p), (count.get(key(p)) ?? 0) + 1);
  const heads = ways.flatMap(w => [w, [...w].reverse()]).filter(pts => count.get(key(pts[0])) === 1);
  const lines = heads.map(h => chain(ways, h)).map(l => [l, l.slice(1).reduce((s, p, i) => s + dist(l[i], p), 0)]).sort((a, b) => b[1] - a[1]);
  const [up] = lines[0];
  // অন্য লাইন: প্রথমটার পাশাপাশি (মাঝ বরাবর ১৫ মি-এর মধ্যে) সবচেয়ে লম্বা
  const mid = up[Math.floor(up.length / 2)];
  const near = (l, p) => Math.min(...l.map(q => dist(p, q)));
  const down = lines.slice(1).map(([l]) => l).find(l => near(l, mid) < 15 && near(l, up[0]) > 0.5);
  const middle = p => {
    if (!down) return p;
    let best = p, bestD = Infinity;
    for (let i = 1; i < down.length; i++) {
      const [ax, az] = down[i - 1], dx = down[i][0] - ax, dz = down[i][1] - az;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)));
      const q = [ax + dx * t, az + dz * t], d = dist(p, q);
      if (d < bestD) { best = q; bestD = d; }
    }
    return bestD < 15 ? [(p[0] + best[0]) / 2, (p[1] + best[1]) / 2] : p;
  };
  // ১০ মি পরপর মাঝবিন্দু, তারপর সোজা অংশে বিন্দু কমানো
  const dense = [];
  for (let i = 1; i < up.length; i++) {
    const len = dist(up[i - 1], up[i]);
    for (let s = 0; s < len; s += 10) dense.push(middle([up[i - 1][0] + ((up[i][0] - up[i - 1][0]) * s) / len, up[i - 1][1] + ((up[i][1] - up[i - 1][1]) * s) / len]));
  }
  dense.push(middle(up.at(-1)));
  return simplify(dense, 0.4).map(([x, z]) => [r1(x), r1(z)]);
}

// আলাদা চালানো হলে: ndjson থেকে subway পড়ে meta.json-এর metro বদলানো
if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/").replace(/^\//, "")}`) {
  const { readFileSync, writeFileSync } = await import("node:fs");
  const META = new URL("../public/map/meta.json", import.meta.url);
  const meta = JSON.parse(readFileSync(META, "utf8"));
  if (!meta.origin) throw new Error("meta.json-এ origin নেই — একবার fetch-osm.mjs চালান");
  const [lat0, lon0] = meta.origin;
  const project = (lat, lon) => [(lon - lon0) * 111320 * Math.cos(lat0 * Math.PI / 180), (lat - lat0) * 111320];
  const subways = [];
  for (const l of readFileSync(process.argv[2], "utf8").split("\n")) {
    if (!l.includes('"subway"')) continue;
    const e = JSON.parse(l);
    if (e.tags?.railway === "subway") subways.push(e.geometry.map(g => project(g.lat, g.lon)));
  }
  meta.metro = metroLine(subways);
  writeFileSync(META, JSON.stringify(meta));
  console.log("মেট্রোর মাঝরেখা:", meta.metro.length, "বিন্দু");
}
