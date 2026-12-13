// নিজের ঠিক করা গন্তব্য (বড় ম্যাপে ক্লিক করে "এখানে যাব"): যাত্রী না থাকলেও রাস্তা ধরে পথ দেখায়
// পিন লাল, পথ নীল (যাত্রী = হলুদ, গন্তব্য = সবুজ, পুলিশ = লাল)। পৌঁছালে নিজে সরে যায়; যাত্রীর অনুরোধ নিলে যাত্রীর পথ আগে দেখায়
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import type { P } from "./config";
import { nearestRoad } from "./map";
import { scene } from "./scene";
import { $ } from "./dom";
import { say } from "./hud";

export const PIN_COLOR = "#ff1744"; // পিনের আইকন লাল
export const PIN_ROUTE = "#40c4ff"; // পথের রেখা নীল (লাল তীর ও পুলিশের সাথে গুলিয়ে না যায়)
const ARRIVE = 18; // m: এর মধ্যে এলে পৌঁছে গেছেন

export let pin: P | null = null;
export let pinName: string | null = null;

const marker = CreateCylinder("pin", { diameter: 5, height: 18, tessellation: 20 }, scene);
const mat = new StandardMaterial("pinMat", scene);
mat.alpha = 0.3;
mat.emissiveColor = new Color3(1, 0.09, 0.27);
marker.material = mat;
marker.isPickable = false;
marker.setEnabled(false);

// p-এর সবচেয়ে কাছের সংযুক্ত রাস্তায় পিন (ইমারত বা ফাঁকা জায়গায় ক্লিক করলেও পথ পাওয়া যায়)
export function setPin(p: P, name: string | null) {
  const { road, t } = nearestRoad(p, undefined, r => r.connected && r.kind !== "footway" && r.kind !== "path" && r.kind !== "pedestrian");
  pin = { x: road.ax + road.dx * t * road.len, z: road.az + road.dz * t * road.len };
  pinName = name;
  marker.position.set(pin.x, 9, pin.z);
  marker.setEnabled(true);
}

export function clearPin() {
  pin = null;
  pinName = null;
  marker.setEnabled(false);
}

// পিন বাতিল (undo): X চেপে, অথবা বড় ম্যাপে পিনের আইকনে ক্লিক করে (bigmap.ts)
export function undoPin() {
  if (!pin) return;
  clearPin();
  say("📍 গন্তব্যের পিন সরানো হয়েছে", 3);
}
addEventListener("keydown", e => {
  if (e.code === "KeyX" && !e.repeat && $("bigmap").hidden) undoPin();
});

// প্রতি ফ্রেমে: পৌঁছালে true ফেরত দিয়ে পিন সরায়
export function checkPinArrived(me: P): boolean {
  if (!pin || Math.hypot(pin.x - me.x, pin.z - me.z) > ARRIVE) return false;
  clearPin();
  return true;
}
