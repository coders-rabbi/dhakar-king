// মেট্রো রেল (লাইন ৬): পুরো লাইন জুড়ে ভায়াডাক্ট আর ৩০ মি পরপর পিলার, টাইল ধরে লোড-আনলোড (tiles.ts)
// লাইনের মাঝরেখা OSM থেকে (scripts/metro-line.mjs → meta.json-এর metro); মাপ আনুমানিক
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { P } from "./config";
import { metro, nearestRoad, roadsIn } from "./map";
import { staticBox } from "./physics";
import { box, mat, scene } from "./scene";

export const METRO_Y = 12; // ভায়াডাক্টের মাঝ-উচ্চতা
const GAP = 30; // m: দুই পিলারের দূরত্ব
const PIECE = 40; // m: ভায়াডাক্টের এক টুকরো (টাইলে ভাগ করার জন্য)
const ROUNDABOUT: P = { x: -0.6, z: 1.4 }; // মিরপুর-১০: একটা পিলার ঠিক গোলচত্বরের মাঝে
const DECK = "#a39c8f", SIDE = "#8d867a", RAIL = "#3a3a3a", PILLAR = "#b3ac9f";

// ভায়াডাক্টের তলা যেন একেবারে কালো না দেখায়
mat(DECK).emissiveColor.set(0.22, 0.21, 0.19);

type Piece = { a: P; b: P; dx: number; dz: number; len: number; mid: P };
type Pillar = P & { angle: number; s: number };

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
  const n = Math.ceil(len / PIECE);
  for (let k = 0; k < n; k++) {
    const p = { x: a.x + dx * ((len * k) / n), z: a.z + dz * ((len * k) / n) };
    const q = { x: a.x + dx * ((len * (k + 1)) / n), z: a.z + dz * ((len * (k + 1)) / n) };
    pieces.push({ a: p, b: q, dx, dz, len: len / n, mid: { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 } });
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

// GAP মিটার পরপর পিলার; চলার রাস্তার ওপর পড়লে বাদ (গোলচত্বরের মাঝের দ্বীপ ছাড়া)
export const pillars: Pillar[] = [];
{
  let from = 0, i = 0;
  for (let s = middle % GAP; s < travelled && i < pieces.length; s += GAP) {
    while (i < pieces.length - 1 && s > from + pieces[i].len) from += pieces[i++].len;
    const piece = pieces[i];
    const p = { x: piece.a.x + piece.dx * (s - from), z: piece.a.z + piece.dz * (s - from) };
    const onRoad = roadsIn(p.x, p.z, p.x, p.z, 15)
      .some(r => r.kind !== "footway" && r.kind !== "path" && nearestRoad(p, [r]).distance < r.w / 2 + 1);
    if (onRoad && dist(p, ROUNDABOUT) > 10) continue;
    pillars.push({ ...p, angle: Math.atan2(piece.dx, piece.dz), s });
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

// a থেকে b বরাবর লম্বা বাক্স; side = মাঝরেখা থেকে পাশে সরানো
function beam(a: P, b: P, y: number, w: number, h: number, hex: string, side = 0) {
  const len = dist(a, b), dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
  const m = box(w, h, len, (a.x + b.x) / 2 - dz * side, y, (a.z + b.z) / 2 + dx * side, hex);
  m.rotation.y = Math.atan2(dx, dz);
  return m;
}

const inside = (p: P, x0: number, z0: number, size: number) => p.x >= x0 && p.x < x0 + size && p.z >= z0 && p.z < z0 + size;

// এক টাইলের ভায়াডাক্ট ও পিলার, এক রঙের সব অংশ এক mesh-এ; ফেরত ফাংশন মুছে দেয়
export function buildMetro(x0: number, z0: number, size: number) {
  const parts: Mesh[] = [];
  for (const { a, b, dx, dz, len, mid } of pieces) {
    if (!inside(mid, x0, z0, size)) continue;
    // বাঁকের ফাঁক ঢাকতে দুই মাথায় একটু বাড়ানো
    const a2 = { x: a.x - dx * 0.5, z: a.z - dz * 0.5 }, b2 = { x: a.x + dx * (len + 0.5), z: a.z + dz * (len + 0.5) };
    parts.push(beam(a2, b2, METRO_Y, 9, 1.4, DECK));
    for (const side of [-4.3, 4.3]) parts.push(beam(a, b, METRO_Y + 1.1, 0.4, 0.9, SIDE, side));
    for (const side of [-2.7, -1.3, 1.3, 2.7]) parts.push(beam(a, b, METRO_Y + 0.8, 0.15, 0.2, RAIL, side));
  }
  const colliders: (() => void)[] = [];
  pillars.forEach((p, k) => {
    if (!inside(p, x0, z0, size)) return;
    const column = box(2, METRO_Y - 1.9, 2, p.x, (METRO_Y - 1.9) / 2, p.z, PILLAR);
    const cap = box(7, 1.2, 2.4, p.x, METRO_Y - 1.3, p.z, PILLAR);
    column.rotation.y = cap.rotation.y = p.angle;
    parts.push(column, cap);
    colliders.push(staticBox(2, 10, 2, p.x, 5, p.z));
    const fx = Math.sin(p.angle), fz = Math.cos(p.angle);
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
  const groups = new Map<unknown, Mesh[]>();
  for (const m of parts) groups.set(m.material, [...(groups.get(m.material) ?? []), m]);
  const merged = [...groups.values()].map(list => Mesh.MergeMeshes(list, true, true));
  for (const m of merged) m?.freezeWorldMatrix();
  return () => {
    for (const m of merged) m?.dispose();
    for (const remove of colliders) remove();
  };
}
