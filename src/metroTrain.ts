// মেট্রো ট্রেন: ভায়াডাক্টের দুই লাইনে দুই দিকে, প্রতি দিকে ২ মিনিট পরপর একটা (যেকোনো জায়গায় দাঁড়ালে
// প্রতি দিক থেকে ২ মিনিটে একটা ট্রেন পার হয়)। ৬ বগি: দুই মাথায় চালকের বগি (মডেল metro_cab), মাঝে ৪টা metro_car
// প্রতিটা স্টেশনে ধীরে থামে, ২০ সে. দাঁড়িয়ে আবার ছাড়ে। সময় থেকে জায়গা হিসাব হয়, তাই শুধু কাছের ট্রেনগুলোই আঁকা হয়
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/instancedMesh";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { P } from "./config";
import { parts, type ModelName } from "./assets";
import { LINE_LENGTH, METRO_Y, linePoint, stations } from "./metro";
import { scene } from "./scene";

const HEADWAY = 120; // সে.: একই দিকে দুই ট্রেনের ফাঁক
const SPEED = 100 / 3.6; // m/s
const ACCEL = 1.8; // m/s²: ছাড়া ও থামা
const DWELL = 20; // সে.: স্টেশনে দাঁড়ানো
const CARS = 6, PITCH = 20.2; // বগির সংখ্যা ও এক বগির মাঝ থেকে পরেরটার মাঝ
const LENGTH = CARS * PITCH;
const TRACK = 2; // m: মাঝরেখা থেকে লাইন (চলার দিকের বাঁয়ে, রাস্তার মতো)
const RAIL_TOP = METRO_Y + 0.9;
const BOGIE = 6.6; // বগির মাঝ থেকে চাকার সেট (দুই চাকার সেটের মাঝে বগি সোজা থাকে)
const SHOW = 450; // m: এর চেয়ে দূরের ট্রেন আঁকা হয় না (কুয়াশা ৩৩০ মি-এ)
const POOL = 4; // একসাথে আঁকা ট্রেনের সর্বোচ্চ সংখ্যা

// চালকের বগির মাথায় গন্তব্যের বোর্ড
const boards = new Map<number, StandardMaterial>();
function boardMat(dir: number) {
  let m = boards.get(dir);
  if (!m) {
    const tex = new DynamicTexture("metroBoard", { width: 512, height: 96 }, scene, true);
    tex.drawText(dir > 0 ? "উত্তরা – মতিঝিল" : "মতিঝিল – উত্তরা", null, 68, "bold 58px sans-serif", "#ffc21a", "#0b0d0f", true);
    m = new StandardMaterial("metroBoardMat", scene);
    m.emissiveTexture = tex;
    m.disableLighting = true;
    boards.set(dir, m);
  }
  return m;
}

// প্রতিটা মডেলের সব রং এক mesh-এ, বগিগুলো তার instance (আঁকতে হালকা)
const masters = new Map<ModelName, Mesh>();
function carOf(name: ModelName) {
  let master = masters.get(name);
  if (!master) {
    master = Mesh.MergeMeshes(parts(name), true, true, undefined, false, true)!;
    master.isVisible = false;
    masters.set(name, master);
  }
  const car = new TransformNode(name, scene);
  master.createInstance(name).parent = car;
  return car;
}

type Train = { cars: TransformNode[]; signs: Mesh[] };
const pool: Train[] = [];
for (let i = 0; i < POOL; i++) {
  const cars = Array.from({ length: CARS }, (_, c) => {
    // দুই মাথায় চালকের বগি; দ্বিতীয় ও পঞ্চমে ছাদে বিদ্যুৎ নেওয়ার প্যান্টোগ্রাফ
    const car = carOf(c === 0 || c === CARS - 1 ? "metro_cab" : c === 1 || c === CARS - 2 ? "metro_car_panto" : "metro_car");
    car.setEnabled(false);
    return car;
  });
  const signs = [cars[0], cars[CARS - 1]].map(cab => {
    const plane = CreatePlane("metroSign", { width: 1.5, height: 0.28 }, scene);
    plane.parent = cab;
    plane.position.set(0, 3.42, 10.06);
    plane.rotation.set(0.13, Math.PI, 0); // সামনে মুখ, মাথার ঢালের সাথে একটু পেছনে হেলা
    return plane;
  });
  pool.push({ cars, signs });
}

// এক ট্রেনের পুরো যাত্রার সূচি: পর্ব ধরে (শুরুর সময় t, পথ g, গতি v, ত্বরণ a)
type Leg = { t: number; g: number; v: number; a: number };
function timetable(dir: number) {
  // প্রতিটা স্টেশনে ট্রেনের মাঝ প্ল্যাটফর্মের মাঝে থামে (g = সামনের মাথা কত পথ পেরিয়েছে)
  const stops = stations.map(s => (dir > 0 ? s.s : LINE_LENGTH - s.s) + LENGTH / 2).sort((a, b) => a - b);
  const legs: Leg[] = [];
  let t = 0, g = 0, v = SPEED;
  const add = (time: number, a: number) => {
    legs.push({ t, g, v, a });
    t += time;
    g += v * time + (a * time * time) / 2;
    v += a * time;
  };
  const ramp = SPEED / ACCEL, braking = (SPEED * SPEED) / (2 * ACCEL);
  for (const stop of stops) {
    if (v < SPEED - 0.1) add(ramp, ACCEL);
    add(Math.max(0, stop - braking - g) / SPEED, 0);
    add(ramp, -ACCEL);
    v = 0;
    add(DWELL, 0);
  }
  add(ramp, ACCEL);
  add(Math.max(0, LINE_LENGTH + LENGTH - g) / SPEED, 0);
  return { dir, legs, end: t };
}
const tables = [timetable(1), timetable(-1)];

let clock = 30; // শুরুতেই একটা ট্রেন কিছুটা এগিয়ে থাকে
export const metroClock = () => clock; // সূচির সময় (সে.)

type Run = { head: number; dir: number; speed: number };
// dir = +1: লাইনের শুরু (উত্তরা) থেকে শেষের দিকে; -1: উল্টো। head = সামনের মাথা লাইনের কোথায় (লাইনের শুরু থেকে মিটার)
function trainsOf({ dir, legs, end }: ReturnType<typeof timetable>) {
  const runs: Run[] = [];
  for (let age = clock % HEADWAY; age < end; age += HEADWAY) {
    let i = legs.length - 1;
    while (i > 0 && legs[i].t > age) i--;
    const { t, g, v, a } = legs[i], dt = age - t, gone = g + v * dt + (a * dt * dt) / 2;
    runs.push({ head: dir > 0 ? gone : LINE_LENGTH - gone, dir, speed: Math.max(0, v + a * dt) });
  }
  return runs;
}

// লাইনের s মিটারে, চলার দিকের বাঁ পাশের লাইনের ওপর বিন্দু
function onTrack(s: number, dir: number) {
  const p = linePoint(s);
  const fx = p.dx * dir, fz = p.dz * dir;
  return { x: p.x - fz * TRACK, z: p.z + fx * TRACK };
}

function place(train: Train, head: number, dir: number) {
  for (const sign of train.signs) sign.material = boardMat(dir);
  for (let c = 0; c < CARS; c++) {
    const mid = head - dir * (PITCH / 2 + c * PITCH);
    const car = train.cars[c];
    // লাইনের বাইরে (শুরুর আগে বা শেষের পরে) বগি দেখা যায় না
    if (mid < 0 || mid > LINE_LENGTH) {
      car.setEnabled(false);
      continue;
    }
    const front = onTrack(mid + dir * BOGIE, dir), back = onTrack(mid - dir * BOGIE, dir);
    car.position.set((front.x + back.x) / 2, RAIL_TOP, (front.z + back.z) / 2);
    // শেষ বগি উল্টো মুখে, যাতে তার চালকের মাথা পেছনে থাকে
    car.rotation.y = Math.atan2(front.x - back.x, front.z - back.z) + (c === CARS - 1 ? Math.PI : 0);
    car.setEnabled(true);
  }
}

// ট্রেনের গায়ের সবচেয়ে কাছের বিন্দু (শব্দের জন্য, sound.ts); লাইনের বাইরের অংশ বাদ
function closest({ head, dir, speed }: Run, me: P) {
  let best: P | null = null, bd = Infinity;
  for (let k = 0; k <= CARS; k++) {
    const s = head - dir * (LENGTH * k) / CARS;
    if (s < 0 || s > LINE_LENGTH) continue;
    const p = linePoint(s), d = Math.hypot(p.x - me.x, p.z - me.z);
    if (d < bd) [bd, best] = [d, p];
  }
  return best && { x: best.x, z: best.z, d: bd, speed };
}

// প্রতি ফ্রেমে; বড় ম্যাপ খোলা থাকলে ডাকা হয় না, তাই ট্রেনও থেমে থাকে
// ফেরত: সবচেয়ে কাছের ট্রেনের সবচেয়ে কাছের বিন্দু ও গতি (কাছে ট্রেন না থাকলে null)
export function updateMetroTrains(dt: number, me: P) {
  clock += dt;
  const near: (Run & { d: number })[] = [];
  for (const table of tables) {
    for (const run of trainsOf(table)) {
      const mid = linePoint(run.head - run.dir * LENGTH / 2);
      const d = Math.hypot(mid.x - me.x, mid.z - me.z) - LENGTH / 2;
      if (d < SHOW) near.push({ ...run, d });
    }
  }
  near.sort((a, b) => a.d - b.d);
  pool.forEach((train, i) => {
    const t = near[i];
    if (t) place(train, t.head, t.dir);
    else for (const car of train.cars) car.setEnabled(false);
  });
  let nearest: ReturnType<typeof closest> = null;
  for (const t of near) {
    const c = closest(t, me);
    if (c && (!nearest || c.d < nearest.d)) nearest = c;
  }
  return nearest;
}
