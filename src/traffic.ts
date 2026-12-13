// রাস্তা ধরে চলা গাড়ি ও CNG। বাম দিকে চলে, একমুখী রাস্তা ও লাল বাতি মানে, সামনে কিছু থাকলে থামে
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/instancedMesh";
import { instanceModel, type ModelName } from "./assets";
import { plateMaster } from "./plates";
import type { P } from "./config";
import { nodes, nodesNear, type Link } from "./roadGraph";
import { ranRedLight } from "./signals";
import { peopleOnRoad } from "./pedestrians";
import { stopForZebra } from "./zebras";
import { scene } from "./scene";
import { NOT_SEEN_BY_RAYS } from "./physics";
import { me } from "./player";
import { honk } from "./sound";

const AROUND = 280; // m: গাড়ি শুধু খেলোয়াড়ের এই দূরত্বের মধ্যে থাকে

const TYPES = [
  // colors: মডেলের paint অংশের রং ("" = মডেলের নিজের রং); rushes: লাল বাতিতে থামে না
  { model: "car", count: 14, speed: 9, size: [1.8, 1.45, 4.55], minRoad: 6, paint: "carBody", rushes: false,
    colors: ["#2b2f36", "#e6e6e6", "#9aa3ad", "#3c6e9f", "#7a1f24", "#1e1e1e"] },
  { model: "cng", count: 16, speed: 7, size: [1.34, 1.77, 2.75], minRoad: 5, paint: "cngBody", rushes: false, colors: [""] },
  // বাস শুধু চওড়া রাস্তায়
  { model: "bus", count: 5, speed: 7, size: [2.55, 3.1, 10.3], minRoad: 9, paint: "busBody", rushes: false,
    colors: ["#c62828", "#1e7d46", "#1565c0", "#ef6c00", "#6a1b9a"] },
  { model: "microbus", count: 5, speed: 8.5, size: [1.95, 2.2, 4.9], minRoad: 6, paint: "mbBody", rushes: false,
    colors: ["#eeeeee", "#b9bec4", "#f4f1e6", "#26292e"] },
  // প্যাডেল রিকশা: ধীরে, বাম কিনারা ঘেঁষে (edge), বড় রাস্তায় (ট্রাঙ্ক/প্রাইমারি) যায় না (maxRoad); হর্নের বদলে ঘণ্টি
  { model: "rickshaw", count: 16, speed: 3.6, size: [1.2, 1.95, 2.9], minRoad: 4, maxRoad: 10, edge: true, paint: "rkHood", rushes: false,
    colors: ["#1b1b1f", "#1d3f8a", "#7a1418", "#1f5e36", "#5b2a6e"] },
  // অ্যাম্বুলেন্স মাঝে মধ্যে: rare = [না থাকার সময়, থাকার সময়] সেকেন্ডে (এর মধ্যে এলোমেলো)
  { model: "ambulance", count: 1, speed: 12, size: [2.0, 2.45, 5.1], minRoad: 6, paint: "ambBody", rushes: true, colors: [""],
    rare: { away: [90, 180], stay: [50, 80] } },
] satisfies {
  model: ModelName; count: number; speed: number; size: number[]; minRoad: number; paint: string; rushes: boolean; colors: string[];
  rare?: { away: number[]; stay: number[] }; maxRoad?: number; edge?: boolean;
}[];

const between = ([a, b]: number[]) => a + Math.random() * (b - a);
const PARKED = { x: 90000, z: 90000 }; // না থাকা গাড়ি এখানে, ম্যাপের অনেক বাইরে (ফিজিক্স বডিও সাথে সরে যায়)

type Vehicle = {
  root: TransformNode; type: (typeof TYPES)[number];
  x: number; z: number; dx: number; dz: number;
  from: number; link: Link; speed: number; stuck: number; ghost: number;
  away: number; stay: number; // শুধু মাঝে মধ্যে আসা গাড়ির: কতক্ষণ পর আসবে / আর কতক্ষণ থাকবে
  horn: number; blocked: number; // পরের হর্ন কত সেকেন্ড পরে দেওয়া যাবে; খেলোয়াড় কতক্ষণ পথ আটকে আছে
};

export const vehicles: Vehicle[] = [];

const fits = (type: (typeof TYPES)[number], l: Link) =>
  l.allowed && l.road.w >= type.minRoad && l.road.w <= ((type as { maxRoad?: number }).maxRoad ?? Infinity);

// লিংকের শেষ মাথার লক্ষ্যবিন্দু, মাঝরেখার বামে
function goal(v: Vehicle) {
  const a = nodes[v.from], b = nodes[v.link.to];
  const dx = (b.x - a.x) / v.link.len, dz = (b.z - a.z) / v.link.len;
  const w = v.link.road.w;
  let side = v.link.road.oneway ? 0.8 : w / 4;
  if ((v.type as { edge?: boolean }).edge) side = Math.max(side, w / 2 - 1); // রিকশা কিনারা ঘেঁষে
  return { x: b.x - dz * side, z: b.z + dx * side, startX: a.x - dz * side, startZ: a.z + dx * side, dx, dz };
}

// খেলোয়াড় থেকে দূরে কোনো রাস্তায় নতুন করে বসানো
function respawn(v: Vehicle) {
  const close = nodesNear(me, AROUND - 40);
  if (!close.length) return;
  for (let tries = 0; tries < 200; tries++) {
    const from = close[Math.floor(Math.random() * close.length)];
    const options = nodes[from].links.filter(l => fits(v.type, l));
    if (!options.length) continue;
    v.from = from;
    v.link = options[Math.floor(Math.random() * options.length)];
    const g = goal(v), t = Math.random();
    const x = g.startX + (g.x - g.startX) * t, z = g.startZ + (g.z - g.startZ) * t;
    if (Math.hypot(x - me.x, z - me.z) < 45 || vehicles.some(o => o !== v && Math.hypot(x - o.x, z - o.z) < (v.type.size[2] + o.type.size[2]) / 2 + 3)) continue;
    Object.assign(v, { x, z, dx: g.dx, dz: g.dz, speed: 0, stuck: 0, ghost: 0 });
    return;
  }
}

// initPhysics()-এর পরে একবার
export function buildTraffic() {
  for (const type of TYPES) {
    const variants: Mesh[][] = type.colors.map(hex => {
      // সব অংশ এক mesh-এ, রং বিন্দুতে (assets.ts-এর instanceModel): প্রতি গাড়িতে একটাই instance, কম material
      return [instanceModel(type.model, hex ? { [type.paint]: hex } : {})];
    });
    const plate = plateMaster(type.model);
    const [w, h, d] = type.size;
    const shape = new PhysicsShapeBox(new Vector3(0, h / 2, 0), Quaternion.Identity(), new Vector3(w, h, d), scene);
    shape.material = { friction: 0, restitution: 0.1 };
    shape.filterMembershipMask = NOT_SEEN_BY_RAYS;

    for (let i = 0; i < type.count; i++) {
      const root = new TransformNode(type.model + "Vehicle", scene);
      root.rotationQuaternion = Quaternion.Identity();
      for (const master of variants[i % variants.length]) master.createInstance(type.model + i).parent = root;
      if (plate) plate.createInstance("plate" + i).parent = root;
      const v: Vehicle = { root, type, x: 0, z: 0, dx: 0, dz: 1, from: 0, link: nodes[0].links[0], speed: 0, stuck: 0, ghost: 0, away: 0, stay: 0, horn: 0, blocked: 0 };
      if (type.rare) park(v, 30 + Math.random() * 60); // প্রথমবার একটু তাড়াতাড়ি
      else respawn(v);
      vehicles.push(v);
      place(v);
      const body = new PhysicsBody(root, PhysicsMotionType.ANIMATED, false, scene);
      body.shape = shape;
      body.disablePreStep = false; // প্রতি step-এ node-এর জায়গায় বডি বসে
    }
  }
}

// মাঝে মধ্যে আসা গাড়িকে দূরে সরিয়ে লুকানো; seconds পরে আবার আসবে
function park(v: Vehicle, seconds: number) {
  Object.assign(v, PARKED, { speed: 0, away: seconds });
  v.root.setEnabled(false);
}

// খেলোয়াড়ের কাছে মাঝে মধ্যে আসা গাড়ি: সময় হলে আসে, থাকার সময় শেষে চোখের আড়ালে গেলে চলে যায়
// false = এখন নেই, এই ফ্রেমে চালানোর দরকার নেই
function visit(v: Vehicle, dt: number) {
  const rare = v.type.rare;
  if (!rare) return true;
  if (v.away > 0) {
    if ((v.away -= dt) > 0) return false;
    respawn(v);
    v.stay = between(rare.stay);
    v.root.setEnabled(true);
    return true;
  }
  if ((v.stay -= dt) <= 0 && Math.hypot(v.x - me.x, v.z - me.z) > 120) {
    park(v, between(rare.away));
    place(v);
    return false;
  }
  return true;
}

function place(v: Vehicle) {
  v.root.position.set(v.x, 0, v.z);
  Quaternion.RotationYawPitchRollToRef(Math.atan2(v.dx, v.dz), 0, 0, v.root.rotationQuaternion!);
}

// সামনে reach মিটারের মধ্যে p আছে কি
function ahead(v: Vehicle, p: P, reach: number) {
  const along = (p.x - v.x) * v.dx + (p.z - v.z) * v.dz;
  const aside = Math.abs((p.x - v.x) * v.dz - (p.z - v.z) * v.dx);
  return along > 0 && along < reach && aside < 1.7;
}

// হর্ন: মুখোমুখি হলে (খেলোয়াড় বা অন্য গাড়ি), বা খেলোয়াড় অনেকক্ষণ পথ আটকে রাখলে
// অ্যাম্বুলেন্সের সাইরেনই যথেষ্ট, ওটা হর্ন দেয় না
function horn(v: Vehicle, dt: number, reach: number, waitsForPlayer: boolean) {
  v.blocked = waitsForPlayer ? v.blocked + dt : 0;
  if ((v.horn -= dt) > 0 || v.type.rushes || Math.hypot(v.x - me.x, v.z - me.z) > 140) return;
  const facing = (dx: number, dz: number) => dx * v.dx + dz * v.dz < -0.5;
  const headOn = ahead(v, me, reach + 8) && facing(Math.sin(me.a), Math.cos(me.a));
  const carHeadOn = vehicles.some(o => o !== v && o.away <= 0 && facing(o.dx, o.dz) && ahead(v, o, reach + 5));
  if (!headOn && !carHeadOn && v.blocked < 1.5) return;
  // খুব কাছে মুখোমুখি হলে লম্বা হর্ন, নইলে পিপ-পিপ
  honk(v.type.model, v, me, headOn && ahead(v, me, reach + 2));
  v.horn = 2.5 + Math.random() * 2.5;
  v.blocked = 0;
}

// অ্যাম্বুলেন্সের ছাদের লাল-নীল বাতি পালা করে জ্বলে
let flash = 0;
const RED = new Color3(1, 0.09, 0.27), BLUE = new Color3(0.16, 0.47, 1), OFF = new Color3(0.08, 0.08, 0.1);

export function updateTraffic(dt: number) {
  flash += dt;
  const red = scene.getMaterialByName("sirenRed") as StandardMaterial | null;
  const blue = scene.getMaterialByName("sirenBlue") as StandardMaterial | null;
  const on = Math.floor(flash * 5) % 2 === 0;
  if (red) red.emissiveColor = on ? RED : OFF;
  if (blue) blue.emissiveColor = on ? OFF : BLUE;

  const crossing = peopleOnRoad(); // জেব্রা ক্রসিংয়ে রাস্তা পার হওয়া মানুষ
  for (const v of vehicles) {
    if (!visit(v, dt)) continue;
    if (Math.hypot(v.x - me.x, v.z - me.z) > AROUND) respawn(v);
    const reach = v.type.size[2] / 2 + 3 + v.speed * 0.5;
    const nose = { x: v.x + v.dx * reach, z: v.z + v.dz * reach };
    const waitsForPlayer = ahead(v, me, reach + 1);
    const waitsForSignal = !v.type.rushes && (ranRedLight(v, nose) || stopForZebra(v, nose));
    v.ghost -= dt;
    const waitsForVehicle = v.ghost <= 0 &&
      vehicles.some(o => o !== v && o.dx * v.dx + o.dz * v.dz > -0.3 && ahead(v, o, reach + 1));
    const waitsForPeople = crossing.some(p => ahead(v, p, reach + 2));
    const stop = waitsForPlayer || waitsForSignal || waitsForVehicle || waitsForPeople;
    horn(v, dt, reach, waitsForPlayer);
    v.speed = stop ? Math.max(0, v.speed - 16 * dt) : Math.min(v.type.speed, v.speed + 4 * dt);

    // মোড়ে একে অন্যের জন্য আটকে গেলে কিছুক্ষণ পাশ কাটিয়ে যাওয়া
    v.stuck = waitsForVehicle && !waitsForSignal && v.speed === 0 ? v.stuck + dt : 0;
    if (v.stuck > 5) {
      v.stuck = 0;
      v.ghost = 3;
    }

    let step = v.speed * dt;
    for (let turns = 0; step > 0 && turns < 4; turns++) {
      const g = goal(v);
      const dx = g.x - v.x, dz = g.z - v.z, d = Math.hypot(dx, dz);
      if (d > step) {
        v.x += (dx / d) * step;
        v.z += (dz / d) * step;
        // দিক ধীরে ঘোরে, হঠাৎ লাফ দেয় না
        const k = Math.min(1, dt * 8);
        const nx = v.dx + (dx / d - v.dx) * k, nz = v.dz + (dz / d - v.dz) * k, n = Math.hypot(nx, nz) || 1;
        v.dx = nx / n;
        v.dz = nz / n;
        break;
      }
      v.x = g.x;
      v.z = g.z;
      step -= d;
      const here = v.link.to;
      let options = nodes[here].links.filter(l => fits(v.type, l) && l.to !== v.from);
      if (!options.length) options = nodes[here].links.filter(l => fits(v.type, l)); // দ্বিমুখী গলির মাথায় ঘুরে ফেরা
      if (options.length) {
        v.from = here;
        v.link = options[Math.floor(Math.random() * options.length)];
      } else if (Math.hypot(v.x - me.x, v.z - me.z) > 45) {
        respawn(v); // রাস্তার শেষ
        break;
      } else {
        v.speed = 0;
        break;
      }
    }
    place(v);
  }
}
