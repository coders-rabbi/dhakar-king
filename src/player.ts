// খেলোয়াড়ের বাইক: Havok বডি, ইঞ্জিন/ব্রেক/টায়ার গ্রিপ ও মডেল
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeCapsule } from "@babylonjs/core/Physics/v2/physicsShape";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { start } from "./map";
import { TOP_SPEED, type P } from "./config";
import { bikeModel, footDown } from "./bikeModel";
import { plateMaster } from "./plates";
import { scene } from "./scene";
import { model } from "./assets";
import { NOT_SEEN_BY_RAYS, step } from "./physics";
import { keys } from "./input";
import { view } from "./settings";
import { createDash } from "./dash";

export const gasPressed = () => !!(keys.KeyW || keys.ArrowUp);
export const bikeLean = () => (down ? 0 : lean); // পা নামানো অবস্থায় ক্যামেরা সোজা থাকে

// x, z, a (দিক), v (সামনের গতি m/s) — ফিজিক্স বডি থেকে প্রতি step-এ পড়া হয়
// বাইক থেকে নামলে (walk.ts) me = হাঁটা মানুষের জায়গা; বাইক যেখানে রাখা সেটা bikeSpot()
export const me = { ...start, v: 0 };

let mounted = true;
export const onBike = () => mounted;

const bike = bikeModel();
const plate = plateMaster("bike")!; // পেছনের নম্বর প্লেট
plate.isVisible = true;
plate.parent = bike;
createDash(bike); // চালকের চোখে ভিউতে মিটার প্যানেল
const pillion = model("pillion", bike);
pillion.setEnabled(false);

export const showPillion = (on: boolean) => pillion.setEnabled(on);

export let body: PhysicsBody;
const FOOT_LEAN = 0.07; // পা নামালে বাইক ওই দিকে একটু হেলে
let lean = 0, lost = 0, cooldown = 0, down = false; // cooldown: এক ধাক্কা যেন দুবার গোনা না হয়

// initPhysics()-এর পরে একবার ডাকতে হবে
export function createBikeBody() {
  const node = new TransformNode("bikeBody", scene);
  node.position.set(me.x, 0, me.z);
  node.rotationQuaternion = Quaternion.FromEulerAngles(0, me.a, 0);
  body = new PhysicsBody(node, PhysicsMotionType.DYNAMIC, false, scene);
  const shape = new PhysicsShapeCapsule(new Vector3(0, 0.45, -0.8), new Vector3(0, 0.45, 0.8), 0.45, scene);
  shape.material = { friction: 0, restitution: 0.1 };
  shape.filterMembershipMask = NOT_SEEN_BY_RAYS;
  body.shape = shape;
  // x ও z অক্ষে inertia 0 মানে বাইক উল্টে পড়বে না, শুধু ডানে-বামে ঘোরে
  body.setMassProperties({ mass: 180, centerOfMass: new Vector3(0, 0.45, 0), inertia: new Vector3(0, 60, 0) });
}

// বাইকের নিজের জায়গা ও দিক (ফিজিক্স বডি থেকে)
export function bikeSpot() {
  const node = body.transformNode, q = node.rotationQuaternion!;
  return { x: node.position.x, z: node.position.z, a: 2 * Math.atan2(q.y, q.w) };
}

// বাইকে ওঠা/নামা; উঠলে me আবার বাইকের জায়গা
export function setMounted(on: boolean) {
  mounted = on;
  stopBike();
  if (on) Object.assign(me, bikeSpot(), { v: 0 });
}

export function stopBike() {
  me.v = 0;
  body.setLinearVelocity(Vector3.Zero());
  body.setAngularVelocity(Vector3.Zero());
}

// বাইক সোজা অন্য জায়গায় বসানো (বড় ম্যাপে ডাবল ক্লিক, main.ts); চালক নেমে থাকলেও বাইক যায়
export function moveBike(at: P, a: number) {
  stopBike();
  const node = body.transformNode;
  node.position.set(at.x, 0, at.z);
  node.rotationQuaternion = Quaternion.FromEulerAngles(0, a, 0);
  body.disablePreStep = false; // পরের step-এ Havok-এর বডি node-এর নতুন জায়গায় যায়
  step(1 / 60);
  body.disablePreStep = true;
  stopBike();
  Object.assign(me, bikeSpot(), { v: 0 });
  lost = 0;
}

// মানুষে ধাক্কা: বাইকের গতি একটু কমে
export function bump(keep: number) {
  me.v *= keep;
  body.setLinearVelocity(body.getLinearVelocity().scale(keep));
}

const vel = new Vector3();

function substep(h: number, turn: number) {
  const gas = keys.KeyW || keys.ArrowUp, brake = keys.KeyS || keys.ArrowDown;

  // বর্তমান গতিকে সামনের ও পাশের অংশে ভাগ
  body.getLinearVelocityToRef(vel);
  const fx = Math.sin(me.a), fz = Math.cos(me.a);
  let forward = vel.x * fx + vel.z * fz;
  let side = vel.x * fz - vel.z * fx;

  forward += ((gas ? 13 : 0) - (brake ? 18 : 0) - forward * 0.3) * h;
  if (keys.Space) forward *= Math.max(0, 1 - 4 * h);
  forward = Math.max(-5, Math.min(TOP_SPEED / 3.6, forward));
  side *= Math.exp(-(keys.Space ? 2.5 : 10) * h); // টায়ার গ্রিপ; Space চাপলে পিছলায়

  const vx = fx * forward + fz * side, vz = fz * forward - fx * side;
  body.setLinearVelocity(new Vector3(vx, Math.min(0, vel.y), vz));
  body.setAngularVelocity(new Vector3(0, turn * 2 * Math.max(-1, Math.min(1, forward / 6)), 0));

  step(h);

  const node = body.transformNode;
  const q = node.rotationQuaternion!;
  me.x = node.position.x;
  me.z = node.position.z;
  me.a = 2 * Math.atan2(q.y, q.w);
  body.getLinearVelocityToRef(vel);
  me.v = vel.x * Math.sin(me.a) + vel.z * Math.cos(me.a);

  // ধাক্কায় হঠাৎ হারানো গতি (কয়েক step মিলিয়ে)
  lost = Math.max(0, lost * 0.8 + Math.hypot(vx, vz) - Math.hypot(vel.x, vel.z));
}

// এক ফ্রেম চালায়; জোরে ধাক্কা লাগলে crashed = true
export function drive(dt: number) {
  const turn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let crashed = false;
  const n = Math.ceil(dt * 60);
  for (let i = 0; i < n; i++) {
    substep(dt / n, turn);
    cooldown -= dt / n;
    if (lost > 6 && cooldown <= 0) {
      crashed = true;
      cooldown = 0.5;
    }
  }
  return { turn, crashed };
}

const STAND_LEAN = 0.14; // কেউ না থাকলে বাইক স্ট্যান্ডে বাঁ দিকে হেলে দাঁড়ায়

export function placeBike(dt: number, turn: number, kmh: number) {
  if (!mounted) {
    // চালক নেমে গেছে: বাইক যেখানে রাখা সেখানে, খালি, স্ট্যান্ডে
    const spot = bikeSpot();
    footDown(bike, true, false, true);
    lean += (STAND_LEAN - lean) * Math.min(1, dt * 6);
    bike.position.set(spot.x, body.transformNode.position.y, spot.z);
    bike.rotation.y = spot.a;
    bike.rotation.z = lean;
    return;
  }
  const gas = keys.KeyW || keys.ArrowUp;
  if (kmh < 1.5 && !gas) down = true;
  else if (kmh > 4 || gas) down = false;
  footDown(bike, down, view() === "rider");
  const want = down ? FOOT_LEAN : -turn * Math.min(0.45, kmh / 120);
  lean += (want - lean) * Math.min(1, dt * 8);
  bike.position.set(me.x, body.transformNode.position.y, me.z);
  bike.rotation.y = me.a;
  bike.rotation.z = lean;
}
