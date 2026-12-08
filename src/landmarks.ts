// মিরপুর-১০ গোলচত্বর: মেট্রো ভায়াডাক্ট, ফুট ওভারব্রিজ, মাঝের দ্বীপ, রাস্তার দাগ ও ব্রিজের পথচারী
// মেট্রোর অবস্থান OSM থেকে; বাকি মাপ আনুমানিক
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import "@babylonjs/core/Meshes/instancedMesh";
import { SEEN, makePerson, movePerson, showPerson, type Person } from "./people";
import type { P } from "./config";
import { metro, nearestRoad, roadsIn } from "./map";
import { staticBox, staticMesh } from "./physics";
import { box, mat, scene } from "./scene";

const CENTER: P = { x: -0.6, z: 1.4 }; // OSM গোলচত্বরের মাঝখান
const RING = 16.2; // গোল রাস্তার মাঝরেখার ব্যাসার্ধ
const ISLAND = 10; // মাঝের দ্বীপ

const DECK = 5.5; // ফুট ওভারব্রিজের মেঝে
const WIDE = 3; // ফুট ওভারব্রিজের চওড়া
const METRO_Y = 12; // ভায়াডাক্টের মাঝ-উচ্চতা

// ফুট ওভারব্রিজের চার মাথা (ফুটপাতের কোণ), ঘড়ির কাঁটার ক্রমে
const CORNERS: P[] = [{ x: -27, z: 22 }, { x: 20, z: 23 }, { x: 21, z: -19 }, { x: -20, z: -19 }];

// লেখা বদলাতে এই তালিকা বদলান
const BANNERS = ["Test-name Rides · নিরাপদে পৌঁছান", "হেলমেট পরুন, জীবন বাঁচান", "ফুট ওভারব্রিজ ব্যবহার করুন", "এখানে বিজ্ঞাপন দিন"];
const COLORS = ["#c62828", "#2e7d32", "#f9a825", "#1565c0"];

const along = (a: P, b: P, d: number): P => {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  return { x: a.x + ((b.x - a.x) / len) * d, z: a.z + ((b.z - a.z) / len) * d };
};
const dist = (a: P, b: P) => Math.hypot(b.x - a.x, b.z - a.z);

const inner = CORNERS.map(c => along(CENTER, c, ISLAND - 1)); // দ্বীপের ওপরের চার কোণ
const stairEnds = CORNERS.map((c, i) => along(inner[i], c, dist(inner[i], c) + 10));
const pillars: P[] = [];

// গাছ-ল্যাম্পপোস্ট যেন এসবের ভেতরে না বসে
export function nearLandmark(p: P) {
  const near = (a: P, b: P) => {
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t) < 4;
  };
  return dist(p, CENTER) < ISLAND + 3 || pillars.some(q => dist(p, q) < 3) || inner.some((a, i) => near(a, stairEnds[i]));
}

export const nearPillar = (p: P, within: number) => pillars.some(q => dist(p, q) < within);

// a থেকে b বরাবর একটা লম্বা বাক্স; side = মাঝরেখা থেকে পাশে সরানো
function beam(a: P, b: P, y: number, w: number, h: number, hex: string, side = 0) {
  const len = dist(a, b), dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
  const m = box(w, h, len, (a.x + b.x) / 2 - dz * side, y, (a.z + b.z) / 2 + dx * side, hex);
  m.rotation.y = Math.atan2(dx, dz);
  return m;
}

const textMats = new Map<string, StandardMaterial>();

function textMat(text: string, color: string, width: number, height: number) {
  const key = text + color + width;
  let m = textMats.get(key);
  if (!m) {
    const tex = new DynamicTexture(key, { width, height }, scene, true);
    // লম্বা লেখা ফলকে আঁটাতে ফন্ট ছোট করা
    const ctx = tex.getContext();
    ctx.font = "bold 100px sans-serif";
    const size = Math.floor(Math.min(height * 0.5, (width * 0.92 * 100) / ctx.measureText(text).width));
    tex.drawText(text, null, height / 2 + size * 0.36, `bold ${size}px sans-serif`, color === "#f9a825" ? "#111111" : "#ffffff", color, true);
    m = new StandardMaterial(key, scene);
    m.emissiveTexture = tex;
    m.disableLighting = true;
    textMats.set(key, m);
  }
  return m;
}

// (nx, nz) দিকে মুখ করা লেখার ফলক
function sign(text: string, color: string, w: number, h: number, x: number, y: number, z: number, nx: number, nz: number) {
  const plane = CreatePlane("sign", { width: w, height: h }, scene);
  plane.position.set(x, y, z);
  plane.rotation.y = Math.atan2(-nx, -nz);
  plane.material = textMat(text, color, 1024, Math.round((1024 * h) / w));
}

function buildMetro() {
  // ভায়াডাক্টের তলা যেন একেবারে কালো না দেখায়
  mat("#a39c8f").emissiveColor.set(0.22, 0.21, 0.19);
  const line: P[] = metro.map(([x, z]) => ({ x, z }));
  let travelled = 0, middle = 0, best = Infinity;
  const spans = line.slice(1).map((b, i) => {
    const a = line[i], len = dist(a, b), from = travelled;
    travelled += len;
    const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    const t = Math.max(0, Math.min(len, (CENTER.x - a.x) * dx + (CENTER.z - a.z) * dz));
    const d = Math.hypot(CENTER.x - a.x - dx * t, CENTER.z - a.z - dz * t);
    if (d < best) { best = d; middle = from + t; }
    return { a, b, len, from, dx, dz };
  });

  for (const { a, b, len, dx, dz } of spans) {
    // বাঁকের ফাঁক ঢাকতে দুই মাথায় একটু বাড়ানো
    const a2 = { x: a.x - dx * 0.5, z: a.z - dz * 0.5 }, b2 = { x: a.x + dx * (len + 0.5), z: a.z + dz * (len + 0.5) };
    beam(a2, b2, METRO_Y, 9, 1.4, "#a39c8f");
    for (const side of [-4.3, 4.3]) beam(a, b, METRO_Y + 1.1, 0.4, 0.9, "#8d867a", side);
    for (const side of [-2.7, -1.3, 1.3, 2.7]) beam(a, b, METRO_Y + 0.8, 0.15, 0.2, "#3a3a3a", side);
  }

  // 30 m পরপর পিলার, একটা ঠিক গোলচত্বরের মাঝে। চলার রাস্তার ওপর পড়লে বাদ
  for (let s = middle % 30; s < travelled; s += 30) {
    const span = spans.find(v => s <= v.from + v.len)!;
    const p = { x: span.a.x + span.dx * (s - span.from), z: span.a.z + span.dz * (s - span.from) };
    const onRoad = roadsIn(p.x, p.z, p.x, p.z, 15).some(r => r.kind !== "footway" && r.kind !== "path" && nearestRoad(p, [r]).distance < r.w / 2 + 1);
    if (onRoad && dist(p, CENTER) > ISLAND) continue;
    pillars.push(p);
    const a = Math.atan2(span.dx, span.dz);
    box(2, METRO_Y - 1.9, 2, p.x, (METRO_Y - 1.9) / 2, p.z, "#b3ac9f").rotation.y = a;
    box(7, 1.2, 2.4, p.x, METRO_Y - 1.3, p.z, "#b3ac9f").rotation.y = a;
    staticBox(2, 10, 2, p.x, 5, p.z);
  }
}

// হাঁটার পথের এক অংশ: মেঝে, দুই পাশে রেলিং; banners হলে বাইরের দিকে ফলক
function walkway(a: P, b: P, banners: number[]) {
  const len = dist(a, b), dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
  beam(a, b, DECK - 0.15, WIDE, 0.3, "#4a4440");
  for (const s of [-1, 1]) {
    const side = (s * WIDE) / 2;
    beam(a, b, DECK + 1.1, 0.12, 0.12, "#33302e", side);
    for (let d = 0; d <= len; d += 2) {
      box(0.1, 1.1, 0.1, a.x + dx * d - dz * side, DECK + 0.55, a.z + dz * d + dx * side, "#33302e");
    }
    if (!banners.includes(s)) continue;
    const count = Math.floor((len - 4) / 5.5);
    for (let i = 0; i < count; i++) {
      const d = len / 2 + (i - (count - 1) / 2) * 5.5, out = side + s * 0.1, n = (i + (s > 0 ? 2 : 0)) % BANNERS.length;
      sign(BANNERS[n], COLORS[n], 5.2, 0.8, a.x + dx * d - dz * out, DECK + 0.45, a.z + dz * d + dx * out, -dz * s, dx * s);
    }
  }
}

function buildFootbridge() {
  CORNERS.forEach((corner, i) => {
    walkway(inner[i], corner, [-1, 1]);
    // দ্বীপের ওপরে চার বাহু জোড়া দেওয়া চৌকো পথ
    walkway(inner[i], inner[(i + 1) % 4], []);

    for (const p of [corner, inner[i]]) {
      box(0.6, DECK - 0.3, 0.6, p.x, (DECK - 0.3) / 2, p.z, "#33302e");
      box(WIDE, 0.3, WIDE, p.x, DECK - 0.16, p.z, "#4a4440");
      staticBox(0.6, DECK, 0.6, p.x, DECK / 2, p.z);
    }

    // সিঁড়ি
    const end = stairEnds[i], steps = 20;
    for (let k = 0; k < steps; k++) {
      const a = along(corner, end, (k * 10) / steps), b = along(corner, end, ((k + 1) * 10) / steps);
      const y = DECK * (1 - (k + 0.5) / steps);
      beam(a, b, y - 0.15, 2.4, 0.3, "#5a524c");
      if (y < 3) staticBox(1.6, y, 1.6, (a.x + b.x) / 2, y / 2, (a.z + b.z) / 2);
    }
  });
}

function buildIsland() {
  const ground = CreateCylinder("island", { diameter: ISLAND * 2, height: 0.3, tessellation: 40 }, scene);
  ground.position.set(CENTER.x, 0.15, CENTER.z);
  ground.material = mat("#4d5d35");

  const wall = CreateCylinder("islandCollider", { diameter: ISLAND * 2, height: 2, tessellation: 24 }, scene);
  wall.position.set(CENTER.x, 1, CENTER.z);
  wall.isVisible = false;
  staticMesh(wall);

  const at = (r: number, a: number): P => ({ x: CENTER.x + Math.cos(a) * r, z: CENTER.z + Math.sin(a) * r });
  const parts = 48;
  for (let i = 0; i < parts; i++) {
    const a = (i / parts) * Math.PI * 2, b = ((i + 1) / parts) * Math.PI * 2;
    beam(at(ISLAND, a), at(ISLAND, b), 0.25, 0.5, 0.5, i % 2 ? "#eeeeee" : "#1c1c1c");
    beam(at(ISLAND - 0.5, a), at(ISLAND - 0.5, b), 1.2, 0.08, 0.08, "#222222");
    const post = at(ISLAND - 0.5, a);
    box(0.08, 0.9, 0.08, post.x, 0.75, post.z, "#222222");
  }

  for (let i = 0; i < 70; i++) {
    const p = at(3.5 + ((i * 7) % 11) * 0.5, i * 2.4);
    const bush = CreateSphere("bush", { diameter: 1 + (i % 3) * 0.3, segments: 4 }, scene);
    bush.position.set(p.x, 0.6, p.z);
    bush.material = mat(i % 2 ? "#3f8f3a" : "#57a644");
  }

  // মাঝের পিলার ঘিরে বিজ্ঞাপনের বাক্স
  const mid = pillars.reduce((best, p) => (dist(p, CENTER) < dist(best, CENTER) ? p : best), pillars[0]);
  box(4, 2.6, 4, mid.x, 8.3, mid.z, "#d8d3c8");
  [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(([nx, nz], i) => {
    sign(["চা ঘর ☕", "ধীরে চালান", "Test-name", "মিরপুর ১০"][i], COLORS[i], 3.6, 2,
      mid.x + nx * 2.02, 8.3, mid.z + nz * 2.02, nx, nz);
  });
}

function buildMarkings() {
  // গোল ড্যাশ দাগ
  for (let i = 0; i < 40; i += 2) {
    const p = (k: number) => ({ x: CENTER.x + Math.cos((k * Math.PI) / 20) * RING, z: CENTER.z + Math.sin((k * Math.PI) / 20) * RING });
    beam(p(i), p(i + 1), 0.08, 0.2, 0.02, "#e8e4c9");
  }
  // গোলচত্বরের চার দিকের রাস্তায় জেব্রা ক্রসিং
  const done: P[] = [];
  for (const r of roadsIn(CENTER.x - 40, CENTER.z - 40, CENTER.x + 40, CENTER.z + 40, 0)) {
    if (r.kind !== "primary") continue;
    const a = { x: r.ax, z: r.az }, b = { x: r.bx, z: r.bz };
    const from = dist(a, CENTER) - 31, to = dist(b, CENTER) - 31;
    if (from * to >= 0) continue;
    const p = along(a, b, (r.len * from) / (from - to));
    if (done.some(q => dist(p, q) < 6)) continue;
    done.push(p);
    for (let s = -r.w / 2 + 0.8; s < r.w / 2 - 0.4; s += 1.3) {
      box(0.65, 0.02, 3.5, p.x - r.dz * s, 0.085, p.z + r.dx * s, "#f2f2f2").rotation.y = Math.atan2(r.dx, r.dz);
    }
  }
}

// ফুট ওভারব্রিজে হাঁটা মানুষ (শরীর ও হাঁটার ভঙ্গি people.ts-এ); মাথায় পৌঁছে একটু দাঁড়িয়ে ফেরে
type Walker = { person: Person; a: P; b: P; len: number; at: number; dir: number; side: number; speed: number; rest: number };
const walkers: Walker[] = [];

function buildWalkers() {
  for (let i = 0; i < 24; i++) {
    const a = inner[i % 4], b = CORNERS[i % 4];
    const person = makePerson(i * 5 + 1, 0.92 + ((i * 7) % 5) * 0.035);
    walkers.push({ person, a, b, len: dist(a, b), at: ((i * 5.3) % 1) * dist(a, b), dir: i % 3 ? 1 : -1, side: ((i % 5) - 2) * 0.4, speed: 0.9 + (i % 4) * 0.15, rest: 0 });
  }
}

// player = খেলোয়াড়ের জায়গা (দূরে থাকলে ব্রিজের মানুষ আঁকা হয় না)
export function updateLandmarks(dt: number, player: P) {
  const seen = dist(player, CENTER) < SEEN + 30;
  for (const w of walkers) {
    showPerson(w.person, seen);
    const dx = (w.b.x - w.a.x) / w.len, dz = (w.b.z - w.a.z) / w.len;
    if (w.rest > 0) w.rest -= dt;
    else {
      w.at += w.dir * w.speed * dt;
      if (w.at > w.len || w.at < 0) {
        w.dir *= -1;
        w.at = Math.max(0, Math.min(w.len, w.at));
        w.rest = 1 + (w.len * 7 + w.at) % 3; // ফেরার আগে একটু থামা
      }
    }
    const at = { x: w.a.x + dx * w.at - dz * w.side, z: w.a.z + dz * w.at + dx * w.side };
    movePerson(w.person, at, dt, Math.atan2(dx * w.dir, dz * w.dir), DECK);
  }
}

// একই রঙের স্থির অংশগুলো এক mesh-এ জোড়া (কম draw call)
function merge(before: number) {
  const groups = new Map<unknown, Mesh[]>();
  for (const m of scene.meshes.slice(before)) {
    if (!(m instanceof Mesh) || !m.isVisible || !m.material) continue;
    const group = groups.get(m.material) ?? [];
    groups.set(m.material, group.concat(m));
  }
  for (const group of groups.values()) Mesh.MergeMeshes(group, true, true)?.freezeWorldMatrix();
}

// initPhysics()-এর পরে, buildProps()-এর আগে একবার
export function buildLandmarks() {
  const before = scene.meshes.length;
  buildMetro();
  buildFootbridge();
  buildIsland();
  buildMarkings();
  merge(before);
  buildWalkers();
}
