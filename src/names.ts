// OSM-এ নাম থাকা বিল্ডিংয়ের রাস্তার দিকের দেয়ালে সাইনবোর্ড
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Solid, type V } from "./solid";
import { KIND_COLORS, nearestRoad, roadsIn, type Building, type Road } from "./map";
import { scene } from "./scene";

const W = 512, H = 160; // সাইনের ছবির মাপ (পিক্সেল)

// রাস্তার সবচেয়ে কাছের (এবং যথেষ্ট চওড়া) দেয়াল
function frontWall(pts: [number, number][]) {
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
  const close = roadsIn(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), 60);
  const roads: Road[] | undefined = close.length ? close : undefined;
  const area = pts.reduce((s, [x, z], i) => s + x * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * z, 0);
  const walls = pts.map(([ax, az], i) => {
    const [bx, bz] = pts[(i + 1) % pts.length];
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const out = area > 0 ? 1 : -1;
    const nx = (out * (bz - az)) / len, nz = (-out * (bx - ax)) / len;
    const x = (ax + bx) / 2, z = (az + bz) / 2;
    // দেয়ালের সামনের বিন্দু থেকে রাস্তার দূরত্ব: পেছনের দেয়াল এতে হেরে যায়
    const distance = nearestRoad({ x: x + nx * 3, z: z + nz * 3 }, roads).distance;
    return { x, z, nx, nz, len, score: distance - Math.min(len, 10) * 0.6 };
  });
  return walls.reduce((best, w) => (w.score < best.score ? w : best));
}

// লম্বা নাম দুই লাইনে
function lines(name: string) {
  const words = name.split(" ");
  if (name.length <= 18 || words.length < 2) return [name];
  let cut = 1;
  const diff = (i: number) => Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length);
  for (let i = 2; i < words.length; i++) if (diff(i) < diff(cut)) cut = i;
  return [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
}

// এক সাইনের ছবি ctx-এ (0, y0) থেকে 512×160
function drawSign(ctx: CanvasRenderingContext2D, y0: number, name: string, kind?: string) {
  ctx.save();
  ctx.translate(0, y0);
  ctx.fillStyle = (kind && KIND_COLORS[kind]) || "#1b3a5c";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 148);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // সাদা লেখা পড়ার জন্য গাঢ় কিনারা (canvas-এর shadowBlur খুব ধীর, টাইল লোডে আটকায়)
  ctx.strokeStyle = "rgba(0,0,0,0.55)";
  ctx.lineJoin = "round";
  const text = lines(name);
  text.forEach((line, i) => {
    // একবার মেপে অনুপাতে ছোট করা (বাংলা লেখা মাপা ধীর)
    const full = text.length > 1 ? 56 : 72;
    ctx.font = `bold ${full}px sans-serif`;
    const size = Math.max(16, Math.min(full, Math.floor((full * 470) / (ctx.measureText(line).width || 1))));
    ctx.font = `bold ${size}px sans-serif`;
    const y = text.length > 1 ? 48 + i * 66 : 82;
    ctx.lineWidth = Math.max(4, size / 9);
    ctx.strokeText(line, 256, y);
    ctx.fillText(line, 256, y);
  });
  ctx.restore();
}

// অনেক সাইন এক টেক্সচারে (ওপর থেকে নিচে সারি): প্রতিটা টেক্সচার GPU-তে পাঠাতে অনেক সময় লাগে, তাই একবারে
function atlasMaterial(signs: { name: string; kind?: string }[]) {
  const tex = new DynamicTexture("names", { width: W, height: H * signs.length }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  signs.forEach((sign, i) => drawSign(ctx, i * H, sign.name, sign.kind));
  tex.update();
  tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  const m = new StandardMaterial("nameMat", scene);
  m.emissiveTexture = tex;
  m.disableLighting = true;
  return m;
}

export const signMaterial = (name: string, kind?: string) => atlasMaterial([{ name, kind }]);

const MAX_ROWS = 24; // এক টেক্সচারে সর্বোচ্চ এতগুলো সাইন

// এক টাইলের নামওয়ালা বিল্ডিংয়ের সাইন: এক টেক্সচার, এক mesh
export function buildNames(buildings: Building[]) {
  const list = buildings.filter(b => b[2]);
  const meshes: Mesh[] = [];
  for (let first = 0; first < list.length; first += MAX_ROWS) {
    const group = list.slice(first, first + MAX_ROWS);
    const solid = new Solid();
    group.forEach(([, pts], i) => {
      const wall = frontWall(pts);
      const width = Math.max(4, Math.min(9, wall.len * 0.9)), h = width * (H / W);
      // সাইনের সামনের দিক = দেয়ালের বাইরের দিক (nx, nz); সামনে দাঁড়িয়ে দেখলে ডান দিক = (-nz, nx)
      const cx = wall.x + wall.nx * 0.2, cz = wall.z + wall.nz * 0.2, rx = -wall.nz, rz = wall.nx;
      const at = (side: number, y: number): V => [cx + rx * side * width / 2, 3.6 + y * h / 2, cz + rz * side * width / 2];
      // টেক্সচারে সারি i: ওপরের দিক v বেশি (invertY)
      const n = group.length, vTop = 1 - i / n, vBot = 1 - (i + 1) / n;
      solid.face([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], [wall.nx, 0, wall.nz],
        [[0, vBot], [1, vBot], [1, vTop], [0, vTop]]);
    });
    const mesh = solid.mesh("sign", atlasMaterial(group.map(([, , name, kind]) => ({ name: name!, kind }))));
    if (mesh) {
      mesh.isPickable = false;
      meshes.push(mesh);
    }
  }
  return () => {
    for (const m of meshes) m.dispose(false, true); // material ও texture সহ
  };
}
