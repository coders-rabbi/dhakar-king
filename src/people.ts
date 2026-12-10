// হাঁটা মানুষ: শরীর, ঊরু, পায়ের নিচের অংশ, হাত আলাদা (scripts/make-models.py-এর walker_*)
// কতটা সরল তা থেকেই পা ফেলা, হাঁটু ভাঁজ, হাত দোলা, কোমর ওঠা-নামা; দাঁড়ালে ধীরে থেমে যায়
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import "@babylonjs/core/Meshes/instancedMesh";
import { parts, type ModelName } from "./assets";
import type { P } from "./config";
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

function prepare() {
  looks = LOOKS.map(({ body, ...colors }) => {
    // প্রতিটা অংশের সব রং এক mesh-এ (multi-material), তাই প্রতি অংশে একটাই কপি লাগে
    const get = (name: ModelName) => {
      const meshes = parts(name, colors);
      const one = meshes.length > 1 ? Mesh.MergeMeshes(meshes, true, true, undefined, false, true)! : meshes[0];
      one.isVisible = false;
      return [one];
    };
    return { frame: FRAMES[body], body: get(body), thigh: get("walker_thigh"), shin: get("walker_shin"), arm: get("walker_arm") };
  });
}

export type Person = {
  root: TransformNode; pelvis: TransformNode;
  hips: TransformNode[]; knees: TransformNode[]; shoulders: TransformNode[];
  phase: number; swing: number; speed: number; heading: number; size: number;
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

// i দিয়ে পোশাক বাছাই; size = উচ্চতার গুণক
export function makePerson(i: number, size = 1): Person {
  if (!looks.length) prepare();
  const look = looks[i % looks.length], f = look.frame;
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
    attach(look.arm, shoulder);
    hips.push(hip);
    knees.push(knee);
    shoulders.push(shoulder);
  }
  return { root, pelvis, hips, knees, shoulders, phase: Math.random() * 6, swing: 0, speed: 0, heading: 0, size };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// হঠাৎ অন্য জায়গায় বসানো (হাঁটা নয়)
export function putPerson(p: Person, at: P, heading: number, y = 0) {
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
