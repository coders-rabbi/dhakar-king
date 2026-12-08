// নিজের যোগ করা দোকান ও ল্যান্ডমার্ক (src/data/details.json): রাস্তার ধারে সাইনবোর্ড
// OSM থেকে ডেটা আবার আনলেও এই ফাইল মোছে না। গেমে P চাপলে বর্তমান জায়গার লাইন কপি হয়
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import raw from "./data/details.json";
import type { P } from "./config";
import { say } from "./hud";
import { nearestRoad, onRoad } from "./map";
import { signMaterial } from "./names";
import { staticBox } from "./physics";
import { box, scene } from "./scene";

// kind: market, mosque, school, health, church (রং বদলায়); না দিলে নীল
type Detail = P & { name: string; kind?: string };

const FAR = 160;

// রাস্তার ওপরের জায়গা হলে সেই পাশের কিনারায় সরানো, যাতে রাস্তা বন্ধ না হয়
function roadside(d: P) {
  const { road, t, distance } = nearestRoad(d);
  const at = onRoad(road, t, 0);
  const side = (d.x - at.x) * -road.dz + (d.z - at.z) * road.dx >= 0 ? 1 : -1;
  const p = distance < road.w / 2 + 1 ? onRoad(road, t, side * (road.w / 2 + 1)) : { x: d.x, z: d.z };
  // সাইনের মুখ রাস্তার দিকে
  const dx = at.x - p.x, dz = at.z - p.z, len = Math.hypot(dx, dz) || 1;
  return { ...p, nx: dx / len, nz: dz / len };
}

const details = (raw as unknown as Detail[]).filter(d => {
  const ok = typeof d.name === "string" && Number.isFinite(d.x) && Number.isFinite(d.z);
  if (!ok) console.warn("details.json: name, x, z লাগবে —", d);
  return ok;
}).map(d => ({ ...d, ...roadside(d) }));

// গাছ-ল্যাম্পপোস্ট যেন সাইন আড়াল না করে
export const nearDetail = (p: P) => details.some(d => Math.hypot(d.x - p.x, d.z - p.z) < 5);

// এক টাইলের সাইনবোর্ড; ফেরত দেওয়া ফাংশন সব মুছে দেয়
export function buildDetails(x0: number, z0: number, size: number) {
  const removers: (() => void)[] = [];
  for (const d of details) {
    if (d.x < x0 || d.x >= x0 + size || d.z < z0 || d.z >= z0 + size) continue;
    const material = signMaterial(d.name, d.kind);
    const ax = d.nz, az = -d.nx; // বোর্ড বরাবর দিক
    const posts = [-1.7, 1.7].map(s => box(0.15, 2.4, 0.15, d.x + ax * s, 1.2, d.z + az * s, "#333333"));
    // দুই পাশে আলাদা ফলক, নইলে পেছন থেকে লেখা উল্টো দেখায়
    const boards = [1, -1].map(face => {
      const board = CreatePlane("detail", { width: 4, height: 1.25 }, scene);
      board.position.set(d.x + d.nx * face * 0.09, 3, d.z + d.nz * face * 0.09);
      board.rotation.y = Math.atan2(-d.nx * face, -d.nz * face);
      board.material = material;
      board.addLODLevel(FAR, null);
      return board;
    });
    const colliders = [-1.7, 1.7].map(s => staticBox(0.3, 3, 0.3, d.x + ax * s, 1.5, d.z + az * s));
    removers.push(() => {
      for (const m of [...posts, ...boards]) m.dispose();
      material.dispose(false, true);
      for (const remove of colliders) remove();
    });
  }
  return () => removers.forEach(remove => remove());
}

// P চাপলে বাইকের জায়গা details.json-এ বসানোর মতো করে কপি
export function copySpotOnKey(at: P) {
  addEventListener("keydown", e => {
    if (e.code !== "KeyP" || e.repeat) return;
    const line = `{ "name": "নাম লিখুন", "kind": "market", "x": ${at.x.toFixed(1)}, "z": ${at.z.toFixed(1)} }`;
    console.log(line);
    const failed = () => say(`কপি হয়নি। x: ${at.x.toFixed(1)}, z: ${at.z.toFixed(1)}`);
    if (!navigator.clipboard) return failed();
    navigator.clipboard.writeText(line).then(() => say("জায়গা কপি হয়েছে, details.json-এ বসান"), failed);
  });
}
