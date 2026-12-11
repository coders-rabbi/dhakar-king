// public/models/*.glb লোড করা। এই মডিউল import করলে সব মডেল লোড হওয়া পর্যন্ত অপেক্ষা হয়
import "@babylonjs/loaders/glTF/2.0";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { glossy, scene } from "./scene";
import { loading } from "./loading";
import { fronds, leaves } from "./textures";

const NAMES = ["bike", "rider", "rider_stop", "rider_hands", "pillion", "person", "walker_body", "walker_body2", "walker_thigh", "walker_shin", "walker_arm", "tree", "tree_low", "tree_tall", "tree_tall_low", "palm_tree", "palm_low", "bush", "bush_low", "bush_flower", "bush_flower_low", "lamp", "lamp_low", "car", "cng", "bus", "ambulance", "microbus", "rickshaw", "metro_car", "metro_car_panto", "metro_cab"] as const;
export type ModelName = (typeof NAMES)[number];

// Blender-এর material নাম ধরে রাখা হয়, যাতে পরে রং বদলানো যায়
const partMats: Record<string, StandardMaterial> = {};
function partMat(name: string, color: Color3) {
  if (!partMats[name]) {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = color;
    m.specularColor = new Color3(0.05, 0.05, 0.05);
    // রং করা গা আর কাচ চকচকে
    if (/body|paint|metroWhite|metroGreen|metroRed/i.test(name)) {
      m.specularColor = new Color3(0.45, 0.45, 0.45);
      m.specularPower = 48;
    } else if (/glass|visor|window/i.test(name)) {
      m.specularColor = new Color3(0.8, 0.8, 0.8);
      m.specularPower = 96;
    } else if (/^(leaf|leafDark|leafLight|palmLeaf)$/.test(name)) {
      // গাছের পাতা: স্বচ্ছ টেক্সচারে পাতার ফাঁক দিয়ে আলো দেখা যায় (alpha test), দুই দিক থেকেই দেখা যায়
      m.diffuseTexture = name === "palmLeaf" ? fronds() : leaves();
      m.useAlphaFromDiffuseTexture = true; // transparencyMode দিলে alpha test হয় সব হিসাবের পরে, তাই টেক্সচারের alpha লাগে (মোড ALPHATEST, তাই মেশানো নয়)
      m.transparencyMode = StandardMaterial.MATERIAL_ALPHATEST;
      m.alphaCutOff = 0.45;
      m.backFaceCulling = false;
      m.twoSidedLighting = true;
      m.diffuseColor = color.scale(1.4);
    }
    if (/^metro(Head|Tail)$/.test(name)) m.emissiveColor = color.scale(0.8); // ট্রেনের জ্বলা বাতি
    partMats[name] = m;
  }
  return partMats[name];
}

async function load(name: ModelName) {
  const container = await LoadAssetContainerAsync(`${import.meta.env.BASE_URL}models/${name}.glb`, scene);
  // texture ছাড়া PBR material-কে গেমের সাধারণ material-এ বদলানো (একই রং, হালকা shader)
  for (const mesh of container.meshes) {
    const m = mesh.material;
    if (m instanceof PBRMaterial && !m.albedoTexture) mesh.material = partMat(m.name, m.albedoColor.toGammaSpace());
  }
  return [name, container] as const;
}

let ready = 0;
void loading("models", 0, NAMES.length);
const containers = Object.fromEntries(await Promise.all(NAMES.map(n => load(n).then(r => {
  void loading("models", ++ready, NAMES.length);
  return r;
})))) as Record<ModelName, AssetContainer>;

// মডেলের একটা কপি; recolor দিলে ওই নামের অংশ নতুন রঙে
export function model(name: ModelName, parent?: TransformNode, recolor: Record<string, string> = {}) {
  const root = new TransformNode(name, scene);
  const source = containers[name];
  const copy = source.instantiateModelsToScene(n => n, false, { doNotInstantiate: true });
  for (const node of copy.rootNodes) node.parent = root;
  for (const mesh of root.getChildMeshes()) {
    const hex = mesh.material && recolor[mesh.material.name];
    if (hex) mesh.material = glossy(hex);
  }
  if (parent) root.parent = parent;
  return root;
}

// instancing-এর জন্য: প্রতিটা অংশ আলাদা mesh, world transform জ্যামিতিতে বসানো
export function parts(name: ModelName, recolor: Record<string, string> = {}) {
  const root = model(name, undefined, recolor);
  const meshes = root.getChildMeshes().filter((m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0);
  for (const mesh of meshes) {
    mesh.computeWorldMatrix(true);
    mesh.setParent(null);
    mesh.bakeCurrentTransformIntoVertices();
  }
  root.dispose();
  return meshes;
}
