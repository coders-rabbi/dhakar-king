// রাস্তার ধারের গাছ ও ল্যাম্পপোস্ট: instancing + LOD
import "@babylonjs/core/Meshes/instancedMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { instanceModel, type ModelName } from "./assets";
import type { P } from "./config";
import { inBounds, nearestRoad, onRoad, roadsIn, type Building, type Road } from "./map";
import { staticPosts } from "./physics";
import { nearLandmark } from "./landmarks";
import { nearDetail } from "./details";
import { nearCompound } from "./compounds";
import { nearShops } from "./shops";
import { onZebra } from "./zebras";
import { signalsNear } from "./signals";

const NEAR = 45, FAR = 240; // m: এর বেশি দূরে সরল মডেল, আরও দূরে কিছুই না

export type Spot = P & { a: number; s: number; k?: number; y?: number }; // k = গাছের ধরন (TREE_KINDS-এর ঘর), y = মাটি থেকে উচ্চতা

// মূল mesh একবারই বানানো; দূরত্ব অনুযায়ী LOD প্রতিটা কপির জন্য আলাদা
// near/far: এর বেশি দূরে সরল মডেল / কিছুই না (ছোট জিনিসে কম)
export function masters(high: ModelName, low: ModelName, near = NEAR, far = FAR) {
  // মডেলের সব অংশ এক mesh-এ, রং বিন্দুতে (assets.ts-এর instanceModel), যাতে প্রতি গাছ/ঝোপে একটাই instance আর কম material
  const master = instanceModel(high), simple = instanceModel(low);
  master.addLODLevel(near, simple);
  master.addLODLevel(far, null);
  return [master];
}

// গাছ তিন রকম: ছড়ানো ছায়াগাছ, লম্বা ডিম্বাকার গাছ, নারকেল গাছ; share = কত ভাগ, size = মাপের সীমা (ছোট রাস্তায় ছায়াগাছ ছোট)
const TREE_KINDS = [
  { masters: masters("tree", "tree_low"), share: 0.45, size: [0.75, 1.05], small: [0.55, 0.75] },
  { masters: masters("tree_tall", "tree_tall_low"), share: 0.3, size: [0.85, 1.1], small: [0.75, 0.95] },
  { masters: masters("palm_tree", "palm_low"), share: 0.25, size: [0.85, 1.15], small: [0.8, 1.05] },
];
const lampMasters = masters("lamp", "lamp_low");
const BIG = /^(trunk|primary|secondary|tertiary)$/;

export const scatter = (from: Mesh[], spots: Spot[]) => from.flatMap(master => spots.map(p => {
  const copy = master.createInstance("prop");
  copy.position.set(p.x, p.y ?? 0, p.z);
  copy.rotation.y = p.a;
  copy.scaling.setAll(p.s);
  copy.isPickable = false;
  copy.freezeWorldMatrix();
  copy.doNotSyncBoundingInfo = true; // নড়ে না, প্রতি ফ্রেমে বাক্স হিসাব লাগে না
  return copy;
}));

// বিল্ডিংয়ের চারকোনা সীমা একবার হিসাব করে রাখা, যাতে দূরের বিল্ডিং দেয়াল না মেপেই বাদ যায়
const boxes = new WeakMap<object, number[]>();
function bounds(pts: [number, number][]) {
  let b = boxes.get(pts);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of pts) b = [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)];
    boxes.set(pts, b);
  }
  return b;
}

// p থেকে রাস্তার কিনারা gap মিটারের বেশি দূরে কিনা (দূরের রাস্তা আগেই বাদ, মাপা ধীর)
export function clearOf(r: Road, p: P, gap: number) {
  const m = r.w / 2 + gap;
  if (p.x < Math.min(r.ax, r.bx) - m || p.x > Math.max(r.ax, r.bx) + m || p.z < Math.min(r.az, r.bz) - m || p.z > Math.max(r.az, r.bz) + m) return true;
  return nearestRoad(p, [r]).distance > m;
}

export function insideBuilding(buildings: Building[], p: P, margin: number) {
  return buildings.some(([, pts]) => {
    const [bx0, bz0, bx1, bz1] = bounds(pts);
    if (p.x < bx0 - margin || p.x > bx1 + margin || p.z < bz0 - margin || p.z > bz1 + margin) return false;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[j];
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(p.x - ax - dx * t, p.z - az - dz * t) < margin) return true;
      if ((az > p.z) !== (bz > p.z) && p.x < ax + (dx * (p.z - az)) / dz) inside = !inside;
    }
    return inside;
  });
}

// এক টাইলের (x0,z0 থেকে size মিটার) গাছ ও ল্যাম্পপোস্ট
export function buildProps(x0: number, z0: number, size: number, buildings: Building[]) {
  const trees: Spot[] = [], lamps: Spot[] = [];
  const roads = roadsIn(x0, z0, x0 + size, z0 + size);
  // দূরের বিল্ডিং বাদ, নইলে প্রতিটা জায়গা যাচাই ধীর হয়
  buildings = buildings.filter(([, [[x, z]]]) => x > x0 - 60 && x < x0 + size + 60 && z > z0 - 60 && z < z0 + size + 60);
  let seed = Math.abs(x0 * 31 + z0) + 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // কোনো রাস্তা, বিল্ডিং, সিগন্যাল বা অন্য গাছের ওপরে নয়
  const free = (p: P, gap: number) =>
    inBounds(p, 2) &&
    roads.every(r => clearOf(r, p, 0.5)) &&
    !trees.some(q => Math.hypot(q.x - p.x, q.z - p.z) < gap) &&
    !lamps.some(q => Math.hypot(q.x - p.x, q.z - p.z) < gap) &&
    !signalsNear(p, 10).length &&
    !insideBuilding(buildings, p, 0.8) &&
    !nearLandmark(p) &&
    !nearDetail(p) &&
    !nearCompound(p) &&
    !nearShops(p) &&
    !onZebra(p, 3);

  for (const r of roads) {
    if (r.kind === "footway" || r.kind === "path") continue;
    for (let s = 4; s < r.len; s += 6) {
      for (const side of [-1, 1]) {
        const p = onRoad(r, s / r.len, side * (r.w / 2 + 1.2));
        if (p.x < x0 || p.x >= x0 + size || p.z < z0 || p.z >= z0 + size) continue;
        const lamp = r.kind === "primary" && rnd() < 0.5;
        if ((!lamp && rnd() > 0.35) || !free(p, lamp ? 12 : 7)) continue;
        // ল্যাম্পের হাত রাস্তার দিকে
        if (lamp) lamps.push({ ...p, a: Math.atan2(side * r.dz, -side * r.dx), s: 1 });
        else {
          let pick = rnd(), k = 0;
          while (k < TREE_KINDS.length - 1 && (pick -= TREE_KINDS[k].share) > 0) k++;
          const [lo, hi] = BIG.test(r.kind) ? TREE_KINDS[k].size : TREE_KINDS[k].small;
          trees.push({ ...p, a: rnd() * Math.PI * 2, s: lo + rnd() * (hi - lo), k });
        }
      }
    }
  }

  const copies = [
    ...TREE_KINDS.flatMap((kind, k) => scatter(kind.masters, trees.filter(t => t.k === k))),
    ...scatter(lampMasters, lamps),
  ];
  const removeColliders = staticPosts([...trees, ...lamps], 0.35, 3); // সব গাছ-ল্যাম্পের ধাক্কা এক mesh-এ
  return () => {
    for (const c of copies) c.dispose();
    removeColliders();
  };
}
