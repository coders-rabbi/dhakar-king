// প্রধান রাস্তার ডিভাইডার ও তার ওপরের বিলবোর্ড
// একমুখী জোড়া লেনে দুটোর মাঝামাঝি, দ্বিমুখী রাস্তায় মাঝরেখা বরাবর
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { P } from "./config";
import { nearestRoad, roadsIn, type Road } from "./map";
import { nearPillar } from "./landmarks";
import { nearStation } from "./metro";
import { signalsNear } from "./signals";
import { onZebra } from "./zebras";
import { staticMesh } from "./physics";
import { mat, scene } from "./scene";
import { masters, scatter, type Spot } from "./props";
import { Solid } from "./solid";

// ডিভাইডারের মাথায় ঝোপ (প্রতি টুকরোয় একটা, কিছু ফাঁক; চারটার একটা গোলাপি ফুলের); বিলবোর্ডের খুঁটি ও মেট্রোর পিলারের কাছে নয়
const BUSHES = [masters("bush", "bush_low", 30, 160), masters("bush_flower", "bush_flower_low", 30, 160)];
const MEDIAN_H = 0.5; // m: ডিভাইডারের উচ্চতা

// লেখা বদলাতে এই তালিকা বদলান
const ADS = ["Dhakar King Rides", "হেলমেট পরুন", "এখানে বিজ্ঞাপন দিন", "চা ঘর ☕", "ধীরে চালান"];
const COLORS = ["#b3261e", "#1b5e9c", "#2e7d32"];

// এই জায়গাগুলোর ১০ মি-এর মধ্যের বিলবোর্ড বসে না (ডিভাইডার থাকে); গেমে P চেপে পাওয়া x, z
const NO_BOARD: P[] = [
  { x: 1250.7, z: -654.9 }, // মিরপুর রোড-১৪: "আমরা সবাই হাদি হবো" ব্যানারের সামনের "হেলমেট পরুন"
];

// এই জায়গাগুলোর ১০ মি-এর মধ্যের বিলবোর্ডে লেখার বদলে ছবি (public/-এর ভেতরে; ব্যবহারকারীর দেওয়া); aspect = চওড়া/উঁচু; height = ফলকের উচ্চতা (না দিলে IMAGE_H)
const DEC1 = { image: "ads/16-december-1.jpg", aspect: 512 / 385 }, DEC2 = { image: "ads/16-december-2.jpg", aspect: 768 / 429 };
const IMAGE_BOARDS: (P & { image: string; aspect: number; height?: number })[] = [
  // মিরপুর রোড-১৪: কাফরুল থানা থেকে ১ নম্বর বিল্ডিং পর্যন্ত, ১৬ ডিসেম্বর বিজয় দিবস
  { x: 1300.9, z: -690.1, ...DEC2 },
  { x: 1212.6, z: -623.0, ...DEC1 },
  { x: 1165.8, z: -582.1, ...DEC2 },
  { x: 1120.1, z: -541.3, ...DEC1 },
  { x: 1075.0, z: -501.0, ...DEC2 },
  // মিরপুর-১৪ ("চা ঘর"-এর জায়গায়): লম্বা বিজয় দিবসের পোস্টার
  { x: 1864.2, z: -945.8, image: "ads/16-december-3.jpg", aspect: 864 / 1152, height: 4 },
];
const IMAGE_H = 2; // m: ছবির বিলবোর্ডের উচ্চতা (চওড়া ছবির অনুপাতে)

const STEP = 2; // m: ডিভাইডারের এক টুকরো
const EVERY = 60; // m: দুই বিলবোর্ডের দূরত্ব

type Piece = P & { a: number };

const isBig = (r: Road) => /^(trunk|primary|secondary|tertiary)(?!_link)/.test(r.kind);
const CHUNK = 250; // m: ডিভাইডারের হিসাব টাইল ধরে, দরকার হলে (খেলার মাঝে বড় আটকে যাওয়া এড়াতে ছোট)

// r-এর ডানে (বাংলাদেশে মাঝখানটা ডানে) উল্টোমুখী লেন থাকলে দুটোর মাঝবিন্দু
function between(p: P, r: Road, close: Road[]): P | null {
  const nx = r.dz, nz = -r.dx;
  let best: number | null = null;
  for (const o of close) {
    if (!o.oneway || o.dx * r.dx + o.dz * r.dz > -0.85) continue;
    // p থেকে ডানদিকের রেখা o-কে কোথায় কাটে
    const cross = nx * o.dz - nz * o.dx;
    if (Math.abs(cross) < 0.01) continue;
    const gap = ((o.ax - p.x) * o.dz - (o.az - p.z) * o.dx) / cross;
    const along = ((o.ax - p.x) * nz - (o.az - p.z) * nx) / cross;
    if (gap > 5 && gap < 35 && along >= -0.5 && along <= o.len + 0.5 && (best === null || gap < best)) best = gap;
  }
  return best === null ? null : { x: p.x + (nx * best) / 2, z: p.z + (nz * best) / 2 };
}

function findPieces(cx0: number, cz0: number) {
  const pieces: Piece[] = [];
  const inChunk = (p: P) => p.x >= cx0 && p.x < cx0 + CHUNK && p.z >= cz0 && p.z < cz0 + CHUNK;
  // একই রাস্তার অংশগুলো পরপর, যাতে টুকরোর ফাঁক (carry) এক অংশ থেকে পরেরটায় যায়
  const big = roadsIn(cx0, cz0, cx0 + CHUNK, cz0 + CHUNK, 10).filter(isBig).sort((a, b) => a.id - b.id);
  const grid = new Set<string>(); // একই জায়গায় দুবার না বসাতে
  const cell = (p: P) => Math.round(p.x / STEP) + "," + Math.round(p.z / STEP);
  let carry = 0;
  for (const r of big) {
    const close = roadsIn(Math.min(r.ax, r.bx), Math.min(r.az, r.bz), Math.max(r.ax, r.bx), Math.max(r.az, r.bz), 40)
      .filter(o => o.kind !== "footway" && o.kind !== "path");
    const opposite = close.filter(isBig);
    for (; carry < r.len; carry += STEP) {
      const on = { x: r.ax + r.dx * carry, z: r.az + r.dz * carry };
      const p = r.oneway ? between(on, r, opposite) : on;
      if (!p || !inChunk(p)) continue;
      // অন্য রাস্তা যেখানে কেটে বা এসে মিশেছে সেখানে ফাঁকা, যাতে পার হওয়া যায়
      const crossing = close.some(o => {
        // অনেক দূরের রাস্তা আগেই বাদ (মাপা ধীর)
        if (p.x < Math.min(o.ax, o.bx) - 8 || p.x > Math.max(o.ax, o.bx) + 8 || p.z < Math.min(o.az, o.bz) - 8 || p.z > Math.max(o.az, o.bz) + 8) return false;
        const parallel = Math.abs(o.dx * r.dx + o.dz * r.dz) > 0.85;
        const { distance } = nearestRoad(p, [o]);
        return parallel ? o !== r && r.oneway && distance < 2 : distance < o.w / 2 + 0.4;
      });
      if (crossing) continue;
      if (Math.hypot(p.x, p.z) < 36 || signalsNear(p, 7).length || onZebra(p, 3)) continue;
      const near = [-1, 0, 1].some(i => [-1, 0, 1].some(j => grid.has(cell({ x: p.x + i * STEP, z: p.z + j * STEP }))));
      // নিজের রাস্তার আগের টুকরো ছাড়া অন্য কিছু কাছে থাকলে সেটা উল্টো লেন থেকে আগেই বসানো
      const last = pieces[pieces.length - 1];
      if (near && !(last && Math.hypot(last.x - p.x, last.z - p.z) < STEP * 1.5)) continue;
      grid.add(cell(p));
      pieces.push({ ...p, a: Math.atan2(r.dx, r.dz) });
    }
    carry -= r.len;
  }
  return pieces;
}

type Layout = { pieces: Piece[]; boards: Piece[] };
const layouts = new Map<string, Layout>();

// টাইল যে এলাকায় তার হিসাব, প্রথমবার দরকারের সময় একবার (ততক্ষণে মেট্রোর পিলার বসে গেছে)
function plan(x: number, z: number) {
  const cx0 = Math.floor(x / CHUNK) * CHUNK, cz0 = Math.floor(z / CHUNK) * CHUNK, key = cx0 + "," + cz0;
  const done = layouts.get(key);
  if (done) return done;
  const pieces = findPieces(cx0, cz0);
  // বিলবোর্ডের জায়গা: ডিভাইডারের ওপর, পিলার থেকে দূরে
  const boards: Piece[] = [];
  for (const p of pieces) {
    if (!nearPillar(p, 5) && !nearStation(p) && !boards.some(b => Math.hypot(b.x - p.x, b.z - p.z) < EVERY)) boards.push(p);
  }
  // বাদ দেওয়া জায়গার বিলবোর্ড সরানো (পরের বিলবোর্ডগুলো যেখানে ছিল সেখানেই থাকে)
  const kept = boards.filter(b => !NO_BOARD.some(q => Math.hypot(b.x - q.x, b.z - q.z) < 10));
  const layout = { pieces, boards: kept };
  layouts.set(key, layout);
  return layout;
}

const adMats = new Map<number, StandardMaterial>();
function adMat(i: number) {
  let m = adMats.get(i);
  if (!m) {
    const tex = new DynamicTexture("median" + i, { width: 512, height: 256 }, scene, true);
    tex.drawText(ADS[i], null, 145, "bold 46px sans-serif", "#ffffff", COLORS[i % COLORS.length], true);
    m = new StandardMaterial("medianMat" + i, scene);
    m.emissiveTexture = tex;
    m.disableLighting = true;
    adMats.set(i, m);
  }
  return m;
}

const imageMats = new Map<string, StandardMaterial>();
function imageMat(file: string) {
  let m = imageMats.get(file);
  if (!m) {
    m = new StandardMaterial("medianImage", scene);
    m.emissiveTexture = new Texture(`${import.meta.env.BASE_URL}${file}`, scene);
    m.disableLighting = true;
    imageMats.set(file, m);
  }
  return m;
}

// অনেকগুলো বাক্স (প্রতি জায়গায় একটা, p.a দিকে d লম্বা, মাঝ y উঁচুতে) সরাসরি এক mesh-এ লেখা:
// আলাদা বাক্স বানিয়ে জোড়া দেওয়া (MergeMeshes) টাইল লোডে খেলা আটকে দিত
function blocks(list: Piece[], w: number, h: number, d: number, y: number, hex: string) {
  const solid = new Solid();
  for (const p of list) solid.box(p.x, y, p.z, Math.sin(p.a), Math.cos(p.a), w, h, d);
  const m = solid.mesh("median", mat(hex));
  if (m) m.isPickable = false;
  return m;
}

// এক টাইলের ডিভাইডার ও বিলবোর্ড; ফেরত দেওয়া ফাংশন সব মুছে দেয়
export function buildMedian(x0: number, z0: number, size: number) {
  const inside = (p: P) => p.x >= x0 && p.x < x0 + size && p.z >= z0 && p.z < z0 + size;
  const { pieces, boards } = plan(x0 + size / 2, z0 + size / 2);
  const mine = pieces.filter(inside);

  // হলুদ-কালো পালা করে; জায়গা থেকে রং, তাই আবার লোড হলেও একই
  const odd = (p: Piece) => Math.abs(Math.floor((p.x * Math.sin(p.a) + p.z * Math.cos(p.a)) / STEP)) % 2 === 1;
  const strips = [false, true].map(dark =>
    blocks(mine.filter(p => odd(p) === dark), 0.6, 0.5, STEP + 0.05, 0.25, dark ? "#1c1c1c" : "#f4b400"));
  const posts: Piece[] = [];
  const planes: Mesh[] = [];
  const wall = blocks(mine, 0.6, 1, STEP + 0.05, 0.5, "#000000");
  let removeWall = () => {};
  if (wall) {
    wall.isVisible = false;
    removeWall = staticMesh(wall);
  }

  for (const p of boards.filter(inside)) {
    const fx = Math.sin(p.a), fz = Math.cos(p.a);
    posts.push(p);
    const i = Math.abs(Math.round(p.x + p.z)) % ADS.length;
    const pic = IMAGE_BOARDS.find(q => Math.hypot(q.x - p.x, q.z - p.z) < 10);
    const tall = pic?.height ?? IMAGE_H;
    const [w, h] = pic ? [tall * pic.aspect, tall] : [3.6, 1.8];
    // দুই দিকের গাড়ির জন্য দুই ফলক (এক ফলকে পেছন থেকে লেখা উল্টো দেখায়)
    for (const face of [1, -1]) {
      const plane = CreatePlane("medianAd", { width: w, height: h }, scene);
      plane.position.set(p.x + fx * face * 0.18, 4.8 + h / 2, p.z + fz * face * 0.18);
      plane.rotation.y = Math.atan2(-fx * face, -fz * face);
      plane.material = pic ? imageMat(pic.image) : adMat(i);
      planes.push(plane);
    }
  }
  const post = blocks(posts, 0.3, 4.8, 0.3, 2.4, "#555555");

  // ঝোপ: জায়গা থেকে হিসাব, তাই আবার লোড হলেও একই
  const hash = (p: P) => Math.abs(Math.round(p.x * 7.31 + p.z * 3.17)) % 100;
  const green = mine.filter(p =>
    hash(p) >= 8 && !nearPillar(p, 2.5) && !boards.some(b => Math.hypot(b.x - p.x, b.z - p.z) < 1.6));
  const bushes: Spot[] = green.map(p => ({ ...p, y: MEDIAN_H, a: p.a + (hash(p) % 2) * Math.PI, s: 0.9 + (hash(p) % 20) / 100, k: hash(p) % 4 === 0 ? 1 : 0 }));
  const plants = BUSHES.flatMap((m, k) => scatter(m, bushes.filter(b => b.k === k)));
  // ঝোপের নিচে মাটি
  const soil = blocks(green, 0.5, 0.04, STEP + 0.05, MEDIAN_H + 0.01, "#4a3826");

  return () => {
    for (const m of [...strips, post, soil, ...planes, ...plants]) m?.dispose();
    removeWall();
  };
}
