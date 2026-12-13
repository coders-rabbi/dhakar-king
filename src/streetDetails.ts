// রাস্তার খুঁটিনাটি: বিদ্যুতের খুঁটি (মাঝে মাঝে ট্রান্সফরমার), খুঁটি থেকে খুঁটিতে ঝুলে থাকা তারের জট, বাড়িতে যাওয়া তার, খুঁটির গোড়ায় ময়লার স্তূপ
// প্রতিটা জিনিসের একটা মূল mesh, তার instance; তার সব এক LinesMesh-এ
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateIcoSphere } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import { CreateLineSystem } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import "@babylonjs/core/Meshes/instancedMesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { P } from "./config";
import { inBounds, nearestRoad, onRoad, roadsIn, type Building, type Road } from "./map";
import { scene } from "./scene";
import { staticMesh } from "./physics";
import { insideBuilding } from "./props";
import { nearLandmark } from "./landmarks";
import { nearDetail } from "./details";
import { nearCompound } from "./compounds";
import { nearShops } from "./shops";
import { onZebra } from "./zebras";
import { signalsNear } from "./signals";

const SPACING = 32; // m: খুঁটি থেকে খুঁটি
const POLE_H = 9;
const BIG = /^(trunk|primary|secondary|tertiary)$/;
const SKIP = /^(footway|path|pedestrian|steps|cycleway|track)$/;
const SIDEWALK = 3.2; // sidewalks.ts-এর ফুটপাতের চওড়া
// খুঁটির তার বাঁধার জায়গা (খুঁটির নিজের x = রাস্তার আড়াআড়ি, উপরে)
const ATTACH: [number, number][] = [[-0.7, 8.38], [-0.25, 8.38], [0.25, 8.38], [0.7, 8.38], [-0.5, 7.48], [0.5, 7.48]];

// ---------- মূল mesh (একবারই, লুকানো) ----------
function paint(m: Mesh, hex: string) {
  const c = Color3.FromHexString(hex), n = m.getTotalVertices(), colors: number[] = [];
  for (let i = 0; i < n; i++) colors.push(c.r, c.g, c.b, 1);
  m.setVerticesData("color", colors);
  return m;
}
function part(m: Mesh, hex: string, x: number, y: number, z: number) {
  m.position.set(x, y, z);
  return paint(m, hex);
}
const material = (() => {
  const m = new StandardMaterial("streetDetail", scene);
  m.specularColor = new Color3(0.03, 0.03, 0.03);
  return m;
})();
function master(name: string, pieces: Mesh[]) {
  const m = Mesh.MergeMeshes(pieces, true, true)!;
  m.name = name;
  m.material = material;
  m.isVisible = false;
  return m;
}
const CONCRETE = "#a9a69e";
function poleParts() {
  const s = { segments: 1 };
  return [
    part(CreateCylinder("p", { height: POLE_H, diameterTop: 0.16, diameterBottom: 0.26, tessellation: 4, ...s }), CONCRETE, 0, POLE_H / 2, 0),
    part(CreateBox("a", { width: 1.7, height: 0.1, depth: 0.1 }), "#6b6e72", 0, 8.3, 0),
    part(CreateBox("a", { width: 1.2, height: 0.09, depth: 0.09 }), "#6b6e72", 0, 7.4, 0),
    ...ATTACH.map(([x, y]) => part(CreateCylinder("i", { height: 0.14, diameter: 0.07, tessellation: 6 }), "#3d4a3f", x, y - 0.02, 0)),
    // খুঁটির গায়ে জড়ানো তারের গোছা
    part(CreateCylinder("c", { height: 0.5, diameter: 0.3, tessellation: 8 }), "#1d1e20", 0, 6.2, 0),
  ];
}
const poleMaster = master("elecPole", poleParts());
const transformerMaster = master("elecTransformer", [
  ...poleParts(),
  part(CreateBox("t", { width: 0.9, height: 0.12, depth: 1.1 }), "#55585c", 0.45, 4.6, 0), // মাচা
  part(CreateBox("t", { width: 0.6, height: 0.95, depth: 0.75 }), "#7d8b7a", 0.5, 5.15, 0),
  ...[-0.22, 0, 0.22].map(z => part(CreateCylinder("b", { height: 0.35, diameter: 0.07, tessellation: 6 }), "#8a5a2b", 0.5, 5.8, z)),
  ...[-0.3, 0.3].map(z => part(CreateBox("f", { width: 0.5, height: 0.8, depth: 0.04 }), "#6c7869", 0.5, 5.15, z * 1.3)),
]);
// ময়লার স্তূপ: কালচে মাটি-আবর্জনা, ওপরে নীল-সাদা-কালো পলিথিন, একটা বস্তা
function garbageParts(seed: number) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const lump = (hex: string, r: number, x: number, z: number, squash: number) => {
    const m = CreateIcoSphere("g", { radius: r, subdivisions: 1 });
    m.scaling.set(1, squash, 1 + rnd() * 0.4);
    return part(m, hex, x, r * squash * 0.55, z);
  };
  const out = [lump("#3b3328", 0.75, 0, 0, 0.45), lump("#4a4034", 0.5, 0.45, 0.3, 0.55)];
  const bags = ["#2f6fb3", "#e8e8e2", "#1c1c1f", "#c43c3c", "#e0c341", "#2e8b57"];
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2, d = 0.15 + rnd() * 0.6;
    const m = lump(bags[i % bags.length], 0.16 + rnd() * 0.14, Math.cos(a) * d, Math.sin(a) * d, 0.8);
    m.position.y += 0.18;
    out.push(m);
  }
  out.push(part(CreateBox("s", { width: 0.45, height: 0.6, depth: 0.35 }), "#c9b98f", -0.6, 0.3, -0.25)); // বস্তা
  return out;
}
const garbageMasters = [master("garbage", garbageParts(7)), master("garbage", garbageParts(91))];

// ---------- টাইল ----------
type Pole = { x: number; z: number; a: number; road: number; s: number; side: number };

// খুঁটির নিজের (x, y) জায়গা থেকে পৃথিবীর জায়গা
const world = (p: Pole, x: number, y: number) => new Vector3(p.x + Math.cos(p.a) * x, y, p.z - Math.sin(p.a) * x);

// a থেকে b পর্যন্ত ঝুলে থাকা তার (মাঝখানে sag মিটার নিচে)
function wire(a: Vector3, b: Vector3, sag: number, steps = 8) {
  const pts: Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push(new Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t));
  }
  return pts;
}

// তারের গোল প্যাঁচ (খুঁটির পাশে ঝোলানো বাড়তি তার)
function coil(c: Vector3, r: number, a: number) {
  const pts: Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = (i / 12) * Math.PI * 2;
    pts.push(new Vector3(c.x + Math.cos(a) * Math.cos(t) * r, c.y + Math.sin(t) * r, c.z - Math.sin(a) * Math.cos(t) * r));
  }
  return pts;
}

// বাড়ির দেয়ালের সবচেয়ে কাছের বিন্দু (খুঁটি থেকে within মিটারের মধ্যে, রাস্তার উল্টো দিকে)
function nearestWall(p: Pole, out: { x: number; z: number }, buildings: Building[], within: number) {
  let best: P | null = null, bestD = within;
  for (const [, pts] of buildings) {
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1)));
      const x = ax + dx * t, z = az + dz * t, d = Math.hypot(x - p.x, z - p.z);
      if (d < bestD && (x - p.x) * out.x + (z - p.z) * out.z > 0.5) [best, bestD] = [{ x, z }, d];
    }
  }
  return best;
}

export function buildStreetDetails(x0: number, z0: number, size: number, buildings: Building[]) {
  const roads = roadsIn(x0, z0, x0 + size, z0 + size, 10);
  buildings = buildings.filter(([, [[x, z]]]) => x > x0 - 40 && x < x0 + size + 40 && z > z0 - 40 && z < z0 + size + 40);
  // বিল্ডিংয়ের চারকোনা সীমা: শুধু কাছের বিল্ডিং যাচাই (দ্রুত)
  const boxes = buildings.map(([, pts]) => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [x, z] of pts) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); }
    return [a, b, c, d];
  });
  const near = (p: P, r: number) => buildings.filter((_, i) => {
    const [a, b, c, d] = boxes[i];
    return p.x > a - r && p.x < c + r && p.z > b - r && p.z < d + r;
  });
  let seed = Math.abs(x0 * 17 + z0 * 3) + 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const poles: Pole[] = [], transformers: Pole[] = [], garbage: { x: number; z: number; a: number; k: number }[] = [];

  const free = (p: P, own: Road) =>
    inBounds(p, 2) &&
    !poles.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 12) &&
    !signalsNear(p, 8).length &&
    roadsIn(p.x, p.z, p.x, p.z, 12).every(r => r === own || nearestRoad(p, [r]).distance > r.w / 2 + 0.6) &&
    !insideBuilding(near(p, 1), p, 0.4) &&
    !nearLandmark(p) && !nearDetail(p) && !nearCompound(p) && !nearShops(p) && !onZebra(p, 4);

  for (const r of roads) {
    if (SKIP.test(r.kind) || r.len < 14) continue;
    // একমুখী জোড়া রাস্তায় বাম পাশ (বাইরের দিক), নইলে রাস্তা ধরে এক পাশ
    const side = r.oneway ? 1 : r.id % 2 ? 1 : -1;
    const off = BIG.test(r.kind) ? r.w / 2 + SIDEWALK - 0.4 : r.w / 2 + 0.55;
    const first = 6 + ((r.id * 7) % 10);
    for (let s = first; s < r.len - 5; s += SPACING) {
      const p = onRoad(r, s / r.len, side * off);
      if (p.x < x0 || p.x >= x0 + size || p.z < z0 || p.z >= z0 + size || !free(p, r)) continue;
      // a: খুঁটির নিজের z রাস্তার দিকে, x আড়াআড়ি
      const pole: Pole = { x: p.x, z: p.z, a: Math.atan2(r.dx, r.dz), road: r.id, s, side };
      poles.push(pole);
      if (rnd() < 0.12) transformers.push(pole);
      if (!BIG.test(r.kind) && rnd() < 0.2) {
        const g = onRoad(r, Math.min(1, (s + 1.6) / r.len), side * (off - 0.3));
        if (!insideBuilding(near(g, 1), g, 0.6)) garbage.push({ x: g.x, z: g.z, a: rnd() * 6.28, k: Math.floor(rnd() * 2) });
      }
    }
  }

  // তার: একই রাস্তার পরপর দুই খুঁটির মাঝে ৩-৬টা, সাথে ঝোলা মোটা তার, মাঝে মাঝে প্যাঁচ আর বাড়ির দিকে তার
  const lines: Vector3[][] = [];
  const byRoad = new Map<number, Pole[]>();
  for (const p of poles) byRoad.set(p.road, [...(byRoad.get(p.road) ?? []), p]);
  for (const list of byRoad.values()) {
    list.sort((a, b) => a.s - b.s);
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i], b = list[i + 1];
      if (b.s - a.s > SPACING * 2.2) continue;
      const n = 3 + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        const [x, y] = ATTACH[k];
        lines.push(wire(world(a, x, y), world(b, x, y), 0.25 + rnd() * 0.6));
      }
      for (let k = 0; k < 1 + Math.floor(rnd() * 3); k++) {
        const y = 6.0 + rnd() * 0.6, x = (rnd() - 0.5) * 0.3;
        lines.push(wire(world(a, x, y), world(b, x, y), 0.9 + rnd() * 1.4, 10)); // কেবল টিভি-ইন্টারনেটের ঝোলা তার
      }
    }
  }
  for (const p of poles) {
    if (rnd() < 0.35) lines.push(coil(world(p, 0.18, 5.4), 0.32 + rnd() * 0.15, p.a));
    // রাস্তা থেকে বাইরের দিক = side * (-dz, dx); a = atan2(dx, dz) তাই dx = sin a, dz = cos a
    const out = { x: -p.side * Math.cos(p.a), z: p.side * Math.sin(p.a) };
    const w = nearestWall(p, out, near(p, 14), 14);
    if (w) {
      for (let k = 0; k < 1 + Math.floor(rnd() * 2); k++) {
        const end = new Vector3(w.x, 3.2 + rnd() * 3, w.z);
        lines.push(wire(world(p, (rnd() - 0.5) * 0.5, 7.4 - k * 0.4), end, 0.3 + rnd() * 0.4, 6));
      }
    }
  }

  // মূল mesh-এর instance (thin instance এই খেলায় আঁকা হয় না)
  const meshes: AbstractMesh[] = [];
  const place = (from: Mesh, list: { x: number; z: number; a: number }[], flip?: (p: Pole) => boolean) => {
    for (const p of list) {
      const copy = from.createInstance(from.name);
      copy.position.set(p.x, 0, p.z);
      copy.rotation.y = p.a + (flip?.(p as Pole) ? Math.PI : 0);
      copy.isPickable = false;
      copy.freezeWorldMatrix();
      copy.doNotSyncBoundingInfo = true;
      meshes.push(copy);
    }
  };
  const plain = poles.filter(p => !transformers.includes(p));
  place(poleMaster, plain);
  // ট্রান্সফরমার (মূল mesh-এ +x দিকে) রাস্তার উল্টো দিকে
  place(transformerMaster, transformers, p => p.side > 0);
  garbageMasters.forEach((g, k) => place(g, garbage.filter(q => q.k === k)));

  if (lines.length) {
    const wires = CreateLineSystem("wires", { lines }, scene);
    wires.color = new Color3(0.07, 0.07, 0.08);
    wires.alpha = 0.9;
    wires.isPickable = false;
    wires.freezeWorldMatrix();
    meshes.push(wires);
  }

  // খুঁটিতে ধাক্কা: সব খুঁটি এক লুকানো mesh-এ
  let removeCollider = () => {};
  if (poles.length) {
    const boxes = poles.map(p => {
      const b = CreateBox("poleBox", { width: 0.3, height: 4, depth: 0.3 });
      b.position.set(p.x, 2, p.z);
      return b;
    });
    const hidden = Mesh.MergeMeshes(boxes, true, true)!;
    hidden.isVisible = false;
    removeCollider = staticMesh(hidden);
  }
  return () => {
    for (const m of meshes) m.dispose();
    removeCollider();
  };
}
