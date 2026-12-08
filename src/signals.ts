// ট্রাফিক সিগন্যাল (লাল-হলুদ-সবুজ) ও লাল বাতি পরীক্ষা
// গোলচত্বরের চার দিক, বড় রাস্তার মোড় এবং OSM-এ থাকা সিগন্যাল
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { P } from "./config";
import { nearestRoad, roads, signalPoints, type Road } from "./map";
import { nodes } from "./roadGraph";
import { staticBox } from "./physics";
import { box, scene } from "./scene";

// dx, dz = যেদিকে যাওয়া গাড়ির জন্য এই বাতি
export type Signal = P & { dx: number; dz: number; w: number; oneway: boolean; ns: boolean };

const isMain = (r: Road) => /^(trunk|primary|secondary|tertiary)(?!_link)/.test(r.kind);
const main = roads.filter(isMain);
const gap = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);

const make = (p: P, r: Road, forward: 1 | -1): Signal => ({
  x: p.x, z: p.z, dx: r.dx * forward, dz: r.dz * forward, w: r.w, oneway: r.oneway,
  ns: Math.abs(r.dz) > Math.abs(r.dx),
});

// বড় রাস্তা তিন বা বেশি দিকে ভাগ হয়েছে এমন মোড়; কাছাকাছি বিন্দু মিলিয়ে একটা
function junctions() {
  const circle = { x: -0.6, z: 1.4, r: 22 }; // মিরপুর-১০ গোলচত্বর
  const groups: P[][] = [];
  for (const n of nodes) {
    const links = n.links.filter(l => isMain(l.road));
    const turns = links.some(a => links.some(b => Math.abs(a.road.dx * b.road.dx + a.road.dz * b.road.dz) < 0.7));
    if (links.length < 3 || !turns || gap(n, circle) < 60) continue;
    const group = groups.find(g => g.some(q => gap(q, n) < 35));
    if (group) group.push(n);
    else groups.push([n]);
  }
  return [circle, ...groups.map(g => {
    const x = g.reduce((s, p) => s + p.x, 0) / g.length, z = g.reduce((s, p) => s + p.z, 0) / g.length;
    return { x, z, r: Math.max(...g.map(p => gap(p, { x, z }))) };
  })];
}

// মোড়ের চারপাশের বৃত্ত যেখানে বড় রাস্তা কাটে, ঢোকার দিকে থামার রেখা
function approaches() {
  const list: Signal[] = [];
  for (const j of junctions()) {
    const radius = j.r + 13;
    for (const r of main) {
      const from = gap({ x: r.ax, z: r.az }, j) - radius, to = gap({ x: r.bx, z: r.bz }, j) - radius;
      if (from * to >= 0) continue;
      const t = from / (from - to);
      const forward = to < from ? 1 : -1; // রেখাংশের b মাথা মোড়ের কাছে হলে সামনের দিক
      if (r.oneway && forward < 0) continue; // বের হওয়ার লেনে বাতি লাগে না
      const s = make({ x: r.ax + (r.bx - r.ax) * t, z: r.az + (r.bz - r.az) * t }, r, forward);
      if (!list.some(o => gap(o, s) < 9 && o.dx * s.dx + o.dz * s.dz > 0.5)) list.push(s);
    }
  }
  // OSM-এর বাকি সিগন্যাল (ওপরেরগুলো থেকে দূরে হলে)
  for (const p of signalPoints) {
    if (list.some(s => gap(s, p) < 40)) continue;
    const { road } = nearestRoad(p);
    list.push(make(p, road, 1));
    if (!road.oneway) list.push(make(p, road, -1));
  }
  return list;
}

export const signals = approaches();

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

// initPhysics()-এর পরে একবার
export function buildSignals() {
  for (const s of signals) {
    const { mats } = lamps[s.ns ? 0 : 1];
    const lx = -s.dz, lz = s.dx; // বাম দিক
    const angle = Math.atan2(s.dx, s.dz);
    const side = s.w / 2 + 0.8;
    const px = s.x + lx * side, pz = s.z + lz * side;
    box(0.25, 5.6, 0.25, px, 2.8, pz, "#222222");
    staticBox(0.3, 4, 0.3, px, 2, pz);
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
  return signals.some(s => {
    const before = (from.x - s.x) * s.dx + (from.z - s.z) * s.dz;
    const after = (to.x - s.x) * s.dx + (to.z - s.z) * s.dz;
    if (!(before < 0 && after >= 0) || state(s.ns) !== "red") return false;
    const left = (to.x - s.x) * -s.dz + (to.z - s.z) * s.dx;
    return Math.abs(left) < s.w / 2 && (s.oneway || left > -0.3);
  });
}
