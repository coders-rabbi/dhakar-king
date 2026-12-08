// OSM-এ নাম থাকা বিল্ডিংয়ের রাস্তার দিকের দেয়ালে সাইনবোর্ড
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { KIND_COLORS, nearestRoad, roadsIn, type Building, type Road } from "./map";
import { scene } from "./scene";

const FAR = 160; // m: এর বেশি দূরের সাইন আঁকা হয় না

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

export function signMaterial(name: string, kind?: string) {
  const tex = new DynamicTexture("name", { width: 512, height: 160 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = (kind && KIND_COLORS[kind]) || "#1b3a5c";
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 148);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // সাদা লেখা পড়ার জন্য গাঢ় ছায়া
  ctx.shadowColor = "#000000";
  ctx.shadowBlur = 8;
  const text = lines(name);
  text.forEach((line, i) => {
    let size = text.length > 1 ? 56 : 72;
    do ctx.font = `bold ${size}px sans-serif`;
    while (ctx.measureText(line).width > 470 && (size -= 4) > 16);
    ctx.fillText(line, 256, text.length > 1 ? 48 + i * 66 : 82);
  });
  tex.update();

  const m = new StandardMaterial("nameMat", scene);
  m.emissiveTexture = tex;
  m.disableLighting = true;
  return m;
}

export function buildNames(buildings: Building[]) {
  const signs: ReturnType<typeof CreatePlane>[] = [];
  buildings.forEach(([, pts, name, kind], n) => {
    if (!name) return;
    const wall = frontWall(pts);
    const width = Math.max(4, Math.min(9, wall.len * 0.9));

    const sign = CreatePlane("sign" + n, { width, height: width * (160 / 512) }, scene);
    sign.position.set(wall.x + wall.nx * 0.2, 3.6, wall.z + wall.nz * 0.2);
    sign.rotation.y = Math.atan2(-wall.nx, -wall.nz);
    sign.material = signMaterial(name, kind);
    sign.addLODLevel(FAR, null);
    sign.freezeWorldMatrix();
    signs.push(sign);
  });
  return () => {
    for (const s of signs) s.dispose(false, true); // material ও texture সহ
  };
}
