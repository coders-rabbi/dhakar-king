// বড় রাস্তার (trunk, primary, secondary, tertiary) দুই পাশে উঁচু ফুটপাত: রাস্তার কিনারায় কংক্রিটের কার্ব, তারপর টাইল
// যেখানে অন্য রাস্তা এসে মেশে বা গাড়ি ঢোকার পথ (সার্ভিস রোড) সেখানে ফাঁকা; একমুখী জোড়া রাস্তার মাঝের দিকে নয়
// (সেখানে ডিভাইডার, median.ts)। ধাক্কা লাগে না (বাইক উঠে যায়); পথচারী ফুটপাতের ওপরে হাঁটে (sidewalkY)
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { P } from "./config";
import { inBounds, onRoad, roadsIn, type Road } from "./map";
import { PAVER_M, pavers } from "./textures";
import { scene } from "./scene";

export const SIDEWALK_H = 0.15; // m: রাস্তা থেকে ফুটপাত কত উঁচু
const WIDTH = 3.2; // m: রাস্তার কিনারা থেকে ফুটপাতের বাইরের কিনারা (কার্ব সহ)
const CURB = 0.22; // m: কার্বের চওড়া
const STEP = 2; // m: কত দূর পরপর দেখা হয় ফাঁকা কিনা
const BIG = /^(trunk|primary|secondary|tertiary)$/;
const IGNORE = /^(footway|path|pedestrian|steps|cycleway)$/; // এদের ওপর দিয়েও ফুটপাত চলে

const isBig = (r: Road) => BIG.test(r.kind);

function segDist(p: P, o: Road) {
  const t = Math.max(0, Math.min(o.len, (p.x - o.ax) * o.dx + (p.z - o.az) * o.dz));
  return Math.hypot(p.x - o.ax - o.dx * t, p.z - o.az - o.dz * t);
}

const near = (a: P, x: number, z: number) => Math.hypot(a.x - x, a.z - z) < 0.6;

// একই রাস্তার পরের-আগের টুকরো (প্রায় সোজা জোড়া): এদের জন্য ফাঁক রাখা হয় না, নইলে বাঁকে বাঁকে ফুটপাত কাটা পড়ে
function continues(r: Road, o: Road) {
  const joined = near({ x: r.ax, z: r.az }, o.bx, o.bz) || near({ x: r.bx, z: r.bz }, o.ax, o.az) ||
    near({ x: r.ax, z: r.az }, o.ax, o.az) || near({ x: r.bx, z: r.bz }, o.bx, o.bz);
  return joined && Math.abs(r.dx * o.dx + r.dz * o.dz) > 0.82;
}

// r-এর side পাশে পাশাপাশি চলা আরেকটা বড় রাস্তা (একমুখী জোড়া): তাহলে ওই পাশ রাস্তার মাঝখান
function pairedOn(r: Road, o: Road, side: number) {
  if (!isBig(o) || Math.abs(r.dx * o.dx + r.dz * o.dz) < 0.9) return false;
  const mx = (o.ax + o.bx) / 2 - r.ax, mz = (o.az + o.bz) / 2 - r.az;
  const lateral = -mx * r.dz + mz * r.dx; // r-এর বাঁ (+) না ডান (-) দিকে
  return Math.sign(lateral) === side && Math.abs(lateral) > 3 && Math.abs(lateral) < r.w / 2 + o.w / 2 + 14;
}

type Others = { road: Road; gap: number; pair: boolean }[];

function othersFor(r: Road, side: number): Others {
  const x0 = Math.min(r.ax, r.bx), x1 = Math.max(r.ax, r.bx), z0 = Math.min(r.az, r.bz), z1 = Math.max(r.az, r.bz);
  return roadsIn(x0, z0, x1, z1, r.w / 2 + WIDTH + 20)
    .filter(o => o !== r && !IGNORE.test(o.kind) && !continues(r, o))
    .map(o => ({ road: o, gap: o.w / 2 + 0.4, pair: pairedOn(r, o, side) }));
}

// রাস্তার কিনারা থেকে ফুটপাতের বাইরের কিনারা পর্যন্ত (ভেতর, মাঝ, বাইরে) কোনো অন্য রাস্তার ওপর পড়ে না
function freeAt(r: Road, t: number, side: number, others: Others) {
  const inner = onRoad(r, t, side * (r.w / 2 + 0.1)), mid = onRoad(r, t, side * (r.w / 2 + WIDTH / 2)), outer = onRoad(r, t, side * (r.w / 2 + WIDTH));
  if (!inBounds(outer, 2)) return false;
  for (const { road, gap, pair } of others) {
    if (pair && segDist(outer, road) < road.w / 2 + 10) return false;
    if (segDist(inner, road) < gap || segDist(mid, road) < gap || segDist(outer, road) < gap) return false;
  }
  return true;
}

// পথচারীর পায়ের উচ্চতা: বড় রাস্তার ফুটপাতের ওপরে হলে SIDEWALK_H, নইলে মাটি
export function sidewalkY(p: P) {
  for (const r of roadsIn(p.x, p.z, p.x, p.z, 12)) {
    if (!isBig(r)) continue;
    const t = (p.x - r.ax) * r.dx + (p.z - r.az) * r.dz;
    if (t < 0 || t > r.len) continue;
    const lateral = -(p.x - r.ax) * r.dz + (p.z - r.az) * r.dx, d = Math.abs(lateral);
    if (d < r.w / 2 + 0.05 || d > r.w / 2 + WIDTH) continue;
    if (freeAt(r, t / r.len, Math.sign(lateral), othersFor(r, Math.sign(lateral)))) return SIDEWALK_H;
  }
  return 0;
}

// ---------- জ্যামিতি ----------
class Geo {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  // চার কোণা (ঘড়ির উল্টো বা সোজা, দুই দিক থেকেই দেখা যায় না, তাই normal দিয়ে ঠিক দিক)
  quad(p: number[][], n: number[], uv: number[][]) {
    const base = this.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      this.pos.push(...p[i]);
      this.nor.push(...n);
      this.uv.push(...uv[i]);
    }
    // normal-এর দিক থেকে ঘড়ির উল্টো দেখায় এমন ক্রমে
    const [a, b, c] = p, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cross = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const same = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] > 0;
    // Babylon বাঁহাতি: সামনে থেকে ঘড়ির কাঁটার দিকে
    if (same) this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  mesh(name: string, material: StandardMaterial) {
    const mesh = new Mesh(name, scene);
    if (!this.pos.length) return mesh;
    const data = new VertexData();
    data.positions = this.pos;
    data.normals = this.nor;
    data.uvs = this.uv;
    data.indices = this.idx;
    data.applyToMesh(mesh);
    mesh.material = material;
    mesh.freezeWorldMatrix();
    return mesh;
  }
}

let mats: { top: StandardMaterial; curb: StandardMaterial } | undefined;
function materials() {
  if (!mats) {
    const top = new StandardMaterial("sidewalk", scene);
    const tex = pavers();
    top.diffuseTexture = tex.color;
    top.bumpTexture = tex.bump;
    top.bumpTexture.level = 0.6;
    top.specularColor = new Color3(0.05, 0.05, 0.05);
    const curb = new StandardMaterial("curb", scene);
    curb.diffuseColor = new Color3(0.74, 0.72, 0.68);
    curb.specularColor = new Color3(0.05, 0.05, 0.05);
    mats = { top, curb };
  }
  return mats;
}

// এক টাইলের ফুটপাত (যে রাস্তার মাঝবিন্দু এই টাইলে); ফেরত দেওয়া ফাংশন মুছে দেয়
export function buildSidewalks(x0: number, z0: number, size: number) {
  const top = new Geo(), curb = new Geo();
  for (const r of roadsIn(x0, z0, x0 + size, z0 + size, 0)) {
    if (!isBig(r)) continue;
    const mx = (r.ax + r.bx) / 2, mz = (r.az + r.bz) / 2;
    if (mx < x0 || mx >= x0 + size || mz < z0 || mz >= z0 + size) continue;
    const y = SIDEWALK_H + (r.id % 4) * 0.002; // দুই রাস্তার ফুটপাত একটুখানি মিশলে ঝিকমিক না করে
    for (const side of [1, -1]) {
      const others = othersFor(r, side);
      // নমুনা বিন্দু; শেষ মাথা ০.৬ মি বাড়ানো (বাঁকের বাইরের দিকের ফাঁক ঢাকতে)
      const n = Math.max(1, Math.ceil(r.len / STEP));
      const at = Array.from({ length: n + 1 }, (_, i) => (r.len * i) / n);
      const free = at.map(s => freeAt(r, s / r.len, side, others));
      const nx = -r.dz * side, nz = r.dx * side; // রাস্তা থেকে বাইরের দিক
      const point = (s: number, off: number, h: number) => [r.ax + r.dx * s + nx * off, h, r.az + r.dz * s + nz * off];
      for (let i = 0; i < n; i++) {
        if (!free[i] || !free[i + 1]) continue;
        let s0 = at[i], s1 = at[i + 1];
        if (i === 0) s0 -= 0.6;
        if (i === n - 1) s1 += 0.6;
        const e = r.w / 2, c = e + CURB, o = e + WIDTH;
        // টাইলের ওপর
        top.quad([point(s0, c, y), point(s1, c, y), point(s1, o, y), point(s0, o, y)], [0, 1, 0],
          [[s0 / PAVER_M, c / PAVER_M], [s1 / PAVER_M, c / PAVER_M], [s1 / PAVER_M, o / PAVER_M], [s0 / PAVER_M, o / PAVER_M]]);
        // কার্বের ওপর আর রাস্তার দিকের মুখ
        curb.quad([point(s0, e, y + 0.01), point(s1, e, y + 0.01), point(s1, c, y + 0.01), point(s0, c, y + 0.01)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        curb.quad([point(s0, e, 0), point(s1, e, 0), point(s1, e, y + 0.01), point(s0, e, y + 0.01)], [-nx, 0, -nz], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        // বাইরের দিকের মুখ
        curb.quad([point(s0, o, 0), point(s1, o, 0), point(s1, o, y), point(s0, o, y)], [nx, 0, nz], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        // ফুটপাত শেষ হলে মাথার মুখ
        if (i === 0 || !free[i - 1]) curb.quad([point(s0, e, 0), point(s0, o, 0), point(s0, o, y), point(s0, e, y)], [-r.dx, 0, -r.dz], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        if (i === n - 1 || !free[i + 2]) curb.quad([point(s1, e, 0), point(s1, o, 0), point(s1, o, y), point(s1, e, y)], [r.dx, 0, r.dz], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
    }
  }
  const { top: topMat, curb: curbMat } = materials();
  const meshes = [top.mesh("sidewalk", topMat), curb.mesh("curb", curbMat)];
  return () => meshes.forEach(m => m.dispose());
}
