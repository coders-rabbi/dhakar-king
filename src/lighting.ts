// আলো, ছায়া ও আকাশ
// সূর্য (DirectionalLight) + আকাশের আলো (HemisphericLight); সূর্যের ছায়া শুধু বাইকের চারদিকে SHADOW_R মিটারে,
// ছায়ার জায়গা বাইকের সাথে সরে (ছায়ার মানচিত্রের এক পিক্সেল ধরে, যাতে কিনারা না কাঁপে)।
// আকাশ: রঙের ঢাল দেওয়া বড় গোলক (মাথার ওপরে গাঢ় নীল, দিগন্তে ধোঁয়াশা, সূর্যের দিকে আভা), কুয়াশা দিগন্তের রঙে মেলানো
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { P } from "./config";
import { scene } from "./scene";

const SUN = new Vector3(-0.6, -0.9, 0.45).normalize(); // সূর্যের আলো যেদিকে যায় (বিকেলের দিকে, ~৫০° উঁচু)
const SHADOW_R = 70; // m: বাইকের চারদিকে এতদূর পর্যন্ত ছায়া
const SHADOW_MAP = 2048;
const REFRESH = 0.4; // সে.: কোন কোন জিনিসের ছায়া পড়বে, এতক্ষণ পরপর আবার বাছা
const ZENITH = new Color3(0.27, 0.5, 0.82), HORIZON = new Color3(0.76, 0.83, 0.88), SUN_GLOW = new Color3(1, 0.93, 0.78);

// ---------- আলো ----------
const sky = new HemisphericLight("skyLight", new Vector3(0, 1, 0), scene);
sky.intensity = 0.72;
sky.diffuse = new Color3(0.86, 0.91, 1);
sky.groundColor = new Color3(0.5, 0.46, 0.4);
sky.specular = Color3.Black();

const sun = new DirectionalLight("sun", SUN, scene);
sun.intensity = 0.85;
sun.diffuse = new Color3(1, 0.95, 0.86);
sun.specular = new Color3(1, 0.96, 0.9);
// ছায়ার বাক্স নিজে হিসাব করা (বাইকের চারপাশ), Babylon-এর স্বয়ংক্রিয় হিসাব বন্ধ
sun.autoUpdateExtends = false;
sun.autoCalcShadowZBounds = false;
sun.orthoLeft = -SHADOW_R;
sun.orthoRight = SHADOW_R;
sun.orthoTop = SHADOW_R;
sun.orthoBottom = -SHADOW_R;
sun.shadowMinZ = 1;
sun.shadowMaxZ = 700;

const shadows = new ShadowGenerator(SHADOW_MAP, sun);
shadows.usePercentageCloserFiltering = true;
shadows.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
shadows.bias = 0.0008;
shadows.normalBias = 0.02;
shadows.darkness = 0.32;
shadows.frustumEdgeFalloff = 0.25; // ছায়ার এলাকার কিনারায় ছায়া ধীরে মিলিয়ে যায়
const casters = shadows.getShadowMap()!.renderList!;

// ---------- রঙের ভারসাম্য ----------
const ip = scene.imageProcessingConfiguration;
ip.toneMappingEnabled = true;
ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
ip.exposure = 1.1;
ip.contrast = 1.1;

// ---------- আকাশ ----------
scene.clearColor = new Color4(HORIZON.r, HORIZON.g, HORIZON.b, 1);
scene.fogColor = HORIZON.clone();
{
  const dome = CreateSphere("sky", { diameter: 1600, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene);
  const pos = dome.getVerticesData(VertexBuffer.PositionKind)!;
  const colors: number[] = [];
  const toSun = SUN.scale(-1);
  for (let i = 0; i < pos.length; i += 3) {
    const n = new Vector3(pos[i], pos[i + 1], pos[i + 2]).normalize();
    const up = Math.max(0, n.y);
    const c = Color3.Lerp(HORIZON, ZENITH, Math.pow(up, 0.6));
    const s = Math.max(0, Vector3.Dot(n, toSun));
    const glow = Math.pow(s, 48) * 0.7 + Math.pow(s, 6) * 0.12; // সূর্যের চারপাশের আভা
    colors.push(c.r + SUN_GLOW.r * glow, c.g + SUN_GLOW.g * glow, c.b + SUN_GLOW.b * glow, 1);
  }
  dome.setVerticesData(VertexBuffer.ColorKind, colors);
  const m = new StandardMaterial("skyMat", scene);
  m.disableLighting = true;
  m.diffuseColor = Color3.Black();
  m.emissiveColor = Color3.White();
  m.fogEnabled = false;
  dome.material = m;
  dome.infiniteDistance = true;
  dome.isPickable = false;
  dome.applyFog = false;
}

// ---------- কারা ছায়া নেয়, কারা ফেলে ----------
// নতুন সব mesh ছায়া নেয় (instance নিজে পারে না, তার মূল mesh নেয়)
const receive = (m: AbstractMesh) => {
  if (!m.isAnInstance && m.name !== "sky" && m.name !== "wires") m.receiveShadows = true;
};
scene.meshes.forEach(receive);
scene.onNewMeshAddedObservable.add(receive);

let on = true, wait = 0;
const cx = { x: 0, z: 0 };

// বাইকের চারপাশের যেসব জিনিস মাটি থেকে উঁচু, শুধু তারাই ছায়া ফেলে (রাস্তা-দাগ-মাটি নয়)
function pickCasters() {
  casters.length = 0;
  const reach = SHADOW_R + 15;
  for (const m of scene.meshes) {
    if (m.name === "sky" || m.name === "wires" || !m.isVisible || !m.isEnabled() || !m.material) continue;
    const b = m.getBoundingInfo().boundingBox;
    const lo = b.minimumWorld, hi = b.maximumWorld;
    if (hi.y < 0.3 || hi.y - lo.y < 0.25) continue;
    if (hi.x < cx.x - reach || lo.x > cx.x + reach || hi.z < cx.z - reach || lo.z > cx.z + reach) continue;
    casters.push(m);
  }
}

// সূর্যের আলোর দিকের অক্ষ (ছায়ার মানচিত্রের পিক্সেল ধরে সরানোর জন্য)
const ax = Vector3.Cross(Vector3.Up(), SUN).normalize(), ay = Vector3.Cross(SUN, ax).normalize();
const texel = (2 * SHADOW_R) / SHADOW_MAP;

// প্রতি ফ্রেমে: ছায়ার বাক্স বাইকের সাথে
export function updateLighting(dt: number, me: P) {
  if (!on) return;
  const c = new Vector3(me.x, 0, me.z);
  const r = Math.round(Vector3.Dot(c, ax) / texel) * texel, u = Math.round(Vector3.Dot(c, ay) / texel) * texel, d = Vector3.Dot(c, SUN);
  const snapped = ax.scale(r).addInPlace(ay.scale(u)).addInPlace(SUN.scale(d));
  sun.position.copyFrom(snapped.subtract(SUN.scale(350)));
  cx.x = me.x;
  cx.z = me.z;
  wait -= dt;
  if (wait <= 0) {
    wait = REFRESH;
    pickCasters();
  }
}

// সেটিংস থেকে ছায়া চালু/বন্ধ (দুর্বল কম্পিউটারে বন্ধ রাখলে গেম দ্রুত চলে)
export function setShadows(value: boolean) {
  on = value;
  sun.shadowEnabled = value;
  if (!value) casters.length = 0;
  else wait = 0;
}
