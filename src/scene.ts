import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Node } from "@babylonjs/core/node";
import { $ } from "./dom";

export const engine = new Engine($("view") as HTMLCanvasElement, true);
export const scene = new Scene(engine);
scene.clearColor = new Color4(0.62, 0.78, 0.92, 1);
scene.fogMode = Scene.FOGMODE_LINEAR;
scene.fogColor = new Color3(0.62, 0.78, 0.92);
scene.fogStart = 120;
scene.fogEnd = 330;
// খেলায় মাউস দিয়ে ৩ডি জিনিস বাছা হয় না; নইলে মাউস নড়লেই হাজার হাজার mesh পরীক্ষা হয়
scene.skipPointerMovePicking = true;
scene.skipPointerDownPicking = true;
scene.skipPointerUpPicking = true;
// আলো, ছায়া ও আকাশ: lighting.ts

const mats: Record<string, StandardMaterial> = {};

export function mat(hex: string) {
  if (!mats[hex]) {
    const m = new StandardMaterial(hex, scene);
    m.diffuseColor = Color3.FromHexString(hex);
    m.specularColor = new Color3(0.05, 0.05, 0.05);
    mats[hex] = m;
  }
  return mats[hex];
}

// গাড়ির রঙের মতো চকচকে (সূর্যের আলোয় ঝিলিক)
const glossyMats: Record<string, StandardMaterial> = {};
export function glossy(hex: string) {
  if (!glossyMats[hex]) {
    const m = new StandardMaterial("glossy" + hex, scene);
    m.diffuseColor = Color3.FromHexString(hex);
    m.specularColor = new Color3(0.45, 0.45, 0.45);
    m.specularPower = 48;
    glossyMats[hex] = m;
  }
  return glossyMats[hex];
}

export function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: string, parent?: Node) {
  const b = CreateBox("b", { width: w, height: h, depth: d }, scene);
  b.position.set(x, y, z);
  b.material = mat(hex);
  if (parent) b.parent = parent;
  return b;
}
