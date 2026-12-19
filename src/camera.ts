// দুই রকম ভিউ (settings.ts, C চাপলে বদলায়):
// chase = বাইকের পেছন থেকে অনুসরণ, মাঝে দেয়াল পড়লে কাছে আসে; rider = চালকের চোখে, হ্যান্ডেল ও তাতে দুই হাত দেখা যায়
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { scene } from "./scene";
import { firstHit } from "./physics";
import { view, type View } from "./settings";

const camera = new FreeCamera("cam", new Vector3(0, 6, -14), scene);
camera.maxZ = 2000;

let last: View | null = null;
let tilt = 0; // ছবির হেলে থাকা, ধীরে ধীরে বদলায়

let lastFoot = false;
// টেলিপোর্টের পর ক্যামেরা ধীরে না গিয়ে সাথে সাথে নতুন জায়গায়
export const snapCamera = () => (last = null);

// lean = বাইকের হেলে পড়া (চালকের চোখে ভিউতে ছবিও একটু হেলে); foot = বাইক থেকে নেমে হাঁটছে (walk.ts)
export function follow(dt: number, x: number, z: number, a: number, lean = 0, foot = false) {
  const mode = view(), fx = Math.sin(a), fz = Math.cos(a);
  const snap = mode !== last || foot !== lastFoot; // ভিউ বদলালে বা ওঠা-নামায় সাথে সাথে নতুন জায়গায়
  last = mode;
  lastFoot = foot;
  if (foot) {
    tilt = 0;
    camera.rotation.z = 0;
    if (mode === "rider") {
      // নিজের চোখে: মাথার উচ্চতায়, সামনে একটু নিচে তাকানো
      camera.minZ = 0.1;
      camera.fov = 1.1;
      camera.position.set(x + fx * 0.12, 1.62, z + fz * 0.12);
      camera.setTarget(new Vector3(x + fx * 20, 1.62 - 20 * Math.tan(0.06), z + fz * 20));
      return;
    }
    // পেছন থেকে, মানুষের মাপে কাছে ও নিচুতে
    camera.minZ = 0.3;
    camera.fov = 0.85;
    const eye = new Vector3(x, 1.6, z);
    let want = new Vector3(x - fx * 4, 2.5, z - fz * 4);
    const hit = firstHit(eye, want);
    if (hit) want = Vector3.Lerp(eye, hit, 0.85);
    camera.position = snap ? want : Vector3.Lerp(camera.position, want, Math.min(1, dt * 6));
    camera.setTarget(new Vector3(x, 1.4, z));
    return;
  }
  if (mode === "rider") {
    tilt = snap ? lean : tilt + (lean - tilt) * Math.min(1, dt * 6);
    camera.minZ = 0.1;
    camera.fov = 1.1;
    // হেলমেটের ভেতরে চোখ (সিটের একটু পেছনে-ওপরে), নিচে হ্যান্ডেল-ট্যাংক আর হ্যান্ডেল ধরা হাত (rider_hands) দেখা যায়; বাইকের সাথে পাশে হেলে
    const back = -0.26, h = 1.42, side = Math.sin(tilt) * h;
    camera.position.set(x + fx * back - fz * side, h * Math.cos(tilt), z + fz * back + fx * side);
    camera.setTarget(new Vector3(x + fx * 25, h - 25 * Math.tan(0.14), z + fz * 25)); // ~৮° নিচে তাকানো
    camera.rotation.z = tilt * 0.8;
    return;
  }
  camera.minZ = 1;
  camera.fov = 0.8;
  const eye = new Vector3(x, 3, z);
  let want = new Vector3(x - fx * 8, 4.5, z - fz * 8);
  const hit = firstHit(eye, want);
  if (hit) want = Vector3.Lerp(eye, hit, 0.85);
  camera.position = snap ? want : Vector3.Lerp(camera.position, want, Math.min(1, dt * 5));
  camera.setTarget(new Vector3(x, 1.5, z));
}
