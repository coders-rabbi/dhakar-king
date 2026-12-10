// গলির ধারে একতলা দোকানের সারি (src/data/shops.json): শাটার, ওপরে সাইনবোর্ড, ছাউনি
// [{ "x": 0, "z": 0, "pattern": "SSPS", "signs": ["...", null] }]: x, z সারির মাঝ (রাস্তার যে পাশে, সেই পাশে বসে),
// pattern-এর প্রতিটা অক্ষর ৩ মি: S = দোকান, C = টিকেট কাউন্টার (খোলা, কাচ), O = অফিস (চুনকাম, দরজা, জানালা), P = দেয়াল, - = খালি জায়গা
// walls[i] = "ads/ফাইল.jpg" দিলে সেই ঘরের খোলা পাশের দেয়াল (পাশে অন্য ঘর না থাকলে) জুড়ে ছবি (৪ মি × ৩.৪ মি; ব্যবহারকারীর দেওয়া ছবি)
// banners[i] = "ads/ফাইল.jpg" দিলে সেই ঘরের লেখার সাইনবোর্ডের বদলে ছবির ব্যানার (ঘরের পুরো চওড়া, উচ্চতা ছবির অনুপাতে; ব্যবহারকারীর দেওয়া ছবি)
// signs[i] = pattern-এর i নম্বর ঘরের নাম (null বা না দিলে সাধারণ নাম; ব্যবহারকারী না দিলে আসল দোকান/ব্র্যান্ডের নাম নয়, কোনো প্রতীক/লোগো নয়)
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import raw from "./data/shops.json";
import type { P } from "./config";
import { nearestRoad, roadsIn } from "./map";
import { staticMesh } from "./physics";
import { mat, scene } from "./scene";

type Row = P & { pattern: string; signs?: (string | null)[]; walls?: (string | null)[]; banners?: (string | null)[] };

const UNIT = 3, DEPTH = 4, HEIGHT = 3.4; // m: এক দোকানের চওড়া, গভীরতা, উচ্চতা
const FAR = 160;
const NAMES = ["মুদি দোকান", "চা-বিস্কুট", "মোবাইল রিচার্জ", "ফার্মেসি", "স্টেশনারি ও ফটোকপি", "হেয়ার কাটিং সেলুন",
  "টেইলার্স", "ভাতের হোটেল", "ইলেকট্রিক দোকান", "ফলের দোকান", "জুতা ঘর", "কম্পিউটার কম্পোজ"];
const SIGN_COLORS = ["#1f7a3d", "#b3261e", "#1b5e9c", "#e0a106", "#d4601a", "#5b3a8c"];
const SHUTTERS = ["#3f7a55", "#8a8f93", "#4a6d99", "#3f7a55", "#7b8a7e"];
const AWNINGS = ["#2f6fb0", "#2e8b57", "#c0392b", "#2f6fb0"];
const WALL = "#e6e1d6", BODY = "#d6cfc0";

const rows = (raw as unknown as Row[]).filter(r => {
  const ok = Number.isFinite(r.x) && Number.isFinite(r.z) && typeof r.pattern === "string" && /^[SPCO-]+$/.test(r.pattern);
  if (!ok) console.warn("shops.json: x, z আর pattern (S/C/O/P/-) লাগবে —", r);
  return ok;
}).map(r => {
  const { road, t } = nearestRoad(r);
  const ax = road.ax + (road.bx - road.ax) * t, az = road.az + (road.bz - road.az) * t;
  const side = (r.x - ax) * -road.dz + (r.z - az) * road.dx >= 0 ? 1 : -1;
  const nx = -road.dz * side, nz = road.dx * side; // রাস্তা থেকে দোকানের দিকে
  const back = road.w / 2 + 3; // সামনে ফুটপাতের জায়গা (পথচারী হাঁটে)
  const front = { x: ax + nx * back, z: az + nz * back };
  const half = (r.pattern.length * UNIT) / 2;
  // একেক ঘরের মাঝ (সামনের দেয়ালে); অন্য রাস্তার ওপর পড়লে সেই ঘর বাদ
  const others = roadsIn(front.x - half - 10, front.z - half - 10, front.x + half + 10, front.z + half + 10, 10).filter(o => o !== road);
  const units = [...r.pattern].map((kind, i) => {
    const off = -half + UNIT * (i + 0.5);
    const at = { x: front.x + road.dx * off, z: front.z + road.dz * off };
    const corners = [0, DEPTH].flatMap(d => [-UNIT / 2, UNIT / 2].map(s => ({ x: at.x + road.dx * s + nx * d, z: at.z + road.dz * s + nz * d })));
    const blocked = others.some(o => corners.some(c => nearestRoad(c, [o]).distance < o.w / 2 + 0.5));
    return { kind, at, blocked, i };
  }).filter(u => !u.blocked && u.kind !== "-");
  return { ...r, nx, nz, dx: road.dx, dz: road.dz, front, half, units };
});
type Placed = (typeof rows)[number];

// গাছ-ল্যাম্পপোস্ট যেন দোকানের ভেতরে বা সামনে না বসে
export const nearShops = (p: P) => rows.some(r => {
  const rx = p.x - r.front.x, rz = p.z - r.front.z;
  const along = rx * r.dx + rz * r.dz, across = rx * r.nx + rz * r.nz;
  return Math.abs(along) < r.half + 1 && across > -3.5 && across < DEPTH + 1;
});

// ---------- টেক্সচার ----------
let shutterTex: DynamicTexture | undefined;
const shutterMats = new Map<string, StandardMaterial>();
function shutterMat(hex: string) {
  let m = shutterMats.get(hex);
  if (m) return m;
  if (!shutterTex) {
    // শাটারের ঢেউ: আড়াআড়ি হালকা-গাঢ় দাগ, নিচে তালার হাতল
    shutterTex = new DynamicTexture("shutter", { width: 128, height: 128 }, scene, true);
    const ctx = shutterTex.getContext() as CanvasRenderingContext2D;
    for (let y = 0; y < 128; y += 8) {
      ctx.fillStyle = "#f2f2f2";
      ctx.fillRect(0, y, 128, 5);
      ctx.fillStyle = "#b5b5b5";
      ctx.fillRect(0, y + 5, 128, 3);
    }
    ctx.fillStyle = "#555555";
    ctx.fillRect(56, 116, 16, 6);
    shutterTex.update();
  }
  m = new StandardMaterial("shutter" + hex, scene);
  m.diffuseTexture = shutterTex;
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor.set(0.15, 0.15, 0.15);
  shutterMats.set(hex, m);
  return m;
}

let glass: StandardMaterial | undefined;
function glassMat() {
  if (!glass) {
    glass = new StandardMaterial("counterGlass", scene);
    glass.diffuseColor = Color3.FromHexString("#a9cfe0");
    glass.specularColor.set(0.6, 0.6, 0.6);
    glass.alpha = 0.35;
  }
  return glass;
}

function textMat(text: string, bg: string, fg: string, w: number, h: number) {
  const tex = new DynamicTexture("shopSign", { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = Math.round(h * 0.55);
  do ctx.font = `bold ${size}px sans-serif`;
  while (ctx.measureText(text).width > w - 40 && (size -= 3) > 12);
  ctx.fillStyle = fg;
  ctx.fillText(text, w / 2, h / 2 + 2);
  tex.update();
  const m = new StandardMaterial("shopSignMat", scene);
  m.emissiveTexture = tex;
  m.disableLighting = true;
  return m;
}

// ---------- বানানো ----------
// রাস্তার দিকে মুখ করা ফলক বা বাক্স; across = সামনের দেয়াল থেকে ভেতরে কত, along = ঘরের মাঝ থেকে পাশে
function place(r: Placed, mesh: Mesh, at: P, along: number, across: number, y: number) {
  mesh.position.set(at.x + r.dx * along + r.nx * across, y, at.z + r.dz * along + r.nz * across);
  mesh.rotation.y = Math.atan2(r.nx, r.nz);
  return mesh;
}

// লেখার বোর্ডের বদলে ছবির ব্যানার: নিচ bottom মিটারে, উচ্চতা ছবি লোড হলে অনুপাত থেকে
function banner(r: Placed, at: P, image: string, bottom: number, meshes: Mesh[], mats: StandardMaterial[]) {
  const m = new StandardMaterial("shopBanner", scene);
  const tex = new Texture(`${import.meta.env.BASE_URL}${image}`, scene);
  m.emissiveTexture = tex;
  m.disableLighting = true;
  mats.push(m);
  const width = UNIT - 0.1;
  const plane = place(r, CreatePlane("shopBanner", { width, height: 1 }, scene), at, 0, -0.27, bottom + 0.5);
  plane.material = m;
  const fit = () => {
    const { width: w, height: h } = tex.getSize();
    if (!w) return;
    const height = (width * h) / w;
    plane.unfreezeWorldMatrix();
    plane.scaling.y = height;
    plane.position.y = bottom + height / 2;
    plane.freezeWorldMatrix();
  };
  if (tex.isReady()) fit();
  else tex.onLoadObservable.addOnce(fit);
  meshes.push(plane);
}

function buildRow(r: Placed, rowIndex: number) {
  const meshes: Mesh[] = [];
  const signMats: StandardMaterial[] = [];
  const colliders: (() => void)[] = [];
  let shop = 0;
  for (const u of r.units) {
    const seed = rowIndex * 7 + u.i * 3;
    // ঘরের দেহ (দেয়াল, ছাদ)
    const body = place(r, CreateBox("shop", { width: UNIT, height: HEIGHT, depth: DEPTH }, scene), u.at, 0, DEPTH / 2, HEIGHT / 2);
    body.material = mat(u.kind === "P" ? WALL : BODY);
    meshes.push(body);
    // ছাদের কিনারা
    const lip = place(r, CreateBox("shopLip", { width: UNIT, height: 0.25, depth: 0.3 }, scene), u.at, 0, -0.1, HEIGHT + 0.05);
    lip.material = mat("#bdb5a5");
    meshes.push(lip);
    // ধাক্কার জন্য অদৃশ্য বাক্স
    const hit = body.clone("shopCollider");
    hit.makeGeometryUnique();
    hit.bakeCurrentTransformIntoVertices();
    hit.isVisible = false;
    colliders.push(staticMesh(hit));

    // খোলা পাশের দেয়াল জুড়ে ছবি
    const picture = r.walls?.[u.i];
    if (picture) {
      const m = new StandardMaterial("shopWallImage", scene);
      m.emissiveTexture = new Texture(`${import.meta.env.BASE_URL}${picture}`, scene);
      m.disableLighting = true;
      signMats.push(m);
      for (const s of [-1, 1]) {
        if (r.units.some(o => o.i === u.i + s)) continue; // পাশে অন্য ঘর
        const ox = r.dx * s, oz = r.dz * s; // দেয়াল থেকে বাইরের দিক
        const plane = CreatePlane("shopWallImage", { width: DEPTH, height: HEIGHT }, scene);
        plane.position.set(u.at.x + ox * (UNIT / 2 + 0.02) + r.nx * DEPTH / 2, HEIGHT / 2, u.at.z + oz * (UNIT / 2 + 0.02) + r.nz * DEPTH / 2);
        plane.rotation.y = Math.atan2(-ox, -oz);
        plane.material = m;
        meshes.push(plane);
      }
    }

    const given = r.signs?.[u.i] ?? undefined; // pattern-এর একই ঘরের নাম
    if (u.kind === "P") {
      // চুনকাম দেয়ালে ছোট "টু-লেট" কাগজ (সব দেয়ালে নয়)
      if (seed % 2 === 0) {
        const m = textMat("টু-লেট", "#fafafa", "#c62828", 256, 160);
        signMats.push(m);
        const poster = place(r, CreatePlane("poster", { width: 0.7, height: 0.45 }, scene), u.at, ((seed % 3) - 1) * 0.6, -0.02, 1.7);
        poster.material = m;
        meshes.push(poster);
      }
      continue;
    }
    if (u.kind === "O") {
      // অফিস: চুনকাম দেয়াল, খোলা দরজা, গ্রিলের জানালা, সাদা বোর্ড
      body.material = mat(WALL);
      const door = place(r, CreatePlane("officeDoor", { width: 1.1, height: 2.2 }, scene), u.at, -0.7, -0.02, 1.1);
      door.material = mat("#2b2622");
      const frame = place(r, CreatePlane("officeFrame", { width: 1.3, height: 2.35 }, scene), u.at, -0.7, -0.012, 1.17);
      frame.material = mat("#6b4a2e");
      const win = place(r, CreatePlane("officeWindow", { width: 0.9, height: 0.9 }, scene), u.at, 0.8, -0.02, 1.55);
      win.material = mat("#33404a");
      meshes.push(door, frame, win);
      for (let k = -1; k <= 1; k++) {
        const bar = place(r, CreateBox("grille", { width: 0.04, height: 0.9, depth: 0.04 }, scene), u.at, 0.8 + k * 0.28, -0.05, 1.55);
        bar.material = mat("#d8d8d8");
        meshes.push(bar);
      }
      const image = r.banners?.[u.i];
      if (image) {
        banner(r, u.at, image, 2.45, meshes, signMats);
        continue;
      }
      const m = textMat(given ?? "অফিস", "#f7f7f2", "#1b3a6b", 512, 128);
      signMats.push(m);
      const sign = place(r, CreatePlane("officeSign", { width: UNIT - 0.2, height: 0.75 }, scene), u.at, 0, -0.04, 2.85);
      sign.material = m;
      meshes.push(sign);
      continue;
    }

    const ticket = u.kind === "C";
    const name = given ?? (ticket ? "টিকেট কাউন্টার" : NAMES[(rowIndex * 5 + shop) % NAMES.length]);
    if (!ticket) shop++;
    const open = ticket || seed % 3 === 1; // কিছু দোকান খোলা: শাটার ওপরে তোলা, ভেতরে অন্ধকার আর কাউন্টার
    const shutter = CreatePlane("shutter", { width: UNIT - 0.4, height: open ? 0.5 : 2.4 }, scene);
    place(r, shutter, u.at, 0, -0.02, open ? 2.15 : 1.2).material = shutterMat(SHUTTERS[seed % SHUTTERS.length]);
    meshes.push(shutter);
    if (open) {
      const inside = place(r, CreatePlane("shopInside", { width: UNIT - 0.4, height: 1.9 }, scene), u.at, 0, -0.01, 0.95);
      inside.material = mat("#2b2622");
      const counter = place(r, CreateBox("counter", { width: UNIT - 0.6, height: 0.9, depth: 0.5 }, scene), u.at, 0, -0.3, 0.45);
      counter.material = mat("#8b5a2b");
      meshes.push(inside, counter);
    }
    if (ticket) {
      // টিকেট কাউন্টারের কাচ, মাঝে টাকা দেওয়ার ফাঁক
      for (const k of [-1, 1]) {
        const pane = place(r, CreatePlane("counterGlass", { width: 1.15, height: 0.9 }, scene), u.at, k * 0.72, -0.3, 1.45);
        pane.material = glassMat();
        meshes.push(pane);
      }
    }
    // সাইনবোর্ড ও ছাউনি
    const bg = SIGN_COLORS[(rowIndex + shop * 2) % SIGN_COLORS.length];
    const m = textMat(name, bg, bg === "#e0a106" ? "#111111" : "#ffffff", 512, 128);
    signMats.push(m);
    const sign = place(r, CreatePlane("shopSign", { width: UNIT - 0.2, height: 0.7 }, scene), u.at, 0, -0.06, 2.95);
    sign.material = m;
    const awning = place(r, CreateBox("awning", { width: UNIT, height: 0.06, depth: 1 }, scene), u.at, 0, -0.5, 2.5);
    awning.material = mat(AWNINGS[seed % AWNINGS.length]);
    meshes.push(sign, awning);
  }
  for (const m of meshes) {
    m.addLODLevel(FAR, null);
    m.freezeWorldMatrix();
  }
  return () => {
    for (const m of meshes) m.dispose();
    for (const m of signMats) m.dispose(false, true);
    for (const remove of colliders) remove();
  };
}

// এক টাইলের দোকানের সারি (সারির মাঝ যে টাইলে); ফেরত দেওয়া ফাংশন সব মুছে দেয়
export function buildShops(x0: number, z0: number, size: number) {
  const removers = rows
    .map((r, i) => [r, i] as const)
    .filter(([r]) => r.front.x >= x0 && r.front.x < x0 + size && r.front.z >= z0 && r.front.z < z0 + size)
    .map(([r, i]) => buildRow(r, i));
  return () => removers.forEach(remove => remove());
}
