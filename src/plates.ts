// গাড়ির নম্বর প্লেট (সামনে ও পেছনে): সাদা পাতে কালো লেখা, কালো ফ্রেম (কোনো ব্র্যান্ড/লোগো নয়)
// গাড়িগুলো ও খেলোয়াড়ের বাইকে (শুধু পেছনে) একই নম্বর (ব্যবহারকারীর দেওয়া); প্যাডেল রিকশা ও পুলিশের বাইকে প্লেট নেই
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { ModelName } from "./assets";
import { scene } from "./scene";

const LINES = ["ঢাকা মেট্রো - ক", "১২-৩৪-৫৬"];

// প্রতিটা মডেলে প্লেটের মাপ ও জায়গা (মিটারে): [চওড়া, উঁচু], সামনে ও পেছনে [মাঝ থেকে সামনে/পেছনে, মাটি থেকে উঁচু]
// make-models.py-এর বাম্পার ও গা থেকে সামান্য বাইরে; মডেল বদলালে এখানেও মেলাতে হবে
const SPOTS: Partial<Record<ModelName, { size: [number, number]; front?: [number, number]; back: [number, number] }>> = {
  bike: { size: [0.22, 0.115], back: [-1.103, 0.66] }, // পেছনের চাকার ওপরের হাতলে
  car: { size: [0.55, 0.26], front: [2.31, 0.48], back: [-2.29, 0.5] },
  cng: { size: [0.44, 0.2], front: [1.175, 0.84], back: [-1.43, 0.56] },
  bus: { size: [0.68, 0.3], front: [5.13, 0.55], back: [-5.13, 0.6] },
  microbus: { size: [0.55, 0.26], front: [2.54, 0.48], back: [-2.56, 0.62] },
  ambulance: { size: [0.55, 0.26], front: [2.56, 0.5], back: [-2.61, 0.5] },
};

let material: StandardMaterial | undefined;
function plateMat() {
  if (material) return material;
  const W = 512, H = 240;
  const tex = new DynamicTexture("numberPlate", { width: W, height: H }, scene, true);
  const c = tex.getContext() as CanvasRenderingContext2D;
  c.fillStyle = "#111111"; // ফ্রেম
  c.fillRect(0, 0, W, H);
  c.fillStyle = "#f6f6f2";
  c.fillRect(16, 16, W - 32, H - 32);
  c.fillStyle = "#0a0a0a";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "bold 62px sans-serif";
  c.fillText(LINES[0], W / 2, 72, W - 60);
  c.font = "bold 108px sans-serif";
  c.fillText(LINES[1], W / 2, 164, W - 60);
  tex.update();
  tex.anisotropicFilteringLevel = 8;
  material = new StandardMaterial("numberPlateMat", scene);
  material.diffuseTexture = tex;
  material.emissiveColor = new Color3(0.3, 0.3, 0.3); // ছায়ার দিকেও লেখা পড়া যায়
  material.specularColor = new Color3(0.1, 0.1, 0.1);
  return material;
}

// মডেলের সামনে-পেছনের প্লেট এক mesh-এ (গাড়িগুলো এর instance); যে মডেলে প্লেট নেই তার জন্য null
export function plateMaster(model: ModelName) {
  const spot = SPOTS[model];
  if (!spot) return null;
  const [width, height] = spot.size;
  const planes = [spot.front, spot.back].filter(p => p !== undefined).map(([forward, up]) => {
    const plane = CreatePlane("plate", { width, height }, scene);
    plane.position.set(0, up, forward);
    plane.rotation.y = forward > 0 ? Math.PI : 0; // বাইরের দিকে মুখ
    return plane;
  });
  const master = Mesh.MergeMeshes(planes, true, true)!;
  master.name = "plate_" + model;
  master.material = plateMat();
  master.isVisible = false;
  return master;
}
