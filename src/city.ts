// শহর: OSM রাস্তা ও বিল্ডিং (দুটোই টাইল ধরে, tiles.ts)। একই রঙের সব কিছু এক mesh-এ জোড়া (কম draw call)
import earcut from "earcut";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { BOUNDS, KIND_COLORS, nearestRoad, roadsIn, type Building } from "./map";
import { box, scene } from "./scene";
import { staticBox, staticMesh } from "./physics";
import { SHOP_CELLS, SHOP_H, SHOP_W, SIGN_COLS, SIGN_COUNT, SIGN_ROWS, shopFronts, shopSigns } from "./textures";
import { ASPHALT_M, BAY, FACADE_BAYS, FACADE_FLOORS, PAVER_M, ROOF_M, SLAB_V, TOWER_BAY, asphalt, facade, pavers, roofConcrete, towerGlass } from "./textures";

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

// রাস্তার material: পিচ (বড় রাস্তা নতুন-গাঢ়, ছোট রাস্তা পুরনো-হালকা), হাঁটার পথে টাইল
let roadMats: Record<"main" | "small" | "walk", StandardMaterial> | undefined;
function roadMat(kind: "main" | "small" | "walk") {
  if (!roadMats) {
    const make = (name: string, tex: ReturnType<typeof asphalt>, tint: Color3, bump: number) => {
      const m = new StandardMaterial(name, scene);
      m.diffuseTexture = tex.color;
      m.bumpTexture = tex.bump;
      m.bumpTexture.level = bump;
      m.diffuseColor = tint;
      m.specularColor = new Color3(0.07, 0.07, 0.07);
      m.specularPower = 24;
      m.backFaceCulling = false; // রাস্তার টুকরোর ঘোরার দিক এক নয়
      return m;
    };
    roadMats = {
      main: make("asphaltMain", asphalt(), new Color3(0.8, 0.8, 0.83), 0.55),
      small: make("asphaltSmall", asphalt(), new Color3(1.02, 1, 0.97), 0.7),
      walk: make("footway", pavers(), new Color3(1, 1, 1), 0.6),
    };
  }
  return roadMats[kind];
}

class Geo {
  private pos: number[] = [];
  private nor: number[] = [];
  private idx: number[] = [];
  private uv: number[] = []; // হয় সব বিন্দুর, নয়তো কারো না (তখন uvMeters থেকে)
  private col: number[] = [];
  color?: Color3; // দিলে এরপরের সব বিন্দুর রং (অনেক রঙের বিল্ডিং এক mesh-এ, এক material-এ)

  // উত্তল বা তিনকোনা করে দেওয়া সমতল; সবার একই normal
  add(points: V[], normal: V, tris?: number[], uv?: [number, number][]) {
    const base = this.pos.length / 3;
    points.forEach((p, i) => {
      this.pos.push(...p);
      this.nor.push(...normal);
      if (uv) this.uv.push(...uv[i]);
      if (this.color) this.col.push(this.color.r, this.color.g, this.color.b, 1);
    });
    if (tris) for (const i of tris) this.idx.push(base + i);
    else for (let i = 2; i < points.length; i++) this.idx.push(base, base + i - 1, base + i);
  }

  // uvMeters দিলে মাটির ওপর x, z থেকে টেক্সচারের জায়গা (এত মিটারে একবার), তাই জোড়ায় দাগ মেলে
  mesh(name: string, hex?: string, uvMeters?: number, material?: StandardMaterial) {
    const mesh = new Mesh(name, scene);
    if (!this.pos.length) return mesh; // ওই ধরনের কোনো বিল্ডিং নেই
    const data = new VertexData();
    data.positions = this.pos;
    data.normals = this.nor;
    data.indices = this.idx;
    if (this.col.length === (this.pos.length / 3) * 4) data.colors = this.col;
    if (this.uv.length === (this.pos.length / 3) * 2) data.uvs = this.uv;
    else if (uvMeters) {
      const uv: number[] = [];
      for (let i = 0; i < this.pos.length; i += 3) uv.push(this.pos[i] / uvMeters, this.pos[i + 2] / uvMeters);
      data.uvs = uv;
    }
    data.applyToMesh(mesh);
    if (hex) mesh.material = surface(hex);
    if (material) mesh.material = material;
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
  const meshes = [main.mesh("mainRoad", undefined, ASPHALT_M), small.mesh("smallRoad", undefined, ASPHALT_M), walk.mesh("walk", undefined, PAVER_M), paint.mesh("paint", "#e8e4c9")];
  meshes[0].material = roadMat("main");
  meshes[1].material = roadMat("small");
  meshes[2].material = roadMat("walk");
  return () => meshes.forEach(m => m.dispose());
}

// বিল্ডিংয়ের material: দেয়ালে ঢাকার ধাঁচের টেক্সচার (diffuseColor = বিল্ডিংয়ের রং), উঁচু ভবনে কাচ, ছাদে ঢালাই, কালো পানির ট্যাংক
const buildingMats = new Map<string, StandardMaterial>();
function buildingMat(key: string, make: (m: StandardMaterial) => void) {
  let m = buildingMats.get(key);
  if (!m) {
    m = new StandardMaterial(key, scene);
    m.specularColor = new Color3(0.04, 0.04, 0.04);
    m.backFaceCulling = false;
    make(m);
    buildingMats.set(key, m);
  }
  return m;
}
// সব রঙের দেয়াল এক material-এ, রং বিন্দুর রঙে (vertex color): টাইলপ্রতি এক mesh, কম draw call
const facadeMat = () => buildingMat("facade", m => {
  const tex = facade();
  m.diffuseTexture = tex.color;
  m.bumpTexture = tex.bump;
  m.bumpTexture.level = 0.45;
  m.diffuseColor = Color3.White();
});
// টেক্সচারের দেয়াল প্রায় সাদা (০.৮৮), তাই রং একটু উজ্জ্বল করে আগের মতো
const wallColors = new Map<string, Color3>();
const wallColor = (hex: string) => {
  let c = wallColors.get(hex);
  if (!c) wallColors.set(hex, (c = Color3.FromHexString(hex).scale(1.12)));
  return c;
};
const towerMat = () => buildingMat("towerGlass", m => {
  const tex = towerGlass();
  m.diffuseTexture = tex.color;
  m.bumpTexture = tex.bump;
  m.bumpTexture.level = 0.3;
  m.specularColor = new Color3(0.55, 0.55, 0.55);
  m.specularPower = 64;
});
const roofMat = () => buildingMat("roof", m => (m.diffuseTexture = roofConcrete()));
const tankMat = () => buildingMat("waterTank", m => {
  m.diffuseColor = Color3.FromHexString("#1d1f23");
  m.specularColor = new Color3(0.25, 0.25, 0.25);
});

const shopMat = () => buildingMat("shopFronts", m => (m.diffuseTexture = shopFronts()));
const signMat = () => buildingMat("shopSigns", m => {
  m.diffuseTexture = shopSigns();
  m.emissiveColor = new Color3(0.22, 0.22, 0.22); // রঙিন বোর্ড একটু উজ্জ্বল
});

// রাস্তার দিকে মুখ করা দেয়ালের নিচতলায় দোকান: কয়েকটা কারণে নয় (দূরে, তেরছা, গলি/ফুটপাত, বিশেষ বিল্ডিং)
const NO_SHOPS = /^(footway|path|pedestrian|steps|cycleway|track|service|motorway|trunk_link|primary_link|secondary_link|tertiary_link)$/;
const WITH_SIDEWALK = /^(trunk|primary|secondary|tertiary)$/;
function facesStreet(ax: number, az: number, bx: number, bz: number, len: number, normal: V) {
  const mx = (ax + bx) / 2, mz = (az + bz) / 2;
  const close = roadsIn(mx, mz, mx, mz, 14).filter(r => !NO_SHOPS.test(r.kind));
  if (!close.length) return false;
  const { road: r, distance } = nearestRoad({ x: mx, z: mz }, close);
  const gap = distance - r.w / 2;
  if (gap < 0.3 || gap > (WITH_SIDEWALK.test(r.kind) ? 7.5 : 4.5)) return false;
  if (Math.abs(((bx - ax) * r.dx + (bz - az) * r.dz) / len) < 0.9) return false; // রাস্তার সমান্তরাল নয় (r.dx, r.dz একক দিক)
  const t = Math.max(0, Math.min(1, ((mx - r.ax) * r.dx + (mz - r.az) * r.dz) / r.len));
  const px = r.ax + (r.bx - r.ax) * t - mx, pz = r.az + (r.bz - r.az) * t - mz;
  return px * normal[0] + pz * normal[2] > 0; // দেয়াল রাস্তার দিকে মুখ করা
}

const FLOOR = 3.2; // m: এক তলা (বিল্ডিংয়ের উচ্চতা পুরো তলায় ভাগ করে একটু টানা হয়)
const TOWER_H = 28; // m: এর বেশি উঁচু সাধারণ বিল্ডিং কাচের অফিস ভবন
const PARAPET = 0.9; // m: ছাদের কিনারার নিচু দেয়াল (দুই তলা বা তার বেশি হলে)
const STAIR = 1.6, STAIR_H = 2.6; // m: ছাদের সিঁড়িঘর (আধা চওড়া, উচ্চতা)

function inside([x, z]: [number, number], ring: [number, number][]) {
  let ok = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ok = !ok;
  }
  return ok;
}

// চার দেয়াল আর ছাদওয়ালা বাক্স (মাটির ওপর y0 থেকে y1), ex/ez = এক পাশের দিক
function boxOn(walls: Geo, top: Geo, cx: number, cz: number, half: number, ex: number, ez: number, y0: number, y1: number, uv?: (i: number) => [number, number][]) {
  const nx = -ez, nz = ex;
  const corner = (a: number, b: number): [number, number] => [cx + ex * half * a + nx * half * b, cz + ez * half * a + nz * half * b];
  const ring = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % 4], len = Math.hypot(bx - ax, bz - az);
    const normal: V = [(bz - az) / len, 0, -(bx - ax) / len]; // বাইরের দিক
    walls.add([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], normal, undefined, uv?.(i));
  });
  top.add(ring.map(([x, z]): V => [x, y1, z]), UP);
}

// এক টাইলের বিল্ডিং; ফেরত দেওয়া ফাংশন সব মুছে দেয়
export function buildBuildings(buildings: Building[]) {
  const colors = ["#c9b29b", "#a8b5c2", "#d6c3a1", "#b5654a", "#8f9e8b", "#cfcfcf"];
  const walls = new Geo(); // সাধারণ ও বিশেষ ধরনের সব বিল্ডিংয়ের দেয়াল, রং বিন্দুতে
  const towers = new Geo(), roofs = new Geo(), tanks = new Geo(), collider = new Geo(), shops = new Geo(), signs = new Geo();

  buildings.forEach(([height, pts, , kind]) => {
    // জায়গা থেকে রং ও জানালার ধাঁচ, তাই আবার লোড হলেও একই থাকে
    const hash = Math.abs(Math.round(pts[0][0] * 7 + pts[0][1] * 13));
    const own = kind && KIND_COLORS[kind] ? KIND_COLORS[kind] : undefined;
    const tower = height >= TOWER_H && !own;
    const geo = tower ? towers : walls;
    walls.color = wallColor(own ?? colors[hash % colors.length]);
    // ঘড়ির উল্টো ক্রমে হলে (dz, -dx) বাইরের দিক
    const area = pts.reduce((s, [x, z], i) => {
      const [x2, z2] = pts[(i + 1) % pts.length];
      return s + x * z2 - x2 * z;
    }, 0);
    const ring = area > 0 ? pts : [...pts].reverse();
    // টেক্সচারে কয়টা তলা ও ভাগ; প্রতি দেয়ালে পুরো সংখ্যার ভাগ, যাতে কোণায় জানালা কাটা না পড়ে
    const floors = Math.max(1, Math.round(height / FLOOR));
    const bays = tower ? 2 : FACADE_BAYS, bayW = tower ? TOWER_BAY : BAY;
    const vTop = floors / FACADE_FLOORS, u0 = (hash % bays) / bays;
    const parapet = !tower && height >= 6;
    const shopsHere = !tower && height >= 3.5 && (!kind || kind === "market");
    let longest = 0, ex = 1, ez = 0;

    ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.1) return;
      if (len > longest) [longest, ex, ez] = [len, (bx - ax) / len, (bz - az) / len];
      const normal: V = [(bz - az) / len, 0, -(bx - ax) / len];
      const n = len < 1.2 ? 0 : Math.max(1, Math.round(len / bayW));
      const ua = n ? u0 : 0.002, ub = n ? u0 + n / bays : 0.008; // খুব ছোট দেয়ালে শুধু প্লাস্টার
      const wall = (g: Geo, y0: number, y1: number, v0?: number, v1?: number) =>
        g.add([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], normal, undefined,
          v0 === undefined ? undefined : [[ua, v0], [ub, v0], [ub, v1!], [ua, v1!]]);
      wall(geo, 0, height, 0, vTop);
      wall(collider, 0, 6);
      if (parapet) wall(geo, height, height + PARAPET, SLAB_V[0], SLAB_V[1]);

      // নিচতলায় দোকান: প্রতি SHOP_W মিটারে শাটার/খোলা দোকান, ওপরে ১-২ ঘর জুড়ে সাইনবোর্ড
      if (shopsHere && len >= 3.5 && (hash + i) % 5 !== 0 && facesStreet(ax, az, bx, bz, len, normal)) {
        const units = Math.max(1, Math.round(len / SHOP_W));
        const at = (t: number, y: number, out: number): V => [ax + (bx - ax) * t + normal[0] * out, y, az + (bz - az) * t + normal[2] * out];
        for (let k = 0; k < units; k++) {
          const t0 = k / units, t1 = (k + 1) / units, cell = (hash + i * 3 + k * 7) % SHOP_CELLS;
          const u0 = cell / SHOP_CELLS + 0.002, u1 = (cell + 1) / SHOP_CELLS - 0.002;
          shops.add([at(t0, 0, 0.05), at(t1, 0, 0.05), at(t1, SHOP_H, 0.05), at(t0, SHOP_H, 0.05)], normal, undefined,
            [[u0, 0], [u1, 0], [u1, 1], [u0, 1]]);
        }
        for (let k = 0; k < units; ) {
          const span = Math.min(units - k, 1 + ((hash + k) % 2));
          const t0 = k / units + 0.01, t1 = (k + span) / units - 0.01, n = (hash * 3 + i * 5 + k) % SIGN_COUNT;
          const c = n % SIGN_COLS, row = Math.floor(n / SIGN_COLS);
          const u0 = c / SIGN_COLS, u1 = (c + 1) / SIGN_COLS, vTop = 1 - row / SIGN_ROWS - 0.002, vBot = 1 - (row + 1) / SIGN_ROWS + 0.004;
          signs.add([at(t0, SHOP_H + 0.08, 0.12), at(t1, SHOP_H + 0.08, 0.12), at(t1, SHOP_H + 0.78, 0.12), at(t0, SHOP_H + 0.78, 0.12)], normal, undefined,
            [[u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]]);
          k += span;
        }
      }
    });

    roofs.add(ring.map(([x, z]): V => [x, height, z]), UP, earcut(ring.flat()));

    // ছাদে সিঁড়িঘর (দেয়ালে পাইপ আর ছোট জানালার ভাগ), তার ওপরে কালো পানির ট্যাংক
    if (parapet && floors >= 2) {
      const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
      const nx = -ez, nz = ex, room = STAIR + 0.6;
      const fits = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) =>
        inside([cx + ex * room * a + nx * room * b, cz + ez * room * a + nz * room * b], ring));
      if (fits) {
        const v = STAIR_H / (height / floors) / FACADE_FLOORS;
        boxOn(geo, roofs, cx, cz, STAIR, ex, ez, height, height + STAIR_H, () => [[0.76, 0], [0.99, 0], [0.99, v], [0.76, v]]);
        boxOn(tanks, tanks, cx + ex * 0.5, cz + ez * 0.5, 0.65, ex, ez, height + STAIR_H, height + STAIR_H + 1.25);
      }
    }
  });

  const meshes = [
    walls.mesh("buildings", undefined, undefined, facadeMat()),
    towers.mesh("towers", undefined, undefined, towerMat()),
    roofs.mesh("roofs", undefined, ROOF_M, roofMat()),
    tanks.mesh("waterTanks", undefined, undefined, tankMat()),
    shops.mesh("shopFronts", undefined, undefined, shopMat()),
    signs.mesh("shopSigns", undefined, undefined, signMat()),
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
