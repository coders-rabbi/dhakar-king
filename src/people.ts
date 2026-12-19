// হাঁটা মানুষ: শরীর, ঊরু, পায়ের নিচের অংশ, হাত আলাদা (scripts/make-models.py-এর walker_*)
// কতটা সরল তা থেকেই পা ফেলা, হাঁটু ভাঁজ, হাত দোলা, কোমর ওঠা-নামা; দাঁড়ালে ধীরে থেমে যায়
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import "@babylonjs/core/Meshes/instancedMesh";
import { instanceModel, type ModelName } from "./assets";
import type { P } from "./config";
import { firstHit } from "./physics";
import { scene } from "./scene";
import { sidewalkY } from "./sidewalks";

const THIGH = 0.43, SHIN = 0.43; // হাঁটু পর্যন্ত, আর হাঁটু থেকে জুতার তলা
const HIP_Y = THIGH + SHIN;
const WALK = 1.3; // m/s: স্বাভাবিক হাঁটা (এর চেয়ে জোরে হলে লম্বা পা ফেলে)
const FORWARD = -1; // rotation.x-এর এই চিহ্নে হাত-পা সামনে যায়

// জোড়ার জায়গা (Blender-এর মাপে): কোমর ও কাঁধ
const FRAMES: Record<string, { hipX: number; shoulderX: number; shoulderY: number }> = {
  walker_body: { hipX: 0.1, shoulderX: 0.245, shoulderY: 1.4 },
  walker_body2: { hipX: 0.09, shoulderX: 0.2, shoulderY: 1.38 },
  player_body: { hipX: 0.09, shoulderX: 0.175, shoulderY: 1.38 },
};

// পোশাক ও গায়ের রং: personShirt = শার্ট/কামিজ, pants = প্যান্ট/সালোয়ার
const LOOKS = [
  { body: "walker_body", personShirt: "#ff9800", pants: "#2b2b33", skin: "#c68a62" },
  { body: "walker_body", personShirt: "#1e88e5", pants: "#4e4a42", skin: "#a8714f" },
  { body: "walker_body", personShirt: "#eeeeee", pants: "#2c3a57", skin: "#8d5a3b" },
  { body: "walker_body", personShirt: "#43a047", pants: "#3a3a3a", skin: "#b97f5b" },
  { body: "walker_body2", personShirt: "#8e24aa", pants: "#f3e5f5", skin: "#c68a62", scarf: "#fdd835" },
  { body: "walker_body", personShirt: "#6d4c41", pants: "#d8d2c4", skin: "#9c6646" },
  { body: "walker_body2", personShirt: "#e53935", pants: "#fafafa", skin: "#a8714f", scarf: "#1e88e5" },
  { body: "walker_body", personShirt: "#fdd835", pants: "#263238", skin: "#b97f5b" },
  { body: "walker_body2", personShirt: "#00897b", pants: "#2b2b33", skin: "#b97f5b", scarf: "#f48fb1" },
] as const;

type Look = { frame: (typeof FRAMES)[string]; body: Mesh[]; thigh: Mesh[]; shin: Mesh[]; arm: Mesh[] };
let looks: Look[] = [];

// খেলোয়াড় নিজে (বাইক থেকে নামলে, walk.ts): বাইকের চালকের মতো মেয়ে রাইডার (make-models.py-এর player_*)
// বাঁ হাত হেলমেটসহ শরীরের মডেলেই, তাই আলাদা হাত শুধু ডানে
let playerLook: Look | null = null;

// প্রতিটা অংশের সব রং এক mesh-এ, তাই প্রতি অংশে একটাই কপি লাগে
function buildLook({ body, ...colors }: (typeof LOOKS)[number]): Look {
  const get = (name: ModelName) => [instanceModel(name, colors)];
  return { frame: FRAMES[body], body: get(body), thigh: get("walker_thigh"), shin: get("walker_shin"), arm: get("walker_arm") };
}

function buildPlayerLook(): Look {
  const get = (name: ModelName) => [instanceModel(name)];
  return { frame: FRAMES.player_body, body: get("player_body"), thigh: get("player_thigh"), shin: get("player_shin"), arm: get("player_arm") };
}

function prepare() {
  looks = LOOKS.map(buildLook);
}

export type Person = {
  root: TransformNode; pelvis: TransformNode;
  hips: TransformNode[]; knees: TransformNode[]; shoulders: TransformNode[];
  phase: number; swing: number; speed: number; heading: number; size: number;
  fall: Fall | null; // বাইকের ধাক্কায় উল্টে পড়া (নিচে)
};

const node = (name: string, parent: TransformNode, x = 0, y = 0) => {
  const n = new TransformNode(name, scene);
  n.parent = parent;
  n.position.set(x, y, 0);
  return n;
};
const attach = (meshes: Mesh[], parent: TransformNode) => {
  for (const m of meshes) m.createInstance("walker").parent = parent;
};

// i দিয়ে পোশাক বাছাই; size = উচ্চতার গুণক; player = খেলোয়াড় নিজে (আলাদা পোশাক)
export function makePerson(i: number, size = 1, player = false): Person {
  if (!looks.length) prepare();
  const look = player ? (playerLook ??= buildPlayerLook()) : looks[i % looks.length], f = look.frame;
  const root = new TransformNode("pedestrian", scene);
  root.scaling.setAll(size);
  const pelvis = node("pelvis", root);
  attach(look.body, pelvis);
  const hips: TransformNode[] = [], knees: TransformNode[] = [], shoulders: TransformNode[] = [];
  for (const side of [-1, 1]) {
    const hip = node("hip", pelvis, side * f.hipX, HIP_Y);
    attach(look.thigh, hip);
    const knee = node("knee", hip, 0, -THIGH);
    attach(look.shin, knee);
    const shoulder = node("shoulder", pelvis, side * f.shoulderX, f.shoulderY);
    if (!player || side > 0) attach(look.arm, shoulder);
    hips.push(hip);
    knees.push(knee);
    shoulders.push(shoulder);
  }
  return { root, pelvis, hips, knees, shoulders, phase: Math.random() * 6, swing: 0, speed: 0, heading: 0, size, fall: null };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// হঠাৎ অন্য জায়গায় বসানো (হাঁটা নয়)
export function putPerson(p: Person, at: P, heading: number, y = 0) {
  if (p.fall) endFall(p);
  p.root.position.set(at.x, y, at.z);
  p.heading = heading;
  p.root.rotation.y = heading;
  p.speed = p.swing = 0;
  pose(p);
}

// to-তে সরানো; সরার দিকে মুখ ঘোরে (না সরলে face দিকে, দিলে)
// পায়ের উচ্চতা (ফুটপাতের ওপরে না মাটিতে), আধা মিটার সরলে আবার হিসাব
const feet = new WeakMap<Person, { x: number; z: number; y: number }>();
function feetY(p: Person, to: P) {
  const last = feet.get(p);
  if (last && Math.hypot(last.x - to.x, last.z - to.z) < 0.5) return last.y;
  const y = sidewalkY(to);
  feet.set(p, { x: to.x, z: to.z, y });
  return y;
}

export function movePerson(p: Person, to: P, dt: number, face?: number, y = feetY(p, to)) {
  const dx = to.x - p.root.position.x, dz = to.z - p.root.position.z, moved = Math.hypot(dx, dz);
  p.root.position.set(to.x, y, to.z);
  if (dt <= 0) return;
  p.speed += (moved / dt - p.speed) * Math.min(1, dt * 6);
  const walking = p.speed > 0.15;
  const want = moved > 0.002 ? Math.atan2(dx, dz) : face ?? p.heading;
  p.heading = wrap(p.heading + wrap(want - p.heading) * Math.min(1, dt * (walking ? 7 : 4)));
  p.root.rotation.y = p.heading;
  // জোরে হাঁটলে লম্বা পা, তাই এক পা ফেলায় বেশি দূর
  p.swing += ((walking ? Math.min(1.35, Math.max(0.45, p.speed / WALK)) : 0) - p.swing) * Math.min(1, dt * 5);
  const stride = 1.45 * p.size * Math.max(0.6, p.swing);
  p.phase += (moved / stride) * Math.PI * 2;
  if (p.root.isEnabled()) pose(p); // দেখা না গেলে হাত-পা নাড়ানোর দরকার নেই
}

// দূরের মানুষ না আঁকা (চলাফেরা চলতে থাকে, শুধু দেখা যায় না)
export const SEEN = 110;
export function showPerson(p: Person, show: boolean) {
  if (p.root.isEnabled() !== show) p.root.setEnabled(show);
}

function pose(p: Person) {
  const k = p.swing;
  let lowest = Infinity;
  for (let i = 0; i < 2; i++) {
    const t = p.phase + i * Math.PI;
    const thigh = 0.4 * k * Math.sin(t); // সামনে কতটা
    // পা সামনে আনার সময় (cos > 0) হাঁটু সবচেয়ে বেশি ভাঁজ, মাটিতে থাকার সময় প্রায় সোজা
    const bend = k * (0.08 + 0.75 * Math.max(0, Math.cos(t)) ** 2);
    p.hips[i].rotation.x = FORWARD * thigh;
    p.knees[i].rotation.x = -FORWARD * bend;
    p.shoulders[i].rotation.x = FORWARD * -0.32 * k * Math.sin(t); // হাত উল্টো পায়ের সাথে
    const foot = HIP_Y - THIGH * Math.cos(thigh) - SHIN * Math.cos(thigh - bend);
    lowest = Math.min(lowest, foot);
  }
  // যে পা নিচে সেটা মাটি ছোঁয়, তাই কোমর নিজে থেকেই ওঠা-নামা করে
  p.pelvis.position.y = -lowest + 0.035 * k; // হাঁটার সময় জুতার আগা মাটিতে না ঢোকে
  p.pelvis.rotation.z = 0.035 * k * Math.sin(p.phase); // একটু এপাশ-ওপাশ দোলা
  p.pelvis.rotation.y = 0.05 * k * Math.sin(p.phase);
}

// ---------- বাইকের ধাক্কা: উড়ে বা উল্টে পড়া, একটু পড়ে থেকে উঠে দাঁড়ানো ----------
// শরীরটা ভরকেন্দ্র (com) ঘিরে ঘোরে; angle = সোজা অবস্থা থেকে কতটা কাত (axis ঘিরে)
type Fall = {
  com: Vector3; vel: Vector3; axis: Vector3; angle: number; spin: number; yaw: Quaternion;
  stage: "air" | "slide" | "lie" | "up"; t: number; from: number; to: number; feet: Vector3;
};
const GRAVITY = 9.81, COM = 0.95, TALL = 1.75, THICK = 0.16; // m (size 1 ধরে)
const UP = new Vector3(0, 1, 0);

// ভরকেন্দ্র কতটা উঁচুতে থাকলে শরীর মাটি ছোঁয় (সোজা, কাত বা মাথা নিচে)
const clearance = (p: Person, angle: number) => {
  const u = Math.cos(angle);
  return p.size * Math.max(THICK, u > 0 ? u * COM : -u * (TALL - COM));
};

// ভরকেন্দ্র ও কাত থেকে root-এর (পায়ের তলার) জায়গা ও ঘোরা
function placeFallen(p: Person, f: Fall) {
  const q = Quaternion.RotationAxis(f.axis, f.angle);
  const toCom = new Vector3(0, COM * p.size, 0).applyRotationQuaternionInPlace(q);
  p.root.position.copyFrom(f.com).subtractInPlace(toCom);
  q.multiplyToRef(f.yaw, (p.root.rotationQuaternion ??= new Quaternion()));
}

// dir = ধাক্কার দিক (একক ভেক্টর), speed = বাইকের গতি m/s, side = বাইকের কোন পাশে ছিল (-1/+1)
export function knockPerson(p: Person, dir: P, speed: number, side: number) {
  const at = p.root.position, away = side * (0.8 + speed * 0.12);
  const vel = new Vector3(dir.x * speed * 0.65 + dir.z * away, Math.min(7.5, 1.2 + speed * 0.28), dir.z * speed * 0.65 - dir.x * away);
  const flat = Math.hypot(vel.x, vel.z) || 1;
  p.fall = {
    com: new Vector3(at.x, at.y + COM * p.size, at.z), vel,
    axis: new Vector3(vel.z / flat, 0, -vel.x / flat),
    // পায়ে ধাক্কা, তাই পা আগে উড়ে যায়, মাথা পেছনে (বাইকের দিকে) পড়ে
    angle: 0, spin: -Math.min(11, 2.5 + speed * 0.35), yaw: Quaternion.RotationAxis(UP, p.heading),
    stage: "air", t: 0, from: 0, to: 0, feet: new Vector3(),
  };
  p.speed = p.swing = 0;
  p.pelvis.position.y = 0;
  p.pelvis.rotation.set(0, 0, 0);
}

// হাত-পা ছড়ানো; k = কতটা (0 = সোজা), t = সময় (উড়ন্ত অবস্থায় ছটফট)
function flail(p: Person, k: number, t: number) {
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1, wave = Math.sin(t * 13 + i * Math.PI);
    p.shoulders[i].rotation.set(FORWARD * k * (1.7 + 0.8 * wave), 0, side * k * 0.8);
    p.hips[i].rotation.set(FORWARD * k * (0.35 + 0.55 * Math.sin(t * 10 + i * Math.PI)), 0, side * k * 0.22);
    p.knees[i].rotation.x = -FORWARD * k * (0.7 + 0.4 * wave);
  }
}

function endFall(p: Person) {
  p.fall = null;
  p.root.rotationQuaternion = null;
  p.root.rotation.set(0, p.heading, 0);
  flail(p, 0, 0);
}

// প্রতি ফ্রেমে, পড়ে থাকা মানুষের জন্য; উঠে দাঁড়ানো শেষ হলে true
export function stepFall(p: Person, dt: number) {
  const f = p.fall!;
  f.t += dt;
  if (f.stage === "air" || f.stage === "slide") {
    const before = f.com.clone(), air = f.stage === "air";
    if (air) f.vel.y -= GRAVITY * dt;
    f.com.addInPlace(f.vel.scale(dt));
    // দেয়াল, পিলার বা খুঁটিতে লাগলে সেখানেই থেমে নিচে পড়া
    if (firstHit(before, new Vector3(f.com.x, before.y, f.com.z))) {
      f.com.x = before.x;
      f.com.z = before.z;
      f.vel.x = f.vel.z = 0;
    }
    const ground = feetY(p, f.com);
    if (air) {
      f.angle += f.spin * dt;
      flail(p, 1, f.t);
      const floor = ground + clearance(p, f.angle);
      if (f.com.y < floor) f.com.y = floor; // ঘুরতে ঘুরতে মাথা বা পা যেন মাটিতে না ঢোকে
      if (f.com.y <= floor && f.vel.y < 0) {
        f.com.y = floor;
        f.vel.x *= 0.6;
        f.vel.z *= 0.6;
        if (f.vel.y < -3) { // জোরে পড়লে একবার-দুবার লাফিয়ে ওঠে
          f.vel.y *= -0.28;
          f.spin *= 0.6;
        } else {
          f.vel.y = 0;
          f.stage = "slide";
        }
      }
    } else {
      // রাস্তায় ঘষটে থামা, শরীর চিত বা উপুড় হয়ে শোয়
      const slow = Math.exp(-5 * dt);
      f.vel.x *= slow;
      f.vel.z *= slow;
      const flat = Math.round((f.angle - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
      f.angle += (flat - f.angle) * Math.min(1, dt * 9);
      f.com.y = ground + clearance(p, f.angle);
      flail(p, 0.4, 0);
      if (Math.hypot(f.vel.x, f.vel.z) < 0.3 && Math.abs(flat - f.angle) < 0.06) {
        f.stage = "lie";
        f.angle = flat;
        f.com.y = ground + clearance(p, flat);
        flail(p, 0.25, 0);
        f.t = -Math.random() * 1.2;
      }
    }
    placeFallen(p, f);
  } else if (f.stage === "lie") {
    if (f.t > 2.2) {
      f.stage = "up";
      f.t = 0;
      f.from = f.angle;
      f.to = Math.round(f.angle / (Math.PI * 2)) * Math.PI * 2;
      f.feet.copyFrom(p.root.position);
    }
  } else {
    const k = Math.min(1, f.t / 1.1), s = k * k * (3 - 2 * k);
    f.angle = f.from + (f.to - f.from) * s;
    const ground = feetY(p, f.feet);
    // পা প্রায় একই জায়গায় রেখে শরীর তোলা
    const toCom = new Vector3(0, COM * p.size, 0).applyRotationQuaternionInPlace(Quaternion.RotationAxis(f.axis, f.angle));
    f.com.copyFrom(f.feet).addInPlace(toCom);
    f.com.y = Math.max(ground + clearance(p, f.angle), ground + toCom.y);
    flail(p, 0.25 * (1 - s), 0);
    placeFallen(p, f);
    if (k >= 1) {
      endFall(p);
      p.root.position.y = ground;
      return true;
    }
  }
  return false;
}
