// রাস্তার ধারের গাছ ও ল্যাম্পপোস্ট: instancing + LOD
import "@babylonjs/core/Meshes/instancedMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { parts, type ModelName } from "./assets";
import type { P } from "./config";
import { inBounds, nearestRoad, onRoad, roadsIn, type Building } from "./map";
import { staticBox } from "./physics";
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
  const simple = parts(low);
  return parts(high).map(master => {
    const simpleOf = simple.find(m => m.material === master.material) ?? null; // lamp_low-তে আলোর অংশ নেই
    master.addLODLevel(near, simpleOf);
    master.addLODLevel(far, null);
    master.isVisible = false;
    return master;
  });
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
  copy.freezeWorldMatrix();
  return copy;
}));

export function insideBuilding(buildings: Building[], p: P, margin: number) {
  return buildings.some(([, pts]) => {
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
  const trees: Spot[] = [], lamps: Spot[] = [], colliders: (() => void)[] = [];
  const roads = roadsIn(x0, z0, x0 + size, z0 + size);
  // দূরের বিল্ডিং বাদ, নইলে প্রতিটা জায়গা যাচাই ধীর হয়
  buildings = buildings.filter(([, [[x, z]]]) => x > x0 - 60 && x < x0 + size + 60 && z > z0 - 60 && z < z0 + size + 60);
  let seed = Math.abs(x0 * 31 + z0) + 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // কোনো রাস্তা, বিল্ডিং, সিগন্যাল বা অন্য গাছের ওপরে নয়
  const free = (p: P, gap: number) =>
    inBounds(p, 2) &&
    roads.every(r => nearestRoad(p, [r]).distance > r.w / 2 + 0.5) &&
    ![...trees, ...lamps].some(q => Math.hypot(q.x - p.x, q.z - p.z) < gap) &&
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
        colliders.push(staticBox(0.35, 3, 0.35, p.x, 1.5, p.z));
      }
    }
  }

  const copies = [
    ...TREE_KINDS.flatMap((kind, k) => scatter(kind.masters, trees.filter(t => t.k === k))),
    ...scatter(lampMasters, lamps),
  ];
  return () => {
    for (const c of copies) c.dispose();
    for (const remove of colliders) remove();
  };
}
