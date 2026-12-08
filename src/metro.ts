// মেট্রো রেল (লাইন ৬): পুরো লাইন জুড়ে ভায়াডাক্ট আর ৩০ মি পরপর পিলার, টাইল ধরে লোড-আনলোড (tiles.ts)
// লাইনের মাঝরেখা OSM থেকে (scripts/metro-line.mjs → meta.json-এর metro); মাপ আনুমানিক
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { P } from "./config";
import { metro, nearestRoad, roadsIn } from "./map";
import { staticBox } from "./physics";
import { box, mat } from "./scene";

export const METRO_Y = 12; // ভায়াডাক্টের মাঝ-উচ্চতা
const GAP = 30; // m: দুই পিলারের দূরত্ব
const PIECE = 40; // m: ভায়াডাক্টের এক টুকরো (টাইলে ভাগ করার জন্য)
const ROUNDABOUT: P = { x: -0.6, z: 1.4 }; // মিরপুর-১০: একটা পিলার ঠিক গোলচত্বরের মাঝে
const DECK = "#a39c8f", SIDE = "#8d867a", RAIL = "#3a3a3a", PILLAR = "#b3ac9f";

// ভায়াডাক্টের তলা যেন একেবারে কালো না দেখায়
mat(DECK).emissiveColor.set(0.22, 0.21, 0.19);

type Piece = { a: P; b: P; dx: number; dz: number; len: number; mid: P };
type Pillar = P & { angle: number };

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
    pillars.push({ ...p, angle: Math.atan2(piece.dx, piece.dz) });
  }
}

// পিলার খোঁজা ৫০ মি খোপে (গাছ, ল্যাম্পপোস্ট, বিলবোর্ড যেন পিলারের গায়ে না বসে)
const CELL = 50;
const cells = new Map<string, Pillar[]>();
for (const p of pillars) {
  const k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`;
  cells.set(k, [...(cells.get(k) ?? []), p]);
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
  for (const p of pillars) {
    if (!inside(p, x0, z0, size)) continue;
    const column = box(2, METRO_Y - 1.9, 2, p.x, (METRO_Y - 1.9) / 2, p.z, PILLAR);
    const cap = box(7, 1.2, 2.4, p.x, METRO_Y - 1.3, p.z, PILLAR);
    column.rotation.y = cap.rotation.y = p.angle;
    parts.push(column, cap);
    colliders.push(staticBox(2, 10, 2, p.x, 5, p.z));
  }
  const groups = new Map<unknown, Mesh[]>();
  for (const m of parts) groups.set(m.material, [...(groups.get(m.material) ?? []), m]);
  const merged = [...groups.values()].map(list => Mesh.MergeMeshes(list, true, true));
  for (const m of merged) m?.freezeWorldMatrix();
  return () => {
    for (const m of merged) m?.dispose();
    for (const remove of colliders) remove();
  };
}
