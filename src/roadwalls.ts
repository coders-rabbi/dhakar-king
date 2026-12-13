// মিরপুরের রাস্তার ধারে সীমানা দেয়াল (থানার মতো লাল ইট, ওপরে গ্রিল, সাদা খুঁটি)
// যেখানে রাস্তার ধার ফাঁকা (বিল্ডিং, দোকান, ঘেরা জায়গা, অন্য রাস্তার মুখ নেই) শুধু সেখানে
// এলাকা src/data/mirpur.json: OSM-এর মিরপুর, পল্লবী, কাফরুল ইত্যাদি জায়গার বিন্দু (মিটারে), scripts/mirpur-area.py বানায়
import type { Material } from "@babylonjs/core/Materials/material";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { P } from "./config";
import area from "./data/mirpur.json";
import { inBounds, onRoad, roadsIn, type Building, type Road } from "./map";
import { insideBuilding } from "./props";
import { look, materials, nearCompound } from "./compounds";
import { nearShops } from "./shops";
import { nearLandmark } from "./landmarks";
import { signalsNear } from "./signals";
import { underMetro } from "./metro";
import { staticMesh } from "./physics";
import { mat, scene } from "./scene";

const KINDS = new Set(["trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street"]);
const SETBACK = 4; // m: রাস্তার কিনারা থেকে (ফুটপাতের পরে; ঘেরা জায়গার দেয়ালের সমান)
const STEP = 2; // m: কতটুকু পরপর জায়গা যাচাই
const MIN_RUN = 4; // m: এর চেয়ে ছোট টুকরো বাদ
const WALL = 1.7, CAP = 0.12, RAIL = 0.9, PILLAR_GAP = 3;

// ---------- এলাকা ----------
// মিরপুর = OSM-এর মিরপুর/পল্লবী/কাফরুল ইত্যাদি নামের বিন্দুর radius মিটারের মধ্যে
const { radius, places } = area as { radius: number; places: (P & { name: string })[] };
export const inMirpur = (p: P) => places.some(q => Math.hypot(q.x - p.x, q.z - p.z) < radius);
const touches = (x0: number, z0: number, x1: number, z1: number) => places.some(q =>
  Math.hypot(Math.max(x0 - q.x, 0, q.x - x1), Math.max(z0 - q.z, 0, q.z - z1)) < radius);

// ---------- কোথায় দেয়াল ----------
type Run = { r: Road; side: number; from: number; to: number };

// p থেকে রাস্তার মাঝরেখার দূরত্ব (nearestRoad-এর চেয়ে দ্রুত, কোনো বস্তু বানায় না)
function segDist(p: P, o: Road) {
  const t = Math.max(0, Math.min(o.len, (p.x - o.ax) * o.dx + (p.z - o.az) * o.dz));
  return Math.hypot(p.x - o.ax - o.dx * t, p.z - o.az - o.dz * t);
}

type Box = { b: Building[]; x0: number; z0: number; x1: number; z1: number };
const boxOf = (b: Building): Box => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of b[1]) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  return { b: [b], x0, z0, x1, z1 };
};
// আগে আয়তক্ষেত্র দিয়ে ছাঁকা, তারপর আসল আকার
const hitsBuilding = (boxes: Box[], p: P, margin: number) => boxes.some(q =>
  p.x > q.x0 - margin && p.x < q.x1 + margin && p.z > q.z0 - margin && p.z < q.z1 + margin && insideBuilding(q.b, p, margin));

function findRuns(x0: number, z0: number, size: number, buildings: Building[]) {
  const roads = roadsIn(x0, z0, x0 + size, z0 + size, 20);
  const all = buildings.map(boxOf).filter(q => q.x1 > x0 - 30 && q.x0 < x0 + size + 30 && q.z1 > z0 - 30 && q.z0 < z0 + size + 30);
  const inTile = (p: P) => p.x >= x0 && p.x < x0 + size && p.z >= z0 && p.z < z0 + size;
  // এই টাইলের কাছের এলাকা-বিন্দুগুলোই যথেষ্ট (প্রতি ২ মি-এ সব বিন্দু মাপা ধীর)
  const local = places.filter(q => Math.hypot(Math.max(x0 - q.x, 0, q.x - x0 - size), Math.max(z0 - q.z, 0, q.z - z0 - size)) < radius);
  const inArea = (p: P) => local.some(q => Math.hypot(q.x - p.x, q.z - p.z) < radius);
  const runs: Run[] = [];
  for (const r of roads) {
    if (!KINDS.has(r.kind)) continue;
    const off = r.w / 2 + SETBACK;
    // আশপাশের রাস্তা আর বিল্ডিং আগেই ছেঁকে রাখা (প্রতি মিটারে সব দেখলে ধীর)
    const minX = Math.min(r.ax, r.bx) - off - 15, maxX = Math.max(r.ax, r.bx) + off + 15;
    const minZ = Math.min(r.az, r.bz) - off - 15, maxZ = Math.max(r.az, r.bz) + off + 15;
    const others = roads.filter(o => o !== r &&
      Math.max(o.ax, o.bx) > minX && Math.min(o.ax, o.bx) < maxX && Math.max(o.az, o.bz) > minZ && Math.min(o.az, o.bz) < maxZ);
    const near = all.filter(q => q.x1 > minX && q.x0 < maxX && q.z1 > minZ && q.z0 < maxZ);
    const gaps = others.map(o => (KINDS.has(o.kind) || o.kind.endsWith("_link") ? o.w / 2 + SETBACK - 0.5 : o.w / 2 + 1));
    for (const side of [-1, 1]) {
      const free = (s: number) => {
        const t = s / r.len;
        const p = onRoad(r, t, side * off);
        if (!inTile(p) || !inBounds(p, 2) || !inArea(p)) return false;
        // অন্য রাস্তার মুখ খোলা থাকে; ফুটপাত-গলির ওপরেও নয়
        for (let i = 0; i < others.length; i++) if (segDist(p, others[i]) < gaps[i]) return false;
        // রাস্তা আর দেয়ালের মাঝে বা দেয়ালের গায়ে বিল্ডিং থাকলে নয়
        if (hitsBuilding(near, p, 1.5) || hitsBuilding(near, onRoad(r, t, side * (r.w / 2 + 2)), 0.6)) return false;
        return !nearCompound(p) && !nearShops(p) && !nearLandmark(p) && !signalsNear(p, 4).length && !underMetro(p, 6);
      };
      let start: number | undefined;
      const close = (end: number) => {
        if (start !== undefined && end - start >= MIN_RUN) runs.push({ r, side, from: start, to: end });
        start = undefined;
      };
      for (let s = STEP / 2; s < r.len; s += STEP) {
        if (free(s)) start ??= Math.max(0, s - STEP / 2);
        else close(s - STEP / 2);
      }
      close(r.len);
    }
  }
  return runs;
}

// ---------- বানানো ----------
// হাজারো ছোট বাক্স আলাদা বানিয়ে জোড়া লাগানো ধীর; তাই একটা বাক্স/ফলকের ছাঁচ ঘুরিয়ে-সরিয়ে এক buffer-এ লেখা
let molds: { box: VertexData; plane: VertexData } | undefined;
function getMolds() {
  if (!molds) {
    const box = CreateBox("roadWallMold", { size: 1 }, scene), plane = CreatePlane("roadWallMold", { size: 1, sideOrientation: Mesh.DOUBLESIDE }, scene);
    molds = { box: VertexData.ExtractFromMesh(box), plane: VertexData.ExtractFromMesh(plane) };
    box.dispose();
    plane.dispose();
  }
  return molds;
}

class Geo {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; idx: number[] = [];
  // ছাঁচের x = a→b বরাবর (len), y = ওপরে, z = পাশে (depth); uv: টেক্সচার কতবার বসবে
  add(m: VertexData, a: P, b: P, y0: number, y1: number, depth: number, uv: [number, number] = [1, 1]) {
    const len = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2, cy = (y0 + y1) / 2, h = y1 - y0;
    const base = this.pos.length / 3, P = m.positions!, N = m.normals!, U = m.uvs!;
    for (let k = 0; k < P.length; k += 3) {
      const lx = P[k] * len, ly = P[k + 1] * h, lz = P[k + 2] * depth;
      // x → (dx, dz), z → (-dz, dx): rotation.y = atan2(-dz, dx)-এর সমান, তাই মুখের দিক ঠিক থাকে
      this.pos.push(cx + dx * lx - dz * lz, cy + ly, cz + dz * lx + dx * lz);
      this.nor.push(dx * N[k] - dz * N[k + 2], N[k + 1], dz * N[k] + dx * N[k + 2]);
    }
    for (let k = 0; k < U.length; k += 2) this.uv.push(U[k] * uv[0], U[k + 1] * uv[1]);
    for (const i of m.indices!) this.idx.push(base + (i as number));
  }
  mesh(name: string, material: Material) {
    if (!this.idx.length) return null;
    const m = new Mesh(name, scene);
    const v = new VertexData();
    v.positions = this.pos; v.normals = this.nor; v.uvs = this.uv; v.indices = this.idx;
    v.applyToMesh(m);
    m.material = material;
    m.freezeWorldMatrix();
    return m;
  }
}

// এক টাইলের দেয়াল (দেয়ালের যে অংশ এই টাইলে পড়ে); ফেরত দেওয়া ফাংশন সব মুছে দেয়
export function buildRoadWalls(x0: number, z0: number, size: number, buildings: Building[]) {
  if (!touches(x0, z0, x0 + size, z0 + size)) return () => {};
  const { box, plane } = getMolds();
  const body = new Geo(), cap = new Geo(), rail = new Geo(), pillar = new Geo();
  for (const { r, side, from, to } of findRuns(x0, z0, size, buildings)) {
    const off = r.w / 2 + SETBACK;
    const a = onRoad(r, from / r.len, side * off), b = onRoad(r, to / r.len, side * off);
    const len = to - from;
    body.add(box, a, b, 0, WALL, 0.3, [len / 2, WALL / 0.6]);
    cap.add(box, a, b, WALL, WALL + CAP, 0.4);
    rail.add(plane, a, b, WALL + CAP, WALL + CAP + RAIL, 0, [len, 1]);
    const n = Math.max(1, Math.round(len / PILLAR_GAP));
    for (let i = 0; i <= n; i++) {
      const k = (len * i) / n - 0.22, d = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
      const p = { x: a.x + d.x * k, z: a.z + d.z * k }, q = { x: p.x + d.x * 0.44, z: p.z + d.z * 0.44 };
      pillar.add(box, p, q, 0, WALL + RAIL + 0.25, 0.45);
    }
  }
  const { brick, rail: railMat } = materials();
  const walls = body.mesh("roadWall", brick);
  const meshes = [walls, cap.mesh("roadWallCap", mat(look.thana.cap)), rail.mesh("roadWallRail", railMat),
    pillar.mesh("roadWallPillar", mat(look.thana.pillar))].filter((m): m is Mesh => !!m);
  // ধাক্কার জন্য অদৃশ্য দেয়াল
  let removeCollider = () => {};
  if (walls) {
    const copy = walls.clone("roadWallCollider");
    copy.makeGeometryUnique();
    copy.isVisible = false;
    removeCollider = staticMesh(copy);
  }
  return () => {
    for (const m of meshes) m.dispose();
    removeCollider();
  };
}
