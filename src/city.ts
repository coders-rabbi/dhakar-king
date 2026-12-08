// শহর: OSM রাস্তা ও বিল্ডিং (দুটোই টাইল ধরে, tiles.ts)। একই রঙের সব কিছু এক mesh-এ জোড়া (কম draw call)
import earcut from "earcut";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { BOUNDS, KIND_COLORS, roadsIn, type Building } from "./map";
import { box, scene } from "./scene";
import { staticBox, staticMesh } from "./physics";

type V = [number, number, number];

// টাইল বারবার লোড হয়, তাই material একবারই বানানো
const mats = new Map<string, StandardMaterial>();
function surface(hex: string) {
  let m = mats.get(hex);
  if (!m) {
    m = new StandardMaterial("surface" + hex, scene);
    m.diffuseColor = Color3.FromHexString(hex);
    m.specularColor = new Color3(0.05, 0.05, 0.05);
    m.backFaceCulling = false;
    mats.set(hex, m);
  }
  return m;
}

class Geo {
  private pos: number[] = [];
  private nor: number[] = [];
  private idx: number[] = [];

  // উত্তল বা তিনকোনা করে দেওয়া সমতল; সবার একই normal
  add(points: V[], normal: V, tris?: number[]) {
    const base = this.pos.length / 3;
    for (const p of points) {
      this.pos.push(...p);
      this.nor.push(...normal);
    }
    if (tris) for (const i of tris) this.idx.push(base + i);
    else for (let i = 2; i < points.length; i++) this.idx.push(base, base + i - 1, base + i);
  }

  mesh(name: string, hex?: string) {
    const mesh = new Mesh(name, scene);
    if (!this.pos.length) return mesh; // ওই ধরনের কোনো বিল্ডিং নেই
    const data = new VertexData();
    data.positions = this.pos;
    data.normals = this.nor;
    data.indices = this.idx;
    data.applyToMesh(mesh);
    if (hex) mesh.material = surface(hex);
    mesh.freezeWorldMatrix();
    return mesh;
  }
}

const UP: V = [0, 1, 0];

// এক টাইলের রাস্তা (যে রাস্তার মাঝবিন্দু এই টাইলে); ফেরত দেওয়া ফাংশন মুছে দেয়
export function buildRoads(x0: number, z0: number, size: number) {
  const main = new Geo(), small = new Geo(), walk = new Geo(), paint = new Geo();
  for (const r of roadsIn(x0, z0, x0 + size, z0 + size, 0)) {
    const mx = (r.ax + r.bx) / 2, mz = (r.az + r.bz) / 2;
    if (mx < x0 || mx >= x0 + size || mz < z0 || mz >= z0 + size) continue;
    const isWalk = r.kind === "footway" || r.kind === "path";
    const big = /^(trunk|primary|secondary|tertiary)/.test(r.kind);
    const geo = isWalk ? walk : big ? main : small;
    const y = isWalk ? 0.01 : big ? 0.05 : 0.03;
    const h = r.w / 2, nx = -r.dz * h, nz = r.dx * h;
    geo.add([[r.ax + nx, y, r.az + nz], [r.bx + nx, y, r.bz + nz], [r.bx - nx, y, r.bz - nz], [r.ax - nx, y, r.az - nz]], UP);
    // জোড়ার ফাঁক ভরতে গোল মাথা
    for (const [cx, cz] of [[r.ax, r.az], [r.bx, r.bz]]) {
      geo.add(Array.from({ length: 12 }, (_, i): V =>
        [cx + Math.cos(i * Math.PI / 6) * h, y, cz + Math.sin(i * Math.PI / 6) * h]), UP);
    }
    if (!big) continue;
    for (let s = 2; s + 3 < r.len; s += 8) {
      const x0 = r.ax + r.dx * s, z0 = r.az + r.dz * s, x1 = x0 + r.dx * 3, z1 = z0 + r.dz * 3;
      const ox = -r.dz * 0.12, oz = r.dx * 0.12;
      paint.add([[x0 + ox, 0.07, z0 + oz], [x1 + ox, 0.07, z1 + oz], [x1 - ox, 0.07, z1 - oz], [x0 - ox, 0.07, z0 - oz]], UP);
    }
  }
  const meshes = [main.mesh("mainRoad", "#33363b"), small.mesh("smallRoad", "#45474c"), walk.mesh("walk", "#9a9a94"), paint.mesh("paint", "#e8e4c9")];
  return () => meshes.forEach(m => m.dispose());
}

// এক টাইলের বিল্ডিং; ফেরত দেওয়া ফাংশন সব মুছে দেয়
export function buildBuildings(buildings: Building[]) {
  const colors = ["#c9b29b", "#a8b5c2", "#d6c3a1", "#b5654a", "#8f9e8b", "#cfcfcf"];
  const bodies = colors.map(() => new Geo());
  const special = Object.fromEntries(Object.keys(KIND_COLORS).map(k => [k, new Geo()]));
  const windows = new Geo(), collider = new Geo();

  buildings.forEach(([height, pts, , kind]) => {
    // জায়গা থেকে রং, তাই আবার লোড হলেও একই থাকে
    const geo = (kind && special[kind]) || bodies[Math.abs(Math.round(pts[0][0] * 7 + pts[0][1] * 13)) % colors.length];
    // ঘড়ির উল্টো ক্রমে হলে (dz, -dx) বাইরের দিক
    const area = pts.reduce((s, [x, z], i) => {
      const [x2, z2] = pts[(i + 1) % pts.length];
      return s + x * z2 - x2 * z;
    }, 0);
    const ring = area > 0 ? pts : [...pts].reverse();

    ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.1) return;
      const normal: V = [(bz - az) / len, 0, -(bx - ax) / len];
      const wall = (g: Geo, y0: number, y1: number, out: number) => {
        const ox = normal[0] * out, oz = normal[2] * out;
        g.add([[ax + ox, y0, az + oz], [bx + ox, y0, bz + oz], [bx + ox, y1, bz + oz], [ax + ox, y1, az + oz]], normal);
      };
      wall(geo, 0, height, 0);
      wall(collider, 0, 6, 0);
      if (len > 2) for (let y = 2; y < height - 1.5; y += 3.2) wall(windows, y, y + 1.2, 0.06);
    });

    geo.add(ring.map(([x, z]): V => [x, height, z]), UP, earcut(ring.flat()));
  });

  const meshes = [
    ...bodies.map((g, i) => g.mesh("buildings" + i, colors[i])),
    ...Object.entries(special).map(([kind, g]) => g.mesh(kind, KIND_COLORS[kind])),
    windows.mesh("windows", "#3d5566"),
  ];
  const hidden = collider.mesh("buildingCollider");
  hidden.isVisible = false;
  const removeCollider = hidden.getTotalVertices() ? staticMesh(hidden) : () => hidden.dispose();
  return () => {
    for (const m of meshes) m.dispose();
    removeCollider();
  };
}

export function buildCity() {
  // মাটি ও পুরো এলাকার (ঢাকা মহানগর ঘিরে চৌকো) চার সীমানা
  const { x0, z0, x1, z1 } = BOUNDS, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  staticBox(w + 10, 1, d + 10, cx, -0.5, cz);
  for (const s of [-1, 1]) {
    staticBox(2, 10, d + 10, cx + s * (w / 2 + 4), 5, cz);
    staticBox(w + 10, 10, 2, cx, 5, cz + s * (d / 2 + 4));
    box(0.4, 1.5, d + 6, cx + s * (w / 2 + 3), 0.75, cz, "#b3261e");
    box(w + 6, 1.5, 0.4, cx, 0.75, cz + s * (d / 2 + 3), "#b3261e");
  }
  box(w + 80, 1, d + 80, cx, -0.55, cz, "#8a8474");
}
