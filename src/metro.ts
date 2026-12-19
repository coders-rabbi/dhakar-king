// মেট্রো রেল (লাইন ৬): পুরো লাইন জুড়ে ভায়াডাক্ট (বাক্স-গার্ডার, দুই পাশে প্যারাপেট, স্লিপারসহ দুই লাইন), ৩০ মি পরপর পিলার,
// মাথার ওপরে বিদ্যুতের খুঁটি-তার, আর স্টেশন (metroStation.ts); টাইল ধরে লোড-আনলোড (tiles.ts)
// লাইনের মাঝরেখা OSM থেকে (scripts/metro-line.mjs → meta.json-এর metro); মাপ আনুমানিক
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateLineSystem } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { P } from "./config";
import raw from "./data/metro-stations.json";
import { metro, nearestRoad, roadsIn, type Road } from "./map";
import { staticBox } from "./physics";
import { mat, scene } from "./scene";
import { CONCOURSE, HALF, buildStation, type Station } from "./metroStation";
import { Solid, type Ring, type Section } from "./solid";
import { metroPanel, trackBed } from "./textures";

export const METRO_Y = 12; // ভায়াডাক্টের মাঝ-উচ্চতা
const GAP = 30; // m: দুই পিলারের দূরত্ব
const PIECE = 40; // m: ভায়াডাক্টের এক টুকরো (টাইলে ভাগ করার জন্য)
const ROUNDABOUT: P = { x: -0.6, z: 1.4 }; // মিরপুর-১০: একটা পিলার ঠিক গোলচত্বরের মাঝে
const DECK_TOP = METRO_Y + 0.7; // রেল বসে এর ওপরে (রেলের মাথা METRO_Y + 0.9)
const WIRE = METRO_Y + 5.9, CARRIER = METRO_Y + 6.6; // ট্রেনের বিদ্যুতের তার ও ওপরের ধরার তার

type Piece = { a: P; b: P; dx: number; dz: number; len: number; mid: P };
type Pillar = P & { angle: number; s: number; shift: number };

// জুলাই ২৪-এর পোস্টার (ব্যবহারকারীর দেওয়া, public/july-24/): মিরপুর-১০ গোলচত্বর থেকে শেওড়াপাড়া পর্যন্ত প্রতিটা পিলারের
// রাস্তা বরাবর দুই মুখে, পালা করে; [ফাইল, চওড়া/উঁচু]
const POSTERS: [string, number][] = [["july-24/1.jpg", 1], ["july-24/2.jpg", 512 / 654], ["july-24/3.jpg", 512 / 683]];
const SHEWRAPARA: P = { x: 640, z: -1639 }; // শেওড়াপাড়া স্টেশনের কাছে লাইনের বিন্দু
const POSTER_W = 1.8, POSTER_BOTTOM = 1.6;
// পুরো পিলার জুড়ে ছবি (২ মি × ১০.১ মি, অনুপাত ১:৫.০৫, যেমন 400×2020 px; ব্যবহারকারীর দেওয়া, public/pillars/):
// x, z = যেখান থেকে দেখা (গেমে P চেপে পাওয়া); তার সবচেয়ে কাছের পিলারের সেই দিকের মুখে বসে, সেই মুখের পোস্টারের বদলে
const PILLAR_ART: (P & { image: string })[] = [
  { x: 18.0, z: -36.0, image: "pillars/rag-korla.jpg" }, // মিরপুর-১০ গোলচত্বরের পরের প্রথম পিলার, দক্ষিণ মুখ
];
const artMats = new Map<string, StandardMaterial>();
function artMat(file: string) {
  let m = artMats.get(file);
  if (!m) {
    m = new StandardMaterial("pillarArt", scene);
    const tex = new Texture(`${import.meta.env.BASE_URL}${file}`, scene);
    tex.level = 0.9;
    m.emissiveTexture = tex;
    m.disableLighting = true;
    artMats.set(file, m);
  }
  return m;
}
let posterMats: StandardMaterial[] | undefined;
function posterMat(i: number) {
  posterMats ??= POSTERS.map(([file]) => {
    const m = new StandardMaterial("pillarPoster", scene);
    const tex = new Texture(`${import.meta.env.BASE_URL}${file}`, scene);
    tex.level = 0.9;
    m.emissiveTexture = tex;
    m.disableLighting = true;
    return m;
  });
  return posterMats[i];
}

const dist = (a: P, b: P) => Math.hypot(b.x - a.x, b.z - a.z);
const line: P[] = metro.map(([x, z]) => ({ x, z }));

// স্টেশন (OSM-এর জায়গা) লাইনের কোথায়
export const stations = raw.map(({ name, x, z }) => {
  let s = 0, best = Infinity, at = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], len = dist(a, line[i]);
    if (len < 0.01) continue;
    const dx = (line[i].x - a.x) / len, dz = (line[i].z - a.z) / len;
    const t = Math.max(0, Math.min(len, (x - a.x) * dx + (z - a.z) * dz));
    const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
    if (d < best) [best, s] = [d, at + t];
    at += len;
  }
  return { name, s };
}).sort((a, b) => a.s - b.s);
// প্ল্যাটফর্ম ও কনকোর্সের দুই মাথায় টুকরো কাটা (স্টেশনে প্যারাপেট থাকে না)
const cuts = stations.flatMap(({ s }) => [s - HALF, s - CONCOURSE, s, s + CONCOURSE, s + HALF]).sort((a, b) => a - b);

// লাইনকে ছোট টুকরোয় ভাগ; গোলচত্বরের মাঝ লাইনের কোথায় পড়ে (পিলারের হিসাব সেখান থেকে)
const pieces: Piece[] = [];
let travelled = 0, middle = 0, closest = Infinity;
for (let i = 1; i < line.length; i++) {
  const a = line[i - 1], b = line[i], len = dist(a, b);
  if (len < 0.01) continue;
  const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
  const t = Math.max(0, Math.min(len, (ROUNDABOUT.x - a.x) * dx + (ROUNDABOUT.z - a.z) * dz));
  const d = Math.hypot(ROUNDABOUT.x - a.x - dx * t, ROUNDABOUT.z - a.z - dz * t);
  if (d < closest) [closest, middle] = [d, travelled + t];
  const marks = [0, ...cuts.map(c => c - travelled).filter(c => c > 0.01 && c < len - 0.01), len];
  for (let j = 1; j < marks.length; j++) {
    const from = marks[j - 1], part = marks[j] - from, n = Math.ceil(part / PIECE);
    for (let k = 0; k < n; k++) {
      const at = from + (part * k) / n, to = from + (part * (k + 1)) / n;
      const p = { x: a.x + dx * at, z: a.z + dz * at }, q = { x: a.x + dx * to, z: a.z + dz * to };
      if (to - at < 0.01) continue;
      pieces.push({ a: p, b: q, dx, dz, len: to - at, mid: { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 } });
    }
  }
  travelled += len;
}

// লাইনের শুরু থেকে s মিটার দূরের বিন্দু ও সেখানে লাইনের দিক (ট্রেন চালাতে, metroTrain.ts)
export const LINE_LENGTH = travelled;
const starts: number[] = []; // প্রতিটা টুকরো লাইনের কোথা থেকে শুরু
{
  let at = 0;
  for (const p of pieces) {
    starts.push(at);
    at += p.len;
  }
}
export function linePoint(s: number) {
  s = Math.max(0, Math.min(travelled, s));
  let lo = 0, hi = pieces.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (starts[m] <= s) lo = m;
    else hi = m - 1;
  }
  const p = pieces[lo], k = s - starts[lo];
  return { x: p.a.x + p.dx * k, z: p.a.z + p.dz * k, dx: p.dx, dz: p.dz };
}

// লাইন বরাবর দুই উল্টোমুখী একমুখী লেন থাকলে দুটোর মাঝ (ডিভাইডার, median.ts-এর মতো) লাইনের আড়াআড়ি কত মিটার দূরে
// OSM-এ লাইনটা কোথাও কোথাও একটা লেনের ওপর একটু সরে আছে (যেমন মিরপুর ১০ থেকে ১১), আসলে পিলার ডিভাইডারে
const MAX_SHIFT = 10; // m: পিলার লাইন থেকে এর বেশি সরে না (মাথা তখনও গার্ডারের নিচে পৌঁছায়)
function medianShift(p: P, dx: number, dz: number, close: Road[]): number | null {
  const nx = -dz, nz = dx; // পিলারের মাথার আড়াআড়ি দিক (buildMetro-র ring-এর মতো)
  const lanes = close.filter(r => r.oneway && Math.abs(r.dx * dx + r.dz * dz) > 0.9);
  const hits: { t: number; dir: number }[] = [];
  for (const r of lanes) {
    const cross = nx * r.dz - nz * r.dx;
    if (Math.abs(cross) < 0.01) continue;
    const t = ((r.ax - p.x) * r.dz - (r.az - p.z) * r.dx) / cross;
    const along = ((r.ax - p.x) * nz - (r.az - p.z) * nx) / cross;
    if (Math.abs(t) < 30 && along >= -0.5 && along <= r.len + 0.5) hits.push({ t, dir: Math.sign(r.dx * dx + r.dz * dz) });
  }
  let best: number | null = null;
  for (const a of hits)
    for (const b of hits) {
      const gap = b.t - a.t, mid = (a.t + b.t) / 2;
      if (a.dir === b.dir || gap < 5 || gap > 35 || Math.abs(mid) > MAX_SHIFT) continue;
      // মাঝে আর কোনো লেন থাকলে এটা ডিভাইডার নয়
      if (hits.some(h => h.t > a.t + 1 && h.t < b.t - 1)) continue;
      if (best === null || Math.abs(mid) < Math.abs(best)) best = mid;
    }
  if (best === null) return null;
  // ডিভাইডারের জায়গায় অন্য রাস্তা এসে মিশলে (মোড়) পিলার নয়
  const q = { x: p.x + nx * best, z: p.z + nz * best };
  const crossing = close.some(r => !lanes.includes(r) && nearestRoad(q, [r]).distance < r.w / 2 + 1);
  return crossing ? null : best;
}

// পিলার লাইনের s মিটারে বসানো যায় কিনা: গেলে লাইন থেকে আড়াআড়ি কতটা সরাতে হবে, নইলে null
function pillarShift(s: number): number | null {
  const q = linePoint(s), p = { x: q.x, z: q.z };
  const close = roadsIn(p.x, p.z, p.x, p.z, 30).filter(r => r.kind !== "footway" && r.kind !== "path");
  const onRoad = close.some(r => nearestRoad(p, [r]).distance < r.w / 2 + 1);
  return onRoad && dist(p, ROUNDABOUT) > 10 ? medianShift(p, q.dx, q.dz, close) : 0;
}

// GAP মিটার পরপর পিলার; চলার রাস্তার ওপর পড়লে ডিভাইডারে সরে; মোড় পড়লে লাইন বরাবর একটু আগে-পিছে, তাও না হলে বাদ
// (গোলচত্বরের মাঝের দ্বীপ ছাড়া)। x, z = পিলারের জায়গা; shift = লাইনের মাঝ থেকে আড়াআড়ি কতটা সরানো (মাথা লাইনের নিচ পর্যন্ত চওড়া)
const NUDGE = [0, -6, 6, -10, 10, -13, 13]; // m
export const pillars: Pillar[] = [];
for (let mark = middle % GAP; mark < travelled; mark += GAP) {
  for (const nudge of NUDGE) {
    const s = Math.max(0, Math.min(travelled, mark + nudge)), shift = pillarShift(s);
    if (shift === null) continue;
    const q = linePoint(s);
    pillars.push({ x: q.x - q.dz * shift, z: q.z + q.dx * shift, angle: Math.atan2(q.dx, q.dz), s, shift });
    break;
  }
}

// পোস্টার কোন অংশে: গোলচত্বর থেকে শেওড়াপাড়ার কাছের বিন্দু পর্যন্ত (লাইনের শুরু থেকে মিটারে)
const posterTo = (() => {
  let best = 0, bd = Infinity;
  for (const p of pillars) {
    const d = dist(p, SHEWRAPARA);
    if (d < bd) [bd, best] = [d, p.s];
  }
  return best;
})();
const posterRange = [Math.min(middle, posterTo) - 1, Math.max(middle, posterTo) + 1];

// PILLAR_ART-এর প্রতিটা ছবি কোন পিলারের কোন মুখে (face: buildMetro-র পোস্টারের মতো ১ বা -১)
const pillarArt = new Map<Pillar, { face: number; image: string }[]>();
for (const art of PILLAR_ART) {
  let best: Pillar | undefined, bd = 40;
  for (const p of pillars) {
    const d = dist(p, art);
    if (d < bd) [bd, best] = [d, p];
  }
  if (!best) {
    console.warn("PILLAR_ART: ৪০ মি-এর মধ্যে পিলার নেই", art);
    continue;
  }
  const along = (art.x - best.x) * Math.sin(best.angle) + (art.z - best.z) * Math.cos(best.angle);
  pillarArt.set(best, [...(pillarArt.get(best) ?? []), { face: along > 0 ? -1 : 1, image: art.image }]);
}

// পিলার খোঁজা ৫০ মি খোপে (গাছ, ল্যাম্পপোস্ট, বিলবোর্ড যেন পিলারের গায়ে না বসে)
const CELL = 50;
const cells = new Map<string, Pillar[]>();
for (const p of pillars) {
  const k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`;
  cells.set(k, [...(cells.get(k) ?? []), p]);
}
// ভায়াডাক্টের নিচে (মাঝরেখা থেকে within মিটারের মধ্যে) কিনা; টুকরোগুলো একই ৫০ মি খোপে
const pieceCells = new Map<string, Piece[]>();
for (const piece of pieces) {
  for (const q of [piece.a, piece.mid, piece.b]) {
    const k = `${Math.floor(q.x / CELL)},${Math.floor(q.z / CELL)}`;
    const list = pieceCells.get(k) ?? [];
    if (!list.includes(piece)) list.push(piece);
    pieceCells.set(k, list);
  }
}
export function underMetro(p: P, within: number) {
  for (let i = Math.floor((p.x - within) / CELL); i <= Math.floor((p.x + within) / CELL); i++)
    for (let j = Math.floor((p.z - within) / CELL); j <= Math.floor((p.z + within) / CELL); j++)
      for (const { a, dx, dz, len } of pieceCells.get(`${i},${j}`) ?? []) {
        const t = Math.max(0, Math.min(len, (p.x - a.x) * dx + (p.z - a.z) * dz));
        if (Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t) < within) return true;
      }
  return false;
}
export function nearPillar(p: P, within: number) {
  for (let i = Math.floor((p.x - within) / CELL); i <= Math.floor((p.x + within) / CELL); i++)
    for (let j = Math.floor((p.z - within) / CELL); j <= Math.floor((p.z + within) / CELL); j++)
      if (cells.get(`${i},${j}`)?.some(q => dist(p, q) < within)) return true;
  return false;
}

const inside = (p: P, x0: number, z0: number, size: number) => p.x >= x0 && p.x < x0 + size && p.z >= z0 && p.z < z0 + size;

// টুকরোর এক মাথার বিন্দু ও পাশের দিক; পাশের টুকরোর সাথে মাঝামাঝি (mitre), তাই বাঁকে ফাঁক বা জোড়া থাকে না
function ringAt(i: number, end: 0 | 1): Ring {
  const p = pieces[i], o = pieces[end ? i + 1 : i - 1] ?? p;
  const k = 1 + p.dz * o.dz + p.dx * o.dx; // দুই পাশের দিকের যোগফল ভাগ (১ + cos)
  const at = end ? p.b : p.a;
  return { x: at.x, z: at.z, nx: -(p.dz + o.dz) / k, nz: (p.dx + o.dx) / k, s: starts[i] + (end ? p.len : 0) };
}
// লাইনের s মিটারের বিন্দু (পাশের দিকসহ)
function ringOn(s: number): Ring {
  const p = linePoint(s);
  return { x: p.x, z: p.z, nx: -p.dz, nz: p.dx, s };
}
// লাইনের a থেকে b মিটারের সব বিন্দু
function ringsBetween(a: number, b: number) {
  const rings: Ring[] = [ringOn(a)];
  for (let i = 0; i < pieces.length; i++)
    if (starts[i] > a + 0.05 && starts[i] < b - 0.05) rings.push(ringAt(i, 0));
  rings.push(ringOn(b));
  return rings;
}
const atStation = (s: number, extra = 0) => stations.some(st => Math.abs(s - st.s) < HALF + extra);

// গাছ, খুঁটি, বিলবোর্ড যেন স্টেশনের ভেতরে না বসে
const footprints = stations.map(st => ({ ...ringOn(st.s) }));
export function nearStation(p: P, within = 12.5) {
  return footprints.some(f => {
    const rx = p.x - f.x, rz = p.z - f.z;
    return Math.abs(rx * f.nz - rz * f.nx) < HALF + 2 && Math.abs(rx * f.nx + rz * f.nz) < within;
  });
}

let viaductMats: { panel: StandardMaterial; track: StandardMaterial } | undefined;
function viaductMaterials() {
  if (viaductMats) return viaductMats;
  const panel = new StandardMaterial("metroPanelMat", scene);
  panel.diffuseTexture = metroPanel();
  panel.diffuseColor = Color3.FromHexString("#c6c1b6");
  panel.specularColor = new Color3(0.04, 0.04, 0.04);
  panel.emissiveColor = new Color3(0.17, 0.16, 0.145); // ভায়াডাক্টের তলা যেন একেবারে কালো না দেখায়
  const track = new StandardMaterial("metroTrackMat", scene);
  track.diffuseTexture = trackBed();
  track.specularColor = new Color3(0.03, 0.03, 0.03);
  viaductMats = { panel, track };
  return viaductMats;
}

// আড়াআড়ি কাটা আকৃতি: (পাশে, উঁচু)
const slab = (u0: number, u1: number, y0: number, y1: number): Section => [[u0, y0], [u1, y0], [u1, y1], [u0, y1]];
const GIRDER: Section = [[-4.7, DECK_TOP], [4.7, DECK_TOP], [4.7, DECK_TOP - 0.35], [2.9, DECK_TOP - 0.8], [2.35, METRO_Y - 1.1],
  [-2.35, METRO_Y - 1.1], [-2.9, DECK_TOP - 0.8], [-4.7, DECK_TOP - 0.35]];
// পিলারের চওড়া হয়ে ওঠা মাথা (রাস্তা বরাবর ২ মি, পিলারের সমান, তাই পিলারের ছবি ঢাকা পড়ে না)
const HEAD: Section = [[-1, METRO_Y - 3.3], [1, METRO_Y - 3.3], [3.3, METRO_Y - 1.65], [3.3, METRO_Y - 1.1], [-3.3, METRO_Y - 1.1], [-3.3, METRO_Y - 1.65]];
// ডিভাইডারে সরানো পিলারের (u = সরানো) এক পাশে বাড়ানো মাথা: নিচে পিলারের সমান, ওপরে গার্ডারের তলা জুড়ে
const headAt = (u: number): Section => {
  const lo = Math.min(-3.3, u - 1.2), hi = Math.max(3.3, u + 1.2);
  return [[u - 1, METRO_Y - 3.3], [u + 1, METRO_Y - 3.3], [hi, METRO_Y - 1.65], [hi, METRO_Y - 1.1], [lo, METRO_Y - 1.1], [lo, METRO_Y - 1.65]];
};
// পিলার: কোণা একটু কাটা চৌকো
const COLUMN: [number, number][] = [[-1, -0.85], [-0.85, -1], [0.85, -1], [1, -0.85], [1, 0.85], [0.85, 1], [-0.85, 1], [-1, 0.85]];

// এক টাইলের ভায়াডাক্ট, তার, পিলার আর স্টেশন, এক material-এর সব অংশ এক mesh-এ; ফেরত ফাংশন মুছে দেয়
export function buildMetro(x0: number, z0: number, size: number) {
  const girder = new Solid(), bed = new Solid(), rail = new Solid(), mast = new Solid(), column = new Solid();
  const wires: Vector3[][] = [];
  const parts: Mesh[] = [];
  pieces.forEach(({ mid, len }, i) => {
    if (!inside(mid, x0, z0, size)) return;
    const rings = [ringAt(i, 0), ringAt(i, 1)], s = starts[i] + len / 2;
    girder.prism(GIRDER, rings, i === 0 || i === pieces.length - 1);
    for (const side of [-1, 1]) {
      const u = (a: number, b: number): [number, number] => (side > 0 ? [a, b] : [-b, -a]);
      bed.prism(slab(...u(0.9, 3.1), DECK_TOP, DECK_TOP + 0.06), rings);
      for (const r of [1.28, 2.72]) rail.prism(slab(...u(r - 0.04, r + 0.04), DECK_TOP + 0.06, DECK_TOP + 0.2), rings);
      if (atStation(s)) continue;
      girder.prism(slab(...u(4.45, 4.7), DECK_TOP, DECK_TOP + 1.15), rings, true); // প্যারাপেট
      girder.prism(slab(...u(4.38, 4.78), DECK_TOP + 1.15, DECK_TOP + 1.27), rings, true); // মাথার পাড়
      girder.prism(slab(...u(3.65, 4.45), DECK_TOP, DECK_TOP + 0.22), rings); // তার রাখার ঢাকা নালা
    }
    // দুই লাইনের ওপরে দুই তার, আর ৬ মি পরপর ঝোলানো সরু তার
    const [a, b] = rings, n = Math.max(1, Math.ceil(len / 6));
    for (const u of [-2, 2]) {
      const at = (r: Ring, y: number) => new Vector3(r.x + r.nx * u, y, r.z + r.nz * u);
      wires.push([at(a, WIRE), at(b, WIRE)], [at(a, CARRIER), at(b, CARRIER)]);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, r = { ...a, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
        wires.push([at(r, WIRE), at(r, CARRIER)]);
      }
    }
  });

  // বিদ্যুতের খুঁটি: দুই লাইন জুড়ে ফটকের মতো, পিলারের তালে (স্টেশনে ছাদের কাঠামোই তার ধরে)
  for (let s = (middle % GAP) + GAP / 2; s < travelled; s += GAP) {
    const r = ringOn(s);
    if (!inside(r, x0, z0, size) || atStation(s, 5)) continue;
    const fx = r.nz, fz = -r.nx;
    const at = (u: number, y: number): [number, number, number] => [r.x + r.nx * u, y, r.z + r.nz * u];
    for (const side of [-1, 1]) {
      mast.bar(at(side * 4.55, DECK_TOP + 1.2), at(side * 4.55, METRO_Y + 6.4), 0.2, fx, fz);
      mast.bar(at(side * 4.55, METRO_Y + 6.4), at(side * 3.9, METRO_Y + 7.15), 0.2, fx, fz);
      mast.bar(at(side * 4.55, METRO_Y + 6.1), at(side * 1.8, METRO_Y + 6.05), 0.08, fx, fz); // তার টেনে রাখার হাত
      mast.bar(at(side * 2, METRO_Y + 7.15), at(side * 2, CARRIER), 0.09, fx, fz);
    }
    mast.bar(at(-3.9, METRO_Y + 7.15), at(3.9, METRO_Y + 7.15), 0.2, fx, fz);
  }

  const colliders: (() => void)[] = [];
  const mine: Ring[] = []; // এই টাইলের স্টেশনের নিচের পিলার
  pillars.forEach((p, k) => {
    if (!inside(p, x0, z0, size)) return;
    const fx = Math.sin(p.angle), fz = Math.cos(p.angle);
    // মাথার আড়াআড়ি মাপ লাইনের মাঝ থেকে; পিলার ডিভাইডারে সরানো থাকলে মাথা সেদিক থেকে লাইনের নিচ পর্যন্ত চওড়া
    const cx = p.x + fz * p.shift, cz = p.z - fx * p.shift;
    const ends: Ring[] = [-1, 1].map(e => ({ x: cx + fx * e, z: cz + fz * e, nx: -fz, nz: fx, s: p.s + e }));
    girder.prism(p.shift ? headAt(p.shift) : HEAD, ends, true);
    // পিলারের গা: মাটি থেকে মাথা পর্যন্ত
    const corner = ([u, w]: [number, number], y: number): [number, number, number] => [p.x - fz * u + fx * w, y, p.z + fx * u + fz * w];
    COLUMN.forEach((c, i) => {
      const d = COLUMN[(i + 1) % COLUMN.length], u = (c[0] + d[0]) / 2, w = (c[1] + d[1]) / 2;
      column.face([corner(c, 0), corner(d, 0), corner(d, METRO_Y - 3.3), corner(c, METRO_Y - 3.3)], [-fz * u + fx * w, 0, fx * u + fz * w],
        [[i * 1.2, 0], [(i + 1) * 1.2, 0], [(i + 1) * 1.2, METRO_Y - 3.3], [i * 1.2, METRO_Y - 3.3]]);
    });
    colliders.push(staticBox(2, 10, 2, p.x, 5, p.z));
    const arts = pillarArt.get(p) ?? [];
    for (const { face, image } of arts) {
      const h = METRO_Y - 1.9;
      const plane = CreatePlane("pillarArt", { width: 2, height: h }, scene);
      plane.position.set(p.x - fx * face * 1.02, h / 2, p.z - fz * face * 1.02);
      plane.rotation.y = Math.atan2(fx * face, fz * face);
      plane.material = artMat(image);
      parts.push(plane);
    }
    if (p.s < posterRange[0] || p.s > posterRange[1]) return;
    // রাস্তা বরাবর দুই মুখে দুই আলাদা পোস্টার
    for (const face of [1, -1]) {
      if (arts.some(a => a.face === face)) continue;
      const i = (k * 2 + (face > 0 ? 0 : 1)) % POSTERS.length, h = POSTER_W / POSTERS[i][1];
      const plane = CreatePlane("pillarPoster", { width: POSTER_W, height: h }, scene);
      plane.position.set(p.x - fx * face * 1.02, POSTER_BOTTOM + h / 2, p.z - fz * face * 1.02);
      plane.rotation.y = Math.atan2(fx * face, fz * face);
      plane.material = posterMat(i);
      parts.push(plane);
    }
  });

  const stationRemovers: (() => void)[] = [];
  for (const st of stations) {
    const centre = ringOn(st.s);
    if (!inside(centre, x0, z0, size)) continue;
    for (const p of pillars) if (Math.abs(p.s - st.s) < HALF - 1) mine.push(ringOn(p.s));
    const station: Station = {
      name: st.name,
      at: d => ringOn(st.s + d),
      rings: (a, b) => ringsBetween(st.s + a, st.s + b),
    };
    stationRemovers.push(buildStation(station, mine.splice(0)));
  }

  const groups = new Map<unknown, Mesh[]>();
  for (const m of parts) groups.set(m.material, [...(groups.get(m.material) ?? []), m]);
  const { panel, track } = viaductMaterials();
  const merged: (Mesh | null)[] = [
    ...[...groups.values()].map(list => Mesh.MergeMeshes(list, true, true)),
    girder.mesh("metroGirder", panel),
    column.mesh("metroColumn", panel),
    bed.mesh("metroBed", track),
    rail.mesh("metroRail", mat("#55585c")),
    mast.mesh("metroMast", mat("#d5dade")),
  ];
  for (const m of merged) m?.freezeWorldMatrix();
  if (wires.length) {
    const lines = CreateLineSystem("wires", { lines: wires }, scene); // নাম "wires": ছায়া নেয় না, ফেলে না
    lines.color = new Color3(0.18, 0.19, 0.2);
    lines.isPickable = false;
    merged.push(lines);
  }
  return () => {
    for (const m of merged) m?.dispose();
    for (const remove of [...colliders, ...stationRemovers]) remove();
  };
}
