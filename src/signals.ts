// ট্রাফিক সিগন্যাল (লাল-হলুদ-সবুজ) ও লাল বাতি পরীক্ষা
// গোলচত্বরের চার দিক, বড় রাস্তার মোড় এবং OSM-এ থাকা সিগন্যাল। তালিকা পুরো শহরের, খুঁটি-বাতি আঁকা হয় টাইল ধরে (tiles.ts)
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { P } from "./config";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { nearestRoad, roadsIn, signalPoints, type Road } from "./map";
import { nodes } from "./roadGraph";
import { staticBox } from "./physics";
import { box as makeBox, scene } from "./scene";

// dx, dz = যেদিকে যাওয়া গাড়ির জন্য এই বাতি
export type Signal = P & { dx: number; dz: number; w: number; oneway: boolean; ns: boolean };

const isMain = (r: Road) => /^(trunk|primary|secondary|tertiary)(?!_link)/.test(r.kind);
const gap = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);

// কাছের জিনিস দ্রুত খুঁজতে খোপ (cell মিটার)
function buckets<T extends P>(cell: number) {
  const map = new Map<string, T[]>();
  const k = (i: number, j: number) => i + "," + j;
  return {
    add(t: T) {
      const key = k(Math.floor(t.x / cell), Math.floor(t.z / cell));
      const list = map.get(key);
      if (list) list.push(t);
      else map.set(key, [t]);
    },
    near(p: P, r: number) {
      const out: T[] = [];
      for (let i = Math.floor((p.x - r) / cell); i <= Math.floor((p.x + r) / cell); i++)
        for (let j = Math.floor((p.z - r) / cell); j <= Math.floor((p.z + r) / cell); j++)
          for (const t of map.get(k(i, j)) ?? []) if (gap(t, p) < r) out.push(t);
      return out;
    },
  };
}

const make = (p: P, r: Road, forward: 1 | -1): Signal => ({
  x: p.x, z: p.z, dx: r.dx * forward, dz: r.dz * forward, w: r.w, oneway: r.oneway,
  ns: Math.abs(r.dz) > Math.abs(r.dx),
});

// বড় রাস্তা তিন বা বেশি দিকে ভাগ হয়েছে এমন মোড়; কাছাকাছি বিন্দু মিলিয়ে একটা
function junctions() {
  const circle = { x: -0.6, z: 1.4, r: 22 }; // মিরপুর-১০ গোলচত্বর
  const groups: P[][] = [];
  const placed = buckets<P & { group: P[] }>(35);
  for (const n of nodes) {
    if (n.links.length < 3) continue;
    const links = n.links.filter(l => isMain(l.road));
    if (links.length < 3 || gap(n, circle) < 60) continue;
    const turns = links.some(a => links.some(b => Math.abs(a.road.dx * b.road.dx + a.road.dz * b.road.dz) < 0.7));
    if (!turns) continue;
    const group = placed.near(n, 35)[0]?.group;
    if (group) group.push(n);
    else groups.push([n]);
    placed.add({ x: n.x, z: n.z, group: group ?? groups[groups.length - 1] });
  }
  return [circle, ...groups.map(g => {
    const x = g.reduce((s, p) => s + p.x, 0) / g.length, z = g.reduce((s, p) => s + p.z, 0) / g.length;
    return { x, z, r: Math.max(...g.map(p => gap(p, { x, z }))) };
  })];
}

// মোড়ের চারপাশের বৃত্ত যেখানে বড় রাস্তা কাটে, ঢোকার দিকে থামার রেখা
const near = buckets<Signal>(40);
function approaches() {
  const list: Signal[] = [];
  const add = (s: Signal) => {
    list.push(s);
    near.add(s);
  };
  for (const j of junctions()) {
    const radius = j.r + 13;
    for (const r of roadsIn(j.x - radius, j.z - radius, j.x + radius, j.z + radius, 0)) {
      if (!isMain(r)) continue;
      const from = gap({ x: r.ax, z: r.az }, j) - radius, to = gap({ x: r.bx, z: r.bz }, j) - radius;
      if (from * to >= 0) continue;
      const t = from / (from - to);
      const forward = to < from ? 1 : -1; // রেখাংশের b মাথা মোড়ের কাছে হলে সামনের দিক
      if (r.oneway && forward < 0) continue; // বের হওয়ার লেনে বাতি লাগে না
      const s = make({ x: r.ax + (r.bx - r.ax) * t, z: r.az + (r.bz - r.az) * t }, r, forward);
      if (!near.near(s, 9).some(o => o.dx * s.dx + o.dz * s.dz > 0.5)) add(s);
    }
  }
  // OSM-এর বাকি সিগন্যাল (ওপরেরগুলো থেকে দূরে হলে)
  for (const p of signalPoints) {
    if (near.near(p, 40).length) continue;
    const { road } = nearestRoad(p);
    add(make(p, road, 1));
    if (!road.oneway) add(make(p, road, -1));
  }
  return list;
}

export const signals = approaches();
export const signalsNear = (p: P, r: number) => near.near(p, r);

type Colour = "red" | "yellow" | "green";
const COLOURS: Record<Colour, string> = { red: "#ff1744", yellow: "#ffc400", green: "#00e676" };

// 16 সেকেন্ডের চক্র: এক দিক সবুজ 6, হলুদ 2; তারপর অন্য দিক
let clock = 0;
function state(ns: boolean): Colour {
  const t = (clock + (ns ? 0 : 8)) % 16;
  return t < 6 ? "green" : t < 8 ? "yellow" : "red";
}

const lamps = [true, false].map(ns => ({
  ns,
  mats: Object.fromEntries(Object.keys(COLOURS).map(c => [c, new StandardMaterial(c + ns, scene)])) as Record<Colour, StandardMaterial>,
}));

// এক টাইলের সিগন্যালের খুঁটি-বাতি (initPhysics()-এর পরে); ফেরত দেওয়া ফাংশন সব মুছে দেয়
export function buildSignals(x0: number, z0: number, size: number) {
  const meshes: Mesh[] = [], removers: (() => void)[] = [];
  const box = (...a: Parameters<typeof makeBox>) => {
    const m = makeBox(...a);
    meshes.push(m);
    return m;
  };
  const here = near.near({ x: x0 + size / 2, z: z0 + size / 2 }, size).filter(s => s.x >= x0 && s.x < x0 + size && s.z >= z0 && s.z < z0 + size);
  for (const s of here) {
    const { mats } = lamps[s.ns ? 0 : 1];
    const lx = -s.dz, lz = s.dx; // বাম দিক
    const angle = Math.atan2(s.dx, s.dz);
    const side = s.w / 2 + 0.8;
    const px = s.x + lx * side, pz = s.z + lz * side;
    box(0.25, 5.6, 0.25, px, 2.8, pz, "#222222");
    removers.push(staticBox(0.3, 4, 0.3, px, 2, pz));
    // রাস্তার ওপরে বাড়ানো হাত
    const arm = side - s.w / 4;
    box(arm, 0.18, 0.18, px - lx * (arm / 2), 5.5, pz - lz * (arm / 2), "#222222").rotation.y = angle;
    // দুটো বাতিঘর: হাতের মাথায় আর খুঁটিতে নিচে
    for (const [x, z, y] of [[px - lx * arm, pz - lz * arm, 5.4], [px - s.dx * 0.25, pz - s.dz * 0.25, 3]]) {
      box(0.55, 1.6, 0.35, x, y, z, "#161616").rotation.y = angle;
      (["red", "yellow", "green"] as Colour[]).forEach((colour, i) => {
        const lamp = box(0.34, 0.34, 0.1, x - s.dx * 0.2, y + 0.48 - i * 0.48, z - s.dz * 0.2, "#161616");
        lamp.rotation.y = angle;
        lamp.material = mats[colour];
      });
    }
    // থামার রেখা: একমুখী হলে পুরো রাস্তা, নইলে নিজের অর্ধেক
    const width = s.oneway ? s.w : s.w / 2, shift = s.oneway ? 0 : s.w / 4;
    box(width, 0.02, 0.4, s.x + lx * shift, 0.09, s.z + lz * shift, "#ffffff").rotation.y = angle;
  }
  // একই material-এর সব অংশ এক mesh-এ (বাতির material দিক-রং ধরে ভাগ করা, তাই জ্বলা-নেভা ঠিক থাকে): কম draw call
  const groups = new Map<unknown, Mesh[]>();
  for (const m of meshes) groups.set(m.material, [...(groups.get(m.material) ?? []), m]);
  const merged = [...groups.values()].map(list => {
    const one = list.length > 1 ? Mesh.MergeMeshes(list, true, true)! : list[0];
    one.isPickable = false;
    one.freezeWorldMatrix();
    return one;
  });
  return () => {
    for (const m of merged) m.dispose();
    for (const remove of removers) remove();
  };
}

export function updateSignals(dt: number) {
  clock += dt;
  for (const { ns, mats } of lamps) {
    const on = state(ns);
    for (const [colour, hex] of Object.entries(COLOURS) as [Colour, string][]) {
      const full = Color3.FromHexString(hex);
      mats[colour].diffuseColor = full.scale(0.15);
      mats[colour].emissiveColor = colour === on ? full : full.scale(0.08);
    }
  }
}

// এই সিগন্যালে গাড়ির জন্য লাল হওয়ার পর কত সেকেন্ড (লাল না হলে -1); লাল থাকে 8 সেকেন্ড
export function redFor(s: Signal) {
  const t = (clock + (s.ns ? 0 : 8)) % 16;
  return t >= 8 ? t - 8 : -1;
}

// লাল থাকা অবস্থায় থামার রেখা সামনের দিকে পার হলে true (হলুদে পার হওয়া যায়)
export function ranRedLight(from: P, to: P) {
  return near.near(to, 30).some(s => {
    const before = (from.x - s.x) * s.dx + (from.z - s.z) * s.dz;
    const after = (to.x - s.x) * s.dx + (to.z - s.z) * s.dz;
    if (!(before < 0 && after >= 0) || state(s.ns) !== "red") return false;
    const left = (to.x - s.x) * -s.dz + (to.z - s.z) * s.dx;
    return Math.abs(left) < s.w / 2 && (s.oneway || left > -0.3);
  });
}
