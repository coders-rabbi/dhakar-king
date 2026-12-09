// মেট্রো ট্রেন: ভায়াডাক্টের দুই লাইনে দুই দিকে, প্রতি দিকে ২ মিনিট পরপর একটা (যেকোনো জায়গায় দাঁড়ালে
// প্রতি দিক থেকে ২ মিনিটে একটা ট্রেন পার হয়)। ৬ বগি: দুই মাথায় চালকের বগি (মডেল metro_cab), মাঝে ৪টা metro_car
// সময় থেকে জায়গা হিসাব হয়, তাই শুধু খেলোয়াড়ের কাছের ট্রেনগুলোই আঁকা হয়
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { P } from "./config";
import { model } from "./assets";
import { LINE_LENGTH, METRO_Y, linePoint } from "./metro";

const HEADWAY = 120; // সে.: একই দিকে দুই ট্রেনের ফাঁক
const SPEED = 70 / 3.6; // m/s
const SPACING = HEADWAY * SPEED; // m: একই দিকে দুই ট্রেনের দূরত্ব
const CARS = 6, PITCH = 20.2; // বগির সংখ্যা ও এক বগির মাঝ থেকে পরেরটার মাঝ
const LENGTH = CARS * PITCH;
const TRACK = 2; // m: মাঝরেখা থেকে লাইন (চলার দিকের বাঁয়ে, রাস্তার মতো)
const RAIL_TOP = METRO_Y + 0.9;
const BOGIE = 6.6; // বগির মাঝ থেকে চাকার সেট (দুই চাকার সেটের মাঝে বগি সোজা থাকে)
const SHOW = 450; // m: এর চেয়ে দূরের ট্রেন আঁকা হয় না (কুয়াশা ৩৩০ মি-এ)
const POOL = 4; // একসাথে আঁকা ট্রেনের সর্বোচ্চ সংখ্যা

type Train = TransformNode[];
const pool: Train[] = [];
for (let i = 0; i < POOL; i++) {
  pool.push(Array.from({ length: CARS }, (_, c) => {
    const car = model(c === 0 || c === CARS - 1 ? "metro_cab" : "metro_car");
    car.setEnabled(false);
    return car;
  }));
}

let clock = 30; // শুরুতেই একটা ট্রেন কিছুটা এগিয়ে থাকে
export const metroClock = () => clock; // সূচির সময় (সে.)

// dir = +1: লাইনের শুরু (উত্তরা) থেকে শেষের দিকে; -1: উল্টো। head = সামনের মাথা লাইনের কোথায় (লাইনের শুরু থেকে মিটার)
function headsOf(dir: number) {
  const heads: number[] = [];
  const run = (clock * SPEED) % SPACING;
  for (let k = 0; ; k++) {
    const go = run + k * SPACING; // কতটা পথ পেরিয়েছে
    if (go > LINE_LENGTH + LENGTH) break;
    heads.push(dir > 0 ? go : LINE_LENGTH - go);
  }
  return heads;
}

// লাইনের s মিটারে, চলার দিকের বাঁ পাশের লাইনের ওপর বিন্দু
function onTrack(s: number, dir: number) {
  const p = linePoint(s);
  const fx = p.dx * dir, fz = p.dz * dir;
  return { x: p.x - fz * TRACK, z: p.z + fx * TRACK };
}

function place(train: Train, head: number, dir: number) {
  for (let c = 0; c < CARS; c++) {
    const mid = head - dir * (PITCH / 2 + c * PITCH);
    const car = train[c];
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

// প্রতি ফ্রেমে; বড় ম্যাপ খোলা থাকলে ডাকা হয় না, তাই ট্রেনও থেমে থাকে
export function updateMetroTrains(dt: number, me: P) {
  clock += dt;
  const near: { head: number; dir: number; d: number }[] = [];
  for (const dir of [1, -1]) {
    for (const head of headsOf(dir)) {
      const mid = linePoint(head - dir * LENGTH / 2);
      const d = Math.hypot(mid.x - me.x, mid.z - me.z) - LENGTH / 2;
      if (d < SHOW) near.push({ head, dir, d });
    }
  }
  near.sort((a, b) => a.d - b.d);
  pool.forEach((train, i) => {
    const t = near[i];
    if (t) place(train, t.head, t.dir);
    else for (const car of train) car.setEnabled(false);
  });
}
