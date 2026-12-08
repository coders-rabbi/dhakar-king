// নিজের বসানো জেব্রা ক্রসিং (src/data/zebras.json: [{ "x": 0, "z": 0 }], গেমে P চাপলে x, z কপি হয়)
// কাছের রাস্তার আড়াআড়ি রেখায় পড়া সব সমান্তরাল লেন (দুই পাশের রাস্তা সহ) জুড়ে দাগ; সেখানে মাঝের ডিভাইডার থাকে না।
// বাতি নেই: পালা করে কিছুক্ষণ পথচারীর সময় (গাড়ি দাগের আগে থামে, মানুষ পার হয়), তারপর গাড়ির সময়
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import raw from "./data/zebras.json";
import type { P } from "./config";
import { nearestRoad, roadsIn } from "./map";
import { box } from "./scene";

const REACH = 30; // m: জায়গা থেকে আড়াআড়ি দুই দিকে কতদূর রাস্তা খোঁজা হয়
const STEP = 0.25;
const CYCLE = 26, WALK = 9; // সে.: পুরো পালা, তার প্রথম অংশ পথচারীর

// mid: এক লেনের ক্রসিংয়ের মাঝ; lx, lz: আড়াআড়ি দিক; half: কিনারা থেকে কিনারা অর্ধেক (ফুটপাতে একটু ঢুকে); along: রাস্তার দিক
export type ZebraRun = { mid: P; lx: number; lz: number; half: number; road: number; along: P; zebra: Zebra };
type Zebra = P & { along: P; lx: number; lz: number; offset: number; runs: ZebraRun[] };

const zebras: Zebra[] = (raw as unknown as P[]).filter(p => {
  const ok = Number.isFinite(p.x) && Number.isFinite(p.z);
  if (!ok) console.warn("zebras.json: x, z লাগবে —", p);
  return ok;
}).map((p, i) => {
  const base = nearestRoad(p).road;
  const lx = -base.dz, lz = base.dx; // আড়াআড়ি দিক
  // শুধু মূল রাস্তার সমান্তরাল লেন (পাশের গলি বাদ)
  const lanes = roadsIn(p.x - REACH, p.z - REACH, p.x + REACH, p.z + REACH, 10)
    .filter(r => r.kind !== "footway" && r.kind !== "path" && Math.abs(r.dx * base.dx + r.dz * base.dz) > 0.85);
  const at = (s: number) => ({ x: p.x + lx * s, z: p.z + lz * s });
  const onLane = (s: number) => lanes.some(r => nearestRoad(at(s), [r]).distance < r.w / 2 - 0.3);
  const zebra: Zebra = { ...p, along: { x: base.dx, z: base.dz }, lx, lz, offset: i * 7.3, runs: [] };
  // রাস্তার ওপরের টানা অংশগুলো (একেকটা লেন)
  let from: number | undefined;
  for (let s = -REACH; s <= REACH + STEP; s += STEP) {
    if (s <= REACH && onLane(s)) from ??= s;
    else if (from !== undefined) {
      const to = s - STEP;
      zebra.runs.push({ mid: at((from + to) / 2), lx, lz, half: (to - from) / 2 + 1.2, road: (to - from) / 2, along: zebra.along, zebra });
      from = undefined;
    }
  }
  return zebra;
});

export const zebraRuns = zebras.flatMap(z => z.runs);

let clock = 0;
export const updateZebras = (dt: number) => void (clock += dt);

// পথচারীর পালা শুরুর পর কত সেকেন্ড (signals.ts-এর redFor-এর মতো); গাড়ির পালায় -1
export function zebraRed(z: Zebra) {
  const t = (clock + z.offset) % CYCLE;
  return t < WALK ? t : -1;
}

// পথচারীর পালায় গাড়ির নাক দাগের ওপর ঢুকতে গেলে true (দাগে আগেই উঠে পড়া গাড়ি চলে যায়)
export function stopForZebra(car: P, nose: P) {
  return zebraRuns.some(r => {
    if (zebraRed(r.zebra) < 0) return false;
    const across = (nose.x - r.mid.x) * r.lx + (nose.z - r.mid.z) * r.lz;
    if (Math.abs(across) > r.road + 0.5) return false;
    const front = (nose.x - r.mid.x) * r.along.x + (nose.z - r.mid.z) * r.along.z;
    const back = (car.x - r.mid.x) * r.along.x + (car.z - r.mid.z) * r.along.z;
    return Math.abs(front) < 3 && Math.abs(back) > 2.5;
  });
}

// ডিভাইডারের টুকরো জেব্রার ওপর পড়লে true
export const onZebra = (p: P, gap: number) => zebras.some(z => {
  const rx = p.x - z.x, rz = p.z - z.z;
  return Math.abs(rx * z.along.x + rz * z.along.z) < gap && Math.abs(rx * z.lx + rz * z.lz) < REACH;
});

// এক টাইলের জেব্রার দাগ, এক mesh-এ জোড়া; ফেরত ফাংশন মুছে দেয়
export function buildZebras(x0: number, z0: number, size: number) {
  const stripes: Mesh[] = [];
  for (const z of zebras) {
    if (z.x < x0 || z.x >= x0 + size || z.z < z0 || z.z >= z0 + size) continue;
    for (const r of z.runs) {
      // ১.৩ মি পরপর দাগ, লেনের মাঝ থেকে সমান করে
      const count = Math.floor((r.road * 2) / 1.3);
      for (let i = 0; i <= count; i++) {
        const s = (i - count / 2) * 1.3;
        const m = box(0.65, 0.02, 3, r.mid.x + r.lx * s, 0.085, r.mid.z + r.lz * s, "#f2f2f2");
        m.rotation.y = Math.atan2(z.along.x, z.along.z);
        stripes.push(m);
      }
    }
  }
  const merged = stripes.length ? Mesh.MergeMeshes(stripes, true, true) : null;
  merged?.freezeWorldMatrix();
  return () => merged?.dispose();
}
