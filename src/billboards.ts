import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { P } from "./config";
import { onRoad, roadsIn, start } from "./map";
import { nearStation } from "./metro";
import { box, scene } from "./scene";

// লেখা বদলাতে এই তালিকা বদলান
const ADS = ["Dhakar King Rides", "হেলমেট পরুন", "এখানে বিজ্ঞাপন দিন", "চা ঘর ☕", "ধীরে চালান"];

export function buildBillboards() {
  const placed: P[] = [];
  // বড় রাস্তার ধারে, একটা থেকে আরেকটা অন্তত 100 m দূরে; শুরুর কাছেরটা আগে
  const spots = roadsIn(start.x - 1500, start.z - 1500, start.x + 1500, start.z + 1500, 0)
    .filter(r => r.kind === "primary")
    .map(r => ({ r, p: onRoad(r, 0.5, r.w / 2 + 1.5) }))
    .sort((a, b) => Math.hypot(a.p.x - start.x, a.p.z - start.z) - Math.hypot(b.p.x - start.x, b.p.z - start.z));

  for (const { r, p } of spots) {
    const i = placed.length;
    if (i === ADS.length) break;
    if (nearStation(p) || placed.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 100)) continue;
    placed.push(p);
    box(0.4, 7, 0.4, p.x, 3.5, p.z, "#555555");
    const tex = new DynamicTexture("ad" + i, { width: 512, height: 256 }, scene, true);
    tex.drawText(ADS[i], null, 148, "bold 48px sans-serif", "#ffffff", ["#b3261e", "#1b5e9c", "#2e7d32"][i % 3], true);
    const m = new StandardMaterial("adm" + i, scene);
    m.emissiveTexture = tex;
    m.disableLighting = true;
    m.backFaceCulling = false;
    const plane = CreatePlane("adp" + i, { width: 9, height: 4.5, sideOrientation: Mesh.DOUBLESIDE }, scene);
    plane.position.set(p.x, 9, p.z);
    plane.rotation.y = Math.atan2(r.dx, r.dz);
    plane.material = m;
  }
}
